package com.smarthire.tenant.aiInterview.service;

import com.smarthire.common.exception.BusinessException;
import com.smarthire.domain.enums.ApplicationStatus;
import com.smarthire.domain.enums.CvScreeningStatus;
import com.smarthire.domain.enums.RecruitmentStageCode;
import com.smarthire.domain.tenant.entity.Application;
import com.smarthire.domain.tenant.entity.Job;
import com.smarthire.domain.tenant.repository.JobRepository;
import com.smarthire.domain.tenant.repository.ApplicationRepository;
import com.smarthire.messaging.TenantJobExecutor;
import com.smarthire.multitenancy.context.TenantContext;
import com.smarthire.tenant.aiInterview.dto.request.AiInterviewConfigRequest;
import com.smarthire.tenant.cv.service.CvAccess;
import java.time.Instant;
import java.util.List;
import java.util.concurrent.Executor;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Qualifier;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.transaction.support.TransactionSynchronization;
import org.springframework.transaction.support.TransactionSynchronizationManager;

@Service
public class AiInterviewConfigService {
    private static final Logger log = LoggerFactory.getLogger(AiInterviewConfigService.class);
    private final JobRepository jobs;
    private final ApplicationRepository applications;
    private final CvAccess access;
    private final AiInterviewInvitationService invitations;
    private final com.smarthire.domain.tenant.repository.JobSkillRepository skills;
    private Executor inviteExecutor;
    private TenantJobExecutor tenantExecutor;
    private com.smarthire.tenant.workflow.service.RecruitmentWorkflowService workflow;

    public AiInterviewConfigService(JobRepository jobs, ApplicationRepository applications, CvAccess access,
                                     AiInterviewInvitationService invitations, com.smarthire.domain.tenant.repository.JobSkillRepository skills) {
        this.skills = skills;
        this.jobs = jobs; this.applications = applications; this.access = access; this.invitations = invitations;
    }

    @Autowired(required = false)
    public void setInviteExecutor(@Qualifier("interviewConversationExecutor") Executor inviteExecutor) {
        this.inviteExecutor = inviteExecutor;
    }

    @Autowired(required = false)
    public void setTenantExecutor(TenantJobExecutor tenantExecutor) {
        this.tenantExecutor = tenantExecutor;
    }

    @Autowired(required = false)
    public void setWorkflow(com.smarthire.tenant.workflow.service.RecruitmentWorkflowService workflow) {
        this.workflow = workflow;
    }
    @Transactional(readOnly = true)
    public AiInterviewConfigRequest get(long id) { return view(job(id)); }

    @Transactional
    public AiInterviewConfigRequest update(long id, AiInterviewConfigRequest request) {
        Job job = job(id);
        if (workflow != null) {
            boolean stageEnabled = workflow.isEnabled(job, RecruitmentStageCode.INTERVIEW);
            if (request.enabled() != stageEnabled) {
                if (!stageEnabled) {
                    throw new BusinessException(
                            "Vòng Phỏng vấn AI chưa được kích hoạt trong quy trình tuyển dụng của tin này",
                            HttpStatus.CONFLICT,
                            "AI_INTERVIEW_STAGE_DISABLED");
                }
                throw new BusinessException(
                        "Không thể tắt Phỏng vấn AI tại đây vì vòng này đang bật trong quy trình tuyển dụng của tin",
                        HttpStatus.CONFLICT,
                        "AI_INTERVIEW_STAGE_LOCKED");
            }
        }
        boolean relative = InterviewPolicies.relativeAvailability(request.policy());
        if (!relative && request.enabled() && request.availableUntil() != null && !request.availableUntil().isAfter(Instant.now())) {
            throw new BusinessException("Availability deadline must be in the future", HttpStatus.BAD_REQUEST, "AI_INTERVIEW_BAD_CONFIG");
        }
        if (!relative && request.availableFrom() != null && request.availableUntil() != null
                && !request.availableFrom().isBefore(request.availableUntil())) {
            throw new BusinessException("Availability start must be before the deadline", HttpStatus.BAD_REQUEST,
                    "AI_INTERVIEW_BAD_CONFIG");
        }
        InterviewPolicies.requireCommunicationOnly(request.policy());
        InterviewPolicies.validate(request, jobSkills(id), request.enabled());
        var policy = InterviewPolicies.communicationPolicy(request.policy());
        job.setAiInterviewPolicyJson(InterviewPolicies.json(policy));
        job.setAiInterviewEnabled(request.enabled());
        job.setAiInterviewPassingScore(request.passingScore());
        job.setAiInterviewQuestionCount(policy.processes().stream().filter(p -> p.enabled())
                .mapToInt(p -> InterviewProcessSettings.questionCount(p.config())).sum());
        job.setAiInterviewAvailableFrom(relative ? null : request.availableFrom());
        job.setAiInterviewAvailableUntil(relative ? null : request.availableUntil());
        if (request.enabled() && (workflow == null || workflow.isEnabled(job, RecruitmentStageCode.INTERVIEW))) {
            List<Long> eligibleAppIds = applications.findByJob_IdOrderByIdDesc(id).stream()
                    .filter(a -> a.getStatus() == ApplicationStatus.INTERVIEW
                            && a.getArchivedAt() == null && a.getWithdrawnAt() == null
                            && isEligibleForAutoInvite(job, a))
                    .map(Application::getId)
                    .toList();
            dispatchPendingInvitations(eligibleAppIds);
        }
        return view(job);
    }

