package com.smarthire.master.subscription.service;

import com.smarthire.common.exception.BusinessException;
import com.smarthire.domain.master.entity.SubscriptionPlan;
import com.smarthire.domain.master.entity.TenantInfo;
import com.smarthire.domain.master.entity.TenantSubscription;
import com.smarthire.domain.master.repository.SubscriptionPlanRepository;
import com.smarthire.domain.master.repository.TenantInfoRepository;
import com.smarthire.domain.master.repository.TenantSubscriptionRepository;
import com.smarthire.master.notification.service.SubscriptionLifecycleNotificationService;
import com.smarthire.master.subscription.dto.*;
import com.smarthire.master.subscription.mapper.SubscriptionPlanMapper;
import com.smarthire.multitenancy.quota.TenantQuotaRedisService;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.HttpStatus;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.transaction.support.TransactionSynchronization;
import org.springframework.transaction.support.TransactionSynchronizationManager;
import org.springframework.util.StringUtils;

import java.math.BigDecimal;
import java.time.LocalDateTime;
import java.util.ArrayList;
import java.util.List;
import java.util.Set;
import java.util.stream.Collectors;

@Service
@RequiredArgsConstructor
@Slf4j
public class MasterSubscriptionService {

    public static final int DEFAULT_GRACE_PERIOD_DAYS = 5;
    private static final int MAX_PLAN_CODE_LENGTH = 64;
    private static final Set<String> ALLOWED_PLAN_STATUSES = Set.of("ACTIVE", "INACTIVE", "ARCHIVED");
    private static final Set<String> ALLOWED_SUBSCRIPTION_STATUSES = Set.of(
            "TRIAL", "PENDING", "ACTIVE", "PAST_DUE", "SUSPENDED", "CANCELED", "EXPIRED"
    );

    private final SubscriptionPlanRepository planRepository;
    private final SubscriptionPlanMapper planMapper;

    @Autowired(required = false)
    private TenantSubscriptionRepository subscriptionRepository;

    @Autowired(required = false)
    private TenantInfoRepository tenantInfoRepository;

    @Autowired(required = false)
    private TenantQuotaRedisService quotaRedisService;

    @Autowired(required = false)
    private SubscriptionLifecycleNotificationService lifecycleNotificationService;

    @Transactional(transactionManager = "masterTransactionManager", readOnly = true)
    public List<SubscriptionPlanResponse> getAllPlans() {
        return planRepository.findAll().stream()
                .map(this::enrichPlanResponse)
                .collect(Collectors.toList());
    }

    @Transactional(transactionManager = "masterTransactionManager", readOnly = true)
    public SubscriptionPlanResponse getPlanById(Long id) {
        SubscriptionPlan plan = planRepository.findById(id)
                .orElseThrow(() -> new IllegalArgumentException("Subscription plan not found: " + id));
        return enrichPlanResponse(plan);
    }

    @Transactional("masterTransactionManager")
    public SubscriptionPlanResponse createPlan(CreateSubscriptionPlanRequest request) {
        String normalizedCode = request.getCode().trim().toUpperCase();
        if (planRepository.findByCode(normalizedCode).isPresent()) {
            throw new IllegalArgumentException("Plan code '" + normalizedCode + "' already exists.");
        }
        SubscriptionPlan plan = planMapper.toEntity(request);
        plan.setCode(normalizedCode);
        if (plan.getPriceYearly() == null) {
            plan.setPriceYearly(BigDecimal.ZERO);
        }
        if (plan.getVersion() == null || plan.getVersion() < 1) {
            plan.setVersion(1);
        }
        plan.setCustom(Boolean.TRUE.equals(request.getCustom()) || request.getTargetTenantId() != null);
        plan.setTargetTenantId(request.getTargetTenantId());
        plan.setArchived(false);
        plan.setStatus("ACTIVE");
        plan = planRepository.save(plan);
        return enrichPlanResponse(plan);
    }

