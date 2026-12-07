package com.smarthire.tenant.aiInterview.service;

import com.smarthire.common.exception.BusinessException;
import com.smarthire.config.ai.DynamicAiConfigProvider;
import com.smarthire.domain.master.entity.AiModelConfig;
import com.smarthire.domain.master.repository.AiModelConfigRepository;
import java.util.Optional;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;

/**
 * Resolves Gemini Live API configuration for natural conversational AI interviews.
 * Uses Master DB ai_provider_keys (GEMINI) and optional ai_model_configs (INTERVIEW_CONVERSATION_LIVE),
 * falling back to application defaults matching the Super Admin Live Voice assistant.
 */
@Service
public class InterviewConversationLiveConfigService {

    public static final String LIVE_TASK_TYPE = "INTERVIEW_CONVERSATION_LIVE";
    public static final String PROVIDER_GEMINI = "GEMINI";

    public record ResolvedLiveConfig(
            String apiKey,
            String modelName,
            String fallbackModelName,
            String voiceName
    ) {}

    private final DynamicAiConfigProvider aiConfigProvider;
    private final AiModelConfigRepository modelConfigRepository;
    private final String defaultLiveModel;
    private final String defaultFallbackLiveModel;
    private final String defaultVoiceName;

    public InterviewConversationLiveConfigService(
            DynamicAiConfigProvider aiConfigProvider,
            AiModelConfigRepository modelConfigRepository,
            @Value("${app.ai.interview-conversation.live-model:gemini-4-live}") String defaultLiveModel,
            @Value("${app.ai.interview-conversation.live-fallback-model:gemini-2.5-flash-native-audio-preview-09-2025}") String defaultFallbackLiveModel,
            @Value("${app.ai.interview-conversation.voice-name:Aoede}") String defaultVoiceName
    ) {
        this.aiConfigProvider = aiConfigProvider;
        this.modelConfigRepository = modelConfigRepository;
        this.defaultLiveModel = defaultLiveModel;
        this.defaultFallbackLiveModel = defaultFallbackLiveModel;
        this.defaultVoiceName = defaultVoiceName;
    }

    public String resolveModelName() {
        try {
            Optional<AiModelConfig> opt = modelConfigRepository.findByTaskType(LIVE_TASK_TYPE);
            if (opt.isPresent()
                    && !Boolean.FALSE.equals(opt.get().getIsActive())
                    && opt.get().getModelName() != null
                    && !opt.get().getModelName().isBlank()) {
                return opt.get().getModelName().trim();
            }
        } catch (Exception ignored) {
            // Fall back to default model if optional config row is absent
        }
        return defaultLiveModel;
    }

    public String resolveFallbackModelName() {
        try {
            Optional<AiModelConfig> opt = modelConfigRepository.findByTaskType(LIVE_TASK_TYPE);
            if (opt.isPresent()
                    && !Boolean.FALSE.equals(opt.get().getIsActive())
                    && opt.get().getFailoverModel() != null
                    && !opt.get().getFailoverModel().isBlank()) {
                return opt.get().getFailoverModel().trim();
            }
        } catch (Exception ignored) {
            // Fall back to default fallback model
        }
        return defaultFallbackLiveModel;
    }

    public ResolvedLiveConfig resolveRequiredLiveConfig() {
        String apiKey = aiConfigProvider.resolveApiKeyForProvider(PROVIDER_GEMINI);
        if (apiKey == null || apiKey.isBlank()) {
            throw new BusinessException(
                    "Chưa có Gemini API Key hoạt động trong Master DB (ai_provider_keys).",
                    HttpStatus.SERVICE_UNAVAILABLE,
                    "AI_INTERVIEW_SPEECH_UNAVAILABLE"
            );
        }
        return new ResolvedLiveConfig(
                apiKey.trim(),
                resolveModelName(),
                resolveFallbackModelName(),
                defaultVoiceName
        );
    }
}
