package com.smarthire.config;

import com.smarthire.tenant.aiInterview.realtime.ProctorSignalingWebSocketHandler;
import com.smarthire.tenant.aiInterview.realtime.ProctorTokenService;
import com.smarthire.tenant.aiInterview.service.AiInterviewService;
import com.smarthire.tenant.assessment.service.SubmissionService;
import java.util.ArrayList;
import java.util.Map;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.context.annotation.Configuration;
import org.springframework.context.annotation.Lazy;
import org.springframework.http.server.ServerHttpRequest;
import org.springframework.http.server.ServerHttpResponse;
import org.springframework.web.socket.WebSocketHandler;
import org.springframework.web.socket.config.annotation.EnableWebSocket;
import org.springframework.web.socket.config.annotation.WebSocketConfigurer;
import org.springframework.web.socket.config.annotation.WebSocketHandlerRegistry;
import org.springframework.web.socket.server.HandshakeInterceptor;
import org.springframework.web.util.UriComponentsBuilder;

@Configuration
@EnableWebSocket
public class ProctorSignalingWebSocketConfig implements WebSocketConfigurer {

    private final ProctorSignalingWebSocketHandler handler;
    private final ProctorTokenService tokens;
    private final AiInterviewService aiInterviewService;
    private final SubmissionService submissionService;
    private final String[] allowedOriginPatterns;

    public ProctorSignalingWebSocketConfig(
            ProctorSignalingWebSocketHandler handler,
            ProctorTokenService tokens,
            @Lazy AiInterviewService aiInterviewService,
            @Lazy SubmissionService submissionService,
            @Value("${app.cors.allowed-origins:http://localhost:5173}") String origins) {
        this.handler = handler;
        this.tokens = tokens;
        this.aiInterviewService = aiInterviewService;
        this.submissionService = submissionService;
        ArrayList<String> patterns = new ArrayList<>();
        for (String origin : origins.split(",")) {
            if (!origin.isBlank()) patterns.add(origin.trim());
        }
        patterns.add("http://localhost:*");
        patterns.add("http://*.localhost:*");
        patterns.add("https://*.smarthire.top");
        patterns.add("https://smarthire.top");
        this.allowedOriginPatterns = patterns.toArray(String[]::new);
    }

    @Override
    public void registerWebSocketHandlers(WebSocketHandlerRegistry registry) {
        registry.addHandler(handler, "/ws/proctor")
                .setAllowedOriginPatterns(allowedOriginPatterns)
                .addInterceptors(new HandshakeInterceptor() {
                    @Override
                    public boolean beforeHandshake(ServerHttpRequest request, ServerHttpResponse response,
                            WebSocketHandler wsHandler, Map<String, Object> attributes) {
                        String token = UriComponentsBuilder.fromUri(request.getURI()).build()
                                .getQueryParams().getFirst("token");
                        var identity = tokens.verify(token);
                        if (identity == null) return false;
                        boolean active = identity.isAssessment()
                                ? submissionService.isProctorSessionActive(identity.tenantId(), identity.interviewId())
                                : aiInterviewService.isProctorSessionActive(identity.tenantId(), identity.interviewId());
                        if (!active) {
                            return false;
                        }
                        attributes.put("proctorIdentity", identity);
                        return true;
                    }

                    @Override
                    public void afterHandshake(ServerHttpRequest request, ServerHttpResponse response,
                            WebSocketHandler wsHandler, Exception exception) {}
                });
    }
}
