package com.smarthire.tenant.aiInterview.service;

import com.smarthire.common.exception.BusinessException;
import com.smarthire.domain.enums.AiInterviewStatus;
import com.smarthire.domain.enums.ApplicationStatus;
import com.smarthire.domain.enums.NotificationCategory;
import com.smarthire.domain.enums.RecruitmentStageCode;
import com.smarthire.domain.tenant.entity.AiInterview;
import com.smarthire.domain.tenant.entity.Notification;
import com.smarthire.domain.tenant.entity.RecruitmentStage;
import com.smarthire.domain.tenant.repository.AiInterviewRepository;
import com.smarthire.domain.tenant.repository.ApplicationRepository;
import com.smarthire.domain.tenant.repository.NotificationRepository;
import com.smarthire.multitenancy.context.TenantContext;
import com.smarthire.tenant.applicant.service.AiInterviewInviteService;
import com.smarthire.tenant.notification.service.NotificationPreferenceService;
import java.time.Instant;
import java.time.ZoneId;
import java.time.format.DateTimeFormatter;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
public class AiInterviewInvitationService {
    private static final DateTimeFormatter INVITATION_TIME = DateTimeFormatter.ofPattern("HH:mm dd/MM/yyyy")
            .withZone(ZoneId.of("Asia/Bangkok"));
    private final ApplicationRepository applications;
    private final AiInterviewRepository interviews;
    private final NotificationRepository notifications;
    private final AiInterviewActivityLog activity;
    private final AiInterviewInviteService emailInvites;
    private final NotificationPreferenceService preferences;

    @org.springframework.beans.factory.annotation.Autowired(required = false)
    private com.smarthire.domain.tenant.repository.JobTestRepository jobTests;
    @org.springframework.beans.factory.annotation.Autowired(required = false)
    private com.smarthire.domain.tenant.repository.SubmissionRepository assessmentSubmissions;
    @org.springframework.beans.factory.annotation.Autowired(required = false)
    private com.smarthire.tenant.workflow.service.RecruitmentWorkflowService workflow;

    public AiInterviewInvitationService(ApplicationRepository applications, AiInterviewRepository interviews,
                                        NotificationRepository notifications, AiInterviewActivityLog activity,
                                        AiInterviewInviteService emailInvites, NotificationPreferenceService preferences) {
        this.applications = applications;
        this.interviews = interviews;
        this.notifications = notifications;
        this.activity = activity;
        this.emailInvites = emailInvites;
        this.preferences = preferences;
    }

    @Transactional
    public AiInterview invite(long applicationId, RecruitmentStage stage) {
        String tenant = TenantContext.getCurrentTenant();
        if (tenant == null || tenant.isBlank() || "smarthire_master".equals(tenant)) {
            throw new BusinessException("Tenant access required", HttpStatus.FORBIDDEN, "AI_INTERVIEW_FORBIDDEN");
        }
        // Serialize automatic and recruiter invitations for the same application.
        var application = applications.findByIdForUpdate(applicationId)
                .orElseThrow(() -> new BusinessException("Application not found", HttpStatus.NOT_FOUND, "APPLICATION_NOT_FOUND"));
        if (!AiInterviewEligibility.openRound(application.getStatus()) || application.getArchivedAt() != null
                || application.getWithdrawnAt() != null) {
            throw new BusinessException("Application must be in the interview round", HttpStatus.CONFLICT, "AI_INTERVIEW_NOT_ELIGIBLE");
        }
        var existing = interviews.findByApplication_IdOrderByIdDesc(applicationId);
        if (workflow != null) {
            workflow.requireStageEnabled(application.getJob(), RecruitmentStageCode.INTERVIEW);
            AiInterviewEligibility.require(application, workflow.isEnabled(application.getJob(), RecruitmentStageCode.SCREENING));
            workflow.requirePrerequisites(application, RecruitmentStageCode.INTERVIEW);
        } else {
            AiInterviewEligibility.require(application);
            if (jobTests != null && assessmentSubmissions != null
                    && !com.smarthire.tenant.interview.service.HumanInterviewGate.officialAssessmentPassed(
                            jobTests, assessmentSubmissions, applicationId)) {
                throw new BusinessException("Ứng viên phải vượt qua bài kiểm tra kỹ thuật trước khi phỏng vấn AI",
                        HttpStatus.CONFLICT, "ASSESSMENT_NOT_PASSED");
            }
        }
        if (!existing.isEmpty()) {
            var latest = existing.get(0);
            if (latest.getCompletedAt() != null || latest.getConfigSnapshotJson() != null && InterviewPolicies.communicationOnly(InterviewPolicies.config(latest).policy())) return latest;
        }
        return createAttempt(application, stage, 1, null);
    }

