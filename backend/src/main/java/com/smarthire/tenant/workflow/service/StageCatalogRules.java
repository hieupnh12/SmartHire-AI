package com.smarthire.tenant.workflow.service;

import com.smarthire.common.exception.BusinessException;
import com.smarthire.domain.enums.RecruitmentStageCode;
import com.smarthire.tenant.job.dto.JobModels.StageItem;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import org.springframework.http.HttpStatus;

/** Shared validation and normalization for the 7-stage recruitment catalog. */
public final class StageCatalogRules {

    private StageCatalogRules() {}

    public static List<StageItem> defaultCatalog() {
        List<StageItem> items = new ArrayList<>();
        int order = 0;
        for (RecruitmentStageCode code : RecruitmentStageCode.catalogOrder()) {
            items.add(new StageItem(code.name(), order++, true));
        }
        return List.copyOf(items);
    }

    /** Validates and normalizes stage ordering (`APPLIED` -> `SCREENING` first, `OFFER` -> `HIRED` last). */
    public static List<StageItem> validateAndNormalize(List<StageItem> raw) {
        if (raw == null || raw.isEmpty()) {
            throw new BusinessException("Stages are required", HttpStatus.UNPROCESSABLE_ENTITY, "STAGES_REQUIRED");
        }
        Map<String, StageItem> byCode = new LinkedHashMap<>();
        Set<Integer> orders = new HashSet<>();
        for (StageItem item : raw) {
            RecruitmentStageCode code = RecruitmentStageCode.fromCode(item.stageCode())
                    .orElseThrow(() -> new BusinessException(
                            "Unknown stage code: " + item.stageCode(),
                            HttpStatus.UNPROCESSABLE_ENTITY,
                            "STAGE_UNKNOWN"));
            if (!orders.add(item.sortOrder())) {
                throw new BusinessException(
                        "Stage sort orders must be unique",
                        HttpStatus.UNPROCESSABLE_ENTITY,
                        "STAGE_ORDER_INVALID");
            }
            if (code.locked() && !item.active()) {
                throw new BusinessException(
                        code.defaultName() + " cannot be hidden",
                        HttpStatus.UNPROCESSABLE_ENTITY,
                        "STAGE_LOCKED");
            }
            byCode.put(code.name(), new StageItem(code.name(), item.sortOrder(), item.active()));
        }
        if (byCode.size() != RecruitmentStageCode.catalogOrder().size()) {
            throw new BusinessException(
                    "All catalog stages must be present",
                    HttpStatus.UNPROCESSABLE_ENTITY,
                    "STAGE_CATALOG_INCOMPLETE");
        }
        List<StageItem> ordered = byCode.values().stream()
                .sorted(Comparator.comparingInt(StageItem::sortOrder))
                .toList();
        if (!RecruitmentStageCode.APPLIED.name().equals(ordered.get(0).stageCode())) {
            throw new BusinessException(
                    "Applied must remain the first stage",
                    HttpStatus.UNPROCESSABLE_ENTITY,
                    "STAGE_ORDER_INVALID");
        }
        if (!RecruitmentStageCode.SCREENING.name().equals(ordered.get(1).stageCode())) {
            throw new BusinessException(
                    "Screening must immediately follow Applied",
                    HttpStatus.UNPROCESSABLE_ENTITY,
                    "STAGE_ORDER_INVALID");
        }
        if (!RecruitmentStageCode.HIRED.name().equals(ordered.get(ordered.size() - 1).stageCode())) {
            throw new BusinessException(
                    "Hired must remain the last stage",
                    HttpStatus.UNPROCESSABLE_ENTITY,
                    "STAGE_ORDER_INVALID");
        }
        if (!RecruitmentStageCode.OFFER.name().equals(ordered.get(ordered.size() - 2).stageCode())) {
            throw new BusinessException(
                    "Offer must immediately precede Hired",
                    HttpStatus.UNPROCESSABLE_ENTITY,
                    "STAGE_ORDER_INVALID");
        }
        List<StageItem> normalized = new ArrayList<>(ordered.size());
        for (int i = 0; i < ordered.size(); i++) {
            StageItem item = ordered.get(i);
            normalized.add(new StageItem(item.stageCode(), i, item.active()));
        }
        return List.copyOf(normalized);
    }

    /** Ensures legacy saved lists lacking HUMAN_INTERVIEW stay compatible with the 7-stage catalog. */
    public static List<StageItem> normalizeWithFallback(List<StageItem> raw) {
        if (raw == null || raw.isEmpty()) {
            return defaultCatalog();
        }
        Map<String, StageItem> byCode = new LinkedHashMap<>();
        for (StageItem item : raw) {
            RecruitmentStageCode.fromCode(item.stageCode()).ifPresent(code ->
                    byCode.put(code.name(), new StageItem(code.name(), item.sortOrder(), code.locked() || item.active())));
        }
        List<StageItem> middle = new ArrayList<>();
        for (RecruitmentStageCode code : RecruitmentStageCode.middleCodes()) {
            StageItem existing = byCode.get(code.name());
            if (existing != null) {
                middle.add(existing);
            } else {
                middle.add(new StageItem(code.name(), Integer.MAX_VALUE - 10 + middle.size(), true));
            }
        }
        middle.sort(Comparator.comparingInt(StageItem::sortOrder));
        List<StageItem> result = new ArrayList<>();
        int idx = 0;
        result.add(new StageItem(RecruitmentStageCode.APPLIED.name(), idx++, true));
        result.add(new StageItem(RecruitmentStageCode.SCREENING.name(), idx++, true));
        for (StageItem m : middle) {
            result.add(new StageItem(m.stageCode(), idx++, m.active()));
        }
        result.add(new StageItem(RecruitmentStageCode.OFFER.name(), idx++, true));
        result.add(new StageItem(RecruitmentStageCode.HIRED.name(), idx, true));
        return List.copyOf(result);
    }
}

