package com.munyar.voice.rooms;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.ActiveProfiles;

import static org.junit.jupiter.api.Assertions.*;

@SpringBootTest
@ActiveProfiles("test")
class RoomServiceTest {
    @Autowired RoomService service;
    @Autowired JdbcTemplate jdbc;

    @BeforeEach void clean() {
        jdbc.update("DELETE FROM voice_rooms");
    }

    @Test void createsRoomAndReturnsModeratorMembership() {
        var result = service.create("جلسة الأصدقاء", "حديث مفتوح", "chat", false, "", "منيار");
        assertNotNull(result.room().id());
        assertEquals("منيار", result.displayName());
        assertTrue(result.moderator());
        assertEquals(1, result.room().participants());
    }

    @Test void privateRoomRequiresCorrectPin() {
        var created = service.create("غرفة خاصة", "", "chat", true, "4826", "المالك");
        assertThrows(SecurityException.class, () -> service.join(created.room().id(), "0000", "ضيف"));
        var joined = service.join(created.room().id(), "4826", "ضيف");
        assertFalse(joined.moderator());
        assertEquals(2, joined.room().participants());
    }

    @Test void roomAndMembershipSurviveServiceRecreation() {
        var created = service.create("غرفة دائمة", "", "chat", false, "", "المالك");
        assertEquals(1, jdbc.queryForObject("SELECT COUNT(*) FROM voice_rooms WHERE id=?",
                Integer.class, created.room().id()));
        var resumed = service.resume(created.room().id(), created.memberId());
        assertEquals(created.memberId(), resumed.memberId());
        assertTrue(resumed.moderator());
    }

    @Test void removesRoomWhenLastMemberLeaves() {
        var created = service.create("غرفة مؤقتة", "", "games", false, "", "المالك");
        service.leave(created.room().id(), created.memberId());
        assertTrue(service.list().isEmpty());
    }

    @Test void enforcesMaximumParticipantsUnderDatabaseLock() {
        var created = service.create("غرفة ممتلئة", "", "chat", false, "", "المالك");
        for (int i = 1; i < RoomService.MAX_PARTICIPANTS; i++)
            service.join(created.room().id(), null, "ضيف" + i);
        assertEquals(RoomService.MAX_PARTICIPANTS, service.list().get(0).participants());
        assertThrows(IllegalStateException.class,
                () -> service.join(created.room().id(), null, "ضيف إضافي"));
    }

    @Test void transferOwnershipAndKickAreOwnerOnly() {
        var owner = service.create("غرفة الإدارة", "", "chat", false, "", "المالك");
        var guest = service.join(owner.room().id(), null, "ضيف");
        assertThrows(SecurityException.class,
                () -> service.kick(owner.room().id(), guest.memberId(), owner.memberId()));
        service.transferOwnership(owner.room().id(), owner.memberId(), guest.memberId());
        assertThrows(SecurityException.class,
                () -> service.kick(owner.room().id(), owner.memberId(), guest.memberId()));
        service.kick(owner.room().id(), guest.memberId(), owner.memberId());
        assertEquals(1, service.heartbeat(owner.room().id(), guest.memberId()).participants());
    }

    @Test void memberListIsRestrictedToRoomOwner() {
        var owner = service.create("غرفة خاصة", "", "chat", false, "", "المالك");
        var guest = service.join(owner.room().id(), null, "ضيف");
        assertEquals(2, service.members(owner.room().id(), owner.memberId()).size());
        assertThrows(SecurityException.class,
                () -> service.members(owner.room().id(), guest.memberId()));
    }

    @Test void rejectsInvalidHeartbeatAndResume() {
        var created = service.create("جلسة", "", "chat", false, "", "المالك");
        assertThrows(SecurityException.class, () -> service.resume(created.room().id(), "unknown"));
        assertThrows(SecurityException.class, () -> service.heartbeat(created.room().id(), "unknown"));
    }
}