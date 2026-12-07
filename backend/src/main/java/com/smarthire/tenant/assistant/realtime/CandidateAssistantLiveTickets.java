package com.smarthire.tenant.assistant.realtime;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.smarthire.common.redis.RedisKeys;
import java.time.Duration;
import java.util.UUID;
import org.springframework.data.redis.core.StringRedisTemplate;
import org.springframework.stereotype.Component;

@Component
public class CandidateAssistantLiveTickets {

    public static final int TICKET_TTL_SECONDS = 60;

    public record Identity(
            String tenantId,
            Long candidateId,
            String candidateName,
            String pagePath,
            String locale
    ) {}

    private final StringRedisTemplate redis;
    private final ObjectMapper mapper;

    public CandidateAssistantLiveTickets(StringRedisTemplate redis, ObjectMapper mapper) {
        this.redis = redis;
        this.mapper = mapper;
    }

    public String issue(String tenantId, Long candidateId, String candidateName, String pagePath, String locale) {
        String safePath = (pagePath == null || pagePath.isBlank()) ? "/career" : pagePath.trim();
        String safeLocale = (locale == null || locale.isBlank()) ? "vi" : locale.trim();
        String safeName = (candidateName == null || candidateName.isBlank()) ? "Ứng viên" : candidateName.trim();

        var identity = new Identity(tenantId, candidateId, safeName, safePath, safeLocale);
        String ticket = UUID.randomUUID().toString();
        try {
            redis.opsForValue().set(
                    RedisKeys.candidateAssistantLiveTicket(ticket),
                    mapper.writeValueAsString(identity),
                    Duration.ofSeconds(TICKET_TTL_SECONDS)
            );
        } catch (Exception ex) {
            throw new IllegalStateException("Cannot issue candidate assistant live ticket", ex);
        }
        return ticket;
    }

    public Identity consume(String ticket) {
        if (ticket == null || !ticket.matches("[a-f0-9-]{36}")) {
            return null;
        }
        try {
            String data = redis.opsForValue().getAndDelete(RedisKeys.candidateAssistantLiveTicket(ticket));
            return data == null ? null : mapper.readValue(data, Identity.class);
        } catch (Exception ex) {
            return null;
        }
    }
}
