package com.munyar.voice.rooms;
import com.munyar.voice.config.JitsiTokenService;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Service;
import java.security.SecureRandom;
import java.time.Instant;
import java.util.*;
import java.util.concurrent.ConcurrentHashMap;
@Service
public class RoomService {
 public record RoomView(String id,String name,String topic,String type,boolean isPrivate,int participants,Instant createdAt) {}
 public record JoinResult(RoomView room,String displayName,String jitsiDomain,String jitsiToken,String memberId,boolean moderator) {}
 private static final SecureRandom RANDOM=new SecureRandom();
 private final Map<String,RoomState> rooms=new ConcurrentHashMap<>();
 private final JitsiTokenService tokens;
 private final String jitsiDomain;
 private final long ttlMinutes;
 private static final class RoomState {
  final String id,name,topic,type,pinHash,ownerId; final boolean isPrivate;
  final Instant createdAt=Instant.now(); volatile Instant lastActive=Instant.now(); volatile int participants=0;
  RoomState(String id,String name,String topic,String type,boolean isPrivate,String pinHash,String ownerId){
   this.id=id;this.name=name;this.topic=topic;this.type=type;this.isPrivate=isPrivate;this.pinHash=pinHash;this.ownerId=ownerId;
  }
 }
 public RoomService(JitsiTokenService tokens,@Value("${app.jitsi.domain}") String jitsiDomain,@Value("${app.room-ttl-minutes:180}") long ttlMinutes){
  this.tokens=tokens;this.jitsiDomain=jitsiDomain;this.ttlMinutes=ttlMinutes;
 }
 public List<RoomView> list(){return rooms.values().stream().filter(r->!r.isPrivate&&r.participants>0).sorted(Comparator.comparingInt((RoomState r)->r.participants).reversed()).map(this::view).toList();}
 public JoinResult create(String name,String topic,String type,boolean isPrivate,String pin,String displayName){
  String id=randomHex(16),ownerId=UUID.randomUUID().toString();
  String pinHash=isPrivate?Integer.toHexString(Objects.hash(pin,id)):null;
  RoomState state=new RoomState(id,name,topic,type,isPrivate,pinHash,ownerId);state.participants=1;rooms.put(id,state);
  return joinResult(state,ownerId,displayName,true);
 }
 public JoinResult join(String id,String pin,String displayName){
  RoomState state=Optional.ofNullable(rooms.get(id)).orElseThrow(()->new NoSuchElementException("الغرفة غير موجودة أو انتهت."));
  if(state.isPrivate&&!Objects.equals(state.pinHash,Integer.toHexString(Objects.hash(pin,id))))throw new SecurityException("رمز الغرفة غير صحيح.");
  state.participants++;state.lastActive=Instant.now();return joinResult(state,UUID.randomUUID().toString(),displayName,false);
 }
 public void leave(String id){RoomState state=rooms.get(id);if(state==null)return;state.participants=Math.max(0,state.participants-1);state.lastActive=Instant.now();if(state.participants==0)rooms.remove(id);}
 private JoinResult joinResult(RoomState room,String memberId,String name,boolean moderator){room.lastActive=Instant.now();return new JoinResult(view(room),name,jitsiDomain,tokens.issue(room.id,memberId,name,moderator),memberId,moderator);}
 private RoomView view(RoomState r){return new RoomView(r.id,r.name,r.topic,r.type,r.isPrivate,r.participants,r.createdAt);}
 private static String randomHex(int bytes){byte[] b=new byte[bytes];RANDOM.nextBytes(b);return HexFormat.of().formatHex(b);}
 @Scheduled(fixedDelay=60000) void expireIdleRooms(){Instant cutoff=Instant.now().minusSeconds(ttlMinutes*60);rooms.entrySet().removeIf(e->e.getValue().lastActive.isBefore(cutoff));}
}