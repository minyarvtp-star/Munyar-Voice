(() => {
"use strict";
const $ = id => document.getElementById(id);
const esc = value => String(value ?? "").replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const toast = message => { const node=$("toast"); if(!node)return; node.textContent=message; node.classList.add("show"); clearTimeout(toast.timer); toast.timer=setTimeout(()=>node.classList.remove("show"),2800); };
const show = (id,visible) => $(id)?.classList.toggle("hidden",!visible);
const refreshIcons = () => window.lucide?.createIcons?.();
let auth, db, user, displayName=sessionStorage.getItem("mv-name")||"", activeRoomId=null, roomMeta=null, roomRef=null, engine=null, membersCache={}, moderationCache={}, muted=false, ownerMuted=false, handRaised=false, roomsCache=[],roomMemberListeners={};
const roomPath=id=>"roomData/"+id;
const memberPath=(id,uid=user.uid)=>roomPath(id)+"/members/"+uid;
const validRoomId=id=>typeof id==="string"&&/^[A-Za-z0-9_-]{12,64}$/.test(id);
function setStatus(message,ok=false){const el=$("apiState");if(el){el.textContent=message;el.classList.toggle("ok",ok);}}
function paintProfile(){ $("displayLabel").textContent=displayName||"ضيف"; $("avatar").textContent=[...(displayName||"م")][0]; }
function askName(){ if(displayName)return Promise.resolve(true); show("nameDialog",true); return new Promise(resolve=>{ $("nameForm").onsubmit=e=>{e.preventDefault();const value=new FormData(e.currentTarget).get("displayName").trim().slice(0,24);if(!value)return;displayName=value;sessionStorage.setItem("mv-name",value);paintProfile();show("nameDialog",false);resolve(true);}; });}
function categoryName(type){return type==="music"?"موسيقى":type==="games"?"ألعاب":"سوالف";}
function categoryIcon(type){return '<i data-lucide="'+(type==="music"?"music-2":type==="games"?"gamepad-2":"messages-square")+'"></i>';}
function applyFilters(){const query=($("roomSearch").value||"").trim().toLowerCase();const type=document.querySelector(".filter.active")?.dataset.type||"all";document.querySelectorAll(".room-card").forEach(card=>{const matchType=type==="all"||card.dataset.type===type;const matchText=card.textContent.toLowerCase().includes(query);card.style.display=matchType&&matchText?"":"none";});}
function stopRoomMemberListeners(keepIds=[]){
 const keep=new Set(keepIds);
 for(const [id,listener] of Object.entries(roomMemberListeners)){
  if(!keep.has(id)){db.ref(roomPath(id)+"/members").off("value",listener);delete roomMemberListeners[id];}
 }
}
function watchRoomMemberCounts(){
 const ids=roomsCache.filter(r=>r.isPublic!==false&&!r.closedAt).map(r=>r.id);
 stopRoomMemberListeners(ids);
 ids.forEach(id=>{
  if(roomMemberListeners[id])return;
  const listener=snapshot=>{
   const room=roomsCache.find(item=>item.id===id);if(!room)return;
   room.memberCount=Object.keys(snapshot.val()||{}).length;
   const count=$("rooms").querySelector('[data-member-count="'+id+'"]');
   if(count)count.textContent=room.memberCount+" / 6 مشاركين";
  };
  roomMemberListeners[id]=listener;
  db.ref(roomPath(id)+"/members").on("value",listener,()=>{const count=$("rooms").querySelector('[data-member-count="'+id+'"]');if(count)count.textContent="العدد غير متاح";});
 });
}
function drawRooms(){
 const list=roomsCache.filter(r=>r.isPublic!==false&&!r.closedAt);
 $("roomCount").textContent=String(list.length);
 $("rooms").innerHTML=list.length?list.map(r=>'<article class="room-card" data-type="'+esc(r.type)+'"><div class="room-card-top"><span class="room-icon">'+categoryIcon(r.type)+'</span><span class="room-public"><i class="live-dot"></i> عامة · مباشرة</span></div><h3>'+esc(r.name)+'</h3><p>'+esc(r.topic||"مساحة جديدة")+'</p><div class="room-meta"><span data-member-count="'+esc(r.id)+'">'+(Number(r.memberCount)||0)+' / 6 مشاركين</span><span>'+categoryName(r.type)+'</span></div><button class="join" data-room="'+esc(r.id)+'">دخول الغرفة ←</button></article>').join(""):'<div class="empty"><b>لا توجد غرف عامة نشطة حالياً</b><br>أنشئ غرفة عامة وابدأ أول جلسة صوتية.</div>';
 document.querySelectorAll("[data-room]").forEach(button=>button.addEventListener("click",()=>joinRoom(button.dataset.room)));
 refreshIcons();applyFilters();watchRoomMemberCounts();
}
async function sweepStaleRooms(){
 try{
  const snap=await db.ref("publicRooms").once("value"), all=snap.val()||{}, now=Date.now();
  for(const [id,meta] of Object.entries(all)){
   if(!meta||!meta.ownerId||now-(meta.createdAt||now)<120000)continue;
   const owner=await db.ref(memberPath(id,meta.ownerId)).once("value");
   if(!owner.exists())await db.ref().update({["publicRooms/"+id]:null,[roomPath(id)]:null});
  }
 }catch(e){/* cleanup is best-effort; database rules remain authoritative */}
}
async function boot(){
 if(!window.MUNYAR_FIREBASE_CONFIG||!window.MUNYAR_FIREBASE_CONFIG.apiKey){setStatus("إعداد Firebase ناقص");$("rooms").innerHTML='<div class="empty">إعداد Firebase غير مكتمل. راجع دليل الإعداد.</div>';return;}
 try{
  firebase.initializeApp(window.MUNYAR_FIREBASE_CONFIG);auth=firebase.auth();db=firebase.database();
  await auth.setPersistence(firebase.auth.Auth.Persistence.SESSION);
  const credential=await auth.signInAnonymously();user=credential.user;
  setStatus("متصل بالخدمة",true);paintProfile();
  db.ref("publicRooms").orderByChild("createdAt").limitToLast(60).on("value",snapshot=>{
   const value=snapshot.val()||{};roomsCache=Object.entries(value).map(([id,r])=>({id,...r})).sort((a,b)=>(b.createdAt||0)-(a.createdAt||0));drawRooms();
  },error=>{setStatus("تعذّر تحميل الغرف");toast(error.message);});
  wireUI();await sweepStaleRooms();setInterval(sweepStaleRooms,60000);
  const requested=new URLSearchParams(location.search).get("room");if(requested)await joinRoom(requested);
  if("serviceWorker" in navigator)navigator.serviceWorker.register("./sw.js").catch(()=>{});
 }catch(error){setStatus("تعذّر الاتصال");$("rooms").innerHTML='<div class="empty">تعذّر الاتصال بالخدمة. تحقق من Firebase Authentication وRealtime Database.</div>';console.error(error);toast("Firebase: "+error.message);}
}
function wireUI(){
 document.querySelectorAll(".filter").forEach(button=>button.addEventListener("click",()=>{document.querySelectorAll(".filter").forEach(item=>item.classList.toggle("active",item===button));applyFilters();}));
 $("roomSearch").addEventListener("input",applyFilters);
 $("createOpen").onclick=$("navCreate").onclick=async()=>{if(await askName())show("createDialog",true);};
 $("profileButton").onclick=async()=>{if(!(await askName()))return;const next=prompt("اختر اسم العرض الجديد",displayName);if(next&&next.trim()){
  const previous=displayName;displayName=next.trim().replace(/[<>]/g,"").slice(0,24);
  try{if(activeRoomId)await roomRef.child("members/"+user.uid+"/name").set(displayName);sessionStorage.setItem("mv-name",displayName);paintProfile();toast("تم تحديث اسم العرض.");}
  catch(error){displayName=previous;paintProfile();toast("تعذّر تحديث الاسم داخل الغرفة.");}
 }};
 document.querySelectorAll("[data-close]").forEach(button=>button.onclick=()=>show("createDialog",false));
 $("privateCheck").onchange=()=>{if($("privateCheck").checked){$("privateCheck").checked=false;toast("الغرف الخاصة قيد التجهيز الأمني، المتاح حالياً الغرف العامة فقط.");}};
 $("createForm").onsubmit=async event=>{
  event.preventDefault();if(!(await askName()))return;
  const form=new FormData(event.currentTarget),name=String(form.get("name")||"").trim().slice(0,48),topic=String(form.get("topic")||"").trim().slice(0,90),type=String(form.get("type")||"chat");
  if(!name)return toast("اكتب اسم الغرفة أولاً.");
  if(form.get("isPrivate"))return toast("الغرف الخاصة غير مفعلة في هذه النسخة.");
  const ref=db.ref("publicRooms").push(),id=ref.key,stamp=firebase.database.ServerValue.TIMESTAMP;
  const meta={name,topic,type,isPublic:true,memberCount:1,ownerId:user.uid,createdAt:stamp};
  const data={ownerId:user.uid,createdAt:stamp,members:{[user.uid]:{name:displayName,role:"owner",joinedAt:stamp,handRaised:false}}};
  try{await db.ref().update({["publicRooms/"+id]:meta,[roomPath(id)]:data});show("createDialog",false);await enterRoom(id,meta,true);}
  catch(error){toast("تعذّر إنشاء الغرفة: "+error.message);console.error(error);}
 };
 $("micToggle").onclick=toggleMicrophone;
 $("audioUnlock").onclick=async()=>{
  const audios=[...document.querySelectorAll("audio[id^='audio-']")];
  let played=0;
  for(const audio of audios){try{await audio.play();played++;}catch(error){console.warn("audio playback blocked",error);}}
  toast(played?"تم تفعيل تشغيل الصوت.":"لا يوجد صوت وارد بعد؛ انتظر دخول متحدث وجرّب مجدداً.");
 };
 $("handToggle").onclick=toggleHand;
 $("leaveRoom").onclick=()=>leaveRoom();
 $("backLobby").onclick=()=>leaveRoom();
 $("copyInvite").onclick=async()=>{const url=new URL(location.href);url.searchParams.set("room",activeRoomId);try{await navigator.clipboard.writeText(url.toString());toast("تم نسخ رابط الدعوة.");}catch{prompt("انسخ رابط الدعوة:",url.toString());}};
 $("chatForm").onsubmit=sendMessage;
  $("emojiToggle").onclick=()=>show("emojiPicker", $("emojiPicker").classList.contains("hidden"));
  $("emojiPicker").querySelectorAll("button").forEach(button=>button.onclick=()=>{const input=$("chatInput"),emoji=button.textContent,start=input.selectionStart??input.value.length,end=input.selectionEnd??input.value.length;input.value=input.value.slice(0,start)+emoji+input.value.slice(end);input.focus();input.setSelectionRange(start+emoji.length,start+emoji.length);show("emojiPicker",false);});
 $("reportRoom").onclick=submitReport;
 $("viewReports").onclick=viewReports;
 $("discoverNav").onclick=()=>$("roomSearch").focus();
 $("navProfile").onclick=()=>$("profileButton").click();
}
async function joinRoom(id){
 if(!validRoomId(id))return toast("رابط الغرفة غير صالح.");
 if(!(await askName()))return;
 if(activeRoomId)return toast("غادر الغرفة الحالية أولاً.");
 try{
  const [metaSnap,membersSnap,moderationSnap]=await Promise.all([
   db.ref("publicRooms/"+id).once("value"),
   db.ref(roomPath(id)+"/members").once("value"),
   db.ref(roomPath(id)+"/moderation/"+user.uid).once("value")
  ]);
  if(!metaSnap.exists())throw new Error("الغرفة غير موجودة أو انتهت.");
  const meta=metaSnap.val(),members=membersSnap.val()||{},moderation=moderationSnap.val()||{};\n   if(meta.isPublic===false)throw new Error("هذه الغرفة ليست عامة. استخدم رابط الدعوة المخصص لها.");
  if(moderation.blocked===true)throw new Error("قام مالك الغرفة بإخراجك ومنع إعادة دخولك.");
  if(!meta.ownerId)throw new Error("بيانات مالك الغرفة غير مكتملة. حدّث الصفحة أو أعد إنشاء الغرفة.");
  if(members[user.uid])return enterRoom(id,meta);
  if(Object.keys(members).length>=6)throw new Error("الغرفة ممتلئة حالياً (الحد 6 مشاركين).");
  await db.ref(memberPath(id)).set({name:displayName,role:"speaker",joinedAt:firebase.database.ServerValue.TIMESTAMP,handRaised:false});
  await enterRoom(id,meta);
 }catch(error){
  console.error("joinRoom failed",error);
  const reason=String(error?.message||"");
  if(reason.includes("PERMISSION_DENIED")||reason.includes("permission_denied"))toast("رفضت قواعد Firebase دخولك. انشر أحدث قواعد قاعدة البيانات الموجودة في مجلد firebase بالمستودع.");
  else toast(reason||"تعذّر دخول الغرفة. حاول تحديث الصفحة.");
 }
}
async function enterRoom(id,meta,isOwner){
 activeRoomId=id;roomMeta=meta;roomRef=db.ref(roomPath(id));membersCache={};muted=false;ownerMuted=false;handRaised=false;moderationCache={};
 $("lobby").classList.add("hidden");show("roomScreen",true);
 $("activeRoomName").textContent=meta.name;$("activeRoomTopic").textContent=meta.topic||"أهلاً بك في الغرفة";$("activeRoomType").textContent=categoryName(meta.type);
 $("connectionStatus").textContent="جارٍ تجهيز الاتصال الصوتي…";show("voiceNotice",false);
 $("micToggle").disabled=false;$("micToggle").classList.remove("active");$("micToggle").innerHTML="<i data-lucide=\"mic\"></i><b>تشغيل الميكروفون</b>";refreshIcons();
 $("handToggle").classList.remove("active");
 try{
  await roomRef.child("members/"+user.uid).onDisconnect().remove();
  engine=new MunyarP2P(db,user.uid,id,(peer,stream)=>attachAudio(peer,stream),message=>$("connectionStatus").textContent=message);
  roomRef.child("members").on("value",snapshot=>handleMembers(snapshot.val()||{}),error=>toast("تعذّر تحديث قائمة المشاركين: "+error.message));
  if(roomMeta.ownerId===user.uid)roomRef.child("moderation").on("value",snapshot=>{moderationCache=snapshot.val()||{};renderMembers(membersCache);},error=>toast("تعذّر تحميل أدوات الإدارة."));
  roomRef.child("moderation/"+user.uid).on("value",snapshot=>applyOwnerMute(snapshot.child("muted").val()===true));
  roomRef.child("messages").limitToLast(80).on("value",snapshot=>renderMessages(snapshot.val()||{}),error=>toast("تعذرت قراءة المحادثة: "+error.message));
  await engine.start();refreshIcons();return true;
 }catch(error){
  console.error("room startup failed",error);toast("تعذّر تجهيز الغرفة: "+(error.message||"خطأ اتصال"));await leaveRoom(false);return false;
 }
}
function attachAudio(peer,stream){
 let audio=$("audio-"+peer);
 if(!stream){if(audio){audio.pause();audio.srcObject=null;audio.remove();}return;}
 if(!audio){audio=document.createElement("audio");audio.id="audio-"+peer;audio.autoplay=true;audio.playsInline=true;audio.setAttribute("playsinline","");document.body.appendChild(audio);}
 audio.srcObject=stream;audio.play().catch(()=>{show("voiceNotice",true);$("voiceNotice").textContent="قد يحتاج تشغيل الصوت إلى لمسة على الشاشة بعد دخول الغرفة.";});
}
function handleMembers(members){
 membersCache=members;const list=Object.entries(members).sort(([ua,ma],[ub,mb])=>{const rank=(id,m)=>id===roomMeta?.ownerId?0:m.role==="moderator"?1:m.role==="speaker"?2:3;return rank(ua,ma)-rank(ub,mb)||(ma.joinedAt||0)-(mb.joinedAt||0);}),isOwner=roomMeta?.ownerId===user.uid;
 $("participantCount").textContent=list.length+" مشارك";
 $("participants").innerHTML=list.map(([uid,member])=>{
  const role=uid===roomMeta?.ownerId?"مالك الغرفة":member.role==="moderator"?"مشرف":"مشارك";
  const actions=isOwner&&uid!==user.uid?'<div class="mod-actions"><button data-mute="'+esc(uid)+'">'+(moderationCache[uid]?.muted?"إلغاء الكتم":"كتم")+'</button><button data-kick="'+esc(uid)+'">إخراج</button></div>':"";
  return '<div class="person '+(member.handRaised?"hand-raised":"")+'"><div class="person-avatar">'+esc([...(member.name||"?")][0])+'</div><b>'+esc(member.name||"ضيف")+(uid===user.uid?" (أنت)":"")+'</b><small>'+role+(member.handRaised?" · ✋ رافع يده":"")+'</small>'+actions+'</div>';
 }).join("");
 document.querySelectorAll("[data-mute]").forEach(button=>button.onclick=()=>moderateMember(button.dataset.mute,"mute"));
 document.querySelectorAll("[data-kick]").forEach(button=>button.onclick=()=>moderateMember(button.dataset.kick,"kick"));
 show("viewReports",isOwner);
 refreshIcons();
 const self=members[user.uid];
 if(!self){if(activeRoomId)leaveRoom(true);return;}

}
async function moderateMember(uid,action){
 if(roomMeta?.ownerId!==user.uid||uid===user.uid)return;
 try{
  const current=moderationCache[uid]||{};
  if(action==="kick"){
   if(!confirm("إخراج هذا المشارك ومنع عودته إلى الغرفة؟"))return;
   await roomRef.child("moderation/"+uid).set({muted:!!current.muted,blocked:true});
   await roomRef.child("members/"+uid).remove();
   toast("تم إخراج المشارك ومنع عودته.");
  }else{
   await roomRef.child("moderation/"+uid).set({muted:!current.muted,blocked:!!current.blocked});
  }
 }catch(error){toast("تعذّر تنفيذ الإجراء: "+error.message);}
}
function applyOwnerMute(isMuted){
 ownerMuted=isMuted===true;
 if(ownerMuted){engine?.setMuted(true);$("micToggle").disabled=true;$("micToggle").classList.add("active");$("micToggle").innerHTML="<i data-lucide=\"mic-off\"></i><b>كتم بواسطة الإدارة</b>";}
 else{$("micToggle").disabled=false;engine?.setMuted(muted);$("micToggle").classList.toggle("active",muted);$("micToggle").innerHTML=muted?"<i data-lucide=\"mic-off\"></i><b>إلغاء الكتم</b>":"<i data-lucide=\"mic\"></i><b>كتم الميكروفون</b>";}
 refreshIcons();
}
function renderMessages(messages){
 const ordered=Object.entries(messages).sort((a,b)=>(a[1].createdAt||0)-(b[1].createdAt||0)).slice(-80);
 $("chatMessages").innerHTML=ordered.map(([,m])=>'<div class="message"><b>'+esc(m.name||"ضيف")+'</b><p>'+esc(m.text||"")+'</p><time>'+new Date(m.createdAt||Date.now()).toLocaleTimeString("ar",{hour:"2-digit",minute:"2-digit"})+'</time></div>').join("");
 $("chatMessages").scrollTop=$("chatMessages").scrollHeight;
}
async function sendMessage(event){
 event.preventDefault();const text=$("chatInput").value.trim();if(!text||!activeRoomId)return;
 if(text.length>500)return toast("الرسالة أطول من الحد المسموح.");
 try{await roomRef.child("messages").push({uid:user.uid,name:displayName,text:text.slice(0,500),createdAt:firebase.database.ServerValue.TIMESTAMP});$("chatInput").value="";}
 catch(error){toast("تعذّر إرسال الرسالة: "+error.message);}
}
async function toggleMicrophone(){
 if(!engine)return;
 if(ownerMuted)return toast("الميكروفون مكتوم من مالك الغرفة.");
 try{
  if(!engine.stream){await engine.enableMicrophone();muted=false;}
  else{muted=!muted;engine.setMuted(muted);}
  $("micToggle").classList.toggle("active",muted);$("micToggle").innerHTML=muted?'<i data-lucide="mic-off"></i><b>إلغاء الكتم</b>':'<i data-lucide="mic"></i><b>كتم الميكروفون</b>';refreshIcons();
  $("connectionStatus").textContent=muted?"الميكروفون مكتوم":"الميكروفون يعمل — الاتصال مباشر";
 }catch(error){toast(error.message||"تعذّر الوصول إلى الميكروفون.");}
}
async function toggleHand(){
 if(!activeRoomId)return;handRaised=!handRaised;
 try{await roomRef.child("members/"+user.uid+"/handRaised").set(handRaised);$("handToggle").classList.toggle("active",handRaised);toast(handRaised?"رفعت يدك.":"أنزلت يدك.");}
 catch(error){handRaised=!handRaised;toast("تعذّر تحديث حالة اليد.");}
}
async function submitReport(){
 if(!activeRoomId)return;const reason=prompt("اكتب سبب البلاغ باختصار (حتى 300 حرف):");if(!reason?.trim())return;
 try{await roomRef.child("reports").push({reporterId:user.uid,reporterName:membersCache[user.uid]?.name||displayName,reason:reason.trim().slice(0,300),createdAt:firebase.database.ServerValue.TIMESTAMP});toast("تم إرسال البلاغ لمالك الغرفة.");}
 catch(error){toast("تعذّر إرسال البلاغ.");}
}
async function viewReports(){
 if(roomMeta?.ownerId!==user.uid)return;
 try{const snap=await roomRef.child("reports").limitToLast(30).once("value"),items=Object.values(snap.val()||{});alert(items.length?items.map((r,i)=>(i+1)+". "+r.reporterName+": "+r.reason).join("\n"):"لا توجد بلاغات.");}
 catch(error){toast("تعذّرت قراءة البلاغات.");}
}
async function leaveRoom(kicked=false){
 if(!activeRoomId)return;const id=activeRoomId,isOwner=roomMeta?.ownerId===user.uid,ref=roomRef;
 activeRoomId=null;roomRef=null;roomMeta=null;
 try{
  ref?.off();if(engine)await engine.stop();
  if(isOwner){await db.ref().update({["publicRooms/"+id]:null,[roomPath(id)]:null});}
  else{await db.ref(memberPath(id)).remove();}
 }catch(error){console.warn("leave cleanup",error);}
 engine=null;document.querySelectorAll("audio[id^='audio-']").forEach(audio=>{audio.pause();audio.srcObject=null;audio.remove();});
 show("roomScreen",false);$("lobby").classList.remove("hidden");history.replaceState(null,"",location.pathname);toast(kicked?"تم إخراجك من الغرفة.":"غادرت الغرفة.");
}
window.addEventListener("pagehide",()=>{if(engine)engine.stop();});
window.addEventListener("online",()=>{if(activeRoomId){toast("عاد اتصال الإنترنت. جارٍ استعادة الصوت…");engine?.recoverAll?.();}});
window.addEventListener("visibilitychange",()=>{if(!document.hidden&&activeRoomId)engine?.recoverAll?.();});
boot();
})();