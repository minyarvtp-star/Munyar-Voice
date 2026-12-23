const $=id=>document.getElementById(id);let rooms=[],filter="all",active=null,token=null,producer=null,consumer=null,localStream=null,heartbeat=null,poller=null,subscribed=new Set(),mutedBySelf=false,forcedMuted=false,handRaised=false,rtcConfig=null,publishAttempted=false;const api=async(path,body,method)=>{const opts={method:method|| (body?"POST":"GET"),headers:{"content-type":"application/json"}};if(body)opts.body=JSON.stringify(body);if(token)opts.headers["x-member-token"]=token;const r=await fetch(path,opts);const d=await r.json().catch(()=>({}));if(!r.ok)throw new Error(d.error?.message||"تعذّر الاتصال بالخادم");return d};const makeToken=()=>{const b=crypto.getRandomValues(new Uint8Array(32));return btoa(String.fromCharCode(...b)).replaceAll("+","-").replaceAll("/","_").replace(/=+$/,"")};const toast=s=>{$("toast").textContent=s;$("toast").classList.add("show");setTimeout(()=>$("toast").classList.remove("show"),2400)};const esc=s=>String(s).replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));let displayName=sessionStorage.getItem("mv-name")||"";function nameReady(){if(displayName){paintName();return Promise.resolve()}$("nameDialog").classList.remove("hidden");return new Promise(resolve=>$("nameForm").onsubmit=e=>{e.preventDefault();displayName=new FormData(e.currentTarget).get("displayName").trim();if(!displayName)return;sessionStorage.setItem("mv-name",displayName);$("nameDialog").classList.add("hidden");paintName();resolve()})}function paintName(){$("displayLabel").textContent=displayName;$("avatar").textContent=[...displayName][0]||"م"}function refreshIcons(){window.lucide?.createIcons?.()}function dialog(id,show){$(id).classList.toggle("hidden",!show)}async function loadRooms(){try{rooms=await api("/api/rooms");$("roomCount").textContent=rooms.length;$("apiState").textContent="الخادم متصل";$("apiState").classList.add("ok");renderRooms()}catch(e){$("apiState").textContent="الخادم غير متاح";$("rooms").innerHTML='<div class="empty">تعذّر تحميل الغرف. تحقق من إعداد الخادم.</div>'}}function renderRooms(){const q=($("roomSearch")?.value||"").trim().toLowerCase();const list=rooms.filter(r=>(filter==="all"||r.type===filter)&&(!q||(r.name+" "+r.topic).toLowerCase().includes(q)));$("rooms").innerHTML=list.length?list.map(r=>'<article class="room-card"><div class="room-card-top"><span class="room-icon">'+(r.type==="music"?"🎼":r.type==="games"?"🎮":"☕")+'</span><span class="api-state ok"><i class="live-dot"></i>مباشر</span></div><h3>'+esc(r.name)+'</h3><p>'+esc(r.topic||"مساحة جديدة")+'</p><div class="room-meta"><span>♙ '+r.participants+' مشارك</span><span>'+(r.isPrivate?"🔒 خاصة":"عامة")+'</span></div><button class="join" data-room="'+r.id+'">دخول الغرفة ←</button></article>').join(""):'<div class="empty">لا توجد غرف عامة نشطة الآن. كن أول من ينشئ غرفة.</div>';document.querySelectorAll("[data-room]").forEach(b=>b.onclick=()=>joinRoom(b.dataset.room));refreshIcons()}document.querySelectorAll(".filter").forEach(b=>b.onclick=()=>{filter=b.dataset.type;document.querySelectorAll(".filter").forEach(x=>x.classList.toggle("active",x===b));renderRooms()});$("roomSearch").oninput=renderRooms;$("createOpen").onclick=$("navCreate").onclick=async()=>{await nameReady();dialog("createDialog",true)};document.querySelectorAll("[data-close]").forEach(b=>b.onclick=()=>b.closest(".overlay")?.classList.add("hidden"));$("privateCheck").onchange=()=>{const enabled=$("privateCheck").checked;$("pinWrap").classList.toggle("hidden",!enabled);$("pinWrap").querySelector("input").required=enabled};$("createForm").onsubmit=async e=>{
 e.preventDefault();await nameReady();const form=e.currentTarget,data=new FormData(form);
 const name=String(data.get("name")||"").trim(),isPrivate=data.get("isPrivate")==="on",pin=String(data.get("pin")||"").trim();
 if(name.length<2){toast("اسم الغرفة يجب أن يتكوّن من حرفين على الأقل.");return}
 if(isPrivate&&!/^\d{4,8}$/.test(pin)){toast("رمز الغرفة الخاصة يجب أن يتكوّن من 4 إلى 8 أرقام.");$("pinWrap").querySelector("input").focus();return}
 const button=form.querySelector('button[type="submit"]');const old=button.textContent;button.disabled=true;button.textContent="جارٍ إنشاء الغرفة…";token=makeToken();
 try{
  const result=await api("/api/rooms",{name,topic:String(data.get("topic")||""),type:String(data.get("type")||"chat"),isPrivate,pin,displayName,memberToken:token});
  dialog("createDialog",false);form.reset();$("pinWrap").classList.add("hidden");$("pinWrap").querySelector("input").required=false;await enterRoom(result.room,result.data);
 }catch(err){token=null;toast(err.message||"تعذّر إنشاء الغرفة");}
 finally{button.disabled=false;button.textContent=old;}
};
async function joinRoom(id){
 await nameReady();
 const room=rooms.find(r=>r.id===id);
 if(!room||room.isPrivate){
  $("joinForm").dataset.room=id;
  $("joinRoomTitle").textContent=room?.name||"غرفة عبر رابط دعوة";
  const pin=$("joinPin");pin.value="";pin.required=!!room?.isPrivate;
  $("joinPinWrap").querySelector("label")?.classList.toggle("hidden",false);
  $("joinPinWrap").firstChild.textContent=room?.isPrivate?"رمز الدخول (مطلوب)":"رمز الدخول (إذا كانت الغرفة خاصة)";
  dialog("joinDialog",true);return;
 }
 await performJoin(id,"");
}
async function performJoin(id,pin){
 const room=rooms.find(r=>r.id===id)||null;
 token=makeToken();
 try{
  const data=await api("/api/rooms/"+id+"/join",{memberToken:token,displayName,pin});
  const resolved=room||(await api("/api/rooms/"+id+"/snapshot",null,"GET")).room;
  dialog("joinDialog",false);await enterRoom(resolved,data);
 }catch(e){token=null;toast(e.message||"تعذّر الانضمام إلى الغرفة");}
}
$("joinForm").onsubmit=async e=>{
 e.preventDefault();const id=e.currentTarget.dataset.room;if(!id)return;
 const button=e.currentTarget.querySelector('button[type="submit"]');
 const old=button.textContent;button.disabled=true;button.textContent="جارٍ الانضمام…";
 try{await performJoin(id,$("joinPin").value.trim());}finally{button.disabled=false;button.textContent=old;}
};
async function enterRoom(room,data){active=room;refreshIcons();sessionStorage.setItem("mv-room",room.id);sessionStorage.setItem("mv-token",token);$("lobby").classList.add("hidden");$("roomScreen").classList.remove("hidden");$("activeRoomName").textContent=room.name;$("activeRoomTopic").textContent=room.topic||"أهلاً بك في الغرفة";$("activeRoomType").textContent=room.type==="music"?"موسيقى":room.type==="games"?"ألعاب":"دردشة";if(!data.voiceConfigured){$("voiceNotice").textContent="خدمة الصوت غير مهيأة بعد. أضف بيانات Cloudflare Realtime SFU إلى Worker لتفعيل المحادثة الصوتية الحقيقية.";$("voiceNotice").classList.remove("hidden");$("connectionStatus").textContent="الصوت ينتظر إعداد Cloudflare Realtime."}else{ $("voiceNotice").classList.add("hidden"); await startVoice(); }await refreshSnapshot();await connectRoomSocket();if(!roomSocket&&!poller)poller=setInterval(refreshSnapshot,10000)}async function waitIce(pc){if(pc.iceGatheringState==="complete")return;await new Promise((resolve,reject)=>{const t=setTimeout(()=>reject(new Error("انتهت مهلة جمع بيانات الشبكة")),12000);pc.addEventListener("icegatheringstatechange",()=>{if(pc.iceGatheringState==="complete"){clearTimeout(t);resolve()}},{once:false})})}async function waitConnected(pc){if(pc.connectionState==="connected")return;await new Promise((resolve,reject)=>{const t=setTimeout(()=>reject(new Error("تعذّر إنشاء اتصال صوتي ثابت")),18000);const check=()=>{if(pc.connectionState==="connected"){clearTimeout(t);pc.removeEventListener("connectionstatechange",check);resolve()}else if(["failed","closed"].includes(pc.connectionState)){clearTimeout(t);pc.removeEventListener("connectionstatechange",check);reject(new Error("فشل اتصال WebRTC"))}};pc.addEventListener("connectionstatechange",check);check()})}async function startVoice(){
 try{
  const turnConfig=await api("/api/rooms/"+active.id+"/turn",{});
  rtcConfig={iceServers:turnConfig.iceServers||[{urls:"stun:stun.cloudflare.com:3478"}]};
  consumer=new RTCPeerConnection(rtcConfig);
  consumer.ontrack=e=>{const audio=document.createElement("audio");audio.autoplay=true;audio.playsInline=true;audio.srcObject=new MediaStream([e.track]);document.body.appendChild(audio);audio.play().catch(()=>toast("اضغط على الشاشة للسماح بتشغيل الصوت"))};
  consumer.onconnectionstatechange=()=>{$("connectionStatus").textContent=consumer.connectionState==="connected"?"متصل صوتياً ✓":"حالة الصوت: "+consumer.connectionState};
  $("connectionStatus").textContent="تم تجهيز استقبال الصوت. ارفع يدك لطلب المايك.";
  await refreshSnapshot();
 }catch(e){$("connectionStatus").textContent="تعذّر تهيئة الصوت: "+e.message;toast(e.message)}
}
async function startPublishing(){
 if(!active||producer||!rtcConfig)return;
 publishAttempted=true;
 try{
  $("connectionStatus").textContent="نطلب إذن الميكروفون…";
  localStream=await navigator.mediaDevices.getUserMedia({audio:{echoCancellation:true,noiseSuppression:true,autoGainControl:true},video:false});
  producer=new RTCPeerConnection(rtcConfig);
  const track=localStream.getAudioTracks()[0];
  const transceiver=producer.addTransceiver(track,{direction:"sendonly"});
  const offer=await producer.createOffer();await producer.setLocalDescription(offer);await waitIce(producer);
  const result=await api("/api/rooms/"+active.id+"/publish",{sessionDescription:producer.localDescription,mid:transceiver.mid});
  if(!result.sessionDescription)throw new Error("لم يكتمل اتصال الميكروفون");
  await producer.setRemoteDescription(result.sessionDescription);await waitConnected(producer);
  $("micToggle").disabled=false;$("micToggle").innerHTML="<span>🎙</span><b>الميكروفون</b>";
  $("connectionStatus").textContent="الميكروفون متصل. أنت على المنصة الصوتية.";
 }catch(e){
  if(active){try{await api("/api/rooms/"+active.id+"/unpublish",{})}catch{}}
  producer?.close();producer=null;localStream?.getTracks().forEach(t=>t.stop());localStream=null;
  $("micToggle").disabled=false;$("micToggle").innerHTML="<span>🎙</span><b>إعادة المحاولة</b>";
  $("connectionStatus").textContent="تعذّر تشغيل الميكروفون: "+e.message;toast(e.message);
 }
}
function stopPublishing(){
 producer?.close();producer=null;localStream?.getTracks().forEach(t=>t.stop());localStream=null;publishAttempted=false;mutedBySelf=false;forcedMuted=false;
 $("micToggle").disabled=true;$("micToggle").classList.remove("active");$("micToggle").innerHTML="<span>🎙</span><b>بانتظار المايك</b>";
}
async function syncSubscriptions(){if(!consumer||!active)return;const r=await api("/api/rooms/"+active.id+"/subscribe",{});if(r.empty||!r.sessionDescription)return;await consumer.setRemoteDescription(r.sessionDescription);const answer=await consumer.createAnswer();await consumer.setLocalDescription(answer);await waitIce(consumer);await api("/api/rooms/"+active.id+"/renegotiate",{sessionDescription:consumer.localDescription});await waitConnected(consumer);(r.subscribed||[]).forEach(x=>subscribed.add(x))}async function applySnapshot(s){
 if(!active||leaving)return;
 if(s.ended||s.removed){const msg=s.ended?"انتهت الغرفة":"تم إخراجك من الغرفة";await leaveLocal(false);toast(msg);return}
 renderParticipants(s);renderChat(s.messages||[]);
 const self=s.participants.find(p=>p.id===s.selfId);
 if(self){
  const canSpeak=["owner","moderator","speaker"].includes(self.role);forcedMuted=!!self.muted;$("micToggle").disabled=!canSpeak||forcedMuted;
  if(localStream)localStream.getAudioTracks().forEach(t=>t.enabled=!mutedBySelf&&!forcedMuted);
  if(canSpeak&&!forcedMuted){if(!producer&&!publishAttempted)await startPublishing()}
  else if(!canSpeak&&(producer||localStream)){stopPublishing()}
  if(forcedMuted){$("micToggle").classList.remove("active");$("micToggle").innerHTML="<span>🔇</span><b>كتم إداري</b>"}
  else if(!canSpeak){$("micToggle").innerHTML="<span>🎙</span><b>بانتظار المايك</b>"}
 }
 if(consumer)await syncSubscriptions();
}
async function refreshSnapshot(){if(!active||leaving)return;try{const snap=await api("/api/rooms/"+active.id+"/snapshot",null,"GET");await applySnapshot(snap)}catch(e){if(e.status===401||e.status===410||String(e.message).includes("انتهت صلاحية عضويتك")){await leaveLocal(false);toast("انتهت عضويتك أو أُخرجت من الغرفة")}}}
async function connectRoomSocket(){
 if(!active||!token)return;
 try{
  const ticket=await api("/api/rooms/"+active.id+"/ws-ticket",{});
  const address=new URL("/api/rooms/"+active.id+"/ws",location.href);address.protocol=location.protocol==="https:"?"wss:":"ws:";address.searchParams.set("ticket",ticket.ticket);
  roomSocket=new WebSocket(address.toString());
  roomSocket.onopen=()=>{if(!active)return;clearTimeout(socketRetry);socketRetry=null;if(poller){clearInterval(poller);poller=null}heartbeat=setInterval(()=>{if(roomSocket&&roomSocket.readyState===WebSocket.OPEN)roomSocket.send(JSON.stringify({type:"heartbeat"}))},60000)};
  roomSocket.onmessage=e=>{try{applySnapshot(JSON.parse(e.data))}catch{}};
  roomSocket.onclose=()=>{if(heartbeat)clearInterval(heartbeat);heartbeat=null;roomSocket=null;if(active&&!leaving){if(!poller)poller=setInterval(refreshSnapshot,10000);clearTimeout(socketRetry);socketRetry=setTimeout(()=>{if(active&&!roomSocket)connectRoomSocket()},20000)}};
  roomSocket.onerror=()=>{try{roomSocket?.close()}catch{}};
 }catch{if(active&&!leaving){if(!poller)poller=setInterval(refreshSnapshot,10000);clearTimeout(socketRetry);socketRetry=setTimeout(()=>{if(active&&!roomSocket)connectRoomSocket()},20000)}}
}
function renderParticipants(snapshot){
 $("participantCount").textContent=snapshot.participants.length+" مشارك";
 const me=snapshot.participants.find(p=>p.id===snapshot.selfId);
 const canModerate=me&&(me.role==="owner"||me.role==="moderator");$("viewReports").classList.toggle("hidden",!canModerate);
 $("leaveRoom").innerHTML=me&&me.role==="owner"?"<span>⏻</span><b>إنهاء الغرفة</b>":"<span>↗</span><b>مغادرة</b>";
 const root=$("participants");root.innerHTML="";
 for(const p of snapshot.participants){
  const card=document.createElement("div");card.className="person"+(p.published?" speaking":"");
  const avatar=document.createElement("div");avatar.className="person-avatar";avatar.textContent=[...p.name][0]||"؟";
  const name=document.createElement("b");name.textContent=p.name+(p.id===snapshot.selfId?" (أنت)":"");
  const role=document.createElement("small");role.textContent=p.role==="owner"?"مالك الغرفة":p.role==="moderator"?"مشرف":p.muted?"مكتوم":p.role==="speaker"?"متحدث":p.raisedHand?"✋ رفع يده":"مستمع";
  card.append(avatar,name,role);
  if(canModerate&&p.id!==snapshot.selfId&&p.role!=="owner"){
   const actions=document.createElement("div");actions.className="mod-actions";
   const addAction=(label,action)=>{const b=document.createElement("button");b.textContent=label;b.onclick=async()=>{try{await api("/api/rooms/"+active.id+"/moderate",{participantId:p.id,action,value:!p.muted});await refreshSnapshot()}catch(e){toast(e.message)}};actions.append(b)};
   addAction(p.muted?"فك الكتم":"كتم","mute");if(p.role==="listener")addAction(p.raisedHand?"منح المايك":"إعطاء المايك","grant_speaker");if(p.role==="speaker")addAction("سحب المايك","remove_speaker");addAction("إخراج","kick");addAction("حظر","ban");
   if(me.role==="owner")addAction(p.role==="moderator"?"إلغاء الإشراف":"ترقية",p.role==="moderator"?"demote":"promote");
   card.append(actions);
  }
  root.append(card);
 }
}
function renderChat(messages){$("chatMessages").innerHTML=messages.map(m=>'<div class="message"><b>'+esc(m.name)+'</b><p>'+esc(m.text)+'</p><time>'+new Date(m.at).toLocaleTimeString("ar",{hour:"2-digit",minute:"2-digit"})+'</time></div>').join("");$("chatMessages").scrollTop=$("chatMessages").scrollHeight}$("chatForm").onsubmit=async e=>{e.preventDefault();const message=$("chatInput").value.trim();if(!message)return;try{await api("/api/rooms/"+active.id+"/chat",{message});$("chatInput").value="";await refreshSnapshot()}catch(e){toast(e.message)}};$("micToggle").onclick=()=>{if(!localStream){if(!forcedMuted){publishAttempted=false;startPublishing()}return}if(forcedMuted){toast("تم كتمك من إدارة الغرفة");return}mutedBySelf=!mutedBySelf;localStream.getAudioTracks().forEach(t=>t.enabled=!mutedBySelf);$("micToggle").classList.toggle("active",!mutedBySelf);$("micToggle").innerHTML=mutedBySelf?"<span>🔇</span><b>إلغاء الكتم</b>":"<span>🎙</span><b>الميكروفون</b>"};$("leaveRoom").onclick=()=>leaveLocal(true);$("handToggle").onclick=async()=>{if(!active)return;try{handRaised=!handRaised;await api("/api/rooms/"+active.id+"/hand",{raised:handRaised});toast(handRaised?"تم رفع يدك":"تم إنزال يدك");await refreshSnapshot()}catch(e){toast(e.message)}};$("reportRoom").onclick=async()=>{if(!active)return;const reason=prompt("اكتب سبب الإبلاغ عن مخالفة داخل الغرفة");if(!reason)return;try{await api("/api/rooms/"+active.id+"/report",{reason});toast("تم تسجيل البلاغ وسيظهر للمشرفين")}catch(e){toast(e.message)}};$("viewReports").onclick=async()=>{if(!active)return;try{const snap=await api("/api/rooms/"+active.id+"/snapshot",null,"GET");const reports=snap.reports||[];alert(reports.length?reports.map((r,i)=>(i+1)+". "+new Date(r.at).toLocaleString("ar")+" — "+(r.fromName||"عضو") +"\n"+r.reason).join("\n\n"):"لا توجد بلاغات في هذه الغرفة.")}catch(e){toast(e.message)}};async function leaveLocal(send){const old=active;if(!old||leaving)return;leaving=true;clearInterval(heartbeat);clearInterval(poller);clearTimeout(socketRetry);socketRetry=null;heartbeat=poller=null;try{roomSocket?.close(1000,"left room")}catch{}roomSocket=null;try{if(send)await api("/api/rooms/"+old.id+"/leave",{})}catch{}producer?.close();consumer?.close();localStream?.getTracks().forEach(t=>t.stop());document.querySelectorAll("audio").forEach(a=>a.remove());producer=consumer=localStream=null;active=null;token=null;mutedBySelf=false;forcedMuted=false;handRaised=false;rtcConfig=null;publishAttempted=false;subscribed.clear();sessionStorage.removeItem("mv-room");sessionStorage.removeItem("mv-token");$("roomScreen").classList.add("hidden");$("lobby").classList.remove("hidden");leaving=false;await loadRooms()}$("backLobby").onclick=()=>leaveLocal(true);$("copyInvite").onclick=async()=>{await navigator.clipboard.writeText(location.origin+"/?room="+active.id);toast("تم نسخ رابط الدعوة")};$("profileButton").onclick=$("navProfile").onclick=async()=>{const n=prompt("اسم العرض",displayName);if(n&&n.trim()){displayName=n.trim().slice(0,24);sessionStorage.setItem("mv-name",displayName);paintName()}};$("discoverNav").onclick=()=>{leaveLocal(true)};$("homeNav").onclick=e=>{e.preventDefault();if(active)leaveLocal(true)};async function boot(){await nameReady();const health=await fetch("/api/health").then(r=>r.json()).catch(()=>null);if(health&&!health.voiceConfigured){$("apiState").textContent="الخادم متصل · الصوت يحتاج إعداد";}await loadRooms();const savedRoom=sessionStorage.getItem("mv-room"),savedToken=sessionStorage.getItem("mv-token");if(savedRoom&&savedToken){token=savedToken;try{const data=await api("/api/rooms/"+savedRoom+"/join",{memberToken:token,displayName});const snap=await api("/api/rooms/"+savedRoom+"/snapshot",null,"GET");await enterRoom(snap.room,data);return}catch{sessionStorage.removeItem("mv-room");sessionStorage.removeItem("mv-token");token=null}}const id=new URLSearchParams(location.search).get("room");if(id&&/^[a-f0-9]{32}$/.test(id))joinRoom(id);if("serviceWorker" in navigator)navigator.serviceWorker.register("/sw.js").catch(()=>{})}boot();setInterval(()=>{if(!active)loadRooms()},30000);
