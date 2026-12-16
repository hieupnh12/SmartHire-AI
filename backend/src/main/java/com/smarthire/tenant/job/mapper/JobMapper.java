package com.smarthire.tenant.job.mapper;

import com.smarthire.domain.tenant.entity.Application;
import com.smarthire.domain.tenant.entity.Job;
import com.smarthire.domain.tenant.entity.JobSkill;
import com.smarthire.domain.tenant.entity.RecruitmentStage;
import com.smarthire.tenant.cv.dto.CvModels.JobOption;
import com.smarthire.tenant.cv.dto.CvModels.JobSkillView;
import com.smarthire.tenant.job.dto.JobModels.ApplicationView;
import com.smarthire.domain.tenant.entity.JobScreeningConfig;
import com.smarthire.tenant.job.dto.JobModels.CvScreeningConfigView;
import com.smarthire.tenant.job.dto.JobModels.GateScreeningConfigView;
import com.smarthire.tenant.job.dto.JobModels.JobDetail;
import com.smarthire.tenant.job.dto.JobModels.JobListItem;
import com.smarthire.tenant.job.dto.JobModels.FunnelSummary;
import com.smarthire.tenant.job.dto.JobModels.PublicJob;
import com.smarthire.tenant.job.dto.JobModels.PublishReadiness;
import com.smarthire.tenant.job.dto.JobModels.StageView;
import java.math.BigDecimal;
import java.time.Instant;
import java.util.List;
import org.springframework.stereotype.Component;

@Component
public class JobMapper {
    public JobOption option(Job job) {
        return new JobOption(job.getId(), job.getTitle(), job.getStatus().name());
    }

    public JobListItem listItem(Job job, long applications, FunnelSummary funnel) {
        return new JobListItem(
                job.getId(),
                job.getTitle(),
                job.getStatus().name(),
                job.getLocation(),
                job.getEmploymentType(),
                job.getWorkMode(),
                job.getDepartment(),
                job.getScreeningMode(),
                job.getDeadline(),
                job.getHeadcount() == null ? 0 : job.getHeadcount(),
                applications,
                funnel,
                job.getPublishedAt(),
                job.getUpdatedAt());
    }

    public JobDetail detail(Job job, List<JobSkillView> skills, List<StageView> stages, long applications,
            JobScreeningConfig screening, boolean canEditRecruitmentWorkflow, String currentUserRole) {
        return detail(job, skills, stages, applications, screening, canEditRecruitmentWorkflow, currentUserRole, true, false);
    }

    public JobDetail detail(Job job, List<JobSkillView> skills, List<StageView> stages, long applications,
            JobScreeningConfig screening, boolean canEditRecruitmentWorkflow, String currentUserRole,
            boolean canEdit, boolean canManagePermissions) {
        return detail(job, skills, stages, applications, screening, canEditRecruitmentWorkflow, currentUserRole,
                canEdit, canManagePermissions, canEditRecruitmentWorkflow ? "NONE" : "TENANT_POLICY_LOCKED", null);
    }

    public JobDetail detail(Job job, List<JobSkillView> skills, List<StageView> stages, long applications,
            JobScreeningConfig screening, boolean canEditRecruitmentWorkflow, String currentUserRole,
            boolean canEdit, boolean canManagePermissions, String workflowLockReason,
            PublishReadiness publishReadiness) {
        return new JobDetail(
                job.getId(),
                job.getTitle(),
                job.getDescription(),
                job.getResponsibilities(),
                job.getBenefits(),
                job.getLocation(),
                job.getEmploymentType(),
                job.getWorkMode(),
                job.getDepartment(),
                job.getScreeningMode(),
                job.getHeadcount(),
                job.getDeadline(),
                job.getSalaryMin(),
                job.getSalaryMax(),
                job.getSalaryCurrency(),
                job.isSalaryVisible(),
                job.getMinYearsExperience(),
                job.getEducationLevel(),
                job.getStatus().name(),
                ownerName(job),
                job.getPublishedAt(),
                job.getPausedAt(),
                job.getClosedAt(),
                job.getCreatedAt(),
                job.getUpdatedAt(),
                applications,
                accepting(job),
                skills,
                stages,
                cvScreening(screening),
                gateScreening(screening),
                canEditRecruitmentWorkflow,
                currentUserRole,
                canEdit,
                canManagePermissions,
                workflowLockReason,
                publishReadiness);
    }

