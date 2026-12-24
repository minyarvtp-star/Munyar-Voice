package com.munyar.voice.rooms;

import com.munyar.voice.config.JitsiTokenService;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.Mockito.*;

class RoomServiceTest {
    private RoomService service;
    @BeforeEach void setUp() {
        service = new RoomService(mock(JitsiTokenService.class), "meet.example.test", 180);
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
    @Test void roomIsRemovedWhenLastMemberLeaves() {
        var created = service.create("غرفة مؤقتة", "", "games", false, "", "المالك");
        service.leave(created.room().id(), created.memberId());
        assertTrue(service.list().isEmpty());
    }

    @Test void rejectsMembersBeyondTheServerSideRoomLimit() {
        var created = service.create("غرفة ممتلئة", "", "chat", false, "", "المالك");
        for (int i = 1; i < RoomService.MAX_PARTICIPANTS; i++) {
            service.join(created.room().id(), null, "ضيف" + i);
        }
        assertEquals(RoomService.MAX_PARTICIPANTS,
                service.list().stream().filter(room -> room.id().equals(created.room().id()))
                        .findFirst().orElseThrow().participants());
        assertThrows(IllegalStateException.class,
                () -> service.join(created.room().id(), null, "ضيف إضافي"));
    }

    @Test void resumesExistingMemberWithoutCreatingDuplicateMembership() {
        var created = service.create("جلسة مستمرة", "", "chat", false, "", "المالك");
        var resumed = service.resume(created.room().id(), created.memberId());
        assertEquals(created.memberId(), resumed.memberId());
        assertTrue(resumed.moderator());
        assertEquals(1, resumed.room().participants());
    }

    @Test void rejectsResumeForUnknownMembership() {
        var created = service.create("جلسة", "", "chat", false, "", "المالك");
        assertThrows(SecurityException.class,
                () -> service.resume(created.room().id(), "unknown-member"));
    }

    @Test void heartbeatRejectsUnknownMember() {
        var created = service.create("جلسة", "", "chat", false, "", "المالك");
        assertThrows(SecurityException.class,
                () -> service.heartbeat(created.room().id(), "not-a-member"));
        assertEquals(1, service.heartbeat(created.room().id(), created.memberId()).participants());
    }
}