    /**
     * Tier 1 Immutability & Versioning (Grandfathering):
     * - If the plan has active/historical tenant subscriptions, DO NOT overwrite in-place.
     *   Instead, archive the old version (Plan V1) so existing tenants keep their contracted pricing/quotas,
     *   and create a new version (Plan V2) with the canonical code for new sales.
     * - If no tenant has ever subscribed to this plan, update in-place.
     */
    @Transactional("masterTransactionManager")
    public SubscriptionPlanResponse updatePlan(Long id, UpdateSubscriptionPlanRequest request) {
        SubscriptionPlan existing = planRepository.findById(id)
                .orElseThrow(() -> new IllegalArgumentException("Subscription plan not found: " + id));

        if (isSupersededPlan(existing)) {
            throw new BusinessException(
                    "Không thể cập nhật hoặc phát hành phiên bản mới từ gói đã bị thay thế. Vui lòng thao tác trên phiên bản mới nhất hoặc tạo gói riêng.",
                    HttpStatus.CONFLICT,
                    "PLAN_SUPERSEDED"
            );
        }
        if (existing.isArchived() || "ARCHIVED".equalsIgnoreCase(existing.getStatus())) {
            throw new BusinessException(
                    "Gói dịch vụ đang ở trạng thái Lưu trữ. Vui lòng mở bán lại trước khi chỉnh sửa hoặc tạo gói riêng.",
                    HttpStatus.CONFLICT,
                    "PLAN_ARCHIVED_IMMUTABLE"
            );
        }

        boolean hasSubscribers = subscriptionRepository != null && subscriptionRepository.existsByPlanId(id);

        if (hasSubscribers) {
            String canonicalCode = existing.getCode();
            int currentVersion = existing.getVersion() != null ? existing.getVersion() : 1;
            String archivedCode = buildArchivedPlanCode(canonicalCode, currentVersion, existing.getId());

            existing.setCode(archivedCode);
            existing.setArchived(true);
            existing.setStatus("ARCHIVED");
            planRepository.saveAndFlush(existing);

            SubscriptionPlan nextVersion = SubscriptionPlan.builder()
                    .code(canonicalCode)
                    .name(request.getName())
                    .description(request.getDescription())
                    .priceYearly(request.getPriceYearly() != null ? request.getPriceYearly() : BigDecimal.ZERO)
                    .maxJobs(request.getMaxJobs())
                    .maxCvParses(request.getMaxCvParses())
                    .maxAiInterviewHours(request.getMaxAiInterviewHours())
                    .maxStorageGb(request.getMaxStorageGb())
                    .maxProctoringHours(request.getMaxProctoringHours())
                    .videoRetentionDays(request.getVideoRetentionDays())
                    .featuresJson(request.getFeaturesJson() != null ? request.getFeaturesJson() : existing.getFeaturesJson())
                    .version(currentVersion + 1)
                    .parentPlanId(existing.getId())
                    .custom(existing.isCustom())
                    .targetTenantId(existing.getTargetTenantId())
                    .archived(false)
                    .status("ACTIVE")
                    .build();

            nextVersion = planRepository.save(nextVersion);
            log.info("Archived plan {} (v{}) as {} and created new version v{} (id={}) to protect existing subscribers (Grandfathering)",
                    canonicalCode, currentVersion, archivedCode, nextVersion.getVersion(), nextVersion.getId());
            return enrichPlanResponse(nextVersion);
        }

        planMapper.updateEntity(request, existing);
        existing = planRepository.save(existing);
        if (quotaRedisService != null) {
            quotaRedisService.evictAllTenantPlanCaches();
        }
        return enrichPlanResponse(existing);
    }

