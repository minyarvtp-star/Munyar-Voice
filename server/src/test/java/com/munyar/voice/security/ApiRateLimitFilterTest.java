package com.munyar.voice.security;

import org.junit.jupiter.api.Test;
import org.springframework.mock.web.MockHttpServletRequest;
import org.springframework.mock.web.MockHttpServletResponse;
import org.springframework.mock.web.MockFilterChain;

import static org.junit.jupiter.api.Assertions.*;

class ApiRateLimitFilterTest {
    @Test void limitsRoomCreationPerClientAndReturnsRetryAfter() throws Exception {
        var filter = new ApiRateLimitFilter();
        for (int i = 0; i < 5; i++) {
            var request = new MockHttpServletRequest("POST", "/api/rooms");
            request.setRemoteAddr("203.0.113.10");
            var response = new MockHttpServletResponse();
            filter.doFilter(request, response, new MockFilterChain());
            assertEquals(200, response.getStatus());
        }
        var blockedRequest = new MockHttpServletRequest("POST", "/api/rooms");
        blockedRequest.setRemoteAddr("203.0.113.10");
        var blockedResponse = new MockHttpServletResponse();
        filter.doFilter(blockedRequest, blockedResponse, new MockFilterChain());
        assertEquals(429, blockedResponse.getStatus());
        assertEquals("60", blockedResponse.getHeader("Retry-After"));
    }

    @Test void doesNotRateLimitReadOnlyRoomDiscovery() throws Exception {
        var filter = new ApiRateLimitFilter();
        for (int i = 0; i < 25; i++) {
            var request = new MockHttpServletRequest("GET", "/api/rooms");
            request.setRemoteAddr("203.0.113.11");
            var response = new MockHttpServletResponse();
            filter.doFilter(request, response, new MockFilterChain());
            assertEquals(200, response.getStatus());
        }
    }
}