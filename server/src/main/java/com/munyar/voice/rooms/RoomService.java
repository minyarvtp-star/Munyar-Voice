package com.munyar.voice.rooms;

import com.munyar.voice.config.JitsiTokenService;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.security.crypto.bcrypt.BCryptPasswordEncoder;
import org.springframework.stereotype.Service;

import java.security.SecureRandom;
import java.time.Instant;
import java.util.*;
import java.util.concurrent.ConcurrentHashMap;

@Service
public class RoomService {
    public record RoomView(String id, String name, String topic, String type, boolean isPrivate,
                           int participants, Instant createdAt) {}
    public record JoinResult(RoomView room, String displayName, String jitsiDomain,
                             String jitsiToken, String memberId, boolean moderator) {}
    private record Member(String id, String name, boolean moderator, Instant joinedAt) {}
    private static final SecureRandom RANDOM = new SecureRandom();
    public static final int MAX_PARTICIPANTS = 30;
    private static final BCryptPasswordEncoder PIN_ENCODER = new BCryptPasswordEncoder(12);
    private final Map<String, RoomState> rooms = new ConcurrentHashMap<>();
    private final JitsiTokenService tokens;
    private final String jitsiDomain;
    private final long ttlMinutes;

    private static final class RoomState {
        final String id, name, topic, type, pinHash, ownerId;
        final boolean isPrivate;
        final Instant createdAt = Instant.now();
        final Map<String, Member> members = new ConcurrentHashMap<>();
        volatile Instant lastActive = Instant.now();

        RoomState(String id, String name, String topic, String type, boolean isPrivate,
                  String pinHash, String ownerId) {
            this.id=id; this.name=name; this.topic=topic; this.type=type;
            this.isPrivate=isPrivate; this.pinHash=pinHash; this.ownerId=ownerId;
        }
    }

    public RoomService(JitsiTokenService tokens,
                       @Value("${app.jitsi.domain}") String jitsiDomain,
                       @Value("${app.room-ttl-minutes:180}") long ttlMinutes) {
        if (ttlMinutes < 1) throw new IllegalArgumentException("ROOM_TTL_MINUTES must be positive");
        this.tokens=tokens;
        this.jitsiDomain=jitsiDomain;
        this.ttlMinutes=ttlMinutes;
    }

    public List<RoomView> list() {
        return rooms.values().stream().map(room -> {
            synchronized (room) {
                return rooms.get(room.id) == room && !room.isPrivate && !room.members.isEmpty()
                        ? view(room) : null;
            }
        }).filter(Objects::nonNull)
          .sorted(Comparator.comparingInt(RoomView::participants).reversed()).toList();
    }

    public JoinResult create(String name, String topic, String type, boolean isPrivate,
                             String pin, String displayName) {
        String id=randomHex(16), ownerId=UUID.randomUUID().toString();
        String pinHash=isPrivate ? PIN_ENCODER.encode(Objects.requireNonNull(pin)) : null;
        RoomState state=new RoomState(id,name,topic,type,isPrivate,pinHash,ownerId);
        state.members.put(ownerId,new Member(ownerId,displayName,true,Instant.now()));
        rooms.put(id,state);
        return joinResult(state,ownerId,displayName,true);
    }

    public JoinResult join(String id, String pin, String displayName) {
        RoomState state=Optional.ofNullable(rooms.get(id))
                .orElseThrow(() -> new NoSuchElementException("الغرفة غير موجودة أو انتهت."));
        synchronized (state) {
            // Prevent a join racing with the last member leaving and deleting this room.
            if (rooms.get(id) != state)
                throw new NoSuchElementException("الغرفة غير موجودة أو انتهت.");
            if (state.isPrivate && (pin==null || !PIN_ENCODER.matches(pin,state.pinHash)))
                throw new SecurityException("رمز الغرفة غير صحيح.");
            if (state.members.size() >= MAX_PARTICIPANTS)
                throw new IllegalStateException("الغرفة مكتملة. الحد الأقصى 30 مشاركاً.");
            String memberId=UUID.randomUUID().toString();
            state.members.put(memberId,new Member(memberId,displayName,false,Instant.now()));
            state.lastActive=Instant.now();
            return joinResult(state,memberId,displayName,false);
        }
    }

    public JoinResult resume(String id, String memberId) {
        RoomState state=Optional.ofNullable(rooms.get(id))
                .orElseThrow(() -> new NoSuchElementException("انتهت الغرفة. ارجع إلى قائمة الغرف."));
        synchronized (state) {
            if (rooms.get(id) != state)
                throw new NoSuchElementException("انتهت الغرفة. ارجع إلى قائمة الغرف.");
            Member member=state.members.get(memberId);
            if (member==null)
                throw new SecurityException("انتهت صلاحية عضويتك. انضم إلى الغرفة من جديد.");
            return joinResult(state,member.id(),member.name(),member.moderator());
        }
    }

    public RoomView heartbeat(String id, String memberId) {
        RoomState state=Optional.ofNullable(rooms.get(id))
                .orElseThrow(() -> new NoSuchElementException("انتهت الغرفة."));
        synchronized (state) {
            if (rooms.get(id) != state)
                throw new NoSuchElementException("انتهت الغرفة.");
            if (memberId==null || !state.members.containsKey(memberId))
                throw new SecurityException("عضوية الغرفة غير صالحة.");
            state.lastActive=Instant.now();
            return view(state);
        }
    }

    public void leave(String id,String memberId) {
        RoomState state=rooms.get(id);
        if(state==null)return;
        synchronized (state) {
            if (rooms.get(id) != state) return;
            if(memberId==null || state.members.remove(memberId)==null)
                throw new SecurityException("عضوية الغرفة غير صالحة.");
            state.lastActive=Instant.now();
            if(state.members.isEmpty()) rooms.remove(id,state);
        }
    }

    private JoinResult joinResult(RoomState room,String memberId,String name,boolean moderator) {
        room.lastActive=Instant.now();
        return new JoinResult(view(room),name,jitsiDomain,
                tokens.issue(room.id,memberId,name,moderator),memberId,moderator);
    }

    private RoomView view(RoomState r) {
        return new RoomView(r.id,r.name,r.topic,r.type,r.isPrivate,r.members.size(),r.createdAt);
    }

    private static String randomHex(int bytes) {
        byte[] b=new byte[bytes];
        RANDOM.nextBytes(b);
        return HexFormat.of().formatHex(b);
    }

    @Scheduled(fixedDelay=60000)
    void expireIdleRooms() {
        Instant cutoff=Instant.now().minusSeconds(ttlMinutes*60);
        rooms.forEach((id,room) -> {
            synchronized (room) {
                if (rooms.get(id)==room && room.lastActive.isBefore(cutoff))
                    rooms.remove(id,room);
            }
        });
    }
}
