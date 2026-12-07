package com.smarthire.tenant.assistant.realtime;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.smarthire.master.assistant.dto.AssistantActionLink;
import com.smarthire.multitenancy.context.TenantContext;
import com.smarthire.tenant.assistant.service.CandidateAssistantTools;
import java.io.ByteArrayOutputStream;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.WebSocket;
import java.nio.ByteBuffer;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.util.*;
import java.util.concurrent.*;
import java.util.concurrent.atomic.AtomicBoolean;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;

/**
 * Server-side WebSocket bridge to Google Gemini Live API (BidiGenerateContent) for Candidates.
 * Executes strictly read-only, tenant-isolated & candidate-scoped tools on the backend.
 */
public class CandidateGeminiLiveBridge implements WebSocket.Listener {

    private static final Logger log = LoggerFactory.getLogger(CandidateGeminiLiveBridge.class);
    private static final String GEMINI_LIVE_WS_URL =
            "wss://generativelanguage.googleapis.com/ws/google.ai.generativelanguage.v1beta.GenerativeService.BidiGenerateContent?key=";
    private static final HttpClient SHARED_HTTP_CLIENT = HttpClient.newBuilder()
            .connectTimeout(Duration.ofSeconds(15))
            .build();

    public interface ClientCallback {
        void onReady(String modelName);
        void onAudioChunk(byte[] pcm24kBytes);
        void onTranscript(String role, String text);
        void onToolCall(String toolName, List<AssistantActionLink> actions);
        void onNavigate(String path, String label);
        void onInterrupted();
        void onTurnComplete();
        void onError(String code, String message);
        void onClosed(int statusCode, String reason);
    }

    private final ObjectMapper mapper;
    private final CandidateAssistantTools tools;
    private final ExecutorService toolExecutor;
    private final ClientCallback callback;
    private final String tenantId;
    private final Long candidateId;
    private final String primaryModelName;
    private final String fallbackModelName;
    private final String voiceName;
    private final String systemInstruction;

    private final AtomicBoolean closed = new AtomicBoolean(false);
    private final AtomicBoolean usingFallback = new AtomicBoolean(false);
    private final Object sendLock = new Object();
    private final StringBuilder textFrameBuffer = new StringBuilder();
    private final ByteArrayOutputStream binaryFrameBuffer = new ByteArrayOutputStream();

    private volatile String activeModelName;
    private volatile String activeApiKey;
    private volatile WebSocket geminiWs;
    private volatile boolean setupCompleted = false;

    public CandidateGeminiLiveBridge(
            ObjectMapper mapper,
            CandidateAssistantTools tools,
            ExecutorService toolExecutor,
            ClientCallback callback,
            String tenantId,
            Long candidateId,
            String primaryModelName,
            String fallbackModelName,
            String voiceName,
            String systemInstruction
    ) {
        this.mapper = mapper;
        this.tools = tools;
        this.toolExecutor = toolExecutor;
        this.callback = callback;
        this.tenantId = tenantId;
        this.candidateId = candidateId;
        this.primaryModelName = primaryModelName;
        this.fallbackModelName = fallbackModelName;
        this.activeModelName = primaryModelName;
        this.voiceName = voiceName;
        this.systemInstruction = systemInstruction;
    }

    public void connect(String apiKey) {
        this.activeApiKey = apiKey;
        connectWithModel(this.primaryModelName);
    }

    private void connectWithModel(String targetModel) {
        if (closed.get()) return;
        this.activeModelName = targetModel;
        this.setupCompleted = false;
        URI uri = URI.create(GEMINI_LIVE_WS_URL + this.activeApiKey);
        SHARED_HTTP_CLIENT.newWebSocketBuilder()
                .connectTimeout(Duration.ofSeconds(15))
                .buildAsync(uri, this)
                .whenComplete((ws, err) -> {
                    if (err != null) {
                        log.warn("Candidate assistant failed to connect Gemini Live {}: {}", targetModel, err.getMessage());
                        if (tryFallback("connect error: " + err.getMessage())) return;
                        callback.onError("GEMINI_CONNECT_FAILED", "Không thể kết nối Trợ lý AI: " + err.getMessage());
                        return;
                    }
                    this.geminiWs = ws;
                    sendSetupMessage(targetModel);
                });
    }