    @Transactional("masterTransactionManager")
    public SubscriptionPlanResponse updatePlanStatus(Long id, String status) {
        SubscriptionPlan existing = planRepository.findById(id)
                .orElseThrow(() -> new IllegalArgumentException("Subscription plan not found: " + id));

        String normalized = status != null ? status.trim().toUpperCase() : "ACTIVE";
        if (!ALLOWED_PLAN_STATUSES.contains(normalized)) {
            throw new BusinessException("Invalid plan status: " + status, HttpStatus.BAD_REQUEST, "INVALID_PLAN_STATUS");
        }
        if ("ACTIVE".equals(normalized) && isSupersededPlan(existing)) {
            throw new BusinessException(
                    "Không thể mở bán lại phiên bản gói đã bị thay thế bởi phiên bản mới hơn.",
                    HttpStatus.CONFLICT,
                    "PLAN_SUPERSEDED"
            );
        }

        existing.setStatus(normalized);
        existing.setArchived("ARCHIVED".equals(normalized));
        existing = planRepository.save(existing);
        return enrichPlanResponse(existing);
    }

    /**
     * Tier 1 Custom Enterprise Plan:
     * Clones a template plan and customizes quotas/pricing exclusively for a single Enterprise Tenant
     * without exposing it on the public pricing page.
     */
    @Transactional("masterTransactionManager")
    public SubscriptionPlanResponse cloneCustomPlanForTenant(Long templatePlanId, CloneCustomPlanRequest request) {
        SubscriptionPlan template = planRepository.findById(templatePlanId)
                .orElseThrow(() -> new BusinessException("Gói mẫu không tồn tại: " + templatePlanId, HttpStatus.NOT_FOUND, "PLAN_NOT_FOUND"));

        TenantInfo tenant = null;
        if (tenantInfoRepository != null) {
            tenant = tenantInfoRepository.findById(request.getTargetTenantId())
                    .orElseThrow(() -> new BusinessException("Doanh nghiệp không tồn tại: " + request.getTargetTenantId(), HttpStatus.NOT_FOUND, "TENANT_NOT_FOUND"));
            if (tenant.isDeleted()) {
                throw new BusinessException("Không thể tạo gói Custom cho doanh nghiệp đã bị xóa.", HttpStatus.BAD_REQUEST, "TENANT_DELETED");
            }
        }

        String tenantSuffix = tenant != null ? tenant.getCode().toUpperCase() : ("T" + request.getTargetTenantId());
        String customCode = buildCustomPlanCode(template, request.getCustomCode(), tenantSuffix);

        SubscriptionPlan customPlan = SubscriptionPlan.builder()
                .code(customCode)
                .name(StringUtils.hasText(request.getName())
                        ? request.getName().trim()
                        : (template.getName() + " (Custom - " + (tenant != null ? tenant.getName() : tenantSuffix) + ")"))
                .description(StringUtils.hasText(request.getDescription()) ? request.getDescription() : template.getDescription())
                .priceYearly(request.getPriceYearly() != null ? request.getPriceYearly() : template.getPriceYearly())
                .maxJobs(request.getMaxJobs() != null ? request.getMaxJobs() : template.getMaxJobs())
                .maxCvParses(request.getMaxCvParses() != null ? request.getMaxCvParses() : template.getMaxCvParses())
                .maxAiInterviewHours(resolveClonedNullableQuota(request.getMaxAiInterviewHours(), template.getMaxAiInterviewHours()))
                .maxStorageGb(resolveClonedNullableQuota(request.getMaxStorageGb(), template.getMaxStorageGb()))
                .maxProctoringHours(resolveClonedNullableQuota(request.getMaxProctoringHours(), template.getMaxProctoringHours()))
                .videoRetentionDays(resolveClonedNullableQuota(request.getVideoRetentionDays(), template.getVideoRetentionDays()))
                .featuresJson(StringUtils.hasText(request.getFeaturesJson()) ? request.getFeaturesJson() : template.getFeaturesJson())
                .version(1)
                .parentPlanId(template.getId())
                .custom(true)
                .targetTenantId(request.getTargetTenantId())
                .archived(false)
                .status("ACTIVE")
                .build();

        customPlan = planRepository.save(customPlan);

        if (!Boolean.FALSE.equals(request.getActivateImmediately()) && subscriptionRepository != null) {
            AssignTenantSubscriptionRequest assignReq = AssignTenantSubscriptionRequest.builder()
                    .planId(customPlan.getId())
                    .status("ACTIVE")
                    .build();
            assignOrCustomizeTenantSubscription(request.getTargetTenantId(), assignReq);
        }

        return enrichPlanResponse(customPlan);
    }

