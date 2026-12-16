package com.smarthire.config;

import com.smarthire.tenant.aiInterview.realtime.ProctorSignalingWebSocketHandler;
import com.smarthire.tenant.aiInterview.realtime.ProctorTokenService;
import com.smarthire.tenant.aiInterview.service.AiInterviewService;
import java.util.Map;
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

    public ProctorSignalingWebSocketConfig(
            ProctorSignalingWebSocketHandler handler,
            ProctorTokenService tokens,
            @Lazy AiInterviewService aiInterviewService) {
        this.handler = handler;
        this.tokens = tokens;
        this.aiInterviewService = aiInterviewService;
    }

    @Override
    public void registerWebSocketHandlers(WebSocketHandlerRegistry registry) {
        registry.addHandler(handler, "/ws/proctor")
                .setAllowedOriginPatterns("*")
                .addInterceptors(new HandshakeInterceptor() {
                    @Override
                    public boolean beforeHandshake(ServerHttpRequest request, ServerHttpResponse response,
                            WebSocketHandler wsHandler, Map<String, Object> attributes) {
                        String token = UriComponentsBuilder.fromUri(request.getURI()).build()
                                .getQueryParams().getFirst("token");
                        var identity = tokens.verify(token);
                        if (identity == null) return false;
                        if (!aiInterviewService.isProctorSessionActive(identity.tenantId(), identity.interviewId())) {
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
