package com.munyar.voice.security;

import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;
import org.springframework.web.filter.OncePerRequestFilter;

import java.io.IOException;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.atomic.AtomicInteger;

@Component
public class ApiRateLimitFilter extends OncePerRequestFilter {
    private static final long WINDOW_MS = 60_000L;
    private static final int MAX_CLIENTS = 10_000;
    private final ConcurrentHashMap<String, Window> windows = new ConcurrentHashMap<>();

    private static final class Window {
        volatile long startedAt;
        final AtomicInteger requests = new AtomicInteger();
        Window(long now) { startedAt = now; }
        boolean allow(long now, int limit) {
            synchronized (this) {
                if (now - startedAt >= WINDOW_MS) {
                    startedAt = now;
                    requests.set(0);
                }
                return requests.incrementAndGet() <= limit;
            }
        }
    }

    @Override
    protected void doFilterInternal(HttpServletRequest request, HttpServletResponse response,
                                    FilterChain chain) throws ServletException, IOException {
        int limit = limitFor(request);
        if (limit == 0) {
            chain.doFilter(request, response);
            return;
        }
        String ip = request.getHeader("X-Real-IP");
        if (ip == null || ip.isBlank()) ip = request.getRemoteAddr();
        String key = ip + "|" + request.getRequestURI().replaceAll("/[a-f0-9]{16,64}", "/{room}");
        if (windows.size() >= MAX_CLIENTS && !windows.containsKey(key)) {
            reject(response);
            return;
        }
        long now = System.currentTimeMillis();
        Window window = windows.computeIfAbsent(key, ignored -> new Window(now));
        if (!window.allow(now, limit)) {
            reject(response);
            return;
        }
        chain.doFilter(request, response);
    }

    private int limitFor(HttpServletRequest request) {
        if (!"POST".equalsIgnoreCase(request.getMethod())
                && !"DELETE".equalsIgnoreCase(request.getMethod())) return 0;
        String path = request.getRequestURI();
        if ("/api/rooms".equals(path) && "POST".equalsIgnoreCase(request.getMethod())) return 5;
        if (path.matches("/api/rooms/[^/]+/join")) return 15;
        if (path.matches("/api/rooms/[^/]+/(ownership|members)")) return 12;
        if (path.matches("/api/rooms/[^/]+/members/[^/]+")) return 10;
        return 0;
    }

    private void reject(HttpServletResponse response) throws IOException {
        response.setStatus(429);
        response.setHeader("Retry-After", "60");
        response.setCharacterEncoding("UTF-8");
        response.setContentType("application/json");
        response.getWriter().write("{\"message\":\"طلبات كثيرة خلال وقت قصير. حاول مجدداً بعد دقيقة.\"}");
    }

    @Scheduled(fixedDelay = 300_000)
    void clearExpiredWindows() {
        long cutoff = System.currentTimeMillis() - WINDOW_MS * 2;
        windows.entrySet().removeIf(entry -> entry.getValue().startedAt < cutoff);
    }
}