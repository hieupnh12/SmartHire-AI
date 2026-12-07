package com.smarthire.tenant.aiInterview.realtime;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.smarthire.common.redis.RedisKeys;
import com.smarthire.multitenancy.context.TenantContext;
import com.smarthire.tenant.aiInterview.service.InterviewConversationService;
import java.time.Duration;
import java.util.List;
import java.util.UUID;
import org.springframework.data.redis.core.StringRedisTemplate;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.stereotype.Component;

/**
 * Single-use 60-second Redis tickets for authenticating Gemini Live WebSocket sessions
 * in Conversation Mode AI Interviews while preserving TenantContext and candidate identity.
 */
@Component
public class InterviewConversationLiveTickets {

    public record Identity(long interviewId, String tenant, String email, List<String> authorities) {}

    public static final int TICKET_TTL_SECONDS = 60;

    private final StringRedisTemplate redis;
    private final ObjectMapper mapper;
    private final InterviewConversationService conversation;

    public InterviewConversationLiveTickets(
            StringRedisTemplate redis,
            ObjectMapper mapper,
            InterviewConversationService conversation
    ) {
        this.redis = redis;
        this.mapper = mapper;
        this.conversation = conversation;
    }

    public String issue(long interviewId) {
        conversation.authorizeVoice(interviewId);
        var auth = SecurityContextHolder.getContext().getAuthentication();
        var identity = new Identity(
                interviewId,
                TenantContext.getCurrentTenant(),
                auth.getName(),
                auth.getAuthorities().stream().map(a -> a.getAuthority()).toList()
        );
        String ticket = UUID.randomUUID().toString();
        try {
            redis.opsForValue().set(
                    RedisKeys.interviewConversationLiveTicket(ticket),
                    mapper.writeValueAsString(identity),
                    Duration.ofSeconds(TICKET_TTL_SECONDS)
            );
        } catch (Exception ex) {
            throw new IllegalStateException("Cannot issue conversation live voice ticket", ex);
        }
        return ticket;
    }

    public Identity consume(String ticket) {
        if (ticket == null || !ticket.matches("[a-f0-9-]{36}")) {
            return null;
        }
        try {
            String data = redis.opsForValue().getAndDelete(RedisKeys.interviewConversationLiveTicket(ticket));
            return data == null ? null : mapper.readValue(data, Identity.class);
        } catch (Exception ex) {
            return null;
        }
    }
}