    /**
     * Tier 2 Tenant Subscription Instance Management:
     * Retrieves the active or latest subscription instance for all non-deleted tenants.
     */
    @Transactional(transactionManager = "masterTransactionManager", readOnly = true)
    public List<TenantSubscriptionInstanceResponse> getAllTenantSubscriptionInstances() {
        if (subscriptionRepository == null || tenantInfoRepository == null) {
            return List.of();
        }
        return tenantInfoRepository.findAll().stream()
                .filter(t -> !t.isDeleted())
                .map(t -> getTenantSubscriptionInstance(t.getId()))
                .filter(java.util.Objects::nonNull)
                .collect(Collectors.toList());
    }

    /**
     * Tier 2 Tenant Subscription Instance Management:
     * Retrieves the active or latest subscription instance with its immutable snapshot for a tenant.
     */
    @Transactional(transactionManager = "masterTransactionManager", readOnly = true)
    public TenantSubscriptionInstanceResponse getTenantSubscriptionInstance(Long tenantId) {
        if (subscriptionRepository == null) {
            return null;
        }
        TenantInfo tenant = tenantInfoRepository != null ? tenantInfoRepository.findById(tenantId).orElse(null) : null;
        TenantSubscription sub = subscriptionRepository
                .findFirstByTenantIdAndStatusInOrderByCreatedAtDesc(tenantId, TenantQuotaRedisService.OPERATIONAL_SUBSCRIPTION_STATUSES)
                .orElseGet(() -> subscriptionRepository.findByTenantIdOrderByCreatedAtDesc(tenantId).stream()
                        .findFirst()
                        .orElse(null));
        if (sub == null) {
            return null;
        }
        SubscriptionPlan nextPlan = sub.getNextPlanId() != null
                ? planRepository.findById(sub.getNextPlanId()).orElse(null)
                : null;
        return TenantSubscriptionInstanceResponse.from(
                sub,
                tenant != null ? tenant.getCode() : null,
                tenant != null ? tenant.getName() : null,
                nextPlan != null ? nextPlan.getCode() : null,
                nextPlan != null ? nextPlan.getName() : null
        );
    }

