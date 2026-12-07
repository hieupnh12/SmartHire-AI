package com.smarthire.master.assistant.realtime;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.smarthire.master.assistant.dto.AssistantActionLink;
import com.smarthire.master.assistant.service.MasterAssistantLiveConfigService;
import com.smarthire.master.assistant.service.MasterAssistantPromptBuilder;
import com.smarthire.master.assistant.service.MasterAssistantTools;
import java.io.IOException;
import java.util.*;
import java.util.concurrent.*;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Component;
import org.springframework.web.socket.*;
import org.springframework.web.socket.handler.AbstractWebSocketHandler;

@Component
public class MasterAssistantLiveWebSocketHandler extends AbstractWebSocketHandler {

    private static final Logger log = LoggerFactory.getLogger(MasterAssistantLiveWebSocketHandler.class);

    private final MasterAssistantLiveConfigService liveConfigService;
    private final MasterAssistantPromptBuilder promptBuilder;
    private final MasterAssistantTools tools;
    private final ObjectMapper mapper;
    private final Map<String, GeminiLiveSessionBridge> activeBridges = new ConcurrentHashMap<>();
    private final ExecutorService toolExecutor = Executors.newCachedThreadPool();

    public MasterAssistantLiveWebSocketHandler(
            MasterAssistantLiveConfigService liveConfigService,
            MasterAssistantPromptBuilder promptBuilder,
            MasterAssistantTools tools,
            ObjectMapper mapper
    ) {
        this.liveConfigService = liveConfigService;
        this.promptBuilder = promptBuilder;
        this.tools = tools;
        this.mapper = mapper;
    }

    @Override
    public void afterConnectionEstablished(WebSocketSession session) throws Exception {
        session.setBinaryMessageSizeLimit(256 * 1024);
        session.setTextMessageSizeLimit(16 * 1024);

        var identity = (MasterAssistantLiveTickets.Identity) session.getAttributes().get("identity");
        if (identity == null) {
            session.close(CloseStatus.POLICY_VIOLATION);
            return;
        }

        MasterAssistantLiveConfigService.ResolvedLiveConfig liveConfig;
        try {
            liveConfig = liveConfigService.resolveRequiredLiveConfig();
        } catch (Exception ex) {
            sendJson(session, Map.of("type", "error", "code", "CONFIG_ERROR", "message", ex.getMessage()));
            session.close(CloseStatus.SERVER_ERROR);
            return;
        }

        List<String> tenantHints = tools.getActiveTenantVocabularyHints(15);
        String systemInstruction = promptBuilder.buildLiveSystemInstruction(
                identity.adminEmail(),
                identity.pagePath(),
                identity.locale(),
                tenantHints
        );

        var callback = new GeminiLiveSessionBridge.ClientCallback() {
            @Override
            public void onReady(String modelName) {
                sendJson(session, Map.of("type", "ready", "model", modelName));
            }

            @Override
            public void onAudioChunk(byte[] pcm24kBytes) {
                sendBinary(session, pcm24kBytes);
            }

            @Override
            public void onTranscript(String role, String text) {
                sendJson(session, Map.of("type", "transcript", "role", role, "text", text));
            }

            @Override
            public void onToolCall(String toolName, List<AssistantActionLink> actions) {
                Map<String, Object> msg = new LinkedHashMap<>();
                msg.put("type", "tool_call");
                msg.put("name", toolName);
                msg.put("actions", actions != null ? actions : List.of());
                sendJson(session, msg);
            }

            @Override
            public void onInterrupted() {
                sendJson(session, Map.of("type", "interrupted"));
            }

            @Override
            public void onTurnComplete() {
                sendJson(session, Map.of("type", "turn_complete"));
            }

            @Override
            public void onError(String code, String message) {
                sendJson(session, Map.of("type", "error", "code", code, "message", message));
            }

            @Override
            public void onClosed(int statusCode, String reason) {
                activeBridges.remove(session.getId());
                if (session.isOpen()) {
                    sendJson(session, Map.of("type", "closed", "statusCode", statusCode, "reason", reason));
                    try {
                        session.close(CloseStatus.NORMAL);
                    } catch (IOException ignored) {}
                }
            }
        };

        var bridge = new GeminiLiveSessionBridge(
                mapper,
                tools,
                toolExecutor,
                callback,
                liveConfig.modelName(),
                liveConfig.fallbackModelName(),
                liveConfig.voiceName(),
                systemInstruction
        );
        activeBridges.put(session.getId(), bridge);
        bridge.connect(liveConfig.apiKey());
    }

    @Override
    protected void handleBinaryMessage(WebSocketSession session, BinaryMessage message) {
        GeminiLiveSessionBridge bridge = activeBridges.get(session.getId());
        if (bridge == null) return;
        byte[] pcmBytes = new byte[message.getPayload().remaining()];
        message.getPayload().get(pcmBytes);
        bridge.sendPcm16kAudio(pcmBytes);
    }

    @Override
    protected void handleTextMessage(WebSocketSession session, TextMessage message) {
        GeminiLiveSessionBridge bridge = activeBridges.get(session.getId());
        if (bridge == null) return;
        try {
            JsonNode node = mapper.readTree(message.getPayload());
            String type = node.path("type").asText("");
            if ("update_context".equals(type)) {
                String pagePath = node.path("pagePath").asText("/admin/dashboard");
                bridge.sendContextUpdate(pagePath, promptBuilder.describePage(pagePath));
            } else if ("stop".equals(type)) {
                cleanup(session.getId());
                if (session.isOpen()) {
                    session.close(CloseStatus.NORMAL);
                }
            }
        } catch (Exception ex) {
            log.debug("Ignoring malformed client control message: {}", ex.getMessage());
        }
    }

    @Override
    public void afterConnectionClosed(WebSocketSession session, CloseStatus status) {
        cleanup(session.getId());
    }

    @Override
    public void handleTransportError(WebSocketSession session, Throwable exception) {
        log.warn("Master assistant WebSocket transport error: {}", exception.getMessage());
        cleanup(session.getId());
    }

    private void cleanup(String sessionId) {
        GeminiLiveSessionBridge bridge = activeBridges.remove(sessionId);
        if (bridge != null) {
            bridge.close();
        }
    }

    private void sendJson(WebSocketSession session, Object payload) {
        if (!session.isOpen()) return;
        try {
            String json = mapper.writeValueAsString(payload);
            synchronized (session) {
                if (session.isOpen()) {
                    session.sendMessage(new TextMessage(json));
                }
            }
        } catch (Exception ex) {
            log.debug("Failed to send text WS message to admin client: {}", ex.getMessage());
        }
    }

    private void sendBinary(WebSocketSession session, byte[] bytes) {
        if (!session.isOpen() || bytes == null || bytes.length == 0) return;
        try {
            synchronized (session) {
                if (session.isOpen()) {
                    session.sendMessage(new BinaryMessage(bytes));
                }
            }
        } catch (Exception ex) {
            log.debug("Failed to send binary audio frame to admin client: {}", ex.getMessage());
        }
    }
}