    @Transactional
    public AiInterview openNextAttempt(long applicationId) {
        return openNextAttempt(applicationId, false);
    }

    @Transactional
    public AiInterview openNextAttempt(long applicationId, boolean force) {
        requireTenant();
        var application = applications.findByIdForUpdate(applicationId)
                .orElseThrow(() -> new BusinessException("Application not found", HttpStatus.NOT_FOUND, "APPLICATION_NOT_FOUND"));
        if (force && !AiInterviewEligibility.openRound(application.getStatus())) {
            application.setStatus(ApplicationStatus.INTERVIEW);
            applications.save(application);
        }
        if (!AiInterviewEligibility.openRound(application.getStatus()) || application.getArchivedAt() != null
                || application.getWithdrawnAt() != null) {
            throw new BusinessException("Application must be in the interview round", HttpStatus.CONFLICT, "AI_INTERVIEW_NOT_ELIGIBLE");
        }
        if (workflow != null) {
            workflow.requireStageEnabled(application.getJob(), RecruitmentStageCode.INTERVIEW);
            AiInterviewEligibility.require(application, workflow.isEnabled(application.getJob(), RecruitmentStageCode.SCREENING));
        } else {
            AiInterviewEligibility.require(application);
        }
        var existing = interviews.findByApplication_IdOrderByIdDesc(applicationId);
        if (existing.isEmpty()) return createAttempt(application, null, 1, null);
        var latest = existing.get(0);
        if (!force && (latest.getStatus() != AiInterviewStatus.FAILED || !InterviewPolicies.canRetry(latest, java.time.Instant.now()))) {
            if (latest.getStatus() != AiInterviewStatus.PASSED && latest.getStatus() != AiInterviewStatus.FAILED
                    && latest.getStatus() != AiInterviewStatus.SCORED) return latest;
            throw new BusinessException("AI interview attempt already completed", HttpStatus.CONFLICT, "AI_INTERVIEW_ALREADY_COMPLETED");
        }
        return createAttempt(application, latest.getWorkflowStage(), latest.getAttemptNumber() + 1, latest);
    }