    /**
     * Tier 2 Tenant Subscription Instance Assignment / Customization:
     * Snapshots all resources from the selected plan (plus any tenant-specific custom overrides) onto tenant_subscriptions.
     */
    @Transactional("masterTransactionManager")
    public TenantSubscriptionInstanceResponse assignOrCustomizeTenantSubscription(
            Long tenantId,
            AssignTenantSubscriptionRequest request) {
        if (subscriptionRepository == null) {
            throw new IllegalStateException("TenantSubscriptionRepository is not available");
        }
        TenantInfo tenant = tenantInfoRepository != null
                ? tenantInfoRepository.findById(tenantId)
                        .orElseThrow(() -> new BusinessException("Doanh nghiệp không tồn tại: " + tenantId, HttpStatus.NOT_FOUND, "TENANT_NOT_FOUND"))
                : null;

        TenantSubscription existingActive = subscriptionRepository
                .findFirstByTenantIdAndStatusInOrderByCreatedAtDesc(tenantId, TenantQuotaRedisService.OPERATIONAL_SUBSCRIPTION_STATUSES)
                .orElseGet(() -> subscriptionRepository.findByTenantIdOrderByCreatedAtDesc(tenantId).stream()
                        .findFirst()
                        .orElse(null));

        SubscriptionPlan plan = null;
        if (request.getPlanId() != null) {
            plan = planRepository.findById(request.getPlanId())
                    .orElseThrow(() -> new BusinessException("Gói dịch vụ không tồn tại: " + request.getPlanId(), HttpStatus.NOT_FOUND, "PLAN_NOT_FOUND"));
        } else if (StringUtils.hasText(request.getPlanCode())) {
            plan = planRepository.findByCode(request.getPlanCode().trim().toUpperCase())
                    .orElseThrow(() -> new BusinessException("Gói dịch vụ không tồn tại: " + request.getPlanCode(), HttpStatus.NOT_FOUND, "PLAN_NOT_FOUND"));
        } else if (existingActive != null && existingActive.getPlanId() != null) {
            plan = planRepository.findById(existingActive.getPlanId()).orElse(null);
        }

        LocalDateTime now = LocalDateTime.now();
        boolean isPlanSwitch = existingActive != null && plan != null && !plan.getId().equals(existingActive.getPlanId());

        TenantSubscription targetSub;
        if (existingActive == null || isPlanSwitch) {
            if (existingActive != null && isPlanSwitch) {
                existingActive.setStatus("CANCELED");
                existingActive.setCanceledAt(now);
                existingActive.setCancelReason("REPLACED_BY_ADMIN_ASSIGNMENT");
                subscriptionRepository.save(existingActive);
            }
            if (plan == null) {
                throw new BusinessException("Cần chọn gói dịch vụ khi khởi tạo thuê bao mới", HttpStatus.BAD_REQUEST, "PLAN_REQUIRED");
            }
            targetSub = TenantSubscription.builder()
                    .tenantId(tenantId)
                    .planId(plan.getId())
                    .status("ACTIVE")
                    .startsAt(request.getStartsAt() != null ? request.getStartsAt() : now)
                    .endsAt(request.getEndsAt() != null ? request.getEndsAt() : now.plusYears(1))
                    .autoRenew(request.getAutoRenew() != null ? request.getAutoRenew() : true)
                    .upgradedFromSubscriptionId(existingActive != null ? existingActive.getId() : null)
                    .build();
            targetSub.applyPlanSnapshot(plan);
        } else {
            targetSub = existingActive;
            if (plan != null && targetSub.getPlanCodeSnapshot() == null) {
                targetSub.applyPlanSnapshot(plan);
            }
            if (request.getStartsAt() != null) {
                targetSub.setStartsAt(request.getStartsAt());
            }
            if (request.getEndsAt() != null) {
                targetSub.setEndsAt(request.getEndsAt());
            }
            if (request.getAutoRenew() != null) {
                targetSub.setAutoRenew(request.getAutoRenew());
            }
        }

        // Apply custom B2B overrides to the tenant subscription snapshot if provided
        if (request.getCustomPriceYearly() != null) {
            targetSub.setContractedPriceYearly(request.getCustomPriceYearly());
        }
        if (request.getCustomMaxJobs() != null) {
            targetSub.setSnapshotMaxJobs(request.getCustomMaxJobs());
        }
        if (request.getCustomMaxCvParses() != null) {
            targetSub.setSnapshotMaxCvParses(request.getCustomMaxCvParses());
        }
        if (request.getCustomMaxAiInterviewHours() != null) {
            targetSub.setSnapshotMaxAiInterviewHours(request.getCustomMaxAiInterviewHours());
        }
        if (request.getCustomMaxStorageGb() != null) {
            targetSub.setSnapshotMaxStorageGb(request.getCustomMaxStorageGb());
        }
        if (request.getCustomMaxProctoringHours() != null) {
            targetSub.setSnapshotMaxProctoringHours(request.getCustomMaxProctoringHours());
        }
        if (request.getCustomVideoRetentionDays() != null) {
            targetSub.setSnapshotVideoRetentionDays(request.getCustomVideoRetentionDays());
        }
        if (StringUtils.hasText(request.getCustomFeaturesJson())) {
            targetSub.setSnapshotFeaturesJson(request.getCustomFeaturesJson());
        }

        if (StringUtils.hasText(request.getStatus())) {
            String nextStatus = request.getStatus().trim().toUpperCase();
            if (!ALLOWED_SUBSCRIPTION_STATUSES.contains(nextStatus)) {
                throw new BusinessException("Trạng thái thuê bao không hợp lệ: " + nextStatus, HttpStatus.BAD_REQUEST, "INVALID_SUBSCRIPTION_STATUS");
            }
            targetSub.setStatus(nextStatus);
            if ("PAST_DUE".equals(nextStatus)) {
                int graceDays = request.getGracePeriodDays() != null
                        ? Math.max(3, Math.min(7, request.getGracePeriodDays()))
                        : DEFAULT_GRACE_PERIOD_DAYS;
                targetSub.setGracePeriodEndsAt(now.plusDays(graceDays));
            } else if ("CANCELED".equals(nextStatus)) {
                targetSub.setCanceledAt(now);
            } else if ("ACTIVE".equals(nextStatus) || "TRIAL".equals(nextStatus)) {
                targetSub.setGracePeriodEndsAt(null);
            }
        }

        targetSub = subscriptionRepository.save(targetSub);

        if (tenant != null && quotaRedisService != null) {
            quotaRedisService.evictCache(tenant.getCode());
        }

        SubscriptionPlan nextPlan = targetSub.getNextPlanId() != null
                ? planRepository.findById(targetSub.getNextPlanId()).orElse(null)
                : null;
        return TenantSubscriptionInstanceResponse.from(
                targetSub,
                tenant != null ? tenant.getCode() : null,
                tenant != null ? tenant.getName() : null,
                nextPlan != null ? nextPlan.getCode() : null,
                nextPlan != null ? nextPlan.getName() : null
        );
    }

