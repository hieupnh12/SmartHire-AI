package com.smarthire.tenant.aiInterview.realtime;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.io.ByteArrayOutputStream;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.WebSocket;
import java.nio.ByteBuffer;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.util.*;
import java.util.concurrent.CompletionStage;
import java.util.concurrent.atomic.AtomicBoolean;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;

/**
 * Server-side WebSocket bridge to Google Gemini Live API (BidiGenerateContent)
 * dedicated to natural conversational AI Interviews (Conversation Mode).
 */
public class InterviewConversationLiveBridge implements WebSocket.Listener {

    private static final Logger log = LoggerFactory.getLogger(InterviewConversationLiveBridge.class);
    private static final String GEMINI_LIVE_WS_URL =
            "wss://generativelanguage.googleapis.com/ws/google.ai.generativelanguage.v1beta.GenerativeService.BidiGenerateContent?key=";
    private static final HttpClient SHARED_HTTP_CLIENT = HttpClient.newBuilder()
            .connectTimeout(Duration.ofSeconds(15))
            .build();

    public interface ClientCallback {
        void onReady(String modelName);
        void onAudioChunk(byte[] pcm24kBytes);
        void onTranscript(String role, String text);
        void onInterrupted();
        void onTurnComplete();
        void onError(String code, String message);
        void onClosed(int statusCode, String reason);
    }

    private final ObjectMapper mapper;
    private final ClientCallback callback;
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
    private volatile boolean outputTranscribedInTurn = false;

    public InterviewConversationLiveBridge(
            ObjectMapper mapper,
            ClientCallback callback,
            String primaryModelName,
            String fallbackModelName,
            String voiceName,
            String systemInstruction
    ) {
        this.mapper = mapper;
        this.callback = callback;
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
                        log.warn("Failed to connect to Gemini Live interview model {}: {}", targetModel, err.getMessage());
                        if (tryFallback("connect error: " + err.getMessage())) {
                            return;
                        }
                        callback.onError("GEMINI_CONNECT_FAILED", "Không thể kết nối Gemini Live API: " + err.getMessage());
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
        if (!usingFallback.compareAndSet(false, true)) {
            return false;
        }
        log.warn("Gemini Live interview primary model '{}' unavailable ({}). Auto-falling back to '{}'.",
                primaryModelName, reason, fallbackModelName);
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
                "voiceConfig", Map.of(
                        "prebuiltVoiceConfig", Map.of("voiceName", voiceName)
                )
        ));

        Map<String, Object> setup = new LinkedHashMap<>();
        setup.put("model", normalizedModel);
        setup.put("generationConfig", generationConfig);
        setup.put("inputAudioTranscription", Map.of());
        setup.put("outputAudioTranscription", Map.of());
        setup.put("systemInstruction", Map.of(
                "parts", List.of(Map.of("text", systemInstruction))
        ));

        sendJsonToGemini(Map.of("setup", setup));
    }

    public void sendPcm16kAudio(byte[] pcmBytes) {
        if (closed.get() || !setupCompleted || geminiWs == null || pcmBytes == null || pcmBytes.length == 0) {
            return;
        }
        String base64 = Base64.getEncoder().encodeToString(pcmBytes);
        Map<String, Object> payload = Map.of(
                "realtimeInput", Map.of(
                        "audio", Map.of(
                                "mimeType", "audio/pcm;rate=16000",
                                "data", base64
                        )
                )
        );
        sendJsonToGemini(payload);
    }

    public void sendClientPrompt(String text) {
        if (closed.get() || !setupCompleted || geminiWs == null || text == null || text.isBlank()) {
            return;
        }
        Map<String, Object> payload = Map.of(
                "clientContent", Map.of(
                        "turns", List.of(Map.of(
                                "role", "user",
                                "parts", List.of(Map.of("text", text))
                        )),
                        "turnComplete", true
                )
        );
        sendJsonToGemini(payload);
    }

    public void close() {
        if (!closed.compareAndSet(false, true)) return;
        WebSocket ws = this.geminiWs;
        this.geminiWs = null;
        if (ws != null) {
            try {
                ws.sendClose(WebSocket.NORMAL_CLOSURE, "Candidate closed live interview voice");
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
            log.warn("Failed sending message to Gemini Live interview: {}", ex.getMessage());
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
        if (webSocket != this.geminiWs) {
            return null;
        }
        if (statusCode != WebSocket.NORMAL_CLOSURE) {
            log.warn("Gemini Live interview model '{}' closed abnormally: statusCode={}, reason={}", activeModelName, statusCode, reason);
            if (tryFallback("statusCode=" + statusCode + ", reason=" + reason)) {
                return null;
            }
            closed.set(true);
            callback.onError("GEMINI_CLOSED", "Gemini Live đóng kết nối (" + statusCode + "): " + (reason != null ? reason : ""));
        } else {
            closed.set(true);
        }
        callback.onClosed(statusCode, reason != null ? reason : "");
        return null;
    }

    @Override
    public void onError(WebSocket webSocket, Throwable error) {
        if (webSocket != this.geminiWs) {
            return;
        }
        log.error("Gemini Live interview WebSocket error on '{}': {}", activeModelName, error.getMessage());
        if (tryFallback("ws error: " + error.getMessage())) {
            return;
        }
        if (!closed.get()) {
            callback.onError("GEMINI_WS_ERROR", "Kết nối Gemini Live gặp lỗi: " + error.getMessage());
        }
    }

    private void handleGeminiMessage(String rawJson) {
        if (closed.get() || rawJson == null || rawJson.isBlank()) return;
        try {
            JsonNode root = mapper.readTree(rawJson);

            if (root.has("setupComplete")) {
                this.setupCompleted = true;
                log.info("Gemini Live interview setupComplete for model={}", activeModelName);
                callback.onReady(activeModelName);
                return;
            }

            JsonNode serverContent = root.path("serverContent");
            if (!serverContent.isMissingNode() && !serverContent.isNull()) {
                if (serverContent.path("interrupted").asBoolean(false)) {
                    callback.onInterrupted();
                }

                JsonNode inputTrans = serverContent.path("inputTranscription");
                if (!inputTrans.isMissingNode() && inputTrans.hasNonNull("text")) {
                    String t = inputTrans.path("text").asText("");
                    if (!t.isBlank()) {
                        callback.onTranscript("USER", t);
                    }
                }

                JsonNode outputTrans = serverContent.path("outputTranscription");
                if (!outputTrans.isMissingNode() && outputTrans.hasNonNull("text")) {
                    String t = outputTrans.path("text").asText("");
                    if (!t.isBlank()) {
                        outputTranscribedInTurn = true;
                        callback.onTranscript("ASSISTANT", t);
                    }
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
                        } else if (!outputTranscribedInTurn && !part.path("thought").asBoolean(false) && part.hasNonNull("text")) {
                            String t = part.path("text").asText("");
                            if (!t.isBlank()) {
                                callback.onTranscript("ASSISTANT", t);
                            }
                        }
                    }
                }

                if (serverContent.path("turnComplete").asBoolean(false)) {
                    outputTranscribedInTurn = false;
                    callback.onTurnComplete();
                }
            }
        } catch (Exception ex) {
            log.warn("Failed parsing Gemini Live interview server frame: {}", ex.getMessage());
        }
    }
}
