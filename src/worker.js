const json = (data, status = 200) => new Response(JSON.stringify(data), { status, headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store", "x-content-type-options":"nosniff", "referrer-policy":"no-referrer", "x-frame-options":"DENY" } });
const fail = (status, code, message) => json({ error: { code, message } }, status);
const randomId = (n = 12) => [...crypto.getRandomValues(new Uint8Array(n))].map(x => x.toString(16).padStart(2,"0")).join("");
const sha = async value => [...new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value)))].map(x=>x.toString(16).padStart(2,"0")).join("");
const readBody = async req => { const len = Number(req.headers.get("content-length") || 0); if(len > 65536) throw new Error("BODY_TOO_LARGE"); return req.json(); };
const sameOrigin = req => { const origin=req.headers.get("origin"); if(origin && origin !== new URL(req.url).origin) return false; if(req.headers.get("sec-fetch-site")==="cross-site") return false; return true; };
const validRoom = s => typeof s==="string" && /^[a-z0-9][a-z0-9-]{5,31}$/.test(s);

export default {
 async fetch(request, env) {
  const url = new URL(request.url);
  if(!url.pathname.startsWith("/api/")) { const asset=await env.ASSETS.fetch(request);const headers=new Headers(asset.headers);headers.set("x-content-type-options","nosniff");headers.set("referrer-policy","strict-origin-when-cross-origin");headers.set("x-frame-options","DENY");headers.set("permissions-policy","microphone=(self), camera=(), geolocation=()");return new Response(asset.body,{status:asset.status,statusText:asset.statusText,headers}); }
  if(!sameOrigin(request)) return fail(403,"ORIGIN_REJECTED","الطلب غير مسموح من مصدر خارجي.");
  try {
   if(url.pathname==="/api/health" && request.method==="GET") return json({ok:true,service:"MUNYAR VOICE API",voiceConfigured:!!(env.REALTIME_SFU_APP_ID&&env.REALTIME_SFU_BEARER_TOKEN),turnConfigured:!!(env.TURN_KEY_ID&&env.TURN_KEY_API_TOKEN)});
   const directory = env.DIRECTORY.get(env.DIRECTORY.idFromName("global"));
   if(url.pathname==="/api/rooms" && request.method==="GET") return await directory.fetch("https://directory/list");
   if(url.pathname==="/api/rooms" && request.method==="POST") {
    const body=await readBody(request);
    const name=String(body.name||"").trim().slice(0,48);
    const topic=String(body.topic||"").trim().slice(0,90);
    const type=["chat","music","games"].includes(body.type)?body.type:"chat";
    const isPrivate=!!body.isPrivate;
    const pin=String(body.pin||"").trim();
    const ownerToken=String(body.memberToken||"");
    if(name.length<2 || ownerToken.length<32) return fail(400,"INVALID_ROOM","اسم الغرفة أو رمز العضوية غير صالح.");
    if(isPrivate && !/^\d{4,8}$/.test(pin)) return fail(400,"INVALID_PIN","رمز الغرفة الخاصة يجب أن يكون من 4 إلى 8 أرقام.");
    const id=randomId(16);
    const room={id,name,topic,type,isPrivate,createdAt:Date.now(),participants:0};
    const created=await directory.fetch("https://directory/create",{method:"POST",body:JSON.stringify(room),headers:{"content-type":"application/json","x-client-ip":request.headers.get("cf-connecting-ip")||"unknown"}});
    if(!created.ok) return created;
    const stub=env.ROOMS.get(env.ROOMS.idFromName(id));
    const init=await stub.fetch("https://room/init",{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({...room,pinHash:isPrivate?await sha(pin):null})});
    if(!init.ok){await stub.fetch("https://room/abort",{method:"POST"}).catch(()=>{});await directory.fetch("https://directory/update",{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({id,participants:0})}).catch(()=>{});return init;}
    const joined=await stub.fetch("https://room/join-owner",{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({memberToken:ownerToken,displayName:String(body.displayName||"صاحب الغرفة").trim().slice(0,24)})});
    if(!joined.ok){
     await stub.fetch("https://room/abort",{method:"POST"}).catch(()=>{});
     await directory.fetch("https://directory/update",{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({id,participants:0})}).catch(()=>{});
     return joined;
    }
    const data=await joined.json();
    return json({room,data},201);
   }
   const match=url.pathname.match(/^\/api\/rooms\/([a-f0-9]{32})\/(snapshot|join|heartbeat|leave|chat|moderate|hand|publish|unpublish|subscribe|renegotiate|report|turn|ws-ticket|ws)$/);
   if(match){
    const [,id,action]=match;
    const stub=env.ROOMS.get(env.ROOMS.idFromName(id));
    const headers=new Headers(request.headers); headers.set("x-room-id",id);
    let body;
    if(!["GET","HEAD"].includes(request.method)){body=await request.arrayBuffer();if(body.byteLength>1100000)return fail(413,"BODY_TOO_LARGE","حجم الطلب أكبر من المسموح.");}
    return stub.fetch("https://room/"+action+url.search,{method:request.method,headers,body});
   }
   return fail(404,"NOT_FOUND","المسار غير موجود.");
  } catch(e) {
   if(e?.message==="BODY_TOO_LARGE") return fail(413,"BODY_TOO_LARGE","حجم الطلب أكبر من المسموح.");
   return fail(500,"INTERNAL_ERROR","حدث خطأ داخلي. حاول مرة أخرى.");
  }
 }
};

