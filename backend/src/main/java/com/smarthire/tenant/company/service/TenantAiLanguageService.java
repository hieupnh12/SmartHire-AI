package com.smarthire.tenant.company.service;

import com.smarthire.common.exception.BusinessException;
import com.smarthire.common.redis.RedisKeys;
import com.smarthire.common.redis.RedisService;
import com.smarthire.domain.master.entity.TenantInfo;
import com.smarthire.domain.master.repository.TenantInfoRepository;
import com.smarthire.multitenancy.context.TenantContext;
import com.smarthire.tenant.company.dto.TenantAiSettingsDto.AiSettingsResponse;
import com.smarthire.tenant.company.dto.TenantAiSettingsDto.UpdateAiSettingsRequest;
import java.time.Duration;
import java.util.Locale;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Slf4j
@Service
@RequiredArgsConstructor
public class TenantAiLanguageService {

    public static final String DEFAULT_LANGUAGE = "vi";
    private static final Duration CACHE_TTL = Duration.ofHours(6);

    private final TenantInfoRepository tenantInfoRepository;
    private final RedisService redisService;

    @Transactional(transactionManager = "masterTransactionManager", readOnly = true)
    public AiSettingsResponse getSettings() {
        return new AiSettingsResponse(currentLanguageCode());
    }

    @Transactional(transactionManager = "masterTransactionManager")
    public AiSettingsResponse updateSettings(UpdateAiSettingsRequest request) {
        String normalized = normalizeCode(request.aiLanguage());
        TenantInfo tenant = resolveTenant(requireTenantIdentifier());
        tenant.setAiLanguage(normalized);
        TenantInfo saved = tenantInfoRepository.save(tenant);
        cacheLanguage(saved.getCode(), normalized);
        if (saved.getSubdomain() != null && !saved.getSubdomain().equalsIgnoreCase(saved.getCode())) {
            cacheLanguage(saved.getSubdomain(), normalized);
        }
        log.info("Updated AI language for tenant '{}' to '{}'", saved.getCode(), normalized);
        return new AiSettingsResponse(normalized);
    }

    /** Returns normalized tenant AI language code ("vi", "en", or "ja"), falling back to "vi". */
    @Transactional(transactionManager = "masterTransactionManager", readOnly = true)
    public String currentLanguageCode() {
        String identifier = TenantContext.getCurrentTenant();
        if (identifier == null || identifier.isBlank()) {
            return DEFAULT_LANGUAGE;
        }
        String key = identifier.trim().toLowerCase(Locale.ROOT);
        try {
            String cached = redisService.get(RedisKeys.tenantAiLanguage(key)).orElse(null);
            if (cached != null && !cached.isBlank()) {
                return normalizeCode(cached);
            }
        } catch (RuntimeException ex) {
            log.debug("Redis unavailable while reading AI language for '{}': {}", key, ex.getMessage());
        }

        String code = tenantInfoRepository.findByCode(key)
                .or(() -> tenantInfoRepository.findBySubdomain(key))
                .map(TenantInfo::getAiLanguage)
                .map(TenantAiLanguageService::normalizeCode)
                .orElse(DEFAULT_LANGUAGE);
        cacheLanguage(key, code);
        return code;
    }

    /** Returns prompt-friendly English language name ("Vietnamese", "English", "Japanese"). */
    public String languageName() {
        return languageName(currentLanguageCode());
    }

    public static String languageName(String code) {
        return switch (normalizeCode(code)) {
            case "en" -> "English";
            case "ja" -> "Japanese";
            default -> "Vietnamese";
        };
    }

    public static String normalizeCode(String raw) {
        if (raw == null || raw.isBlank()) return DEFAULT_LANGUAGE;
        String lower = raw.trim().toLowerCase(Locale.ROOT);
        return switch (lower) {
            case "en", "english" -> "en";
            case "ja", "jp", "japanese" -> "ja";
            default -> "vi";
        };
    }

    private void cacheLanguage(String tenantKey, String code) {
        try {
            redisService.set(RedisKeys.tenantAiLanguage(tenantKey), code, CACHE_TTL);
        } catch (RuntimeException ex) {
            log.debug("Redis unavailable while caching AI language for '{}': {}", tenantKey, ex.getMessage());
        }
    }

    private String requireTenantIdentifier() {
        String identifier = TenantContext.getCurrentTenant();
        if (identifier == null || identifier.isBlank()) {
            throw new BusinessException("Tenant context is required", HttpStatus.BAD_REQUEST, "TENANT_REQUIRED");
        }
        return identifier.trim().toLowerCase(Locale.ROOT);
    }

    private TenantInfo resolveTenant(String normalized) {
        return tenantInfoRepository.findByCode(normalized)
                .or(() -> tenantInfoRepository.findBySubdomain(normalized))
                .orElseThrow(() -> new BusinessException(
                        "Company profile not found for tenant '" + normalized + "'",
                        HttpStatus.NOT_FOUND,
                        "TENANT_NOT_FOUND"));
    }
}
