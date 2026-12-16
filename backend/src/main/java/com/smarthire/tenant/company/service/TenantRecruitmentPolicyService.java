package com.smarthire.tenant.company.service;

import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.smarthire.domain.tenant.entity.TenantRecruitmentPolicy;
import com.smarthire.domain.tenant.repository.TenantRecruitmentPolicyRepository;
import com.smarthire.tenant.company.dto.TenantRecruitmentPolicyModels.TenantRecruitmentPolicyView;
import com.smarthire.tenant.company.dto.TenantRecruitmentPolicyModels.UpdateTenantRecruitmentPolicyRequest;
import com.smarthire.tenant.job.dto.JobModels.StageItem;
import com.smarthire.tenant.workflow.service.StageCatalogRules;
import java.util.List;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Slf4j
@Service
@RequiredArgsConstructor
public class TenantRecruitmentPolicyService {

    private static final TypeReference<List<StageItem>> STAGE_LIST_TYPE = new TypeReference<>() {};

    private final TenantRecruitmentPolicyRepository policies;
    private final ObjectMapper objectMapper;

    @Transactional(readOnly = true)
    public TenantRecruitmentPolicyView getPolicy() {
        return policies.findFirstByOrderByIdAsc()
                .map(this::toView)
                .orElseGet(() -> new TenantRecruitmentPolicyView(StageCatalogRules.defaultCatalog(), true));
    }

    @Transactional(readOnly = true)
    public boolean isJobOverrideAllowed() {
        return policies.findFirstByOrderByIdAsc()
                .map(TenantRecruitmentPolicy::isAllowJobOverride)
                .orElse(true);
    }

    @Transactional
    public TenantRecruitmentPolicyView updatePolicy(UpdateTenantRecruitmentPolicyRequest request) {
        List<StageItem> normalized = StageCatalogRules.validateAndNormalize(request.stages());
        TenantRecruitmentPolicy entity = policies.findFirstByOrderByIdAsc().orElseGet(TenantRecruitmentPolicy::new);
        entity.setStagesJson(encodeStages(normalized));
        if (request.allowJobOverride() != null) {
            entity.setAllowJobOverride(request.allowJobOverride());
        }
        TenantRecruitmentPolicy saved = policies.save(entity);
        return toView(saved);
    }

    private TenantRecruitmentPolicyView toView(TenantRecruitmentPolicy entity) {
        return new TenantRecruitmentPolicyView(decodeStages(entity.getStagesJson()), entity.isAllowJobOverride());
    }

    private List<StageItem> decodeStages(String json) {
        if (json == null || json.isBlank()) {
            return StageCatalogRules.defaultCatalog();
        }
        try {
            List<StageItem> parsed = objectMapper.readValue(json, STAGE_LIST_TYPE);
            return StageCatalogRules.normalizeWithFallback(parsed);
        } catch (Exception ex) {
            log.warn("Invalid stages_json in tenant_recruitment_policies; falling back to default catalog", ex);
            return StageCatalogRules.defaultCatalog();
        }
    }

    private String encodeStages(List<StageItem> stages) {
        try {
            return objectMapper.writeValueAsString(stages);
        } catch (Exception ex) {
            throw new IllegalStateException("Cannot serialize tenant recruitment policy stages", ex);
        }
    }
}

