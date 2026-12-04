package com.smarthire.master.assistant.service;

import com.smarthire.common.exception.BusinessException;
import com.smarthire.config.ai.DynamicAiConfigProvider;
import com.smarthire.domain.master.entity.AiModelConfig;
import com.smarthire.domain.master.repository.AiModelConfigRepository;
import com.smarthire.master.assistant.dto.AssistantStatusResponse;
import java.util.Optional;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;

@Service
public class MasterAssistantLiveConfigService {

    public static final String LIVE_TASK_TYPE = "PLATFORM_ASSISTANT_LIVE";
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

    public MasterAssistantLiveConfigService(
            DynamicAiConfigProvider aiConfigProvider,
            AiModelConfigRepository modelConfigRepository,
            @Value("${app.ai.master-assistant.live-model:gemini-4-live}") String defaultLiveModel,
            @Value("${app.ai.master-assistant.live-fallback-model:gemini-2.5-flash-native-audio-preview-09-2025}") String defaultFallbackLiveModel,
            @Value("${app.ai.master-assistant.voice-name:Aoede}") String defaultVoiceName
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
                    "Chưa có Gemini API Key hoạt động trong Master DB (ai_provider_keys). Vui lòng cấu hình trong AI Management.",
                    HttpStatus.SERVICE_UNAVAILABLE,
                    "GEMINI_KEY_MISSING"
            );
        }
        return new ResolvedLiveConfig(apiKey.trim(), resolveModelName(), resolveFallbackModelName(), defaultVoiceName);
    }

    public AssistantStatusResponse getStatus() {
        String apiKey = aiConfigProvider.resolveApiKeyForProvider(PROVIDER_GEMINI);
        String model = resolveModelName();
        boolean available = apiKey != null && !apiKey.isBlank();
        return new AssistantStatusResponse(
                available,
                PROVIDER_GEMINI,
                model,
                available
                        ? "Gemini Live Voice sẵn sàng (sử dụng API Key từ Master DB)."
                        : "Chưa tìm thấy Gemini API Key đang hoạt động trong Master DB."
        );
    }
}