    /**
     * Tier 2 Lifecycle State Machine Scheduler:
     * 1. TRIAL / ACTIVE past ends_at ->
     *    - If next_plan_id is set (Scheduled Downgrade at end of cycle), transitions to the downgraded plan.
     *    - Otherwise transitions to PAST_DUE with a 5-day grace period (3-7 days standard).
     * 2. PAST_DUE past grace_period_ends_at -> SUSPENDED (locks resource creation).
     * 3. SUSPENDED for > 30 days -> CANCELED.
     */
    @Scheduled(cron = "0 0 * * * *")
    @Transactional("masterTransactionManager")
    public int processSubscriptionLifecycleTransitions() {
        if (subscriptionRepository == null) {
            return 0;
        }
        LocalDateTime now = LocalDateTime.now();
        int transitionedCount = 0;
        List<Long> notifySubIds = new ArrayList<>();

        // 1. TRIAL / ACTIVE subscriptions that reached ends_at
        List<TenantSubscription> dueSubs = subscriptionRepository.findByStatusInAndEndsAtBefore(
                List.of("TRIAL", "ACTIVE"), now);
        for (TenantSubscription sub : dueSubs) {
            if (sub.getNextPlanId() != null) {
                SubscriptionPlan downgradedPlan = planRepository.findById(sub.getNextPlanId()).orElse(null);
                if (downgradedPlan != null) {
                    sub.setStatus("EXPIRED");
                    sub.setCancelReason("DOWNGRADED_AT_CYCLE_END");
                    subscriptionRepository.save(sub);

                    TenantSubscription nextSub = TenantSubscription.builder()
                            .tenantId(sub.getTenantId())
                            .planId(downgradedPlan.getId())
                            .status(sub.isAutoRenew() ? "PAST_DUE" : "SUSPENDED")
                            .startsAt(now)
                            .endsAt(now.plusYears(1))
                            .autoRenew(sub.isAutoRenew())
                            .gracePeriodEndsAt(sub.isAutoRenew() ? now.plusDays(DEFAULT_GRACE_PERIOD_DAYS) : null)
                            .upgradedFromSubscriptionId(sub.getId())
                            .build();
                    nextSub.applyPlanSnapshot(downgradedPlan);
                    TenantSubscription savedNextSub = subscriptionRepository.save(nextSub);
                    if (savedNextSub != null && savedNextSub.getId() != null) {
                        notifySubIds.add(savedNextSub.getId());
                    }
                    evictTenantCacheById(sub.getTenantId());
                    transitionedCount++;
                    continue;
                }
            }

            sub.setStatus("PAST_DUE");
            sub.setGracePeriodEndsAt(now.plusDays(DEFAULT_GRACE_PERIOD_DAYS));
            if (sub.getId() != null) {
                notifySubIds.add(sub.getId());
            }
            subscriptionRepository.save(sub);
            evictTenantCacheById(sub.getTenantId());
            transitionedCount++;
        }

        // 2. PAST_DUE subscriptions whose grace period has expired -> SUSPENDED
        List<TenantSubscription> pastGraceSubs = subscriptionRepository.findByStatusAndGracePeriodEndsAtBefore("PAST_DUE", now);
        for (TenantSubscription sub : pastGraceSubs) {
            sub.setStatus("SUSPENDED");
            if (sub.getId() != null) {
                notifySubIds.add(sub.getId());
            }
            subscriptionRepository.save(sub);
            evictTenantCacheById(sub.getTenantId());
            transitionedCount++;
        }

        // 3. SUSPENDED subscriptions past 30 days after grace period -> CANCELED
        List<TenantSubscription> longSuspendedSubs = subscriptionRepository.findByStatusAndGracePeriodEndsAtBefore(
                "SUSPENDED", now.minusDays(30));
        for (TenantSubscription sub : longSuspendedSubs) {
            sub.setStatus("CANCELED");
            sub.setCanceledAt(now);
            sub.setCancelReason("NON_PAYMENT_TIMEOUT");
            subscriptionRepository.save(sub);
            evictTenantCacheById(sub.getTenantId());
            transitionedCount++;
        }

        notifyLifecycleAlertsAfterCommit(notifySubIds);
        return transitionedCount;
    }

