package com.smarthire.tenant.company.dto;

import com.smarthire.tenant.job.dto.JobModels.StageItem;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotEmpty;
import java.util.List;

public final class TenantRecruitmentPolicyModels {
    private TenantRecruitmentPolicyModels() {}

    public record TenantRecruitmentPolicyView(
            List<StageItem> stages,
            boolean allowJobOverride) {}

    public record UpdateTenantRecruitmentPolicyRequest(
            @NotEmpty @Valid List<StageItem> stages,
            Boolean allowJobOverride) {}
}

