package com.smarthire.tenant.aiInterview.realtime;

import io.jsonwebtoken.Claims;
import io.jsonwebtoken.JwtException;
import io.jsonwebtoken.Jwts;
import io.jsonwebtoken.security.Keys;
import java.nio.charset.StandardCharsets;
import java.time.Instant;
import java.util.Date;
import javax.crypto.SecretKey;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;

/** Signs and verifies short-lived WebRTC proctor signaling tokens scoped to tenant, interview, and role. */
@Service
public class ProctorTokenService {

    public static final String SCOPE_AI_INTERVIEW = "AI_INTERVIEW";
    public static final String SCOPE_ASSESSMENT = "ASSESSMENT";

    public enum Role {
        CANDIDATE,
        CANDIDATE_ROOM,
        STAFF
    }

    public record ProctorIdentity(String tenantId, long interviewId, Role role, String subjectId, String scope) {
        public ProctorIdentity(String tenantId, long interviewId, Role role, String subjectId) {
            this(tenantId, interviewId, role, subjectId, SCOPE_AI_INTERVIEW);
        }

        public boolean isAssessment() {
            return SCOPE_ASSESSMENT.equalsIgnoreCase(scope);
        }

        public String roomKey() {
            return isAssessment() ? tenantId + ":assessment:" + interviewId : tenantId + ":" + interviewId;
        }
    }

    private static final String TOKEN_TYPE = "PROCTOR_SIGNALING";
    private final SecretKey key;

    public ProctorTokenService(@Value("${smarthire.jwt.secret}") String secret) {
        this.key = Keys.hmacShaKeyFor(secret.getBytes(StandardCharsets.UTF_8));
    }

    public String createToken(String tenantId, long interviewId, Role role, String subjectId, long ttlSeconds) {
        return createToken(tenantId, interviewId, role, subjectId, ttlSeconds, SCOPE_AI_INTERVIEW);
    }

    public String createToken(String tenantId, long interviewId, Role role, String subjectId, long ttlSeconds, String scope) {
        Instant now = Instant.now();
        String effectiveScope = (scope == null || scope.isBlank()) ? SCOPE_AI_INTERVIEW : scope;
        return Jwts.builder()
                .subject(subjectId != null ? subjectId : role.name())
                .claim("typ", TOKEN_TYPE)
                .claim("tenantId", tenantId)
                .claim("interviewId", interviewId)
                .claim("proctorRole", role.name())
                .claim("proctorScope", effectiveScope)
                .issuedAt(Date.from(now))
                .expiration(Date.from(now.plusSeconds(ttlSeconds)))
                .signWith(key)
                .compact();
    }

    public ProctorIdentity verify(String token) {
        if (token == null || token.isBlank()) return null;
        try {
            Claims claims = Jwts.parser().verifyWith(key).build().parseSignedClaims(token).getPayload();
            if (!TOKEN_TYPE.equals(claims.get("typ", String.class))) return null;
            String tenantId = claims.get("tenantId", String.class);
            Number interviewNum = claims.get("interviewId", Number.class);
            String roleStr = claims.get("proctorRole", String.class);
            if (tenantId == null || tenantId.isBlank() || interviewNum == null || roleStr == null) {
                return null;
            }
            String scope = claims.get("proctorScope", String.class);
            if (scope == null || scope.isBlank()) {
                scope = SCOPE_AI_INTERVIEW;
            }
            return new ProctorIdentity(tenantId, interviewNum.longValue(), Role.valueOf(roleStr), claims.getSubject(), scope);
        } catch (JwtException | IllegalArgumentException ex) {
            return null;
        }
    }
}