    private boolean isEligibleForAutoInvite(Job job, Application application) {
        if (workflow != null) {
            return workflow.areAllPrerequisitesMet(application, RecruitmentStageCode.INTERVIEW);
        }
        return application.getCvScreeningStatus() == CvScreeningStatus.PASSED;
    }
    public AiInterviewConfigRequest suggest(long id, AiInterviewConfigRequest request) {
        job(id);
        throw new BusinessException("Lộ trình nhiều quy trình sẽ được phát triển trong tương lai. Hãy cấu hình Communication.", HttpStatus.CONFLICT, "AI_INTERVIEW_PROCESS_UNAVAILABLE");
    }
    private void dispatchPendingInvitations(List<Long> applicationIds) {
        if (applicationIds.isEmpty()) return;
        String tenant = TenantContext.getCurrentTenant();
        if (inviteExecutor != null && tenantExecutor != null && tenant != null
                && TransactionSynchronizationManager.isSynchronizationActive()) {
            TransactionSynchronizationManager.registerSynchronization(new TransactionSynchronization() {
                @Override
                public void afterCommit() {
                    inviteExecutor.execute(() -> tenantExecutor.execute(tenant, () -> {
                        for (Long appId : applicationIds) {
                            try {
                                invitations.invite(appId, null);
                            } catch (Exception ex) {
                                log.warn("Async AI interview invitation failed for application {}: {}", appId, ex.getMessage());
                            }
                        }
                    }));
                }
            });
            return;
        }
        applicationIds.forEach(appId -> invitations.invite(appId, null));
    }

    private java.util.Set<String> jobSkills(long id) {
        return skills.findByJob_IdOrderByIdAsc(id).stream().map(s -> s.getSkill().getName()).collect(java.util.stream.Collectors.toSet());
    }
    private Job job(long id) {
        var job = jobs.findById(id).orElseThrow(() -> new BusinessException("Job not found", HttpStatus.NOT_FOUND, "JOB_NOT_FOUND"));
        access.requireJob(job);
        return job;
    }
    private AiInterviewConfigRequest view(Job job) {
        AiInterviewConfigRequest config = InterviewPolicies.config(job);
        if (workflow != null) {
            boolean stageEnabled = workflow.isEnabled(job, RecruitmentStageCode.INTERVIEW);
            if (config.enabled() != stageEnabled) {
                return new AiInterviewConfigRequest(
                        stageEnabled,
                        config.passingScore(),
                        config.questionCount(),
                        config.availableFrom(),
                        config.availableUntil(),
                        config.policy());
            }
        }
        return config;
    }
}
