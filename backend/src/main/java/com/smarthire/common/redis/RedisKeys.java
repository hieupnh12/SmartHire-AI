package com.smarthire.common.redis;

/**
 * Canonical Redis key patterns for SmartHire-AI.
 * See docs/architecture/ASYNC_AND_CACHE.md
 */
public final class RedisKeys {
    public static String assessmentGeneration(String tenant, String id) {
        return "assessment:bank-generation:" + tenant + ":" + id;
    }

    private RedisKeys() {
    }

    public static String jobList(String filterHash) {
        return "cache:jobs:list:" + filterHash;
    }

    public static String dashboardSummary(Long orgOrUserId) {
        return "cache:dashboard:summary:" + orgOrUserId;
    }

    public static String emailOtp(Long userId) {
        return "otp:email:" + userId;
    }

    public static String jwtBlacklist(String jti) {
        return "auth:jwt:blacklist:" + jti;
    }

    public static String refreshSession(Long userId, String tokenId) {
        return "auth:refresh:" + userId + ":" + tokenId;
    }

    public static String rateLimit(String route, String identity) {
        return "ratelimit:" + route + ":" + identity;
    }

    public static String matchScore(Long jobId, Long cvId) {
        return "match:job:" + jobId + ":cv:" + cvId;
    }

    public static String cvAnalyzeLock(Long cvId) {
        return "lock:cv:analyze:" + cvId;
    }

    public static String githubAnalyzeLock(Long cvId) {
        return "lock:github:analyze:" + cvId;
    }

    public static String githubUserProfile(String owner) {
        String normalized = owner == null ? "" : owner.trim().toLowerCase();
        return "cache:github:user:" + normalized;
    }

    public static String masterRefreshSession(String tokenId) {
        return "auth:master:refresh:" + tokenId;
    }

    public static String interviewVoiceTicket(String ticket) { return "interview:voice:ticket:" + ticket; }

    public static String interviewConversationLiveTicket(String ticket) { return "interview:conversation:live:ticket:" + ticket; }

    public static String masterAssistantLiveTicket(String ticket) { return "master:assistant:live:ticket:" + ticket; }

    public static String candidateAssistantLiveTicket(String ticket) { return "candidate:assistant:live:ticket:" + ticket; }

    public static String interviewSpeech(String tenant, Long messageId) {
        String t = (tenant == null ? "default" : tenant.trim().toLowerCase());
        return "cache:interview:speech:" + t + ":" + messageId;
    }

    public static String aiTaskConfig(String taskType) {
        return "cache:ai:config:" + (taskType == null ? "DEFAULT" : taskType.trim().toUpperCase());
    }

    public static String aiProviderKey(String provider) {
        return "cache:ai:key:" + (provider == null ? "DEFAULT" : provider.trim().toUpperCase());
    }

    public static String aiModelCooldown(String provider, String modelName) {
        String p = (provider == null ? "DEFAULT" : provider.trim().toUpperCase());
        String m = (modelName == null ? "default" : modelName.trim().toLowerCase());
        return "ai:cooldown:" + p + ":" + m;
    }

    public static String aiRateLimitConfig() {
        return "cache:ai:ratelimit:config";
    }

    public static String aiTenantRpmWindow(String tenantCode, String minuteBucket) {
        String t = (tenantCode == null ? "default" : tenantCode.trim().toLowerCase());
        return "ratelimit:ai:rpm:" + t + ":" + minuteBucket;
    }

    public static String aiTenantTpmWindow(String tenantCode, String minuteBucket) {
        String t = (tenantCode == null ? "default" : tenantCode.trim().toLowerCase());
        return "ratelimit:ai:tpm:" + t + ":" + minuteBucket;
    }

    public static String masterLoginFailedAttempts(String email) {
        return "ratelimit:master:login:failed:" + (email == null ? "" : email.trim().toLowerCase());
    }

    public static String landingPage(String tenantCode) {
        return "cache:landing:" + (tenantCode == null ? "default" : tenantCode.trim().toLowerCase());
    }

    public static String tenantAiLanguage(String tenantCode) {
        return "cache:ai:language:" + (tenantCode == null ? "default" : tenantCode.trim().toLowerCase());
    }

    public static String tenantRefreshSession(String tokenId) {
        return "auth:tenant:refresh:" + tokenId;
    }

    public static String tenantLoginFailedAttempts(String tenantId, String email) {
        String t = (tenantId == null ? "default" : tenantId.trim().toLowerCase());
        String e = (email == null ? "" : email.trim().toLowerCase());
        return "ratelimit:tenant:" + t + ":login:failed:" + e;
    }

    public static String tenantPasswordResetOtp(String tenantId, String email) {
        String t = (tenantId == null ? "default" : tenantId.trim().toLowerCase());
        String e = (email == null ? "" : email.trim().toLowerCase());
        return "otp:tenant:" + t + ":password-reset:" + e;
    }
}