    private AiInterview createAttempt(com.smarthire.domain.tenant.entity.Application application, RecruitmentStage stage, int attemptNumber, AiInterview previous) {
        AiInterview interview = AiInterview.builder()
                .application(application).workflowStage(stage).status(AiInterviewStatus.GENERATING)
                .attemptNumber(attemptNumber).build();
        InterviewPolicies.snapshot(interview);
        if (previous != null && previous.getConfigSnapshotJson() != null) {
            var prior = InterviewPolicies.config(previous);
            var config = InterviewPolicies.withWindow(InterviewPolicies.config(interview), prior.availableFrom(), prior.availableUntil());
            var snapshot = (com.fasterxml.jackson.databind.node.ObjectNode) InterviewPolicies.tree(interview.getConfigSnapshotJson());
            snapshot.set("availableFrom", InterviewPolicies.tree(InterviewPolicies.json(config.availableFrom())));
            snapshot.set("availableUntil", InterviewPolicies.tree(InterviewPolicies.json(config.availableUntil())));
            interview.setConfigSnapshotJson(snapshot.toString());
        }
        if (previous != null && previous.getContextSnapshotJson() != null) {
            try {
                var prevCtx = (com.fasterxml.jackson.databind.node.ObjectNode) InterviewPolicies.tree(previous.getContextSnapshotJson());
                prevCtx.put("questionsApproved", false);
                prevCtx.remove("questionsApprovedAt");
                prevCtx.put("proctorRequired", true);
                prevCtx.remove("proctorApproved");
                prevCtx.remove("proctorApprovedAt");
                prevCtx.remove("proctorCandidateReady");
                prevCtx.remove("proctorCandidateReadyAt");
                prevCtx.remove("proctorTerminated");
                prevCtx.remove("proctorTerminationReason");
                interview.setContextSnapshotJson(prevCtx.toString());
            } catch (Exception ignored) {}
        } else {
            try {
                var initCtx = (com.fasterxml.jackson.databind.node.ObjectNode) InterviewPolicies.tree("{}");
                initCtx.put("questionsApproved", false);
                initCtx.put("proctorRequired", true);
                interview.setContextSnapshotJson(initCtx.toString());
            } catch (Exception ignored) {}
        }
        interview = interviews.save(interview);
        var config = InterviewPolicies.config(interview);
        activity.record(interview, "INVITED", "Attempt " + attemptNumber + " created for application " + application.getId()
                + "; generation of " + config.questionCount() + " Communication questions queued");
        if (!preferences.webOff(application.getCandidate(), NotificationCategory.AI_INTERVIEW)) {
            notifications.save(Notification.builder()
                    .candidate(application.getCandidate())
                    .type("AI_INTERVIEW_INVITATION")
                    .title(attemptNumber == 1 ? "Lời mời phỏng vấn AI" : "Lượt làm lại AI Interview")
                    .body(invitationBody(application.getJob().getTitle(), config.availableFrom(), config.availableUntil(),
                            config.policy().durationMinutes(), config.policy().maxAttempts()))
                    .payloadJson("{\"aiInterviewId\":" + interview.getId() + ",\"applicationId\":" + application.getId()
                            + ",\"path\":\"/interviews/" + interview.getId() + "\"}")
                    .build());
            activity.record(interview, "NOTIFICATION_SENT", "AI_INTERVIEW_INVITATION");
        }
        emailInvites.sendForInterview(application, config);
        return interview;
    }

    private static String invitationBody(String jobTitle, Instant availableFrom, Instant availableUntil,
            int durationMinutes, int maxAttempts) {
        return "Chúc mừng, bạn đã vượt qua vòng Bài kiểm tra kỹ thuật cho vị trí " + jobTitle + ".\n"
                + "Vòng tiếp theo là AI Interview.\n"
                + "Thời gian có thể bắt đầu: " + formatTime(availableFrom, "Ngay khi câu hỏi sẵn sàng") + "\n"
                + "Hạn hoàn thành: " + formatTime(availableUntil, "Không giới hạn") + "\n"
                + "Thời lượng: " + durationMinutes + " phút\n"
                + "Số lần thực hiện: " + maxAttempts + "\n"
                + "Bạn có thể bắt đầu AI Interview bất kỳ lúc nào trong khoảng thời gian trên.";
    }

    private static String formatTime(Instant value, String fallback) {
        return value == null ? fallback : INVITATION_TIME.format(value);
    }

    private void requireTenant() {
        String tenant = com.smarthire.multitenancy.context.TenantContext.getCurrentTenant();
        if (tenant == null || tenant.isBlank() || "smarthire_master".equals(tenant)) {
            throw new BusinessException("Tenant access required", HttpStatus.FORBIDDEN, "AI_INTERVIEW_FORBIDDEN");
        }
    }
}
