const $=id=>document.getElementById(id);
let rooms=[],filter="all",active=null,membership=null,meetApi=null,isLeaving=false,displayName=sessionStorage.getItem("mv-name")||"";
const api=async(path,body,method)=>{const options={method:method||(body?"POST":"GET"),headers:{"content-type":"application/json"}};if(body)options.body=JSON.stringify(body);const response=await fetch(path,options);const data=await response.json().catch(()=>({}));if(!response.ok)throw new Error(data.message||data.error||"تعذّر الاتصال بالخادم");return data};
const esc=value=>String(value??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const toast=message=>{$("toast").textContent=message;$("toast").classList.add("show");setTimeout(()=>$("toast").classList.remove("show"),2600)};
const dialog=(id,show)=>$(id).classList.toggle("hidden",!show);
const paintName=()=>{$("displayLabel").textContent=displayName;$("avatar").textContent=[...displayName][0]||"م"};
function nameReady(){if(displayName){paintName();return Promise.resolve()}dialog("nameDialog",true);return new Promise(resolve=>$("nameForm").onsubmit=e=>{e.preventDefault();displayName=new FormData(e.currentTarget).get("displayName").trim();if(!displayName)return;sessionStorage.setItem("mv-name",displayName);dialog("nameDialog",false);paintName();resolve()})}
function refreshIcons(){window.lucide?.createIcons?.()}
async function loadRooms(){try{rooms=await api("/api/rooms");$("roomCount").textContent=rooms.length;$("apiState").textContent="خادم منيار متصل";$("apiState").classList.add("ok");renderRooms()}catch(error){$("apiState").textContent="الخادم غير متاح";$("rooms").innerHTML='<div class="empty">تعذّر تحميل الغرف. تأكد من تشغيل خادم Java.</div>'}}
function renderRooms(){const query=($("roomSearch").value||"").trim().toLowerCase();const visible=rooms.filter(r=>(filter==="all"||r.type===filter)&&(!query||(r.name+" "+r.topic).toLowerCase().includes(query)));$("rooms").innerHTML=visible.length?visible.map(r=>'<article class="room-card"><div class="room-card-top"><span class="room-icon">'+(r.type==="music"?"🎼":r.type==="games"?"🎮":"☕")+'</span><span class="api-state ok"><i class="live-dot"></i>مباشر</span></div><h3>'+esc(r.name)+'</h3><p>'+esc(r.topic||"مساحة جديدة")+'</p><div class="room-meta"><span>♙ '+r.participants+' مشارك</span><span>'+(r.isPrivate?"🔒 خاصة":"عامة")+'</span></div><button class="join" data-room="'+r.id+'">دخول الغرفة ←</button></article>').join(""):'<div class="empty">لا توجد غرف عامة نشطة الآن. كن أول من ينشئ غرفة.</div>';document.querySelectorAll("[data-room]").forEach(button=>button.onclick=()=>joinRoom(button.dataset.room))}
document.querySelectorAll(".filter").forEach(button=>button.onclick=()=>{filter=button.dataset.type;document.querySelectorAll(".filter").forEach(item=>item.classList.toggle("active",item===button));renderRooms()});
$("roomSearch").oninput=renderRooms;
$("createOpen").onclick=$("navCreate").onclick=async()=>{await nameReady();dialog("createDialog",true)};
document.querySelectorAll("[data-close]").forEach(button=>button.onclick=()=>button.closest(".overlay")?.classList.add("hidden"));
document.querySelectorAll(".overlay").forEach(layer=>layer.addEventListener("click",event=>{if(event.target===layer&&layer.id!=="nameDialog")layer.classList.add("hidden")}));
document.addEventListener("keydown",event=>{if(event.key==="Escape"){const opened=[...document.querySelectorAll(".overlay:not(.hidden)")].find(layer=>layer.id!=="nameDialog");opened?.classList.add("hidden")}});

$("privateCheck").onchange=()=>{const enabled=$("privateCheck").checked;$("pinWrap").classList.toggle("hidden",!enabled);$("pinWrap").querySelector("input").required=enabled};
async function loadJitsiApi(domain){if(window.JitsiMeetExternalAPI)return;const src="https://"+domain+"/external_api.js";await new Promise((resolve,reject)=>{const script=document.createElement("script");script.src=src;script.async=true;script.onload=resolve;script.onerror=()=>reject(new Error("تعذّر تحميل محرك الصوت من خادم Jitsi"));document.head.appendChild(script)})}
async function enterRoom(result){membership=result;active=result.room;sessionStorage.setItem("mv-room",active.id);sessionStorage.setItem("mv-member",result.memberId);$("lobby").classList.add("hidden");$("roomScreen").classList.remove("hidden");$("manageRoom").classList.toggle("hidden",!result.moderator);$("activeRoomName").textContent=active.name;$("activeRoomTopic").textContent=active.topic||"أهلاً بك في الغرفة";$("activeRoomType").textContent=active.type==="music"?"موسيقى":active.type==="games"?"ألعاب":"دردشة";$("voiceNotice").classList.remove("hidden");$("voiceNotice").textContent="جارٍ الاتصال بمحرك الصوت المستضاف ذاتياً…";try{await loadJitsiApi(result.jitsiDomain);const container=$("meetContainer");container.innerHTML="";meetApi=new window.JitsiMeetExternalAPI(result.jitsiDomain,{roomName:active.id,parentNode:container,width:"100%",height:"100%",jwt:result.jitsiToken,userInfo:{displayName:result.displayName},configOverwrite:{prejoinPageEnabled:false,disableDeepLinking:true,startWithAudioMuted:false,startWithVideoMuted:true,enableWelcomePage:false},interfaceConfigOverwrite:{MOBILE_APP_PROMO:false,SHOW_JITSI_WATERMARK:false,SHOW_BRAND_WATERMARK:false,DEFAULT_REMOTE_DISPLAY_NAME:"ضيف",TOOLBAR_BUTTONS:["microphone","chat","raisehand","tileview","hangup"]}});const currentMeet=meetApi;meetApi.addListener("videoConferenceJoined",()=>{$("voiceNotice").classList.add("hidden");$("connectionStatus").textContent="أنت متصل بالغرفة الصوتية.";});
meetApi.addListener("audioMuteStatusChanged",event=>{const muted=!!event.muted;$("micToggle").classList.toggle("active",!muted);$("micToggle").querySelector("b").textContent=muted?"تشغيل الميكروفون":"كتم الميكروفون";$("micToggle").querySelector("span").textContent=muted?"🔇":"🎙";});
meetApi.addListener("raiseHandStatusChanged",event=>{const raised=!!event.handRaised;$("handToggle").classList.toggle("active",raised);$("handToggle").querySelector("b").textContent=raised?"إلغاء رفع اليد":"رفع اليد";});
meetApi.addListener("connectionEstablished",()=>{$("connectionStatus").textContent="الاتصال الصوتي مستقر.";});
meetApi.addListener("connectionFailed",()=>{$("connectionStatus").textContent="انقطع الاتصال الصوتي. يحاول التطبيق إعادة الاتصال…";});
currentMeet.addListener("readyToClose",()=>{if(meetApi===currentMeet)leaveRoom(true)});
$("connectionStatus").textContent="يتم تجهيز الاتصال الصوتي…";}catch(error){$("voiceNotice").textContent=error.message;$("connectionStatus").textContent="تعذّر الاتصال بمحرك الصوت.";toast(error.message)}}
$("createForm").onsubmit=async event=>{event.preventDefault();await nameReady();const form=event.currentTarget,data=new FormData(form);const button=form.querySelector('[type="submit"]'),old=button.textContent;button.disabled=true;button.textContent="جارٍ إنشاء الغرفة…";try{const result=await api("/api/rooms",{name:String(data.get("name")).trim(),topic:String(data.get("topic")||"").trim(),type:String(data.get("type")||"chat"),isPrivate:data.get("isPrivate")==="on",pin:String(data.get("pin")||""),displayName});dialog("createDialog",false);form.reset();$("pinWrap").classList.add("hidden");await enterRoom(result);await loadRooms()}catch(error){toast(error.message)}finally{button.disabled=false;button.textContent=old}};
async function joinRoom(id){await nameReady();const room=rooms.find(item=>item.id===id);$("joinForm").dataset.room=id;$("joinRoomTitle").textContent=room?.name||"غرفة عبر رابط دعوة";$("joinPin").value="";$("joinPin").required=!!room?.isPrivate;dialog("joinDialog",true)}
$("joinForm").onsubmit=async event=>{event.preventDefault();const id=event.currentTarget.dataset.room;if(!id)return;const button=event.currentTarget.querySelector('[type="submit"]'),old=button.textContent;button.disabled=true;button.textContent="جارٍ الانضمام…";try{const result=await api("/api/rooms/"+encodeURIComponent(id)+"/join",{pin:$("joinPin").value.trim(),displayName});dialog("joinDialog",false);await enterRoom(result);await loadRooms()}catch(error){toast(error.message)}finally{button.disabled=false;button.textContent=old}};
async function leaveRoom(send=true){if(!active||isLeaving)return;isLeaving=true;const roomId=active.id,memberId=membership?.memberId;const oldMeet=meetApi;meetApi=null;try{oldMeet?.dispose()}catch{}if(send&&memberId){try{await api("/api/rooms/"+encodeURIComponent(roomId)+"/leave",{memberId})}catch(error){console.warn("leave request failed",error)}}membership=null;active=null;$("micToggle").classList.remove("active");$("micToggle").querySelector("b").textContent="الميكروفون";$("micToggle").querySelector("span").textContent="🎙";$("handToggle").classList.remove("active");$("handToggle").querySelector("b").textContent="رفع اليد";sessionStorage.removeItem("mv-room");sessionStorage.removeItem("mv-member");$("meetContainer").innerHTML="";$("roomScreen").classList.add("hidden");$("lobby").classList.remove("hidden");$("voiceNotice").classList.add("hidden");await loadRooms();isLeaving=false}
$("leaveRoom").onclick=()=>leaveRoom(true);$("backLobby").onclick=()=>leaveRoom(true);
$("copyInvite").onclick=async()=>{if(!active)return;const url=new URL(location.href);url.searchParams.set("room",active.id);try{await navigator.clipboard.writeText(url.toString());toast("تم نسخ رابط دعوة الغرفة")}catch{toast("تعذّر نسخ الرابط")}};
$("profileButton").onclick=$("navProfile").onclick=async()=>{await nameReady();const next=prompt("تغيير اسم العرض:",displayName);if(next&&next.trim()){displayName=next.trim().slice(0,24);sessionStorage.setItem("mv-name",displayName);paintName()}};
$("discoverNav").onclick=()=>{document.getElementById("lobby").scrollIntoView({behavior:"smooth"})};
$("homeNav").onclick=event=>{if(active){event.preventDefault();leaveRoom(true)}};
$("micToggle").onclick=()=>meetApi?.executeCommand("toggleAudio");
$("handToggle").onclick=()=>meetApi?.executeCommand("toggleRaiseHand");

async function openRoomManagement(){
 if(!active||!membership?.moderator){toast("إدارة الغرفة متاحة للمالك فقط.");return}
 dialog("manageDialog",true);
 await loadRoomMembers();
}
async function loadRoomMembers(){
 if(!active||!membership?.moderator)return;
 try{
  const members=await api("/api/rooms/"+encodeURIComponent(active.id)+"/members",{memberId:membership.memberId});
  $("manageMembers").innerHTML=members.map(member=>{
   const self=member.id===membership.memberId;
   return '<div class="member-row"><div class="member-info"><b>'+esc(member.displayName)+'</b><small>'+(member.moderator?"مالك الغرفة":"مشارك")+'</small></div>'+(self?'<span class="member-you">أنت</span>':'<div class="member-actions"><button class="member-action transfer" data-transfer="'+esc(member.id)+'">نقل الملكية</button><button class="member-action kick" data-kick="'+esc(member.id)+'">إخراج</button></div>')+'</div>';
  }).join("")||'<div class="empty">لا يوجد أعضاء.</div>';
  $("manageMembers").querySelectorAll("[data-kick]").forEach(button=>button.onclick=async()=>{
   const target=button.dataset.kick;
   if(!confirm("هل تريد إخراج هذا العضو من الغرفة؟"))return;
   try{await api("/api/rooms/"+encodeURIComponent(active.id)+"/members/"+encodeURIComponent(target),{ownerMemberId:membership.memberId},"DELETE");toast("تم إخراج العضو.");await loadRoomMembers();await loadRooms()}
   catch(error){toast(error.message)}
  });
  $("manageMembers").querySelectorAll("[data-transfer]").forEach(button=>button.onclick=async()=>{
   const target=button.dataset.transfer;
   if(!confirm("نقل ملكية الغرفة لهذا العضو؟ ستفقد صلاحيات المالك."))return;
   try{
    await api("/api/rooms/"+encodeURIComponent(active.id)+"/ownership",{ownerMemberId:membership.memberId,newOwnerMemberId:target});
    const resumed=await api("/api/rooms/"+encodeURIComponent(active.id)+"/resume",{memberId:membership.memberId});
    try{meetApi?.dispose()}catch{}meetApi=null;
    dialog("manageDialog",false);
    await enterRoom(resumed);
    toast("تم نقل الملكية بنجاح.");
   }catch(error){toast(error.message)}
  });
 }catch(error){toast(error.message);dialog("manageDialog",false)}
}
$("manageRoom").onclick=openRoomManagement;
\n$("reportRoom").onclick=()=>toast("نظام البلاغات قيد التجهيز؛ لا نعرض إرسالاً وهمياً للبلاغات حالياً.");
$("viewReports").classList.add("hidden");
window.addEventListener("beforeunload",()=>{try{meetApi?.dispose()}catch{}});
async function restoreRoomSession(){
 const roomId=sessionStorage.getItem("mv-room"),memberId=sessionStorage.getItem("mv-member");
 if(!roomId||!memberId)return false;
 try{
  const result=await api("/api/rooms/"+encodeURIComponent(roomId)+"/resume",{memberId});
  await enterRoom(result);
  toast("تمت استعادة جلستك الصوتية");
  return true;
 }catch(error){
  sessionStorage.removeItem("mv-room");
  sessionStorage.removeItem("mv-member");
  toast(error.message||"انتهت الجلسة السابقة");
  return false;
 }
}
window.addEventListener("online",()=>{toast("عاد اتصال الإنترنت");loadRooms()});
window.addEventListener("offline",()=>toast("الاتصال بالإنترنت منقطع. نحاول استعادته عند عودته."));
document.addEventListener("visibilitychange",()=>{if(!document.hidden)loadRooms()});
setInterval(()=>{if(!document.hidden&&!active)loadRooms()},20000);
setInterval(async()=>{
 if(document.hidden||!active||!membership?.memberId)return;
 try{
  await api("/api/rooms/"+encodeURIComponent(active.id)+"/heartbeat",{memberId:membership.memberId});
 }catch(error){
  console.warn("room heartbeat failed",error);
  $("connectionStatus").textContent="تعذّر تأكيد الجلسة مؤقتاً؛ تحقق من اتصال الإنترنت.";
 }
},45000);
(async()=>{
 paintName();
 await loadRooms();
 const invite=new URL(location.href).searchParams.get("room");
 const savedRoom=sessionStorage.getItem("mv-room");
 const savedMember=sessionStorage.getItem("mv-member");
 if(savedRoom&&savedMember&&(!invite||invite===savedRoom)){
  if(await restoreRoomSession())return;
 }else if(savedRoom&&savedMember&&invite&&invite!==savedRoom){
  try{await api("/api/rooms/"+encodeURIComponent(savedRoom)+"/leave",{memberId:savedMember})}catch{}
  sessionStorage.removeItem("mv-room");
  sessionStorage.removeItem("mv-member");
 }
 if(invite)await joinRoom(invite);
})();


// Installable PWA: cache only the application shell; API and live media stay network-only.
if ("serviceWorker" in navigator && location.protocol === "https:") {
 window.addEventListener("load", () => {
  navigator.serviceWorker.register("/sw.js", { scope: "/" })
   .catch(error => console.warn("PWA service worker registration failed", error));
 });
}