    private void notifyLifecycleAlertsAfterCommit(List<Long> subIds) {
        if (lifecycleNotificationService == null || subIds == null || subIds.isEmpty()) {
            return;
        }
        List<Long> idsCopy = List.copyOf(subIds);
        if (TransactionSynchronizationManager.isSynchronizationActive()) {
            TransactionSynchronizationManager.registerSynchronization(new TransactionSynchronization() {
                @Override
                public void afterCommit() {
                    lifecycleNotificationService.notifySubscriptionsByIds(idsCopy);
                }
            });
        } else {
            lifecycleNotificationService.notifySubscriptionsByIds(idsCopy);
        }
    }

    private void evictTenantCacheById(Long tenantId) {
        if (tenantInfoRepository == null || quotaRedisService == null || tenantId == null) {
            return;
        }
        tenantInfoRepository.findById(tenantId)
                .ifPresent(t -> quotaRedisService.evictCache(t.getCode()));
    }

    private boolean isSupersededPlan(SubscriptionPlan plan) {
        if (plan == null || plan.getId() == null) {
            return false;
        }
        int currentVersion = plan.getVersion() != null ? plan.getVersion() : 1;
        return planRepository.existsByParentPlanIdAndVersionGreaterThan(plan.getId(), currentVersion);
    }

    private Integer resolveClonedNullableQuota(Integer requestedValue, Integer templateValue) {
        if (requestedValue == null) {
            return templateValue;
        }
        return requestedValue < 0 ? null : requestedValue;
    }