export class RoomDirectory {
 constructor(state){this.state=state;this.queue=Promise.resolve();}
 fetch(req){const task=this.queue.then(()=>this.handle(req));this.queue=task.catch(()=>{});return task;}
 async handle(req){
  const url=new URL(req.url);
  if(url.pathname==="/list"&&req.method==="GET"){
   const rooms=await this.state.storage.get("rooms")||{};
   return json(Object.values(rooms).filter(r=>!r.isPrivate&&r.participants>0).sort((a,b)=>b.participants-a.participants));
  }
  if(url.pathname==="/create"&&req.method==="POST"){
   const room=await req.json();const ip=await sha(req.headers.get("x-client-ip")||"unknown");const now=Date.now();const rates=await this.state.storage.get("createRates")||{};const recent=(rates[ip]||[]).filter(t=>t>now-600000);if(recent.length>=5)return fail(429,"ROOM_CREATE_RATE_LIMIT","أنشأت غرفاً كثيرة خلال وقت قصير. حاول بعد قليل.");recent.push(now);rates[ip]=recent;for(const key of Object.keys(rates))if(!rates[key].some(t=>t>now-600000))delete rates[key];await this.state.storage.put("createRates",rates);const rooms=await this.state.storage.get("rooms")||{};
   rooms[room.id]=room;await this.state.storage.put("rooms",rooms);return json({ok:true});
  }
  if(url.pathname==="/update"&&req.method==="POST"){
   const {id,participants}=await req.json();const rooms=await this.state.storage.get("rooms")||{};
   if(rooms[id]){rooms[id].participants=participants;if(!participants)delete rooms[id];await this.state.storage.put("rooms",rooms);}return json({ok:true});
  }
  return fail(404,"NOT_FOUND","Not found");
 }
}

