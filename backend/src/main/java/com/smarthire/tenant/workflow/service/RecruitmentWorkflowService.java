package com.smarthire.tenant.workflow.service;

import com.smarthire.common.exception.BusinessException;
import com.smarthire.domain.enums.ApplicationStatus;
import com.smarthire.domain.enums.RecruitmentStageCode;
import com.smarthire.domain.tenant.entity.Application;
import com.smarthire.domain.tenant.entity.Job;
import com.smarthire.domain.tenant.entity.RecruitmentStage;
import com.smarthire.domain.tenant.repository.AiInterviewRepository;
import com.smarthire.domain.tenant.repository.JobTestRepository;
import com.smarthire.domain.tenant.repository.RecruitmentStageRepository;
import com.smarthire.domain.tenant.repository.SubmissionRepository;
import com.smarthire.tenant.company.service.TenantRecruitmentPolicyService;
import com.smarthire.tenant.interview.service.HumanInterviewGate;
import com.smarthire.tenant.job.dto.JobModels.StageItem;
import com.smarthire.tenant.job.dto.JobModels.WorkflowStepView;
import java.util.ArrayList;
import java.util.List;
import java.util.Optional;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;

/**
 * Central order-driven workflow engine resolving active rounds, next transitions,
 * and prerequisite gates from each job's {@code recruitment_stages} (seeded from Tenant Policy).
 */
@Service
public class RecruitmentWorkflowService {

    private final RecruitmentStageRepository stages;
    private final JobTestRepository jobTests;
    private final SubmissionRepository assessmentSubmissions;
    private final AiInterviewRepository aiInterviews;

    @Autowired(required = false)
    private TenantRecruitmentPolicyService tenantPolicies;

    public RecruitmentWorkflowService(
            RecruitmentStageRepository stages,
            JobTestRepository jobTests,
            SubmissionRepository assessmentSubmissions,
            AiInterviewRepository aiInterviews) {
        this.stages = stages;
        this.jobTests = jobTests;
        this.assessmentSubmissions = assessmentSubmissions;
        this.aiInterviews = aiInterviews;
    }

    public List<StageItem> resolveStages(Job job) {
        if (job != null && job.getId() != null && stages != null) {
            List<RecruitmentStage> rows = stages.findByJob_IdOrderBySortOrderAsc(job.getId());
            if (!rows.isEmpty()) {
                List<StageItem> raw = rows.stream()
                        .map(row -> new StageItem(row.getStageCode(), row.getSortOrder(), row.isActive()))
                        .toList();
                return StageCatalogRules.normalizeWithFallback(raw);
            }
        }
        List<StageItem> base = tenantPolicies != null
                ? tenantPolicies.getPolicy().stages()
                : StageCatalogRules.defaultCatalog();
        if (job != null && job.getAiInterviewPolicyJson() != null && !job.isAiInterviewEnabled()) {
            return base.stream()
                    .map(item -> RecruitmentStageCode.INTERVIEW.name().equals(item.stageCode())
                            ? new StageItem(item.stageCode(), item.sortOrder(), false)
                            : item)
                    .toList();
        }
        return base;
    }

    public List<WorkflowStepView> workflowSteps(Job job) {
        List<WorkflowStepView> steps = new ArrayList<>();
        for (StageItem item : resolveStages(job)) {
            if (!item.active()) continue;
            RecruitmentStageCode code = RecruitmentStageCode.fromCode(item.stageCode()).orElse(null);
            if (code == null) continue;
            ApplicationStatus status = statusForStage(code);
            steps.add(new WorkflowStepView(
                    code.name(),
                    status == null ? code.name() : status.name(),
                    code.defaultName(),
                    item.sortOrder(),
                    code.terminal()));
        }
        return List.copyOf(steps);
    }

    public boolean isEnabled(Job job, RecruitmentStageCode code) {
        if (code == null) return false;
        return resolveStages(job).stream()
                .filter(item -> code.name().equals(item.stageCode()))
                .findFirst()
                .map(StageItem::active)
                .orElse(true);
    }

    public Optional<RecruitmentStageCode> nextActiveAfter(Job job, RecruitmentStageCode after) {
        if (after == null) return Optional.empty();
        List<StageItem> ordered = resolveStages(job);
        boolean passedAnchor = false;
        for (StageItem item : ordered) {
            RecruitmentStageCode code = RecruitmentStageCode.fromCode(item.stageCode()).orElse(null);
            if (code == null) continue;
            if (!passedAnchor) {
                if (code == after) passedAnchor = true;
                continue;
            }
            if (item.active()) {
                return Optional.of(code);
            }
        }
        return Optional.empty();
    }

    public Optional<RecruitmentStageCode> firstRoundAfterApplied(Job job) {
        return nextActiveAfter(job, RecruitmentStageCode.APPLIED);
    }

    public Optional<RecruitmentStageCode> lastPreOfferStage(Job job) {
        List<StageItem> ordered = resolveStages(job);
        RecruitmentStageCode last = null;
        for (StageItem item : ordered) {
            RecruitmentStageCode code = RecruitmentStageCode.fromCode(item.stageCode()).orElse(null);
            if (code == null) continue;
            if (code == RecruitmentStageCode.OFFER || code == RecruitmentStageCode.HIRED) break;
            if (item.active()) last = code;
        }
        return Optional.ofNullable(last);
    }

    public void requireStageEnabled(Job job, RecruitmentStageCode code) {
        if (!isEnabled(job, code)) {
            throw new BusinessException(
                    "Vòng " + code.defaultName() + " không được kích hoạt cho vị trí này",
                    HttpStatus.CONFLICT,
                    "STAGE_DISABLED");
        }
    }

