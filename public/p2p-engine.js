/* MUNYAR VOICE — resilient small-room WebRTC mesh transport. */
(() => {
"use strict";
const MAX_REMOTE_PEERS=5;
const SIGNAL_TTL_MS=120000;
const ICE_SERVERS=[
 {urls:"stun:stun.l.google.com:19302"},
 {urls:"stun:stun.cloudflare.com:3478"}
];
class MunyarP2P{
 constructor(db,uid,roomId,onTrack,onState){
  this.db=db;this.uid=uid;this.roomId=roomId;this.onTrack=onTrack||(()=>{});this.onState=onState||(()=>{});
  this.peers=new Map();this.stream=null;this.signalRef=db.ref("roomData/"+roomId+"/signals");this.memberRef=db.ref("roomData/"+roomId+"/members");
  this.signalCallback=null;this.memberAdded=null;this.memberRemoved=null;this.seen=new Set();this.retryCounts=new Map();this.stopped=false;
 }
 async start(){
  this.stopped=false;
  this.signalCallback=snapshot=>this.handleSignal(snapshot).catch(error=>this.onState("تعذّر استقبال إشارة الاتصال: "+error.message));
  this.signalRef.child(this.uid).on("child_added",this.signalCallback);
  this.pruneStaleSignals().catch(()=>{});
  this.memberAdded=snapshot=>{
   const peerId=snapshot.key;
   if(peerId!==this.uid&&this.uid.localeCompare(peerId)<0)this.ensurePeer(peerId,true).catch(error=>this.onState("تعذّر بدء اتصال مشارك: "+error.message));
  };
  this.memberRemoved=snapshot=>{if(snapshot.key!==this.uid){this.retryCounts.delete(snapshot.key);this.closePeer(snapshot.key);}};
  this.memberRef.on("child_added",this.memberAdded);
  this.memberRef.on("child_removed",this.memberRemoved);
  const existing=await this.memberRef.once("value");
  for(const peerId of Object.keys(existing.val()||{})){
   if(this.stopped)break;
   if(peerId!==this.uid&&this.uid.localeCompare(peerId)<0)await this.ensurePeer(peerId,true);
  }
  this.onState("جاهز — فعّل الميكروفون لبدء الحديث.");
 }
 async enableMicrophone(){
  if(!navigator.mediaDevices?.getUserMedia)throw new Error("الميكروفون يتطلب HTTPS ومتصفحاً حديثاً.");
  if(!this.stream){
   try{this.stream=await navigator.mediaDevices.getUserMedia({audio:{echoCancellation:true,noiseSuppression:true,autoGainControl:true},video:false});}
   catch(error){
    if(error.name==="NotAllowedError"||error.name==="PermissionDeniedError")throw new Error("لم تسمح للمتصفح باستخدام الميكروفون. افتح إعدادات الموقع واسمح بالميكروفون.");
    if(error.name==="NotFoundError")throw new Error("لم يتم العثور على ميكروفون في هذا الجهاز.");
    throw new Error("تعذّر تشغيل الميكروفون: "+(error.message||error.name));
   }
  }
  const track=this.stream.getAudioTracks()[0];
  if(!track)throw new Error("لم يتم العثور على مسار صوت.");
  const jobs=[];
  for(const state of this.peers.values())jobs.push(state.audioTransceiver.sender.replaceTrack(track));
  await Promise.all(jobs);
  return this.stream;
 }
 async ensurePeer(peerId,initiator){
  if(this.stopped||!peerId||peerId===this.uid)return null;
  if(this.peers.has(peerId))return this.peers.get(peerId);
  if(this.peers.size>=MAX_REMOTE_PEERS){this.onState("وصلت الغرفة إلى الحد التجريبي: 6 مشاركين.");return null;}
  const pc=new RTCPeerConnection({iceServers:ICE_SERVERS,bundlePolicy:"max-bundle"});
  const audioTransceiver=pc.addTransceiver("audio",{direction:"sendrecv"});
  const state={pc,audioTransceiver,candidates:[],closed:false};
  this.peers.set(peerId,state);
  pc.ontrack=event=>this.onTrack(peerId,event.streams[0]||new MediaStream([event.track]));
  pc.onconnectionstatechange=()=>{
   if(this.stopped||state.closed)return;
   this.onState("حالة الصوت مع المشارك: "+pc.connectionState);
   if(pc.connectionState==="connected"){this.retryCounts.delete(peerId);return;}
   if(pc.connectionState==="failed"){
    const attempt=(this.retryCounts.get(peerId)||0)+1;this.retryCounts.set(peerId,attempt);
    this.closePeer(peerId);
    if(attempt<=3)setTimeout(()=>{
     if(!this.stopped&&this.uid.localeCompare(peerId)<0)this.ensurePeer(peerId,true).catch(error=>this.onState(error.message));
    },1500*attempt);
    else this.onState("تعذّر إنشاء اتصال مباشر بعد عدة محاولات. قد تتطلب هذه الشبكة خادم TURN.");
   }
  };
  pc.onicecandidate=event=>{
   if(event.candidate)this.send(peerId,{type:"candidate",candidate:event.candidate.toJSON()}).catch(error=>this.onState("تعذّر إرسال بيانات الاتصال."));
  };
  if(this.stream){
   const track=this.stream.getAudioTracks()[0];
   if(track)await audioTransceiver.sender.replaceTrack(track);
  }
  if(initiator){
   try{
    const offer=await pc.createOffer();
    await pc.setLocalDescription(offer);
    await this.send(peerId,{type:"offer",description:{type:pc.localDescription.type,sdp:pc.localDescription.sdp}});
   }catch(error){this.closePeer(peerId);throw error;}
  }
  return state;
 }
 async pruneStaleSignals(){
  const snapshot=await this.signalRef.child(this.uid).once("value");
  const entries=snapshot.val()||{},cutoff=Date.now()-SIGNAL_TTL_MS;
  const removals=[];
  for(const [id,item] of Object.entries(entries))if(!item?.createdAt||item.createdAt<cutoff)removals.push(snapshot.ref.child(id).remove());
  await Promise.all(removals);
 }
 async send(targetUid,payload){
  if(this.stopped)return;
  await this.signalRef.child(targetUid).push({...payload,from:this.uid,createdAt:firebase.database.ServerValue.TIMESTAMP});
 }
 async handleSignal(snapshot){
  if(this.stopped||this.seen.has(snapshot.key))return;
  this.seen.add(snapshot.key);
  if(this.seen.size>500)this.seen.clear();
  const message=snapshot.val();
  if(!message||message.from===this.uid)return;
  if(!message.createdAt||Date.now()-message.createdAt>SIGNAL_TTL_MS||message.createdAt>Date.now()+30000){await snapshot.ref.remove();return;}
  const sender=await this.memberRef.child(message.from).once("value");
  if(!sender.exists()){await snapshot.ref.remove();return;}
  const state=await this.ensurePeer(message.from,false);
  if(!state){await snapshot.ref.remove();return;}
  const {pc,candidates}=state;
  if(message.type==="offer"&&message.description?.type==="offer"&&typeof message.description.sdp==="string"){
   if(pc.signalingState!=="stable"&&this.uid.localeCompare(message.from)>0)await pc.setLocalDescription({type:"rollback"});
   if(pc.signalingState==="stable"){
    await pc.setRemoteDescription(new RTCSessionDescription(message.description));
    for(const candidate of candidates.splice(0))await pc.addIceCandidate(new RTCIceCandidate(candidate)).catch(()=>{});
    const answer=await pc.createAnswer();
    await pc.setLocalDescription(answer);
    await this.send(message.from,{type:"answer",description:{type:pc.localDescription.type,sdp:pc.localDescription.sdp}});
   }
  }else if(message.type==="answer"&&message.description?.type==="answer"&&typeof message.description.sdp==="string"){
   if(pc.signalingState==="have-local-offer"){
    await pc.setRemoteDescription(new RTCSessionDescription(message.description));
    for(const candidate of candidates.splice(0))await pc.addIceCandidate(new RTCIceCandidate(candidate)).catch(()=>{});
   }
  }else if(message.type==="candidate"&&message.candidate?.candidate){
   if(pc.remoteDescription)await pc.addIceCandidate(new RTCIceCandidate(message.candidate)).catch(()=>{});
   else if(candidates.length<100)candidates.push(message.candidate);
  }
  await snapshot.ref.remove();
 }
 closePeer(peerId){
  const state=this.peers.get(peerId);if(!state)return;
  state.closed=true;
  state.pc.ontrack=null;state.pc.onicecandidate=null;state.pc.onconnectionstatechange=null;
  state.pc.close();this.peers.delete(peerId);this.onTrack(peerId,null);
 }
 setMuted(value){if(this.stream)this.stream.getAudioTracks().forEach(track=>track.enabled=!value);}
 async stop(){
  this.stopped=true;
  if(this.signalCallback)this.signalRef.child(this.uid).off("child_added",this.signalCallback);
  if(this.memberAdded)this.memberRef.off("child_added",this.memberAdded);
  if(this.memberRemoved)this.memberRef.off("child_removed",this.memberRemoved);
  for(const peerId of [...this.peers.keys()])this.closePeer(peerId);
  if(this.stream)this.stream.getTracks().forEach(track=>track.stop());
  this.stream=null;this.onState("تم إغلاق الاتصالات الصوتية.");
 }
}
window.MunyarP2P=MunyarP2P;
})();