export class VoiceRoom {
 constructor(state,env){this.state=state;this.env=env;this.queue=Promise.resolve();this.ready=this.state.blockConcurrencyWhile(async()=>{this.room=await this.state.storage.get("room")||null;});}
 fetch(req){const task=this.queue.then(()=>this.handle(req));this.queue=task.catch(()=>{});return task;}
 async handle(req){
  await this.ready;const path=new URL(req.url).pathname;
  try{
   if(path==="/init"&&req.method==="POST")return this.init(await req.json());
   if(path==="/abort"&&req.method==="POST"){
    if(this.room){for(const member of [...this.room.members])await this.closeMember(member);await this.state.storage.deleteAll();this.room=null;}
    return json({ok:true});
   }
   if(!this.room)return fail(404,"ROOM_NOT_FOUND","الغرفة غير موجودة أو انتهت.");
   if(this.room.ended&&path==="/snapshot")return json({ended:true});
   if(path==="/ws"&&req.method==="GET")return this.openSocket(req);
   if(path==="/snapshot"&&req.method==="GET")return this.snapshot(req);
   if(path==="/join-owner"&&req.method==="POST")return this.join(await req.json(),"internal",true);
   if(path==="/join"&&req.method==="POST")return this.join(await req.json(),req.headers.get("cf-connecting-ip")||"unknown",false);
   const token=req.headers.get("x-member-token")||"";
   const member=await this.member(token);
   if(!member)return fail(401,"MEMBERSHIP_REQUIRED","انتهت صلاحية عضويتك. ادخل الغرفة مجدداً.");
   if(path==="/heartbeat"&&req.method==="POST"){member.lastSeen=Date.now();await this.save();return this.snapshot(req);}
   if(path==="/ws-ticket"&&req.method==="POST")return this.createSocketTicket(member);
   if(path==="/leave"&&req.method==="POST")return this.leave(member);
   if(path==="/chat"&&req.method==="POST")return this.chat(member,await req.json());
   if(path==="/moderate"&&req.method==="POST")return this.moderate(member,await req.json());
   if(path==="/hand"&&req.method==="POST"){member.raisedHand=!!(await req.json()).raised;await this.save();return json({ok:true});}
   if(path==="/publish"&&req.method==="POST")return this.publish(member,await req.json());
   if(path==="/unpublish"&&req.method==="POST")return this.unpublish(member);
   if(path==="/subscribe"&&req.method==="POST")return this.subscribe(member,await req.json());
   if(path==="/renegotiate"&&req.method==="POST")return this.renegotiate(member,await req.json());
   if(path==="/report"&&req.method==="POST")return this.report(member,await req.json());
   if(path==="/turn"&&req.method==="POST"){const now=Date.now();if(member.lastTurnAt&&now-member.lastTurnAt<5000)return fail(429,"TURN_RATE_LIMIT","انتظر قليلاً قبل طلب إعداد الاتصال مجدداً.");member.lastTurnAt=now;await this.save();return this.turnCredentials();}
   return fail(404,"NOT_FOUND","العملية غير موجودة.");
  }catch(e){return fail(500,"ROOM_ERROR","تعذّر تنفيذ العملية داخل الغرفة.");}
 }
 async init(room){if(this.room)return fail(409,"ROOM_EXISTS","الغرفة موجودة.");this.room={...room,members:[],messages:[],reports:[],banned:[],ended:false};await this.save();return json({ok:true});}
 async save(){await this.state.storage.put("room",this.room);const next=this.room.members.length?Date.now()+60000:null;if(next)await this.state.storage.setAlarm(next);else await this.state.storage.deleteAlarm();this.broadcast();}
 async member(token){if(!token||token.length<32)return null;const hash=await sha(token);return this.room.members.find(m=>m.tokenHash===hash)||null;}
 async snapshot(req){const token=req.headers.get("x-member-token")||"";const self=await this.member(token);if(!self)return fail(401,"MEMBERSHIP_REQUIRED","يلزم الانضمام إلى الغرفة أولاً.");if(Date.now()-self.lastSeen>30000){self.lastSeen=Date.now();await this.state.storage.put("room",this.room);}return json(this.buildSnapshot(self.id));}
 buildSnapshot(memberId){if(!this.room||this.room.ended)return {ended:true};const self=this.room.members.find(m=>m.id===memberId);if(!self)return {removed:true};return {room:{id:this.room.id,name:this.room.name,topic:this.room.topic,type:this.room.type,isPrivate:this.room.isPrivate},participants:this.room.members.map(({id,name,role,muted,raisedHand,published})=>({id,name,role,muted,raisedHand,published})),messages:this.room.messages,reports:["owner","moderator"].includes(self.role)?this.room.reports:[],voiceConfigured:!!(this.env.REALTIME_SFU_APP_ID&&this.env.REALTIME_SFU_BEARER_TOKEN),selfId:self.id,ended:false};}
 async createSocketTicket(member){const now=Date.now();if(member.lastWsTicketAt&&now-member.lastWsTicketAt<5000)return fail(429,"WS_TICKET_RATE_LIMIT","انتظر قليلاً قبل إعادة الاتصال.");member.lastWsTicketAt=now;const ticket=randomId(24);const tickets=this.room.wsTickets||{};for(const key of Object.keys(tickets))if(tickets[key].expires<now)delete tickets[key];tickets[await sha(ticket)]={memberId:member.id,expires:now+30000};this.room.wsTickets=tickets;await this.state.storage.put("room",this.room);return json({ticket,expiresIn:30});}
 async openSocket(req){if(req.headers.get("upgrade")?.toLowerCase()!=="websocket")return fail(426,"WEBSOCKET_REQUIRED","يلزم اتصال WebSocket.");const ticket=new URL(req.url).searchParams.get("ticket")||"";const key=await sha(ticket);const tickets=this.room.wsTickets||{};const record=tickets[key];if(!record||record.expires<Date.now())return fail(401,"WS_TICKET_INVALID","انتهت صلاحية رابط الاتصال.");delete tickets[key];this.room.wsTickets=tickets;const member=this.room.members.find(m=>m.id===record.memberId);if(!member)return fail(401,"MEMBERSHIP_REQUIRED","العضوية غير موجودة.");for(const existing of this.state.getWebSockets()){try{if(existing.deserializeAttachment()?.memberId===member.id)existing.close(4001,"replaced by a new connection")}catch{}}await this.state.storage.put("room",this.room);const pair=new WebSocketPair();const [client,server]=Object.values(pair);server.serializeAttachment({memberId:member.id});this.state.acceptWebSocket(server);server.send(JSON.stringify(this.buildSnapshot(member.id)));return new Response(null,{status:101,webSocket:client});}
 webSocketMessage(ws,message){const task=this.queue.then(()=>this.handleSocketMessage(ws,message));this.queue=task.catch(()=>{});return task;}
 async handleSocketMessage(ws,message){await this.ready;if(!this.room)return;const attachment=ws.deserializeAttachment();const member=this.room.members.find(m=>m.id===attachment?.memberId);if(!member){try{ws.send(JSON.stringify({removed:true}));ws.close(1008,"membership ended");}catch{}return;}let data;try{data=JSON.parse(typeof message==="string"?message:new TextDecoder().decode(message));}catch{return;}if(data.type==="heartbeat"){member.lastSeen=Date.now();await this.state.storage.put("room",this.room);}}
 broadcast(){if(!this.room)return;for(const ws of this.state.getWebSockets()){try{const attachment=ws.deserializeAttachment();ws.send(JSON.stringify(this.buildSnapshot(attachment?.memberId)));}catch{}}}
 async join(body,ip="unknown",isOwner=false){
  if(this.room.ended)return fail(410,"ROOM_ENDED","انتهت هذه الغرفة.");
  const token=String(body.memberToken||"");if(token.length<32)return fail(400,"TOKEN_INVALID","رمز العضوية غير صالح.");
  const hash=await sha(token);if(this.room.banned.includes(hash))return fail(403,"BANNED","لا يمكنك دخول هذه الغرفة.");
  if(this.room.isPrivate&&!isOwner){const pin=String(body.pin||"");const ipKey=await sha(ip);const attempts=this.room.pinAttempts||{};const now=Date.now();const recent=(attempts[ipKey]||[]).filter(t=>t>now-900000);if(recent.length>=8)return fail(429,"PIN_RATE_LIMIT","محاولات كثيرة لرمز الدخول. حاول بعد 15 دقيقة.");if(await sha(pin)!==this.room.pinHash){recent.push(now);attempts[ipKey]=recent;this.room.pinAttempts=attempts;await this.save();return fail(403,"PIN_INVALID","رمز الغرفة غير صحيح.");}delete attempts[ipKey];this.room.pinAttempts=attempts;}
  let member=this.room.members.find(m=>m.tokenHash===hash);
  if(member){const now=Date.now();if(member.lastReconnectAt&&now-member.lastReconnectAt<5000)return fail(429,"RECONNECT_RATE_LIMIT","انتظر قليلاً قبل إعادة الاتصال.");member.lastReconnectAt=now;for(const other of this.room.members){if(other.id!==member.id){other.subscribed=(other.subscribed||[]).filter(id=>id!==member.id);other.pendingSubscriptions=(other.pendingSubscriptions||[]).filter(id=>id!==member.id);}}await this.closeMember(member);member.producerSession=null;member.consumerSession=null;if(this.env.REALTIME_SFU_APP_ID&&this.env.REALTIME_SFU_BEARER_TOKEN){if(["owner","moderator","speaker"].includes(member.role))member.producerSession=await this.newSfuSession();member.consumerSession=await this.newSfuSession();}member.published=false;member.subscribed=[];member.pendingSubscriptions=[];member.lastSeen=Date.now();await this.save();return json({participantId:member.id,role:member.role,voiceConfigured:!!(this.env.REALTIME_SFU_APP_ID&&this.env.REALTIME_SFU_BEARER_TOKEN)});}
  if(this.room.members.length>=30)return fail(409,"ROOM_FULL","الغرفة وصلت للحد الأقصى (30 مشاركاً).");
  const voiceConfigured=!!(this.env.REALTIME_SFU_APP_ID&&this.env.REALTIME_SFU_BEARER_TOKEN);
  let producerSession=null,consumerSession=null;
  if(voiceConfigured){try{if(isOwner)producerSession=await this.newSfuSession();consumerSession=await this.newSfuSession();}catch(error){await this.closeMember({producerSession,consumerSession});throw error;}}
  member={id:randomId(6),tokenHash:hash,name:String(body.displayName||"ضيف").trim().slice(0,24)||"ضيف",role:isOwner?"owner":"listener",muted:false,raisedHand:false,lastSeen:Date.now(),producerSession,consumerSession,published:false,subscribed:[]};
  this.room.members.push(member);await this.save();await this.updateDirectory();
  return json({participantId:member.id,role:member.role,voiceConfigured});
 }
 async newSfuSession(){const r=await this.sfu("/sessions/new",{method:"POST"});if(!r.sessionId)throw new Error("SFU session missing");return r.sessionId;}
 async sfu(path,init={}){if(!this.env.REALTIME_SFU_APP_ID||!this.env.REALTIME_SFU_BEARER_TOKEN)throw new Error("SFU_NOT_CONFIGURED");const response=await fetch("https://rtc.live.cloudflare.com/v1/apps/"+encodeURIComponent(this.env.REALTIME_SFU_APP_ID)+path,{...init,headers:{authorization:"Bearer "+this.env.REALTIME_SFU_BEARER_TOKEN,"content-type":"application/json",...(init.headers||{})},signal:AbortSignal.timeout(10000)});const data=await response.json().catch(()=>({}));if(!response.ok||data.errorCode||data.errors?.length||data.tracks?.some(t=>t.errorCode||t.error||t.status==="error"))throw new Error("SFU_REQUEST_FAILED");return data;}
 async unpublish(member){await this.closePublisher(member);if(this.env.REALTIME_SFU_APP_ID&&this.env.REALTIME_SFU_BEARER_TOKEN&&["owner","moderator","speaker"].includes(member.role))member.producerSession=await this.newSfuSession();await this.save();await this.updateDirectory();return json({ok:true});}
 async publish(member,body){
  if(!["owner","moderator","speaker"].includes(member.role))return fail(403,"MIC_PERMISSION_REQUIRED","أنت مستمع حالياً. ارفع يدك وانتظر موافقة المشرف.");
  if(!member.producerSession)return fail(503,"VOICE_NOT_CONFIGURED","خدمة الصوت لم تُربط بعد.");
  if(member.published)return fail(409,"ALREADY_PUBLISHED","الميكروفون متصل بالفعل.");
  if(this.room.members.filter(m=>m.published).length>=8)return fail(409,"SPEAKER_LIMIT","اكتمل عدد المتحدثين في الغرفة حالياً.");
  if(member.muted)return fail(403,"MUTED","تم كتم الميكروفون من إدارة الغرفة.");
  const sdp=body.sessionDescription;const mid=String(body.mid||"");
  if(!sdp||sdp.type!=="offer"||!sdp.sdp||!mid)return fail(400,"OFFER_INVALID","بيانات الاتصال الصوتي غير صالحة.");
  const result=await this.sfu("/sessions/"+member.producerSession+"/tracks/new",{method:"POST",body:JSON.stringify({sessionDescription:sdp,tracks:[{location:"local",mid,trackName:"audio"}]})});
  if(!result.sessionDescription||result.sessionDescription.type!=="answer")return fail(502,"SFU_ANSWER_MISSING","لم يكتمل تفاوض الاتصال الصوتي.");member.published=true;member.lastSeen=Date.now();await this.save();await this.updateDirectory();
  return json({sessionDescription:result.sessionDescription,participantId:member.id});
 }
 async subscribe(member,body){
  if(!member.consumerSession)return fail(503,"VOICE_NOT_CONFIGURED","خدمة الصوت لم تُربط بعد.");
  if(member.pendingSubscriptions?.length)return fail(409,"SUBSCRIPTION_PENDING","أكمل تهيئة الصوت الحالية أولاً.");const wanted=this.room.members.filter(m=>m.id!==member.id&&m.published&&!member.subscribed.includes(m.id));
  if(!wanted.length)return json({empty:true});
  const tracks=wanted.map(m=>({location:"remote",sessionId:m.producerSession,trackName:"audio"}));
  const result=await this.sfu("/sessions/"+member.consumerSession+"/tracks/new",{method:"POST",body:JSON.stringify({tracks})});if(!result.sessionDescription||result.sessionDescription.type!=="offer")return fail(502,"SFU_OFFER_MISSING","لم يصل عرض الاتصال من خادم الصوت.");
  member.pendingSubscriptions=wanted.map(m=>m.id);await this.save();
  return json({empty:false,sessionDescription:result.sessionDescription||null,subscribed:wanted.map(m=>m.id)});
 }
 async renegotiate(member,body){
  const answer=body.sessionDescription;if(!member.consumerSession||!answer||answer.type!=="answer"||!answer.sdp)return fail(400,"ANSWER_INVALID","إجابة الاتصال غير صالحة.");if(!member.pendingSubscriptions?.length)return fail(409,"NO_NEGOTIATION_PENDING","لا توجد تهيئة اتصال بانتظار الإجابة.");
  await this.sfu("/sessions/"+member.consumerSession+"/renegotiate",{method:"PUT",body:JSON.stringify({sessionDescription:answer})});member.subscribed=[...new Set([...(member.subscribed||[]),...(member.pendingSubscriptions||[])])];member.pendingSubscriptions=[];await this.save();
  return json({ok:true});
 }
 async chat(member,body){const message=String(body.message||"").trim();if(!message||message.length>500)return fail(400,"MESSAGE_INVALID","الرسالة فارغة أو طويلة.");const now=Date.now();if(member.lastMessageAt&&now-member.lastMessageAt<900)return fail(429,"CHAT_RATE_LIMIT","أرسل الرسائل بوتيرة أبطأ.");member.lastMessageAt=now;this.room.messages.push({id:randomId(5),participantId:member.id,name:member.name,text:message,at:Date.now()});this.room.messages=this.room.messages.slice(-80);await this.save();return json({ok:true});}
 async moderate(actor,body){
  if(!["owner","moderator"].includes(actor.role))return fail(403,"FORBIDDEN","لا تملك صلاحية الإدارة.");
  const target=this.room.members.find(m=>m.id===body.participantId);if(!target)return fail(404,"MEMBER_NOT_FOUND","المشارك غير موجود.");
  if(target.role==="owner"||target.id===actor.id)return fail(403,"OWNER_PROTECTED","لا يمكن تنفيذ هذا الإجراء على المالك أو نفسك.");
  if(body.action==="mute"){target.muted=!!body.value;}
  else if(body.action==="promote"&&actor.role==="owner"){target.role="moderator";if(this.env.REALTIME_SFU_APP_ID&&this.env.REALTIME_SFU_BEARER_TOKEN&&!target.producerSession)target.producerSession=await this.newSfuSession();}
  else if(body.action==="demote"&&actor.role==="owner"){await this.closePublisher(target);target.role="listener";}
  else if(body.action==="grant_speaker"){target.role="speaker";target.raisedHand=false;if(this.env.REALTIME_SFU_APP_ID&&this.env.REALTIME_SFU_BEARER_TOKEN&&!target.producerSession)target.producerSession=await this.newSfuSession();}
  else if(body.action==="remove_speaker"){await this.closePublisher(target);target.role="listener";target.raisedHand=false;}
  else if(body.action==="kick"||body.action==="ban"){if(body.action==="ban")this.room.banned.push(target.tokenHash);await this.closeMember(target);this.room.members=this.room.members.filter(m=>m.id!==target.id);}
  else return fail(400,"ACTION_INVALID","إجراء الإدارة غير صالح.");
  await this.save();await this.updateDirectory();return json({ok:true});
 }
 async turnCredentials(){if(!this.env.TURN_KEY_ID||!this.env.TURN_KEY_API_TOKEN)return json({iceServers:[{urls:"stun:stun.cloudflare.com:3478"}],turnAvailable:false});const response=await fetch("https://rtc.live.cloudflare.com/v1/turn/keys/"+encodeURIComponent(this.env.TURN_KEY_ID)+"/credentials/generate-ice-servers",{method:"POST",headers:{authorization:"Bearer "+this.env.TURN_KEY_API_TOKEN,"content-type":"application/json"},body:JSON.stringify({ttl:3600}),signal:AbortSignal.timeout(10000)});if(!response.ok)return fail(502,"TURN_CREDENTIALS_FAILED","تعذّر تجهيز اتصال الشبكات المقيدة.");return json({...await response.json(),turnAvailable:true});}
 async report(member,body){const reason=String(body.reason||"").trim().slice(0,300);if(!reason)return fail(400,"REPORT_INVALID","اكتب سبب البلاغ.");const now=Date.now();if(member.lastReportAt&&now-member.lastReportAt<20000)return fail(429,"REPORT_RATE_LIMIT","انتظر قبل إرسال بلاغ آخر.");member.lastReportAt=now;this.room.reports.push({from:member.id,fromName:member.name,reason,at:Date.now()});this.room.reports=this.room.reports.slice(-50);await this.save();return json({ok:true});}
 async closePublisher(m){const sid=m.producerSession;if(sid){try{const info=await this.sfu("/sessions/"+sid);const tracks=(info.tracks||[]).filter(t=>t.location==="local"&&t.mid).map(t=>({mid:t.mid}));if(tracks.length)await this.sfu("/sessions/"+sid+"/tracks/close",{method:"PUT",body:JSON.stringify({tracks,force:true})});}catch{}}m.producerSession=null;m.published=false;for(const other of this.room.members){if(other.id!==m.id){other.subscribed=(other.subscribed||[]).filter(id=>id!==m.id);other.pendingSubscriptions=(other.pendingSubscriptions||[]).filter(id=>id!==m.id);}}}
 async closeMember(m){for(const sid of [m.producerSession,m.consumerSession]){if(!sid)continue;try{const info=await this.sfu("/sessions/"+sid);const tracks=(info.tracks||[]).filter(t=>t.location==="local"&&t.mid).map(t=>({mid:t.mid}));if(tracks.length)await this.sfu("/sessions/"+sid+"/tracks/close",{method:"PUT",body:JSON.stringify({tracks,force:true})});}catch{}}}
 async leave(member){if(member.role==="owner"){for(const other of [...this.room.members])await this.closeMember(other);this.room.members=[];this.room.ended=true;await this.state.storage.put("room",this.room);this.broadcast();await this.state.storage.setAlarm(Date.now()+300000);await this.updateDirectory();return json({ok:true,terminated:true});}await this.closeMember(member);this.room.members=this.room.members.filter(m=>m.id!==member.id);if(!this.room.members.length){this.room.ended=true;await this.state.storage.put("room",this.room);await this.state.storage.setAlarm(Date.now()+300000);await this.updateDirectory();}else{await this.save();await this.updateDirectory();}return json({ok:true});}
 async updateDirectory(){const stub=this.env.DIRECTORY.get(this.env.DIRECTORY.idFromName("global"));await stub.fetch("https://directory/update",{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({id:this.room.id,participants:this.room.members.length})});}
 alarm(){const task=this.queue.then(()=>this.handleAlarm());this.queue=task.catch(()=>{});return task;}
 async handleAlarm(){await this.ready;if(!this.room)return;if(this.room.ended){await this.state.storage.deleteAll();this.room=null;return;}const cutoff=Date.now()-180000;const stale=this.room.members.filter(m=>m.lastSeen<cutoff);if(stale.some(m=>m.role==="owner")){for(const m of [...this.room.members])await this.closeMember(m);this.room.members=[];await this.updateDirectory();this.room.ended=true;await this.state.storage.put("room",this.room);this.broadcast();await this.state.storage.setAlarm(Date.now()+300000);return;}for(const m of stale){await this.closeMember(m);this.room.members=this.room.members.filter(x=>x.id!==m.id);}if(this.room.members.length){await this.save();await this.updateDirectory();}else{const id=this.room.id;const stub=this.env.DIRECTORY.get(this.env.DIRECTORY.idFromName("global"));await stub.fetch("https://directory/update",{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({id,participants:0})});this.room.ended=true;await this.state.storage.put("room",this.room);this.broadcast();await this.state.storage.setAlarm(Date.now()+300000);}}
}
