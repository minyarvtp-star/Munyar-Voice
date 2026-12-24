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
}