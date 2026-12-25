import {
  ref, get, set, push, onValue, onChildAdded, onDisconnect, remove,
  serverTimestamp
} from "https://www.gstatic.com/firebasejs/11.6.0/firebase-database.js";

const ICE = { iceServers: [{ urls: ["stun:stun.l.google.com:19302", "stun:stun1.l.google.com:19302"] }] };
const esc = s => String(s).replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
export async function joinVoiceRoom({db,user,room,onExit}) {
  if (!db || !user || !room?.id || room.id.startsWith("local-") || /^r\d+$/.test(room.id)) {
    throw new Error("هذه غرفة تجريبية محلية. أنشئ غرفة عامة جديدة لتجربة الصوت بين الأجهزة.");
  }
  const base = `rooms/${room.id}`, members = ref(db, `${base}/members`);
  const mine = ref(db, `${base}/members/${user.uid}`);
  const inbox = ref(db, `roomSignals/${room.id}/${user.uid}`);
  const peers = new Map();
  let stream, closed = false, memberListener, inboxListener, membersListener;
  const root = document.createElement("div");
  root.className = "voice-overlay";
  root.innerHTML = `<section class="voice-panel" role="dialog" aria-modal="true" aria-label="الغرفة الصوتية">
    <header><div><small>MUNYAR LIVE · LIVE ROOM</small><h2>${esc(room.name)}</h2></div><button class="voice-close" aria-label="إغلاق">×</button></header>
    <p class="voice-status" id="voiceStatus">جارٍ الاتصال بالغرفة…</p>
    <div class="voice-members" id="voiceMembers"></div>
    <div class="voice-controls"><button id="voiceMute">🎙️ كتم الصوت</button><button id="voiceLeave" class="leave">مغادرة الغرفة</button></div>
    <p class="voice-footnote">اتصال تجريبي مباشر بين الأجهزة. قد تتطلب بعض الشبكات خادم TURN لتحسين نجاح الاتصال.</p>
  </section>`;
  document.body.append(root);
  const status = root.querySelector("#voiceStatus"), memberBox = root.querySelector("#voiceMembers");
  const say = t => { if (!closed) status.textContent = t; };
  const send = (to, data) => push(ref(db, `roomSignals/${room.id}/${to}`), {from:user.uid,...data,at:serverTimestamp()});
  function paintMembers(data) {
    if (!data) return;
    memberBox.innerHTML = Object.entries(data).map(([uid,m]) =>
      `<div class="voice-member"><span class="voice-avatar">${uid===user.uid?"أنت":"●"}</span><span>${uid===user.uid?"أنت":esc(m.name||"عضو")}</span><small>${uid===room.ownerId?"المضيف":"مشارك"}</small></div>`
    ).join("");
  }
  async function makePeer(peerId, offer=false) {
    if (closed || peers.has(peerId)) return peers.get(peerId);
    const pc = new RTCPeerConnection(ICE), state = {pc, pending:[]};
    peers.set(peerId,state);
    stream.getTracks().forEach(track=>pc.addTrack(track,stream));
    pc.onicecandidate = e => { if(e.candidate) send(peerId,{type:"candidate",candidate:e.candidate.toJSON()}).catch(()=>{}); };
    pc.ontrack = e => {
      let audio = root.querySelector(`audio[data-peer="${peerId}"]`);
      if(!audio){audio=document.createElement("audio");audio.autoplay=true;audio.playsInline=true;audio.dataset.peer=peerId;root.append(audio);}
      audio.srcObject=e.streams[0];
      audio.play().catch(()=>say("اضغط على الشاشة للسماح بتشغيل الصوت."));
    };
    pc.onconnectionstatechange = () => {
      if(pc.connectionState==="failed") say("تعذر الاتصال بأحد المشاركين؛ قد تحتاج الشبكة إلى TURN.");
      else if(pc.connectionState==="connected") say("الصوت متصل · استمتعوا بالجلسة");
    };
    if(offer){
      const desc=await pc.createOffer(); await pc.setLocalDescription(desc);
      await send(peerId,{type:"offer",sdp:{type:desc.type,sdp:desc.sdp}});
    }
    return state;
  }
  async function handleSignal(msg) {
    if(!msg?.from || msg.from===user.uid || closed) return;
    if(msg.type==="offer"){
      const state=await makePeer(msg.from,false);
      await state.pc.setRemoteDescription(new RTCSessionDescription(msg.sdp));
      for(const c of state.pending) await state.pc.addIceCandidate(c);
      state.pending=[];
      const answer=await state.pc.createAnswer(); await state.pc.setLocalDescription(answer);
      await send(msg.from,{type:"answer",sdp:{type:answer.type,sdp:answer.sdp}});
    } else if(msg.type==="answer"){
      const state=peers.get(msg.from); if(state && !state.pc.remoteDescription){
        await state.pc.setRemoteDescription(new RTCSessionDescription(msg.sdp));
        for(const c of state.pending) await state.pc.addIceCandidate(c);
        state.pending=[];
      }
    } else if(msg.type==="candidate"){
      const state=peers.get(msg.from);
      if(state){const c=new RTCIceCandidate(msg.candidate);if(state.pc.remoteDescription) await state.pc.addIceCandidate(c);else state.pending.push(c);}
    }
  }
  async function leave() {
    if(closed) return; closed=true;
    try{if(inboxListener) inboxListener();if(membersListener) membersListener();}catch{}
    peers.forEach(({pc})=>pc.close()); peers.clear();
    root.querySelectorAll("audio").forEach(a=>{a.pause();a.srcObject=null;});
    stream?.getTracks().forEach(t=>t.stop());
    try{await remove(mine);}catch{}
    root.remove(); onExit?.();
  }
  root.querySelector(".voice-close").addEventListener("click",leave);
  root.querySelector("#voiceLeave").addEventListener("click",leave);
  root.querySelector("#voiceMute").addEventListener("click",e=>{
    const track=stream?.getAudioTracks()[0];if(!track)return;
    track.enabled=!track.enabled;e.currentTarget.textContent=track.enabled?"🎙️ كتم الصوت":"🔇 تشغيل الصوت";
  });
  try {
    stream=await navigator.mediaDevices.getUserMedia({audio:{echoCancellation:true,noiseSuppression:true,autoGainControl:true},video:false});
    const currentMembers = (await get(members)).val() || {};
    if (Object.keys(currentMembers).length >= 4) throw new Error("الغرفة ممتلئة حالياً (الحد التجريبي 4 مشاركين).");
    await set(mine,{name:user.displayName||"عضو Munyar",joinedAt:serverTimestamp(),online:true});
    await onDisconnect(mine).remove();
    inboxListener=onChildAdded(inbox,snap=>handleSignal(snap.val()).catch(err=>console.warn("signal",err)).finally(()=>remove(snap.ref).catch(()=>{})));
    membersListener=onValue(members,snap=>{
      const data=snap.val()||{};paintMembers(data);
      const ids=Object.keys(data).filter(id=>id!==user.uid);
      if(ids.length>=4){say("الغرفة ممتلئة (4 مشاركين).");leave();return;}
      else say("أنت داخل الغرفة · الميكروفون جاهز");
      ids.slice(0,3).forEach(id=>{if(user.uid>id && !peers.has(id))makePeer(id,true).catch(e=>console.warn(e));});
    });
  } catch(err) {
    await leave();
    throw new Error(err?.name==="NotAllowedError"?"اسمح باستخدام الميكروفون من إعدادات المتصفح ثم حاول مجدداً.":(err?.message||"تعذر تشغيل الغرفة الصوتية."));
  }
  return leave;
}
