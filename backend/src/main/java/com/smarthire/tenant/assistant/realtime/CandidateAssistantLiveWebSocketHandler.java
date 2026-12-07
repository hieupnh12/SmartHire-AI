package com.smarthire.tenant.assistant.realtime;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.smarthire.master.assistant.dto.AssistantActionLink;
import com.smarthire.master.assistant.service.MasterAssistantLiveConfigService;
import com.smarthire.tenant.assistant.service.CandidateAssistantPromptBuilder;
import com.smarthire.tenant.assistant.service.CandidateAssistantTools;
import java.io.IOException;
import java.util.*;
import java.util.concurrent.*;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Component;
import org.springframework.web.socket.*;
import org.springframework.web.socket.handler.AbstractWebSocketHandler;

@Component
public class CandidateAssistantLiveWebSocketHandler extends AbstractWebSocketHandler {

    private static final Logger log = LoggerFactory.getLogger(CandidateAssistantLiveWebSocketHandler.class);
    private static final long MAX_SESSION_SECONDS = 300L; // 5-minute cap per candidate session
    private static final long WORKING_MODEL_CACHE_MS = 15 * 60_000L;

    private final MasterAssistantLiveConfigService liveConfigService;
    private final CandidateAssistantPromptBuilder promptBuilder;
    private final CandidateAssistantTools tools;
    private final ObjectMapper mapper;
    private final Map<String, CandidateGeminiLiveBridge> activeBridges = new ConcurrentHashMap<>();
    private final Map<String, ScheduledFuture<?>> sessionTimers = new ConcurrentHashMap<>();
    private final ExecutorService toolExecutor = Executors.newCachedThreadPool();
    private final ScheduledExecutorService timerExecutor = Executors.newSingleThreadScheduledExecutor();
    private volatile String cachedWorkingModel;
    private volatile long cachedWorkingModelUntilMs;

    public CandidateAssistantLiveWebSocketHandler(
            MasterAssistantLiveConfigService liveConfigService,
            CandidateAssistantPromptBuilder promptBuilder,
            CandidateAssistantTools tools,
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

        var identity = (CandidateAssistantLiveTickets.Identity) session.getAttributes().get("identity");
        if (identity == null || identity.tenantId() == null || identity.candidateId() == null) {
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

        String systemInstruction = promptBuilder.buildLiveSystemInstruction(
                identity.candidateName(),
                identity.tenantId(),
                identity.pagePath(),
                identity.locale()
        );

        var callback = new CandidateGeminiLiveBridge.ClientCallback() {
            @Override
            public void onReady(String modelName) {
                if (modelName != null && !modelName.isBlank()) {
                    cachedWorkingModel = modelName;
                    cachedWorkingModelUntilMs = System.currentTimeMillis() + WORKING_MODEL_CACHE_MS;
                }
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
            public void onNavigate(String path, String label) {
                Map<String, Object> msg = new LinkedHashMap<>();
                msg.put("type", "navigate");
                msg.put("path", path);
                msg.put("label", label != null ? label : path);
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
                cleanup(session.getId());
                if (session.isOpen()) {
                    sendJson(session, Map.of("type", "closed", "statusCode", statusCode, "reason", reason));
                    try {
                        session.close(CloseStatus.NORMAL);
                    } catch (IOException ignored) {}
                }
            }
        };

        String preferredPrimary = (cachedWorkingModel != null && System.currentTimeMillis() < cachedWorkingModelUntilMs)
                ? cachedWorkingModel
                : liveConfig.modelName();
        String preferredFallback = preferredPrimary.equalsIgnoreCase(liveConfig.fallbackModelName())
                ? liveConfig.modelName()
                : liveConfig.fallbackModelName();

        var bridge = new CandidateGeminiLiveBridge(
                mapper,
                tools,
                toolExecutor,
                callback,
                identity.tenantId(),
                identity.candidateId(),
                preferredPrimary,
                preferredFallback,
                liveConfig.voiceName(),
                systemInstruction
        );
        activeBridges.put(session.getId(), bridge);

        ScheduledFuture<?> timer = timerExecutor.schedule(() -> {
            if (session.isOpen()) {
                sendJson(session, Map.of("type", "closed", "statusCode", 1000, "reason", "Session time limit reached"));
                try {
                    session.close(CloseStatus.NORMAL);
                } catch (IOException ignored) {}
            }
            cleanup(session.getId());
        }, MAX_SESSION_SECONDS, TimeUnit.SECONDS);
        sessionTimers.put(session.getId(), timer);

        bridge.connect(liveConfig.apiKey());
    }

    @Override
    protected void handleBinaryMessage(WebSocketSession session, BinaryMessage message) {
        CandidateGeminiLiveBridge bridge = activeBridges.get(session.getId());
        if (bridge == null) return;
        byte[] pcmBytes = new byte[message.getPayload().remaining()];
        message.getPayload().get(pcmBytes);
        bridge.sendPcm16kAudio(pcmBytes);
    }

    @Override
    protected void handleTextMessage(WebSocketSession session, TextMessage message) {
        CandidateGeminiLiveBridge bridge = activeBridges.get(session.getId());
        if (bridge == null) return;
        try {
            JsonNode node = mapper.readTree(message.getPayload());
            String type = node.path("type").asText("");
            if ("update_context".equals(type)) {
                String pagePath = node.path("pagePath").asText("/career");
                bridge.sendContextUpdate(pagePath, promptBuilder.describePage(pagePath));
            } else if ("stop".equals(type)) {
                cleanup(session.getId());
                if (session.isOpen()) {
                    session.close(CloseStatus.NORMAL);
                }
            }
        } catch (Exception ex) {
            log.debug("Ignoring malformed candidate assistant WS message: {}", ex.getMessage());
        }
    }

    @Override
    public void afterConnectionClosed(WebSocketSession session, CloseStatus status) {
        cleanup(session.getId());
    }

    @Override
    public void handleTransportError(WebSocketSession session, Throwable exception) {
        log.warn("Candidate assistant WebSocket transport error: {}", exception.getMessage());
        cleanup(session.getId());
    }

    private void cleanup(String sessionId) {
        ScheduledFuture<?> timer = sessionTimers.remove(sessionId);
        if (timer != null) timer.cancel(false);
        CandidateGeminiLiveBridge bridge = activeBridges.remove(sessionId);
        if (bridge != null) bridge.close();
    }

    private void sendJson(WebSocketSession session, Object payload) {
        if (!session.isOpen()) return;
        try {
            String json = mapper.writeValueAsString(payload);
            synchronized (session) {
                if (session.isOpen()) session.sendMessage(new TextMessage(json));
            }
        } catch (Exception ex) {
            log.debug("Failed to send text WS message to candidate client: {}", ex.getMessage());
        }
    }

    private void sendBinary(WebSocketSession session, byte[] bytes) {
        if (!session.isOpen() || bytes == null || bytes.length == 0) return;
        try {
            synchronized (session) {
                if (session.isOpen()) session.sendMessage(new BinaryMessage(bytes));
            }
        } catch (Exception ex) {
            log.debug("Failed to send binary audio frame to candidate client: {}", ex.getMessage());
        }
    }
}