    public CvScreeningConfigView cvScreening(JobScreeningConfig config) {
        if (config == null) return null;
        return new CvScreeningConfigView(
                config.getCvSkillWeight(),
                config.getCvPreferredWeight(),
                config.getCvExperienceWeight(),
                config.getCvEducationWeight(),
                config.getCvJaccardWeight(),
                config.getCvSemanticWeight(),
                config.getCvPassThreshold());
    }

    public GateScreeningConfigView gateScreening(JobScreeningConfig config) {
        if (config == null) return null;
        return new GateScreeningConfigView(
                config.getGateCvWeight(),
                config.getGateInterviewWeight(),
                config.getGateAssessmentWeight(),
                config.getGatePassThreshold());
    }

    public PublicJob publicJob(Job job, List<JobSkill> skills) {
        String salary = job.isSalaryVisible() ? salaryText(job) : null;
        return new PublicJob(
                job.getId(),
                job.getTitle(),
                job.getDescription(),
                job.getResponsibilities(),
                job.getBenefits(),
                job.getLocation(),
                job.getEmploymentType(),
                job.getWorkMode(),
                job.getDepartment(),
                job.getDeadline(),
                salary,
                job.getMinYearsExperience(),
                job.getEducationLevel(),
                skills.stream().map(row -> row.getSkill().getName()).toList(),
                accepting(job),
                job.getPublishedAt(),
                job.getUpdatedAt(),
                job.isSalaryVisible() ? job.getSalaryMin() : null,
                job.isSalaryVisible() ? job.getSalaryMax() : null,
                job.isSalaryVisible() ? job.getSalaryCurrency() : null);
    }

    public StageView stage(RecruitmentStage stage) {
        String name = stage.getName();
        var code = com.smarthire.domain.enums.RecruitmentStageCode.fromCode(stage.getStageCode());
        if (code.isPresent()) {
            name = code.get().defaultName();
        }
        return new StageView(
                stage.getId(),
                stage.getStageCode(),
                name,
                stage.getSortOrder(),
                stage.isTerminal(),
                stage.isActive());
    }

    public JobSkillView skill(JobSkill row) {
        if (row.getSkill() == null || row.getSkill().getId() == null) {
            return new JobSkillView(0L, "", null, row.isRequired(), row.getWeight(), row.getMinLevel());
        }
        return new JobSkillView(
                row.getSkill().getId(),
                row.getSkill().getName(),
                row.getSkill().getCategory(),
                row.isRequired(),
                row.getWeight(),
                row.getMinLevel());
    }

    public ApplicationView application(Application application) {
        return new ApplicationView(
                application.getId(),
                application.getJob().getId(),
                application.getCandidate().getId(),
                application.getCandidate().getFullName(),
                application.getStage() == null ? null : application.getStage().getId(),
                application.getStatus().name(),
                application.getSource(),
                application.getCreatedAt());
    }

    public boolean accepting(Job job) {
        return job.getDeletedAt() == null
                && job.getStatus() == com.smarthire.domain.enums.JobStatus.PUBLISHED
                && (job.getDeadline() == null || job.getDeadline().isAfter(Instant.now()));
    }

    private static String ownerName(Job job) {
        try {
            return job.getCreatedBy() == null ? null : job.getCreatedBy().getFullName();
        } catch (RuntimeException ex) {
            return null;
        }
    }

    private static String salaryText(Job job) {
        if (job.getSalaryMin() == null && job.getSalaryMax() == null) return null;
        String currency = job.getSalaryCurrency() == null || job.getSalaryCurrency().isBlank() ? "VND" : job.getSalaryCurrency();
        return formatMoney(job.getSalaryMin()) + " - " + formatMoney(job.getSalaryMax()) + " " + currency;
    }

    private static String formatMoney(BigDecimal value) {
        return value == null ? "?" : value.stripTrailingZeros().toPlainString();
    }
}
