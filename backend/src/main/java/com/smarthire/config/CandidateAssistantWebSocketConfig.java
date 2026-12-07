package com.smarthire.config;

import com.smarthire.tenant.assistant.realtime.CandidateAssistantLiveTickets;
import com.smarthire.tenant.assistant.realtime.CandidateAssistantLiveWebSocketHandler;
import java.util.ArrayList;
import java.util.Map;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.context.annotation.Configuration;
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
public class CandidateAssistantWebSocketConfig implements WebSocketConfigurer {

    private final CandidateAssistantLiveWebSocketHandler handler;
    private final CandidateAssistantLiveTickets tickets;
    private final String[] allowedOriginPatterns;

    public CandidateAssistantWebSocketConfig(
            CandidateAssistantLiveWebSocketHandler handler,
            CandidateAssistantLiveTickets tickets,
            @Value("${app.cors.allowed-origins:http://localhost:5173}") String allowedOrigins
    ) {
        this.handler = handler;
        this.tickets = tickets;
        ArrayList<String> patterns = new ArrayList<>();
        for (String origin : allowedOrigins.split(",")) {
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
        registry.addHandler(handler, "/ws/candidate-assistant-live")
                .setAllowedOriginPatterns(allowedOriginPatterns)
                .addInterceptors(new HandshakeInterceptor() {
                    @Override
                    public boolean beforeHandshake(
                            ServerHttpRequest request,
                            ServerHttpResponse response,
                            WebSocketHandler wsHandler,
                            Map<String, Object> attributes
                    ) {
                        String ticket = UriComponentsBuilder.fromUri(request.getURI())
                                .build()
                                .getQueryParams()
                                .getFirst("ticket");
                        var identity = tickets.consume(ticket);
                        if (identity == null) {
                            return false;
                        }
                        attributes.put("identity", identity);
                        return true;
                    }

                    @Override
                    public void afterHandshake(
                            ServerHttpRequest request,
                            ServerHttpResponse response,
                            WebSocketHandler wsHandler,
                            Exception exception
                    ) {}
                });
    }
}