    private boolean tryFallback(String reason) {
        if (closed.get()
                || fallbackModelName == null
                || fallbackModelName.isBlank()
                || fallbackModelName.equalsIgnoreCase(primaryModelName)) {
            return false;
        }
        if (!usingFallback.compareAndSet(false, true)) return false;
        log.warn("Candidate assistant falling back from '{}' to '{}' ({}).", primaryModelName, fallbackModelName, reason);
        this.geminiWs = null;
        this.setupCompleted = false;
        connectWithModel(fallbackModelName);
        return true;
    }

    private void sendSetupMessage(String targetModel) {
        String normalizedModel = targetModel.startsWith("models/") ? targetModel : "models/" + targetModel;

        Map<String, Object> generationConfig = new LinkedHashMap<>();
        generationConfig.put("responseModalities", List.of("AUDIO"));
        if (normalizedModel.contains("gemini-4") || normalizedModel.contains("gemini-3.8")) {
            generationConfig.put("thinkingConfig", Map.of("thinkingLevel", "MINIMAL"));
        } else {
            generationConfig.put("thinkingConfig", Map.of("thinkingBudget", 0));
        }
        generationConfig.put("speechConfig", Map.of(
                "voiceConfig", Map.of("prebuiltVoiceConfig", Map.of("voiceName", voiceName))
        ));

        Map<String, Object> setup = new LinkedHashMap<>();
        setup.put("model", normalizedModel);
        setup.put("generationConfig", generationConfig);
        setup.put("systemInstruction", Map.of("parts", List.of(Map.of("text", systemInstruction))));
        setup.put("tools", List.of(Map.of("functionDeclarations", tools.getGeminiFunctionDeclarations())));

        sendJsonToGemini(Map.of("setup", setup));
    }

    public void sendPcm16kAudio(byte[] pcmBytes) {
        if (closed.get() || !setupCompleted || geminiWs == null || pcmBytes == null || pcmBytes.length == 0) return;
        String base64 = Base64.getEncoder().encodeToString(pcmBytes);
        sendJsonToGemini(Map.of(
                "realtimeInput", Map.of(
                        "audio", Map.of("mimeType", "audio/pcm;rate=16000", "data", base64)
                )
        ));
    }

    public void sendContextUpdate(String pagePath, String pageDescription) {
        if (closed.get() || geminiWs == null) return;
        String note = "[Context update: The candidate just navigated to " + pagePath + " (" + pageDescription + ").]";
        sendJsonToGemini(Map.of(
                "clientContent", Map.of(
                        "turns", List.of(Map.of(
                                "role", "user",
                                "parts", List.of(Map.of("text", note))
                        )),
                        "turnComplete", false
                )
        ));
    }

    public void close() {
        if (!closed.compareAndSet(false, true)) return;
        WebSocket ws = this.geminiWs;
        this.geminiWs = null;
        if (ws != null) {
            try {
                ws.sendClose(WebSocket.NORMAL_CLOSURE, "Candidate closed live voice session");
            } catch (Exception ignored) {
                ws.abort();
            }
        }
    }

    private void sendJsonToGemini(Object payload) {
        WebSocket ws = this.geminiWs;
        if (closed.get() || ws == null) return;
        try {
            String json = mapper.writeValueAsString(payload);
            synchronized (sendLock) {
                if (!closed.get() && this.geminiWs != null) {
                    this.geminiWs.sendText(json, true);
                }
            }
        } catch (Exception ex) {
            log.warn("Candidate assistant failed sending to Gemini Live: {}", ex.getMessage());
        }
    }

    @Override
    public void onOpen(WebSocket webSocket) {
        webSocket.request(1);
    }

    @Override
    public CompletionStage<?> onText(WebSocket webSocket, CharSequence data, boolean last) {
        textFrameBuffer.append(data);
        if (last) {
            String fullJson = textFrameBuffer.toString();
            textFrameBuffer.setLength(0);
            handleGeminiMessage(fullJson);
        }
        webSocket.request(1);
        return null;
    }

    @Override
    public CompletionStage<?> onBinary(WebSocket webSocket, ByteBuffer data, boolean last) {
        byte[] chunk = new byte[data.remaining()];
        data.get(chunk);
        binaryFrameBuffer.write(chunk, 0, chunk.length);
        if (last) {
            String fullJson = binaryFrameBuffer.toString(StandardCharsets.UTF_8);
            binaryFrameBuffer.reset();
            handleGeminiMessage(fullJson);
        }
        webSocket.request(1);
        return null;
    }

