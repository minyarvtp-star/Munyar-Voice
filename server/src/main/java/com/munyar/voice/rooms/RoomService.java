package com.munyar.voice.rooms;

import com.munyar.voice.config.JitsiTokenService;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.core.RowMapper;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.security.crypto.bcrypt.BCryptPasswordEncoder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.security.SecureRandom;
import java.sql.Timestamp;
import java.time.Instant;
import java.util.*;

@Service
public class RoomService {
    public record RoomView(String id, String name, String topic, String type, boolean isPrivate,
                           int participants, Instant createdAt) {}
    public record JoinResult(RoomView room, String displayName, String jitsiDomain,
                             String jitsiToken, String memberId, boolean moderator) {}
    public record MemberView(String id, String displayName, boolean moderator) {}
    private record RoomRow(String id, String name, String topic, String type, boolean isPrivate,
                           String pinHash, String ownerId, Instant createdAt) {}
    private static final SecureRandom RANDOM = new SecureRandom();
    private static final BCryptPasswordEncoder PIN_ENCODER = new BCryptPasswordEncoder(12);
    public static final int MAX_PARTICIPANTS = 30;
    private static final RowMapper<RoomRow> ROOM_MAPPER = (rs, n) -> new RoomRow(
            rs.getString("id"), rs.getString("name"), rs.getString("topic"),
            rs.getString("room_type"), rs.getBoolean("private_room"), rs.getString("pin_hash"),
            rs.getString("owner_member_id"), rs.getTimestamp("created_at").toInstant());

    private final JdbcTemplate jdbc;
    private final JitsiTokenService tokens;
    private final String jitsiDomain;
    private final long ttlMinutes;

    public RoomService(JdbcTemplate jdbc, JitsiTokenService tokens,
                       @Value("${app.jitsi.domain}") String jitsiDomain,
                       @Value("${app.room-ttl-minutes:180}") long ttlMinutes) {
        if (ttlMinutes < 1) throw new IllegalArgumentException("ROOM_TTL_MINUTES must be positive");
        this.jdbc = jdbc;
        this.tokens = tokens;
        this.jitsiDomain = jitsiDomain;
        this.ttlMinutes = ttlMinutes;
    }

    @Transactional(readOnly = true)
    public List<RoomView> list() {
        return jdbc.query("""
                SELECT r.id,r.name,r.topic,r.room_type,r.private_room,r.created_at,
                       COUNT(m.id) AS participant_count
                FROM voice_rooms r JOIN voice_room_members m ON m.room_id=r.id
                WHERE r.private_room=FALSE
                GROUP BY r.id,r.name,r.topic,r.room_type,r.private_room,r.created_at
                ORDER BY participant_count DESC,r.created_at ASC
                """, (rs, n) -> new RoomView(rs.getString("id"), rs.getString("name"),
                rs.getString("topic"), rs.getString("room_type"), false,
                rs.getInt("participant_count"), rs.getTimestamp("created_at").toInstant()));
    }

    @Transactional
    public JoinResult create(String name, String topic, String type, boolean isPrivate,
                             String pin, String displayName) {
        String id = randomHex(16), ownerId = UUID.randomUUID().toString();
        Instant now = Instant.now();
        String pinHash = isPrivate ? PIN_ENCODER.encode(Objects.requireNonNull(pin)) : null;
        jdbc.update("""
                INSERT INTO voice_rooms(id,name,topic,room_type,private_room,pin_hash,owner_member_id,created_at,last_active)
                VALUES (?,?,?,?,?,?,?,?,?)
                """, id, name, topic, type, isPrivate, pinHash, ownerId,
                Timestamp.from(now), Timestamp.from(now));
        jdbc.update("""
                INSERT INTO voice_room_members(id,room_id,display_name,moderator,joined_at)
                VALUES (?,?,?,?,?)
                """, ownerId, id, displayName, true, Timestamp.from(now));
        return joinResult(loadRoom(id), ownerId, displayName, true);
    }

    @Transactional
    public JoinResult join(String id, String pin, String displayName) {
        RoomRow room = lockRoom(id);
        if (room.isPrivate() && (pin == null || !PIN_ENCODER.matches(pin, room.pinHash())))
            throw new SecurityException("رمز الغرفة غير صحيح.");
        int count = countMembers(id);
        if (count >= MAX_PARTICIPANTS)
            throw new IllegalStateException("الغرفة مكتملة. الحد الأقصى 30 مشاركاً.");
        String memberId = UUID.randomUUID().toString();
        jdbc.update("INSERT INTO voice_room_members(id,room_id,display_name,moderator,joined_at) VALUES (?,?,?,?,?)",
                memberId, id, displayName, false, Timestamp.from(Instant.now()));
        touch(id);
        return joinResult(room, memberId, displayName, false);
    }

    @Transactional
    public JoinResult resume(String id, String memberId) {
        RoomRow room = lockRoom(id);
        var member = jdbc.query("""
                SELECT display_name,moderator FROM voice_room_members WHERE room_id=? AND id=?
                """, (rs, n) -> new Object[]{rs.getString("display_name"), rs.getBoolean("moderator")},
                id, memberId).stream().findFirst()
                .orElseThrow(() -> new SecurityException("انتهت صلاحية عضويتك. انضم إلى الغرفة من جديد."));
        touch(id);
        return joinResult(room, memberId, (String) member[0], (Boolean) member[1]);
    }

