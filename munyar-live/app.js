import { initializeApp } from "https://www.gstatic.com/firebasejs/11.6.0/firebase-app.js";
import { getAuth, signInAnonymously, onAuthStateChanged } from "https://www.gstatic.com/firebasejs/11.6.0/firebase-auth.js";
import { getDatabase, ref, onValue, push, set, serverTimestamp } from "https://www.gstatic.com/firebasejs/11.6.0/firebase-database.js";
import { firebaseConfig } from "./firebase-config.js";
import { joinVoiceRoom } from "./rtc.js";

const $ = (s, root=document) => root.querySelector(s);
const $$ = (s, root=document) => [...root.querySelectorAll(s)];
const samples = [
 {id:"r1",name:"قعدة رايقة ☕",category:"social",host:"استضافة ليان",count:28,icon:"☕"},
 {id:"r2",name:"ليالي الطرب 🎶",category:"music",host:"استضافة سامر",count:46,icon:"♫"},
 {id:"r3",name:"تحدي الأذكياء",category:"games",host:"استضافة عمر",count:19,icon:"♟"},
 {id:"r4",name:"مساحة فضفضة",category:"talk",host:"استضافة نور",count:12,icon:"✦"},
 {id:"r5",name:"أصدقاء Munyar",category:"social",host:"استضافة M",count:35,icon:"✧"},
 {id:"r6",name:"صوت وعود",category:"music",host:"استضافة كريم",count:17,icon:"♫"}
];
let rooms=[...samples],filter="all",db=null,user=null;
const categoryNames={social:"اجتماعية",music:"موسيقى",games:"ألعاب",talk:"نقاشات"};
function renderRooms(){
 const list=rooms.filter(r=>filter==="all"||r.category===filter);
 $("#roomGrid").innerHTML=list.map(r=>`<article class="room-card"><div class="room-card-top"><div class="room-art ${r.category}">${r.icon||"✦"}</div><span class="live-pill">● LIVE</span></div><h3>${escapeHtml(r.name)}</h3><div class="room-host">${escapeHtml(r.host||"مجتمع Munyar")} · ${categoryNames[r.category]||"عامة"}</div><div class="room-footer"><span class="listeners">◉ ${Number(r.count||0)} مستمع</span><button class="join-btn" data-join="${r.id}">دخول</button></div></article>`).join("")||'<p class="sub">لا توجد غرف في هذا التصنيف حالياً.</p>';
 $("#roomCount").textContent=rooms.length;
 $$("[data-join]").forEach(b=>b.addEventListener("click",()=>joinRoom(b.dataset.join)));
}
function escapeHtml(s){return String(s).replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));}
function notice(title,text){$("#noticeTitle").textContent=title;$("#noticeText").textContent=text;$("#noticeDialog").showModal();}
function openCreate(){$("#roomDialog").showModal();}
async function joinRoom(id){
 const r=rooms.find(x=>x.id===id);if(!r)return;
 if(!db||!user){notice("الاتصال غير جاهز","يلزم تسجيل الدخول المجهول والاتصال بقاعدة Firebase أولاً.");return;}
 try{await joinVoiceRoom({db,user,room:r});}
 catch(err){notice("تعذر دخول الغرفة",err.message||"تحقق من الميكروفون والاتصال وقواعد قاعدة البيانات.");}
}
$("#createRoom").addEventListener("click",openCreate);$("#navCreate").addEventListener("click",openCreate);
$("#roomForm").addEventListener("submit",async e=>{e.preventDefault();const name=$("#roomName").value.trim();if(!name)return;const room={name,category:$("#roomCategory").value,privacy:$("#roomPrivacy").value,host:user?.uid?"عضو Munyar":"ضيف تجريبي",count:1,icon:({social:"☕",music:"♫",games:"♟",talk:"✦"})[$("#roomCategory").value],createdAt:Date.now()};try{if(room.privacy!=="public")throw new Error("الغرف الخاصة برمز دخول غير متاحة بعد. اختر غرفة عامة حالياً.");if(db&&user){const node=push(ref(db,"rooms"));await set(node,{...room,ownerId:user.uid,createdAt:serverTimestamp(),status:"active"});room.id=node.key;}else throw new Error("تعذر الاتصال بقاعدة البيانات. تحقق من اتصال Firebase.");rooms.unshift(room);renderRooms();$("#roomDialog").close();$("#roomForm").reset();notice("تم تجهيز الغرفة","أضيفت الغرفة إلى القائمة. الربط السحابي يتطلب إعداد Firebase الخاص بالمشروع.");}catch(err){notice("تعذر إنشاء الغرفة",err.message||"تحقق من إعدادات Firebase وقواعد قاعدة البيانات.");}});
$("#filters").addEventListener("click",e=>{const b=e.target.closest("[data-filter]");if(!b)return;filter=b.dataset.filter;$$(".filter").forEach(x=>x.classList.toggle("active",x===b));renderRooms();});
$("#noticeClose").addEventListener("click",()=>$("#noticeDialog").close());$("#noticeOk").addEventListener("click",()=>$("#noticeDialog").close());
$("#newPost").addEventListener("click",()=>notice("المنشورات","واجهة المجتمع جاهزة للتصميم؛ سنربط إنشاء المنشورات والتعليقات والتخزين الآمن في مرحلة النظام الاجتماعي."));
$("#allRooms").addEventListener("click",()=>{filter="all";$$(".filter").forEach(x=>x.classList.toggle("active",x.dataset.filter==="all"));renderRooms();});
$("#notifications").addEventListener("click",()=>notice("الإشعارات","سيتم تفعيل الإشعارات بعد إعداد Firebase Cloud Messaging."));
$("#profileBtn").addEventListener("click",()=>notice("حسابك","ملفات المستخدمين وتسجيل الحسابات قيد البناء."));
$$("[data-tab]").forEach(b=>b.addEventListener("click",()=>{ $$("[data-tab]").forEach(x=>x.classList.toggle("selected",x===b));if(b.dataset.tab!=="home")notice(b.textContent.trim(),"هذا القسم ضمن مراحل بناء Munyar Live التالية.");}));
$$("[data-like]").forEach(b=>b.addEventListener("click",()=>{b.classList.toggle("liked");const n=$("span",b);n.textContent=Number(n.textContent)+(b.classList.contains("liked")?1:-1);}));
renderRooms();
const configured=firebaseConfig.apiKey&&firebaseConfig.apiKey!=="YOUR_API_KEY"&&firebaseConfig.projectId;
if(configured){
 try{const app=initializeApp(firebaseConfig);const auth=getAuth(app);db=getDatabase(app);onAuthStateChanged(auth,async u=>{if(u){user=u;$("#connection").innerHTML="<i></i> متصل";}else{try{await signInAnonymously(auth);}catch(e){$("#connection").textContent="تعذر الاتصال";console.error(e);}}});onValue(ref(db,"rooms"),snap=>{const remote=snap.val()||{};const list=Object.entries(remote).filter(([,v])=>v.status==="active").map(([id,v])=>({id,...v}));rooms=[...list,...samples];renderRooms();},err=>{console.error("Firebase rooms:",err);$("#connection").textContent="مشكلة اتصال";});}
 catch(e){console.error(e);$("#connection").textContent="إعداد غير مكتمل";}
}else{$("#connection").title="أضف إعدادات Firebase إلى firebase-config.js لتفعيل الاتصال السحابي.";}
if("serviceWorker" in navigator && location.protocol.startsWith("http"))navigator.serviceWorker.register("./sw.js").catch(console.warn);