    @Override
    public CompletionStage<?> onClose(WebSocket webSocket, int statusCode, String reason) {
        if (!setupCompleted && !closed.get() && tryFallback("closed before setup: " + statusCode + " " + reason)) {
            return CompletableFuture.completedFuture(null);
        }
        if (closed.compareAndSet(false, true)) {
            callback.onClosed(statusCode, reason != null ? reason : "");
        }
        return CompletableFuture.completedFuture(null);
    }

    @Override
    public void onError(WebSocket webSocket, Throwable error) {
        if (!setupCompleted && !closed.get() && tryFallback("ws error: " + error.getMessage())) {
            return;
        }
        if (closed.compareAndSet(false, true)) {
            callback.onError("GEMINI_WS_ERROR", "Kết nối Trợ lý AI bị gián đoạn.");
        }
    }

    private void handleGeminiMessage(String rawJson) {
        if (closed.get() || rawJson == null || rawJson.isBlank()) return;
        try {
            JsonNode root = mapper.readTree(rawJson);
            if (root.has("setupComplete")) {
                setupCompleted = true;
                callback.onReady(activeModelName);
                return;
            }
            if (root.has("toolCall")) {
                handleToolCalls(root.path("toolCall").path("functionCalls"));
                return;
            }
            JsonNode serverContent = root.path("serverContent");
            if (!serverContent.isMissingNode()) {
                if (serverContent.path("interrupted").asBoolean(false)) {
                    callback.onInterrupted();
                }
                JsonNode inputTrans = serverContent.path("inputTranscription");
                if (!inputTrans.isMissingNode() && inputTrans.hasNonNull("text")) {
                    String t = inputTrans.path("text").asText("");
                    if (!t.isBlank()) callback.onTranscript("USER", t);
                }
                JsonNode outputTrans = serverContent.path("outputTranscription");
                if (!outputTrans.isMissingNode() && outputTrans.hasNonNull("text")) {
                    String t = outputTrans.path("text").asText("");
                    if (!t.isBlank()) callback.onTranscript("ASSISTANT", t);
                }
                JsonNode parts = serverContent.path("modelTurn").path("parts");
                if (parts.isArray()) {
                    for (JsonNode part : parts) {
                        JsonNode inlineData = part.path("inlineData");
                        if (!inlineData.isMissingNode() && inlineData.hasNonNull("data")) {
                            String mime = inlineData.path("mimeType").asText("");
                            if (mime.startsWith("audio/pcm")) {
                                byte[] audio = Base64.getDecoder().decode(inlineData.path("data").asText());
                                callback.onAudioChunk(audio);
                            }
                        }
                    }
                }
                if (serverContent.path("turnComplete").asBoolean(false)) {
                    callback.onTurnComplete();
                }
            }
        } catch (Exception ex) {
            log.warn("Candidate assistant failed parsing Gemini frame: {}", ex.getMessage());
        }
    }

    private void handleToolCalls(JsonNode functionCalls) {
        if (!functionCalls.isArray() || functionCalls.isEmpty()) return;

        toolExecutor.execute(() -> {
            if (closed.get()) return;
            TenantContext.setCurrentTenant(tenantId);
            try {
                List<Map<String, Object>> responses = new ArrayList<>();
                for (JsonNode call : functionCalls) {
                    String callId = call.path("id").asText("");
                    String name = call.path("name").asText("");
                    JsonNode args = call.path("args");

                    CandidateAssistantTools.ToolExecutionResult result = tools.execute(candidateId, name, args);
                    callback.onToolCall(name, result.actions());
                    if (result.autoNavigatePath() != null && !result.autoNavigatePath().isBlank()) {
                        callback.onNavigate(result.autoNavigatePath(), result.autoNavigateLabel());
                    }

                    Map<String, Object> fnResp = new LinkedHashMap<>();
                    fnResp.put("id", callId);
                    fnResp.put("name", name);
                    fnResp.put("response", Map.of("result", result.data()));
                    responses.add(fnResp);
                }
                sendJsonToGemini(Map.of("toolResponse", Map.of("functionResponses", responses)));
            } finally {
                TenantContext.clear();
            }
        });
    }
}