    private String buildArchivedPlanCode(String canonicalCode, int currentVersion, Long planId) {
        String safeCanonical = StringUtils.hasText(canonicalCode) ? canonicalCode.trim().toUpperCase() : "PLAN";
        String suffix = "_V" + currentVersion + "_" + planId;
        int maxBaseLen = Math.max(1, MAX_PLAN_CODE_LENGTH - suffix.length());
        String base = safeCanonical.length() > maxBaseLen ? safeCanonical.substring(0, maxBaseLen) : safeCanonical;
        String candidate = base + suffix;
        int attempt = 1;
        while (planRepository.findByCode(candidate).isPresent() && attempt <= 20) {
            String retrySuffix = suffix + "_" + attempt++;
            int retryBaseLen = Math.max(1, MAX_PLAN_CODE_LENGTH - retrySuffix.length());
            String retryBase = safeCanonical.length() > retryBaseLen ? safeCanonical.substring(0, retryBaseLen) : safeCanonical;
            candidate = retryBase + retrySuffix;
        }
        return candidate;
    }

    private String buildCustomPlanCode(SubscriptionPlan template, String requestedCustomCode, String tenantSuffix) {
        if (StringUtils.hasText(requestedCustomCode)) {
            String normalized = requestedCustomCode.trim().toUpperCase();
            if (normalized.length() > MAX_PLAN_CODE_LENGTH) {
                throw new BusinessException(
                        "Mã gói Custom không được vượt quá " + MAX_PLAN_CODE_LENGTH + " ký tự.",
                        HttpStatus.BAD_REQUEST,
                        "PLAN_CODE_TOO_LONG"
                );
            }
            if (planRepository.findByCode(normalized).isPresent()) {
                throw new BusinessException(
                        "Mã gói '" + normalized + "' đã tồn tại.",
                        HttpStatus.CONFLICT,
                        "PLAN_CODE_EXISTS"
                );
            }
            return normalized;
        }

        String sanitizedTenant = StringUtils.hasText(tenantSuffix)
                ? tenantSuffix.replaceAll("[^A-Z0-9_-]", "")
                : "TENANT";
        if (sanitizedTenant.isEmpty()) {
            sanitizedTenant = "TENANT";
        }
        if (sanitizedTenant.length() > 16) {
            sanitizedTenant = sanitizedTenant.substring(0, 16);
        }

        String templateCode = StringUtils.hasText(template.getCode()) ? template.getCode().trim().toUpperCase() : "PLAN";
        long seed = System.currentTimeMillis() % 10000;
        for (int attempt = 0; attempt < 20; attempt++) {
            String rand = String.format("%04d", (seed + attempt) % 10000);
            String suffix = "_CUSTOM_" + sanitizedTenant + "_" + rand;
            int maxBaseLen = Math.max(1, MAX_PLAN_CODE_LENGTH - suffix.length());
            String base = templateCode.length() > maxBaseLen ? templateCode.substring(0, maxBaseLen) : templateCode;
            String candidate = base + suffix;
            if (planRepository.findByCode(candidate).isEmpty()) {
                return candidate;
            }
        }
        throw new BusinessException("Không thể sinh mã gói Custom duy nhất. Vui lòng nhập mã thủ công.", HttpStatus.CONFLICT, "PLAN_CODE_GENERATION_FAILED");
    }

    private SubscriptionPlanResponse enrichPlanResponse(SubscriptionPlan plan) {
        SubscriptionPlanResponse response = planMapper.toResponse(plan);
        response.setSuperseded(isSupersededPlan(plan));
        if (subscriptionRepository != null && plan.getId() != null) {
            response.setSubscriberCount(subscriptionRepository.countByPlanId(plan.getId()));
        } else {
            response.setSubscriberCount(0L);
        }
        return response;
    }
}
