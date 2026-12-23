/* MUNYAR VOICE WebRTC mesh engine — intended for small rooms (up to 6 people). */
(() => {
"use strict";
const MAX_REMOTE_PEERS=5;
const ICE_SERVERS=[{urls:"stun:stun.l.google.com:19302"}];
class MunyarP2P{
 constructor(db,uid,roomId,onTrack,onState){
  this.db=db;this.uid=uid;this.roomId=roomId;this.onTrack=onTrack||(()=>{});this.onState=onState||(()=>{});
  this.peers=new Map();this.stream=null;this.signalRef=db.ref("roomData/"+roomId+"/signals");this.memberRef=db.ref("roomData/"+roomId+"/members");
  this.signalCallback=null;this.memberAdded=null;this.memberRemoved=null;this.seen=new Set();
 }
 async start(){
  this.signalCallback=snapshot=>this.handleSignal(snapshot).catch(error=>this.onState("تعذّر استقبال إشارة اتصال: "+error.message));
  this.signalRef.child(this.uid).on("child_added",this.signalCallback);
  this.memberAdded=snapshot=>{const peerId=snapshot.key;if(peerId!==this.uid&&this.uid.localeCompare(peerId)<0)this.ensurePeer(peerId,true).catch(error=>this.onState(error.message));};
  this.memberRemoved=snapshot=>{const peerId=snapshot.key;if(peerId!==this.uid)this.closePeer(peerId);};
  this.memberRef.on("child_added",this.memberAdded);this.memberRef.on("child_removed",this.memberRemoved);
  const existing=await this.memberRef.once("value");
  for(const peerId of Object.keys(existing.val()||{}))if(peerId!==this.uid&&this.uid.localeCompare(peerId)<0)await this.ensurePeer(peerId,true);
  this.onState("جاهز — فعّل الميكروفون لبدء الحديث.");
 }
 async enableMicrophone(){
  if(!navigator.mediaDevices?.getUserMedia)throw new Error("الميكروفون يتطلب HTTPS ومتصفحاً حديثاً.");
  if(!this.stream)this.stream=await navigator.mediaDevices.getUserMedia({audio:{echoCancellation:true,noiseSuppression:true,autoGainControl:true},video:false});
  const track=this.stream.getAudioTracks()[0];if(!track)throw new Error("لم يتم العثور على مسار صوت.");
  for(const pc of this.peers.values()){const transceiver=pc.getTransceivers().find(item=>item.receiver.track.kind==="audio");if(transceiver)await transceiver.sender.replaceTrack(track);}
  return this.stream;
 }
 async ensurePeer(peerId,initiator){
  if(this.peers.has(peerId))return this.peers.get(peerId);
  if(this.peers.size>=MAX_REMOTE_PEERS){this.onState("الغرفة وصلت إلى الحد التجريبي للمشاركين.");return null;}
  const pc=new RTCPeerConnection({iceServers:ICE_SERVERS});
  const audioTransceiver=pc.addTransceiver("audio",{direction:"sendrecv"});
  this.peers.set(peerId,{pc,audioTransceiver,candidates:[],makingOffer:false});
  pc.ontrack=event=>this.onTrack(peerId,event.streams[0]||new MediaStream([event.track]));
  pc.onconnectionstatechange=()=>{this.onState("اتصال صوتي: "+pc.connectionState);if(["failed","closed"].includes(pc.connectionState))this.closePeer(peerId);};
  pc.onicecandidate=event=>{if(event.candidate)this.send(peerId,{type:"candidate",candidate:event.candidate.toJSON()}).catch(()=>{});};
  if(initiator){
   try{const offer=await pc.createOffer();await pc.setLocalDescription(offer);await this.send(peerId,{type:"offer",description:{type:pc.localDescription.type,sdp:pc.localDescription.sdp}});}
   catch(error){this.closePeer(peerId);throw error;}
  }
  if(this.stream){const track=this.stream.getAudioTracks()[0];if(track)await audioTransceiver.sender.replaceTrack(track);}
  return this.peers.get(peerId);
 }
 async send(targetUid,payload){
  await this.signalRef.child(targetUid).push({...payload,from:this.uid,createdAt:firebase.database.ServerValue.TIMESTAMP});
 }
 async handleSignal(snapshot){
  if(this.seen.has(snapshot.key))return;this.seen.add(snapshot.key);
  const message=snapshot.val();if(!message||message.from===this.uid)return;
  const state=await this.ensurePeer(message.from,false);if(!state)return;
  const {pc,candidates}=state;
  if(message.type==="offer"&&message.description){
   if(pc.signalingState!=="stable")await pc.setLocalDescription({type:"rollback"});
   await pc.setRemoteDescription(new RTCSessionDescription(message.description));
   for(const candidate of candidates.splice(0))await pc.addIceCandidate(new RTCIceCandidate(candidate)).catch(()=>{});
   const answer=await pc.createAnswer();await pc.setLocalDescription(answer);
   await this.send(message.from,{type:"answer",description:{type:pc.localDescription.type,sdp:pc.localDescription.sdp}});
  }else if(message.type==="answer"&&message.description){
   if(pc.signalingState==="have-local-offer"){await pc.setRemoteDescription(new RTCSessionDescription(message.description));for(const candidate of candidates.splice(0))await pc.addIceCandidate(new RTCIceCandidate(candidate)).catch(()=>{});}
  }else if(message.type==="candidate"&&message.candidate){
   if(pc.remoteDescription)await pc.addIceCandidate(new RTCIceCandidate(message.candidate)).catch(()=>{});
   else candidates.push(message.candidate);
  }
  await snapshot.ref.remove();
 }
 closePeer(peerId){
  const state=this.peers.get(peerId);if(!state)return;
  state.pc.ontrack=null;state.pc.onicecandidate=null;state.pc.onconnectionstatechange=null;
  state.pc.close();this.peers.delete(peerId);
  this.onTrack(peerId,null);
 }
 setMuted(value){if(this.stream)this.stream.getAudioTracks().forEach(track=>track.enabled=!value);}
 async stop(){
  this.signalRef.child(this.uid).off("child_added",this.signalCallback);
  this.memberRef.off("child_added",this.memberAdded);this.memberRef.off("child_removed",this.memberRemoved);
  for(const peerId of [...this.peers.keys()])this.closePeer(peerId);
  if(this.stream)this.stream.getTracks().forEach(track=>track.stop());this.stream=null;
  this.onState("تم إغلاق الاتصالات الصوتية.");
 }
}
window.MunyarP2P=MunyarP2P;
})();