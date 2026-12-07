package com.smarthire.tenant.aiInterview.realtime;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.smarthire.messaging.TenantJobExecutor;
import com.smarthire.tenant.aiInterview.dto.response.ConversationResponse;
import com.smarthire.tenant.aiInterview.service.InterviewConversationLiveConfigService;
import com.smarthire.tenant.aiInterview.service.InterviewConversationService;
import java.io.IOException;
import java.util.*;
import java.util.concurrent.*;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Qualifier;
import org.springframework.core.task.TaskExecutor;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.authority.SimpleGrantedAuthority;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.stereotype.Component;
import org.springframework.web.socket.*;
import org.springframework.web.socket.handler.AbstractWebSocketHandler;

/**
 * WebSocket endpoint (/ws/interview-conversation-live) bridging Candidate browser PCM audio
 * to Gemini Live API for natural conversational AI Interviews, with TenantContext isolation
 * and automatic transcript persistence per turn.
 */
@Component
public class InterviewConversationLiveWebSocketHandler extends AbstractWebSocketHandler {

    private static final Logger log = LoggerFactory.getLogger(InterviewConversationLiveWebSocketHandler.class);

    private final InterviewConversationLiveConfigService liveConfigService;
    private final InterviewConversationService conversationService;
    private final TenantJobExecutor tenants;
    private final TaskExecutor executor;
    private final ObjectMapper mapper;

    private static class SessionState {
        final InterviewConversationLiveTickets.Identity identity;
        final StringBuilder userTurnTranscript = new StringBuilder();
        final StringBuilder assistantTurnTranscript = new StringBuilder();
        volatile InterviewConversationLiveBridge bridge;

        SessionState(InterviewConversationLiveTickets.Identity identity) {
            this.identity = identity;
        }
    }

    private final Map<String, SessionState> activeSessions = new ConcurrentHashMap<>();

    public InterviewConversationLiveWebSocketHandler(
            InterviewConversationLiveConfigService liveConfigService,
            InterviewConversationService conversationService,
            TenantJobExecutor tenants,
            @Qualifier("interviewConversationExecutor") TaskExecutor executor,
            ObjectMapper mapper
    ) {
        this.liveConfigService = liveConfigService;
        this.conversationService = conversationService;
        this.tenants = tenants;
        this.executor = executor;
        this.mapper = mapper;
    }