    @Transactional
    public RoomView heartbeat(String id, String memberId) {
        lockRoom(id);
        if (memberId == null || countMember(id, memberId) == 0)
            throw new SecurityException("عضوية الغرفة غير صالحة.");
        touch(id);
        return view(loadRoom(id));
    }

    @Transactional
    public void leave(String id, String memberId) {
        lockRoom(id);
        int removed = jdbc.update("DELETE FROM voice_room_members WHERE room_id=? AND id=?", id, memberId);
        if (removed == 0) throw new SecurityException("عضوية الغرفة غير صالحة.");
        if (countMembers(id) == 0) jdbc.update("DELETE FROM voice_rooms WHERE id=?", id);
        else touch(id);
    }

    @Transactional(readOnly = true)
    public List<MemberView> members(String id, String requesterMemberId) {
        RoomRow room = loadRoom(id);
        Boolean moderator = jdbc.query("SELECT moderator FROM voice_room_members WHERE room_id=? AND id=?",
                (rs, n) -> rs.getBoolean("moderator"), id, requesterMemberId)
                .stream().findFirst().orElseThrow(() -> new SecurityException("عضوية الغرفة غير صالحة."));
        if (!moderator) throw new SecurityException("قائمة الأعضاء متاحة لمالك الغرفة فقط.");
        return jdbc.query("""
                SELECT id,display_name,moderator FROM voice_room_members
                WHERE room_id=? ORDER BY moderator DESC,joined_at ASC
                """, (rs, n) -> new MemberView(rs.getString("id"),
                rs.getString("display_name"), rs.getBoolean("moderator")), room.id());
    }

    @Transactional
    public RoomView transferOwnership(String id, String ownerMemberId, String newOwnerMemberId) {
        lockRoom(id);
        requireOwner(id, ownerMemberId);
        if (countMember(id, newOwnerMemberId) == 0)
            throw new NoSuchElementException("العضو الجديد غير موجود في الغرفة.");
        jdbc.update("UPDATE voice_room_members SET moderator=FALSE WHERE room_id=?", id);
        jdbc.update("UPDATE voice_room_members SET moderator=TRUE WHERE room_id=? AND id=?", id, newOwnerMemberId);
        jdbc.update("UPDATE voice_rooms SET owner_member_id=? WHERE id=?", newOwnerMemberId, id);
        touch(id);
        return view(loadRoom(id));
    }

    @Transactional
    public void kick(String id, String ownerMemberId, String targetMemberId) {
        lockRoom(id);
        requireOwner(id, ownerMemberId);
        if (ownerMemberId.equals(targetMemberId))
            throw new IllegalArgumentException("لا يمكنك إخراج نفسك. استخدم المغادرة أو نقل الملكية.");
        if (jdbc.update("DELETE FROM voice_room_members WHERE room_id=? AND id=?", id, targetMemberId) == 0)
            throw new NoSuchElementException("العضو غير موجود في الغرفة.");
        if (countMembers(id) == 0) jdbc.update("DELETE FROM voice_rooms WHERE id=?", id);
        else touch(id);
    }

    private RoomRow lockRoom(String id) {
        return jdbc.query("SELECT * FROM voice_rooms WHERE id=? FOR UPDATE", ROOM_MAPPER, id)
                .stream().findFirst().orElseThrow(() -> new NoSuchElementException("الغرفة غير موجودة أو انتهت."));
    }
    private RoomRow loadRoom(String id) {
        return jdbc.query("SELECT * FROM voice_rooms WHERE id=?", ROOM_MAPPER, id)
                .stream().findFirst().orElseThrow(() -> new NoSuchElementException("الغرفة غير موجودة أو انتهت."));
    }
    private void requireOwner(String id, String memberId) {
        String owner = jdbc.queryForObject("SELECT owner_member_id FROM voice_rooms WHERE id=?", String.class, id);
        if (!Objects.equals(owner, memberId))
            throw new SecurityException("هذه الصلاحية متاحة لمالك الغرفة فقط.");
    }
    private int countMembers(String id) {
        return jdbc.queryForObject("SELECT COUNT(*) FROM voice_room_members WHERE room_id=?", Integer.class, id);
    }
    private int countMember(String id, String memberId) {
        return jdbc.queryForObject("SELECT COUNT(*) FROM voice_room_members WHERE room_id=? AND id=?",
                Integer.class, id, memberId);
    }
    private void touch(String id) {
        jdbc.update("UPDATE voice_rooms SET last_active=? WHERE id=?", Timestamp.from(Instant.now()), id);
    }
    private JoinResult joinResult(RoomRow room, String memberId, String name, boolean moderator) {
        return new JoinResult(view(room), name, jitsiDomain,
                tokens.issue(room.id(), memberId, name, moderator), memberId, moderator);
    }
    private RoomView view(RoomRow room) {
        return new RoomView(room.id(), room.name(), room.topic(), room.type(), room.isPrivate(),
                countMembers(room.id()), room.createdAt());
    }
    private static String randomHex(int bytes) {
        byte[] b = new byte[bytes]; RANDOM.nextBytes(b); return HexFormat.of().formatHex(b);
    }

    @Scheduled(fixedDelay = 60000)
    @Transactional
    public void expireIdleRooms() {
        Instant cutoff = Instant.now().minusSeconds(ttlMinutes * 60);
        jdbc.update("DELETE FROM voice_rooms WHERE last_active < ?", Timestamp.from(cutoff));
    }
}