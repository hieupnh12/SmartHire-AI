package com.smarthire.tenant.notification.service;

import com.google.auth.oauth2.GoogleCredentials;
import com.google.firebase.FirebaseApp;
import com.google.firebase.FirebaseOptions;
import com.google.firebase.messaging.AndroidConfig;
import com.google.firebase.messaging.AndroidNotification;
import com.google.firebase.messaging.ApnsConfig;
import com.google.firebase.messaging.Aps;
import com.google.firebase.messaging.FirebaseMessaging;
import com.google.firebase.messaging.FirebaseMessagingException;
import com.google.firebase.messaging.Message;
import com.google.firebase.messaging.MessagingErrorCode;
import com.google.firebase.messaging.Notification;
import com.smarthire.domain.tenant.entity.CandidateDeviceToken;
import com.smarthire.domain.tenant.repository.CandidateDeviceTokenRepository;
import jakarta.annotation.PostConstruct;
import java.io.ByteArrayInputStream;
import java.io.FileInputStream;
import java.io.IOException;
import java.io.InputStream;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.core.io.ClassPathResource;
import org.springframework.stereotype.Service;
import org.springframework.util.StringUtils;

@Service
public class FcmPushService {

    private static final Logger log = LoggerFactory.getLogger(FcmPushService.class);
    private static final String ANDROID_CHANNEL_ID = "smarthire_high_importance_v2";

    private final CandidateDeviceTokenRepository tokenRepository;

    @Value("${app.firebase.credentials-path:}")
    private String credentialsPath;

    @Value("${app.firebase.credentials-json:}")
    private String credentialsJson;

    private volatile boolean configured = false;

    public FcmPushService(CandidateDeviceTokenRepository tokenRepository) {
        this.tokenRepository = tokenRepository;
    }

    @PostConstruct
    public void init() {
        try {
            if (!FirebaseApp.getApps().isEmpty()) {
                configured = true;
                return;
            }

            GoogleCredentials credentials = resolveCredentials();
            if (credentials == null) {
                log.warn("Firebase Admin SDK not configured (set FIREBASE_CREDENTIALS_PATH or FIREBASE_CREDENTIALS_JSON, or place firebase-service-account.json on classpath). Mobile FCM push is disabled.");
                return;
            }

            FirebaseOptions options = FirebaseOptions.builder()
                    .setCredentials(credentials)
                    .build();
            FirebaseApp.initializeApp(options);
            configured = true;
            log.info("Firebase Admin SDK initialized successfully for FCM push notifications.");
        } catch (Exception ex) {
            log.warn("Failed to initialize Firebase Admin SDK: {}", ex.getMessage());
        }
    }

    public boolean isConfigured() {
        return configured;
    }

    public record FcmSendReport(
            boolean configured,
            int tokenCount,
            int sentCount,
            int failedCount,
            List<String> errors) {}

    public void sendToCandidate(Long candidateId, String title, String body, Map<String, String> data) {
        sendToCandidateWithReport(candidateId, title, body, data);
    }

    public FcmSendReport sendToCandidateWithReport(Long candidateId, String title, String body, Map<String, String> data) {
        if (!configured || candidateId == null) {
            return new FcmSendReport(configured, 0, 0, 0, List.of());
        }
        List<CandidateDeviceToken> tokens = tokenRepository.findByCandidate_Id(candidateId);
        if (tokens.isEmpty()) {
            return new FcmSendReport(true, 0, 0, 0, List.of());
        }

        String safeTitle = StringUtils.hasText(title) ? title : "SmarthireAI";
        String safeBody = body != null ? body : "";
        int sentCount = 0;
        int failedCount = 0;
        List<String> errors = new ArrayList<>();

        for (CandidateDeviceToken deviceToken : tokens) {
            String fcmToken = deviceToken.getFcmToken();
            if (!StringUtils.hasText(fcmToken)) continue;

            try {
                Message.Builder builder = Message.builder()
                        .setToken(fcmToken)
                        .setNotification(Notification.builder()
                                .setTitle(safeTitle)
                                .setBody(safeBody)
                                .build())
                        .setAndroidConfig(AndroidConfig.builder()
                                .setPriority(AndroidConfig.Priority.HIGH)
                                .setNotification(AndroidNotification.builder()
                                        .setChannelId(ANDROID_CHANNEL_ID)
                                        .setSound("default")
                                        .build())
                                .build())
                        .setApnsConfig(ApnsConfig.builder()
                                .setAps(Aps.builder()
                                        .setSound("default")
                                        .build())
                                .build());

                if (data != null && !data.isEmpty()) {
                    data.forEach((key, value) -> {
                        if (StringUtils.hasText(key) && value != null) {
                            builder.putData(key, value);
                        }
                    });
                }

                String messageId = FirebaseMessaging.getInstance().send(builder.build());
                sentCount++;
                log.debug("Sent FCM push {} to candidate {}", messageId, candidateId);
            } catch (FirebaseMessagingException ex) {
                failedCount++;
                MessagingErrorCode code = ex.getMessagingErrorCode();
                errors.add(code != null ? code.name() + ": " + ex.getMessage() : ex.getMessage());
                if (code == MessagingErrorCode.UNREGISTERED || code == MessagingErrorCode.INVALID_ARGUMENT) {
                    log.info("Removing stale FCM token for candidate {} ({})", candidateId, code);
                    try {
                        tokenRepository.deleteByFcmToken(fcmToken);
                    } catch (Exception ignored) {
                    }
                } else {
                    log.warn("FCM push failed for candidate {}: {} ({})", candidateId, ex.getMessage(), code);
                }
            } catch (Exception ex) {
                failedCount++;
                errors.add(ex.getMessage());
                log.warn("Unexpected FCM push error for candidate {}: {}", candidateId, ex.getMessage());
            }
        }
        return new FcmSendReport(true, tokens.size(), sentCount, failedCount, List.copyOf(errors));
    }

    private GoogleCredentials resolveCredentials() throws IOException {
        if (StringUtils.hasText(credentialsJson)) {
            try (InputStream stream = new ByteArrayInputStream(credentialsJson.trim().getBytes(StandardCharsets.UTF_8))) {
                return GoogleCredentials.fromStream(stream);
            }
        }
        if (StringUtils.hasText(credentialsPath)) {
            String path = credentialsPath.trim();
            if (path.startsWith("classpath:")) {
                ClassPathResource res = new ClassPathResource(path.substring("classpath:".length()));
                if (res.exists()) {
                    try (InputStream stream = res.getInputStream()) {
                        return GoogleCredentials.fromStream(stream);
                    }
                }
            } else {
                try (InputStream stream = new FileInputStream(path)) {
                    return GoogleCredentials.fromStream(stream);
                }
            }
        }
        ClassPathResource defaultRes = new ClassPathResource("firebase-service-account.json");
        if (defaultRes.exists()) {
            try (InputStream stream = defaultRes.getInputStream()) {
                return GoogleCredentials.fromStream(stream);
            }
        }
        String envPath = System.getenv("GOOGLE_APPLICATION_CREDENTIALS");
        if (StringUtils.hasText(envPath)) {
            return GoogleCredentials.getApplicationDefault();
        }
        return null;
    }
}

