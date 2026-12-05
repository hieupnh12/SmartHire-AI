package com.smarthire.master.assistant.realtime;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.smarthire.common.redis.RedisKeys;
import java.time.Duration;
import java.util.UUID;
import org.springframework.data.redis.core.StringRedisTemplate;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.stereotype.Component;

@Component
public class MasterAssistantLiveTickets {

    public static final int TICKET_TTL_SECONDS = 60;

    public record Identity(
            String adminEmail,
            String pagePath,
            String locale
    ) {}

    private final StringRedisTemplate redis;
    private final ObjectMapper mapper;

    public MasterAssistantLiveTickets(StringRedisTemplate redis, ObjectMapper mapper) {
        this.redis = redis;
        this.mapper = mapper;
    }

    public String issue(String pagePath, String locale) {
        var auth = SecurityContextHolder.getContext().getAuthentication();
        String email = auth != null ? auth.getName() : "workspace-admin";
        String safePath = (pagePath == null || pagePath.isBlank()) ? "/admin/dashboard" : pagePath.trim();
        String safeLocale = (locale == null || locale.isBlank()) ? "vi" : locale.trim();

        var identity = new Identity(email, safePath, safeLocale);
        String ticket = UUID.randomUUID().toString();
        try {
            redis.opsForValue().set(
                    RedisKeys.masterAssistantLiveTicket(ticket),
                    mapper.writeValueAsString(identity),
                    Duration.ofSeconds(TICKET_TTL_SECONDS)
            );
        } catch (Exception ex) {
            throw new IllegalStateException("Cannot issue live voice assistant ticket", ex);
        }
        return ticket;
    }

    public Identity consume(String ticket) {
        if (ticket == null || !ticket.matches("[a-f0-9-]{36}")) {
            return null;
        }
        try {
            String data = redis.opsForValue().getAndDelete(RedisKeys.masterAssistantLiveTicket(ticket));
            return data == null ? null : mapper.readValue(data, Identity.class);
        } catch (Exception ex) {
            return null;
        }
    }
}
