package com.smarthire.tenant.notification.service;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.smarthire.domain.tenant.event.CandidateNotificationCreated;
import java.util.LinkedHashMap;
import java.util.Map;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.stereotype.Component;
import org.springframework.transaction.event.TransactionPhase;
import org.springframework.transaction.event.TransactionalEventListener;
import org.springframework.util.StringUtils;

/**
 * Pushes every persisted candidate notification to registered mobile devices via FCM after DB commit.
 */
@Component
public class CandidateFcmPushListener {

    private static final Logger log = LoggerFactory.getLogger(CandidateFcmPushListener.class);

    private final ObjectProvider<FcmPushService> fcmPush;
    private final ObjectMapper json;

    public CandidateFcmPushListener(ObjectProvider<FcmPushService> fcmPush, ObjectMapper json) {
        this.fcmPush = fcmPush;
        this.json = json;
    }

    @TransactionalEventListener(phase = TransactionPhase.AFTER_COMMIT, fallbackExecution = true)
    public void onCandidateNotification(CandidateNotificationCreated event) {
        if (event == null || event.candidateId() == null) {
            return;
        }
        FcmPushService pushService = fcmPush.getIfAvailable();
        if (pushService == null || !pushService.isConfigured()) {
            return;
        }
        try {
            pushService.sendToCandidate(
                    event.candidateId(),
                    event.title(),
                    event.body(),
                    buildFcmData(event));
        } catch (Exception ex) {
            log.warn("FCM push skipped for candidate {} ({}): {}", event.candidateId(), event.type(), ex.getMessage());
        }
    }

    Map<String, String> buildFcmData(CandidateNotificationCreated event) {
        Map<String, String> data = new LinkedHashMap<>();
        if (StringUtils.hasText(event.type())) {
            data.put("type", event.type());
        }
        if (StringUtils.hasText(event.title())) {
            data.put("title", event.title());
        }
        if (StringUtils.hasText(event.body())) {
            data.put("body", event.body());
        }
        if (StringUtils.hasText(event.payloadJson())) {
            data.put("payloadJson", event.payloadJson());
            try {
                JsonNode node = json.readTree(event.payloadJson());
                if (node.isObject()) {
                    putIfText(data, "path", node.get("path"));
                    putIfScalar(data, "applicationId", node.get("applicationId"));
                    putIfScalar(data, "jobId", node.get("jobId"));
                    putIfScalar(data, "interviewId", node.get("interviewId"));
                    putIfScalar(data, "aiInterviewId", node.get("aiInterviewId"));
                    putIfScalar(data, "testId", node.get("testId"));
                }
            } catch (Exception ignored) {
                // Keep raw payloadJson when optional JSON parsing fails.
            }
        }
        return data;
    }

    private static void putIfText(Map<String, String> data, String key, JsonNode node) {
        if (node != null && node.isTextual() && StringUtils.hasText(node.asText())) {
            data.put(key, node.asText().trim());
        }
    }

    private static void putIfScalar(Map<String, String> data, String key, JsonNode node) {
        if (node != null && !node.isNull() && !node.isContainerNode()) {
            String text = node.asText();
            if (StringUtils.hasText(text)) {
                data.put(key, text);
            }
        }
    }
}