    @Override
    public void afterConnectionEstablished(WebSocketSession session) throws Exception {
        session.setBinaryMessageSizeLimit(256 * 1024);
        session.setTextMessageSizeLimit(16 * 1024);

        var identity = (InterviewConversationLiveTickets.Identity) session.getAttributes().get("identity");
        if (identity == null) {
            session.close(CloseStatus.POLICY_VIOLATION);
            return;
        }

        SessionState state = new SessionState(identity);
        activeSessions.put(session.getId(), state);

        executor.execute(() -> {
            if (!session.isOpen()) return;
            InterviewConversationLiveConfigService.ResolvedLiveConfig liveConfig;
            String systemInstruction;
            try {
                liveConfig = liveConfigService.resolveRequiredLiveConfig();
                systemInstruction = runAsIdentity(identity, () ->
                        conversationService.buildLiveSystemInstruction(identity.interviewId()));
            } catch (Exception ex) {
                sendJson(session, Map.of("type", "error", "code", "CONFIG_ERROR", "message", ex.getMessage()));
                closeQuietly(session, CloseStatus.SERVER_ERROR);
                activeSessions.remove(session.getId());
                return;
            }

            var callback = new InterviewConversationLiveBridge.ClientCallback() {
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
                    synchronized (state) {
                        if ("USER".equals(role)) {
                            appendTranscript(state.userTurnTranscript, text);
                        } else if ("ASSISTANT".equals(role)) {
                            appendTranscript(state.assistantTurnTranscript, text);
                        }
                    }
                    sendJson(session, Map.of("type", "transcript", "role", role, "text", text));
                }

                @Override
                public void onInterrupted() {
                    sendJson(session, Map.of("type", "interrupted"));
                }

                @Override
                public void onTurnComplete() {
                    final String userText;
                    final String assistantText;
                    synchronized (state) {
                        userText = state.userTurnTranscript.toString().trim();
                        assistantText = state.assistantTurnTranscript.toString().trim();
                        state.userTurnTranscript.setLength(0);
                        state.assistantTurnTranscript.setLength(0);
                    }
                    sendJson(session, Map.of("type", "turn_complete"));

                    if (!userText.isEmpty() || !assistantText.isEmpty()) {
                        executor.execute(() -> persistTurn(session, state.identity, userText, assistantText));
                    }
                }

                @Override
                public void onError(String code, String message) {
                    sendJson(session, Map.of("type", "error", "code", code, "message", message));
                }

                @Override
                public void onClosed(int statusCode, String reason) {
                    activeSessions.remove(session.getId());
                    if (session.isOpen()) {
                        sendJson(session, Map.of("type", "closed", "statusCode", statusCode, "reason", reason));
                        closeQuietly(session, CloseStatus.NORMAL);
                    }
                }
            };

            var bridge = new InterviewConversationLiveBridge(
                    mapper,
                    callback,
                    liveConfig.modelName(),
                    liveConfig.fallbackModelName(),
                    liveConfig.voiceName(),
                    systemInstruction
            );
            state.bridge = bridge;
            bridge.connect(liveConfig.apiKey());
        });
    }

    @Override
    protected void handleBinaryMessage(WebSocketSession session, BinaryMessage message) {
        SessionState state = activeSessions.get(session.getId());
        if (state == null || state.bridge == null) return;
        byte[] pcmBytes = new byte[message.getPayload().remaining()];
        message.getPayload().get(pcmBytes);
        state.bridge.sendPcm16kAudio(pcmBytes);
    }

    @Override
    protected void handleTextMessage(WebSocketSession session, TextMessage message) {
        SessionState state = activeSessions.get(session.getId());
        if (state == null) return;
        try {
            JsonNode node = mapper.readTree(message.getPayload());
            if ("stop".equals(node.path("type").asText(""))) {
                cleanup(session.getId());
                closeQuietly(session, CloseStatus.NORMAL);
            }
        } catch (Exception ex) {
            log.debug("Ignoring malformed interview live WS text message: {}", ex.getMessage());
        }
    }

    @Override
    public void afterConnectionClosed(WebSocketSession session, CloseStatus status) {
        cleanup(session.getId());
    }

    @Override
    public void handleTransportError(WebSocketSession session, Throwable exception) {
        log.warn("Interview conversation live WS transport error: {}", exception.getMessage());
        cleanup(session.getId());
    }

    private void persistTurn(
            WebSocketSession session,
            InterviewConversationLiveTickets.Identity identity,
            String userText,
            String assistantText
    ) {
        try {
            ConversationResponse updated = runAsIdentity(identity, () ->
                    conversationService.recordLiveTurn(identity.interviewId(), userText, assistantText));
            if (session.isOpen()) {
                sendJson(session, Map.of("type", "turn_persisted", "conversation", updated));
                if (updated.dialogueComplete()) {
                    sendJson(session, Map.of("type", "dialogue_complete"));
                }
            }
        } catch (Exception ex) {
            log.warn("Failed to persist live interview turn for interview {}: {}", identity.interviewId(), ex.getMessage());
        }
    }

    private <T> T runAsIdentity(InterviewConversationLiveTickets.Identity identity, Callable<T> action) throws Exception {
        var auth = new UsernamePasswordAuthenticationToken(
                identity.email(),
                null,
                identity.authorities().stream().map(SimpleGrantedAuthority::new).toList()
        );
        auth.setDetails(identity.tenant());
        var context = SecurityContextHolder.createEmptyContext();
        context.setAuthentication(auth);
        SecurityContextHolder.setContext(context);
        try {
            final Object[] holder = new Object[1];
            tenants.execute(identity.tenant(), () -> {
                try {
                    holder[0] = action.call();
                } catch (RuntimeException re) {
                    throw re;
                } catch (Exception e) {
                    throw new RuntimeException(e);
                }
            });
            @SuppressWarnings("unchecked")
            T result = (T) holder[0];
            return result;
        } finally {
            SecurityContextHolder.clearContext();
        }
    }

    private static void appendTranscript(StringBuilder sb, String chunk) {
        if (chunk == null || chunk.isBlank()) return;
        if (sb.length() > 0 && !Character.isWhitespace(sb.charAt(sb.length() - 1)) && !Character.isWhitespace(chunk.charAt(0))) {
            sb.append(' ');
        }
        sb.append(chunk);
    }

    private void cleanup(String sessionId) {
        SessionState state = activeSessions.remove(sessionId);
        if (state != null && state.bridge != null) {
            state.bridge.close();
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
        } catch (IOException ignored) {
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
        } catch (IOException ignored) {
        }
    }

    private static void closeQuietly(WebSocketSession session, CloseStatus status) {
        try {
            if (session.isOpen()) {
                session.close(status);
            }
        } catch (IOException ignored) {
        }
    }
}