    public void requirePrerequisites(Application application, RecruitmentStageCode target) {
        if (application == null || application.getJob() == null || target == null) return;
        Job job = application.getJob();
        requireStageEnabled(job, target);
        for (StageItem item : resolveStages(job)) {
            RecruitmentStageCode code = RecruitmentStageCode.fromCode(item.stageCode()).orElse(null);
            if (code == null) continue;
            if (code == target) break;
            if (!item.active()) continue;
            checkSingleRoundPassed(application, code, target);
        }
    }

    public boolean areAllPrerequisitesMet(Application application, RecruitmentStageCode target) {
        if (application == null || application.getJob() == null || target == null) return false;
        Job job = application.getJob();
        if (!isEnabled(job, target)) return false;
        for (StageItem item : resolveStages(job)) {
            RecruitmentStageCode code = RecruitmentStageCode.fromCode(item.stageCode()).orElse(null);
            if (code == null) continue;
            if (code == target) break;
            if (!item.active()) continue;
            if (!isRoundPassed(application, code)) return false;
        }
        return true;
    }

    public boolean canExtendOffer(Application application) {
        if (application == null || application.getJob() == null) return false;
        ApplicationStatus status = application.getStatus();
        if (status == ApplicationStatus.OFFER) return true;
        if (status == ApplicationStatus.HIRED || status == ApplicationStatus.REJECTED
                || status == ApplicationStatus.FAILED || status == ApplicationStatus.WITHDRAWN) {
            return false;
        }
        Job job = application.getJob();
        if (!areAllPrerequisitesMet(application, RecruitmentStageCode.OFFER)) {
            return false;
        }
        Optional<RecruitmentStageCode> lastPreOffer = lastPreOfferStage(job);
        if (lastPreOffer.isEmpty() || lastPreOffer.get() == RecruitmentStageCode.APPLIED) {
            return true;
        }
        if (lastPreOffer.get() == RecruitmentStageCode.HUMAN_INTERVIEW) {
            return status == ApplicationStatus.HUMAN_INTERVIEW;
        }
        return stageForStatus(status) == lastPreOffer.get()
                || (lastPreOffer.get() == RecruitmentStageCode.SCREENING && status == ApplicationStatus.NEW);
    }

    public Optional<RecruitmentStage> findStageEntity(long jobId, RecruitmentStageCode code) {
        if (stages == null || code == null) return Optional.empty();
        return stages.findByJob_IdOrderBySortOrderAsc(jobId).stream()
                .filter(stage -> code.name().equalsIgnoreCase(stage.getStageCode()))
                .findFirst();
    }

    public static RecruitmentStageCode stageForStatus(ApplicationStatus status) {
        if (status == null) return null;
        return switch (status) {
            case NEW -> RecruitmentStageCode.APPLIED;
            case IN_REVIEW -> RecruitmentStageCode.SCREENING;
            case ASSESSMENT -> RecruitmentStageCode.ASSESSMENT;
            case INTERVIEW -> RecruitmentStageCode.INTERVIEW;
            case HUMAN_INTERVIEW -> RecruitmentStageCode.HUMAN_INTERVIEW;
            case OFFER -> RecruitmentStageCode.OFFER;
            case HIRED -> RecruitmentStageCode.HIRED;
            case REJECTED, FAILED, WITHDRAWN -> null;
        };
    }

    public static ApplicationStatus statusForStage(RecruitmentStageCode code) {
        if (code == null) return null;
        return switch (code) {
            case APPLIED -> ApplicationStatus.NEW;
            case SCREENING -> ApplicationStatus.IN_REVIEW;
            case ASSESSMENT -> ApplicationStatus.ASSESSMENT;
            case INTERVIEW -> ApplicationStatus.INTERVIEW;
            case HUMAN_INTERVIEW -> ApplicationStatus.HUMAN_INTERVIEW;
            case OFFER -> ApplicationStatus.OFFER;
            case HIRED -> ApplicationStatus.HIRED;
        };
    }

    private void checkSingleRoundPassed(Application application, RecruitmentStageCode prereq, RecruitmentStageCode target) {
        switch (prereq) {
            case SCREENING -> {
                if (!HumanInterviewGate.cvPassed(application)) {
                    throw new BusinessException(
                            "Ứng viên phải vượt qua vòng lọc CV trước khi chuyển sang " + target.defaultName(),
                            HttpStatus.CONFLICT,
                            "CV_SCREENING_NOT_PASSED");
                }
            }
            case ASSESSMENT -> {
                if (!HumanInterviewGate.officialAssessmentPassed(jobTests, assessmentSubmissions, application.getId())) {
                    throw new BusinessException(
                            "Ứng viên phải vượt qua bài kiểm tra kỹ thuật trước khi chuyển sang " + target.defaultName(),
                            HttpStatus.CONFLICT,
                            "ASSESSMENT_NOT_PASSED");
                }
            }
            case INTERVIEW -> {
                if (!HumanInterviewGate.aiInterviewPassed(aiInterviews, application.getId())) {
                    throw new BusinessException(
                            "Ứng viên phải vượt qua vòng Phỏng vấn AI trước khi chuyển sang " + target.defaultName(),
                            HttpStatus.CONFLICT,
                            "AI_INTERVIEW_NOT_PASSED");
                }
            }
            default -> { }
        }
    }

    private boolean isRoundPassed(Application application, RecruitmentStageCode round) {
        return switch (round) {
            case SCREENING -> HumanInterviewGate.cvPassed(application);
            case ASSESSMENT -> HumanInterviewGate.officialAssessmentPassed(jobTests, assessmentSubmissions, application.getId());
            case INTERVIEW -> HumanInterviewGate.aiInterviewPassed(aiInterviews, application.getId());
            default -> true;
        };
    }
}

