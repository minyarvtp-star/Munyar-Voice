/* MUNYAR VOICE — WebRTC mesh engine (small rooms only).
   Signalling transport: Firebase Realtime Database. Audio is peer-to-peer.
   This module deliberately limits room size to reduce mesh bandwidth. */
(() => {
  "use strict";
  const MAX_PEERS = 5;
  const ICE = [{ urls: "stun:stun.l.google.com:19302" }];
  class MunyarP2P {
    constructor(db, uid, roomId, onTrack, onState) {
      this.db=db; this.uid=uid; this.roomId=roomId;
      this.onTrack=onTrack||(()=>{}); this.onState=onState||(()=>{});
      this.peers=new Map(); this.stream=null; this.signalRef=db.ref("rooms/"+roomId+"/signals");
      this.memberRef=db.ref("rooms/"+roomId+"/members");
      this.signalListener=null; this.memberListener=null; this.seen=new Set();
    }
    async start() {
      this.signalListener=this.signalRef.child(this.uid).on("child_added", snap=>this.handleSignal(snap).catch(e=>this.onState("خطأ إشارة: "+e.message)));
      this.memberListener=this.memberRef.on("child_added", snap=>{
        const peerId=snap.key;
        if(peerId!==this.uid && this.uid.localeCompare(peerId)<0) this.ensurePeer(peerId,true).catch(e=>this.onState(e.message));
      });
      const existing=await this.memberRef.once("value");
      for(const child of Object.keys(existing.val()||{})) if(child!==this.uid && this.uid.localeCompare(child)<0) await this.ensurePeer(child,true);
      this.onState("تم تشغيل محرك الاتصال المباشر");
    }
    async enableMicrophone() {
      if(!navigator.mediaDevices?.getUserMedia) throw new Error("يتطلب الميكروفون اتصال HTTPS ومتصفحاً حديثاً");
      if(!this.stream) this.stream=await navigator.mediaDevices.getUserMedia({audio:{echoCancellation:true,noiseSuppression:true,autoGainControl:true},video:false});
      for(const pc of this.peers.values()) for(const track of this.stream.getAudioTracks()) if(!pc.getSenders().some(s=>s.track===track)) pc.addTrack(track,this.stream);
      return this.stream;
    }
    async ensurePeer(peerId, initiator) {
      if(this.peers.has(peerId)) return this.peers.get(peerId);
      if(this.peers.size>=MAX_PEERS) { this.onState("تم بلوغ الحد الآمن لاتصالات هذه الغرفة"); return null; }
      const pc=new RTCPeerConnection({iceServers:ICE});
      this.peers.set(peerId,pc);
      pc.ontrack=e=>this.onTrack(peerId,e.streams[0]||new MediaStream([e.track]));
      pc.onconnectionstatechange=()=>this.onState("اتصال "+peerId.slice(0,6)+": "+pc.connectionState);
      if(this.stream) this.stream.getTracks().forEach(t=>pc.addTrack(t,this.stream));
      pc.onicecandidate=e=>{if(e.candidate) this.send(peerId,{type:"candidate",candidate:e.candidate.toJSON()}).catch(()=>{});};
      if(initiator){
        const offer=await pc.createOffer(); await pc.setLocalDescription(offer);
        await this.send(peerId,{type:"offer",description:{type:pc.localDescription.type,sdp:pc.localDescription.sdp}});
      }
      return pc;
    }
    async send(to,payload) {
      await this.signalRef.child(to).push({...payload,from:this.uid,createdAt:firebase.database.ServerValue.TIMESTAMP});
    }
    async handleSignal(snap) {
      if(this.seen.has(snap.key)) return; this.seen.add(snap.key);
      const msg=snap.val(); if(!msg||msg.from===this.uid) return;
      const pc=await this.ensurePeer(msg.from,false); if(!pc) return;
      if(msg.type==="offer"){
        await pc.setRemoteDescription(new RTCSessionDescription(msg.description));
        const answer=await pc.createAnswer(); await pc.setLocalDescription(answer);
        await this.send(msg.from,{type:"answer",description:{type:pc.localDescription.type,sdp:pc.localDescription.sdp}});
      } else if(msg.type==="answer" && pc.signalingState==="have-local-offer") {
        await pc.setRemoteDescription(new RTCSessionDescription(msg.description));
      } else if(msg.type==="candidate" && msg.candidate) {
        try { await pc.addIceCandidate(new RTCIceCandidate(msg.candidate)); } catch(e) { /* stale candidate */ }
      }
      await snap.ref.remove();
    }
    setMuted(muted) { if(this.stream) this.stream.getAudioTracks().forEach(t=>t.enabled=!muted); }
    async stop() {
      if(this.signalListener) this.signalRef.child(this.uid).off("child_added",this.signalListener);
      if(this.memberListener) this.memberRef.off("child_added",this.memberListener);
      for(const pc of this.peers.values()) pc.close(); this.peers.clear();
      if(this.stream) this.stream.getTracks().forEach(t=>t.stop()); this.stream=null;
      this.onState("تم إغلاق الاتصالات المحلية");
    }
  }
  window.MunyarP2P=MunyarP2P;
})();