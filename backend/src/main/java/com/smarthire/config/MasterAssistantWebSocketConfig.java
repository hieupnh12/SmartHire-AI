package com.smarthire.config;

import com.smarthire.master.assistant.realtime.MasterAssistantLiveTickets;
import com.smarthire.master.assistant.realtime.MasterAssistantLiveWebSocketHandler;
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
public class MasterAssistantWebSocketConfig implements WebSocketConfigurer {

    private final MasterAssistantLiveWebSocketHandler handler;
    private final MasterAssistantLiveTickets tickets;
    private final String[] origins;

    public MasterAssistantWebSocketConfig(
            MasterAssistantLiveWebSocketHandler handler,
            MasterAssistantLiveTickets tickets,
            @Value("${app.cors.allowed-origins:http://localhost:5173}") String origins
    ) {
        this.handler = handler;
        this.tickets = tickets;
        this.origins = origins.split(",");
    }

    @Override
    public void registerWebSocketHandlers(WebSocketHandlerRegistry registry) {
        registry.addHandler(handler, "/ws/master-assistant-live")
                .setAllowedOrigins(origins)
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
