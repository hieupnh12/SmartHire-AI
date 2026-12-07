package com.smarthire.config.ai;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.math.BigDecimal;
import java.util.List;
import org.springframework.http.MediaType;
import org.springframework.web.client.RestClient;

/**
 * Shared HTTP client for Anthropic Messages API and compatible gateways (e.g. {@code ANTHROPIC_AUTH_TOKEN} proxies).
 */
public final class AnthropicMessagesClient {

    public static final String DEFAULT_ENDPOINT = "https://api.anthropic.com/v1/messages";
    public static final String ANTHROPIC_VERSION = "2023-06-01";

    public record ChatMessage(String role, String content) {}

    public record CompletionResult(String text, long inputTokens, long outputTokens, String rawResponse) {}

    private AnthropicMessagesClient() {}

    public static boolean isAnthropic(String provider) {
        return provider != null && "ANTHROPIC".equalsIgnoreCase(provider.trim());
    }

    public static String normalizeEndpoint(String endpointUrl) {
        String target = (endpointUrl != null && !endpointUrl.isBlank())
                ? endpointUrl.trim().replaceAll("/+$", "")
                : DEFAULT_ENDPOINT;
        if (!target.endsWith("/messages")) {
            target = target.endsWith("/v1") ? target + "/messages" : target + "/v1/messages";
        }
        return target;
    }

    public static CompletionResult complete(
            RestClient restClient,
            ObjectMapper mapper,
            String endpointUrl,
            String apiKey,
            String model,
            String systemPrompt,
            List<ChatMessage> messages,
            BigDecimal temperature,
            Integer maxTokens) throws Exception {
        String targetUrl = normalizeEndpoint(endpointUrl);
        int effectiveMaxTokens = maxTokens != null && maxTokens > 0 ? maxTokens : 4096;

        var payload = mapper.createObjectNode();
        payload.put("model", model);
        payload.put("max_tokens", effectiveMaxTokens);
        if (temperature != null) {
            payload.put("temperature", temperature);
        }
        if (systemPrompt != null && !systemPrompt.isBlank()) {
            payload.put("system", systemPrompt.trim());
        }

        var msgArray = payload.putArray("messages");
        if (messages != null) {
            for (ChatMessage msg : messages) {
                if (msg == null || msg.content() == null) continue;
                String role = "assistant".equalsIgnoreCase(msg.role()) ? "assistant" : "user";
                // Anthropic requires the first message to have role "user".
                if (msgArray.isEmpty() && "assistant".equals(role)) {
                    msgArray.addObject().put("role", "user").put("content", "Continue the interview.");
                }
                if (!msgArray.isEmpty()) {
                    var last = (com.fasterxml.jackson.databind.node.ObjectNode) msgArray.get(msgArray.size() - 1);
                    if (role.equals(last.path("role").asText())) {
                        last.put("content", last.path("content").asText("") + "\n" + msg.content());
                        continue;
                    }
                }
                msgArray.addObject().put("role", role).put("content", msg.content());
            }
        }
        if (msgArray.isEmpty()) {
            msgArray.addObject().put("role", "user").put("content", "ping");
        }

        String trimmedKey = apiKey == null ? "" : apiKey.trim();
        var spec = restClient.post()
                .uri(targetUrl)
                .header("x-api-key", trimmedKey)
                .header("anthropic-version", ANTHROPIC_VERSION);
        if (!targetUrl.contains("api.anthropic.com")) {
            spec = spec.header("Authorization", "Bearer " + trimmedKey);
        }

        String rawResponse = spec.contentType(MediaType.APPLICATION_JSON)
                .body(mapper.writeValueAsString(payload))
                .retrieve()
                .body(String.class);

        if (rawResponse == null || rawResponse.isBlank()) {
            throw new IllegalStateException("Anthropic API returned an empty response");
        }

        JsonNode root = mapper.readTree(rawResponse);
        StringBuilder text = new StringBuilder();
        JsonNode content = root.path("content");
        if (content.isArray()) {
            for (JsonNode block : content) {
                if ("text".equals(block.path("type").asText("text")) && block.has("text")) {
                    text.append(block.path("text").asText(""));
                }
            }
        }
        long inputTokens = root.path("usage").path("input_tokens").asLong(0L);
        long outputTokens = root.path("usage").path("output_tokens").asLong(0L);

        return new CompletionResult(text.toString(), inputTokens, outputTokens, rawResponse);
    }
}

