package com.smarthire.tenant.aiInterview.realtime;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.smarthire.common.redis.RedisKeys;
import com.smarthire.multitenancy.context.TenantContext;
import com.smarthire.tenant.aiInterview.service.InterviewConversationService;
import java.time.Duration;
import java.time.Instant;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.ConcurrentHashMap;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.data.redis.core.StringRedisTemplate;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.stereotype.Component;

@Component
public class InterviewVoiceTickets {
    private static final Logger log = LoggerFactory.getLogger(InterviewVoiceTickets.class);
    public record Identity(long interviewId, String tenant, String email, List<String> authorities) {}
    private record LocalTicket(Identity identity, Instant expiresAt) {}
    private final StringRedisTemplate redis;
    private final ObjectMapper mapper;
    private final InterviewConversationService conversation;
    private final Map<String, LocalTicket> localFallbackTickets = new ConcurrentHashMap<>();
    public InterviewVoiceTickets(StringRedisTemplate redis, ObjectMapper mapper, InterviewConversationService conversation) {
        this.redis = redis; this.mapper = mapper; this.conversation = conversation;
    }
    public String issue(long id) {
        conversation.authorizeVoice(id);
        var auth = SecurityContextHolder.getContext().getAuthentication();
        var identity = new Identity(id, TenantContext.getCurrentTenant(), auth.getName(),
                auth.getAuthorities().stream().map(value -> value.getAuthority()).toList());
        String ticket = UUID.randomUUID().toString();
        try { redis.opsForValue().set(RedisKeys.interviewVoiceTicket(ticket), mapper.writeValueAsString(identity), Duration.ofSeconds(60)); }
        catch (Exception ex) {
            log.warn("Redis unavailable for voice ticket {}; using in-memory fallback: {}", ticket, ex.getMessage());
            localFallbackTickets.entrySet().removeIf(e -> e.getValue().expiresAt().isBefore(Instant.now()));
            localFallbackTickets.put(ticket, new LocalTicket(identity, Instant.now().plusSeconds(60)));
        }
        return ticket;
    }
    public Identity consume(String ticket) {
        if (ticket == null || !ticket.matches("[a-f0-9-]{36}")) return null;
        LocalTicket local = localFallbackTickets.remove(ticket);
        if (local != null) {
            return local.expiresAt().isAfter(Instant.now()) ? local.identity() : null;
        }
        try {
            String data = redis.opsForValue().getAndDelete(RedisKeys.interviewVoiceTicket(ticket));
            return data == null ? null : mapper.readValue(data, Identity.class);
        } catch (Exception ex) { return null; }
    }
}
