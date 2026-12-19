package com.smarthire.tenant.aiInterview.service;

import com.smarthire.common.exception.BusinessException;
import com.smarthire.domain.enums.AiInterviewStatus;
import com.smarthire.domain.enums.RecruitmentStageCode;
import com.smarthire.domain.tenant.entity.AiAnswer;
import com.smarthire.domain.tenant.entity.AiFeedback;
import com.smarthire.domain.tenant.entity.AiInterview;
import com.smarthire.domain.tenant.entity.AiQuestion;
import com.smarthire.domain.tenant.entity.Application;
import com.smarthire.domain.tenant.entity.Candidate;
import com.smarthire.domain.tenant.entity.Notification;
import com.smarthire.domain.tenant.entity.RecruitmentStage;
import com.smarthire.domain.tenant.entity.User;
import com.smarthire.domain.tenant.repository.AiAnswerRepository;
import com.smarthire.domain.tenant.repository.AiFeedbackRepository;
import com.smarthire.domain.tenant.repository.AiInterviewLogRepository;
import com.smarthire.domain.tenant.repository.AiInterviewRepository;
import com.smarthire.domain.tenant.repository.AiQuestionRepository;
import com.smarthire.domain.tenant.repository.ApplicationRepository;
import com.smarthire.domain.tenant.repository.JobAssignmentRepository;
import com.smarthire.domain.tenant.repository.NotificationRepository;
import com.smarthire.domain.tenant.repository.RecruitmentStageRepository;
import com.smarthire.tenant.aiInterview.dto.request.AiQuestionRequest;
import com.smarthire.tenant.aiInterview.dto.request.CreateAiInterviewRequest;
import com.smarthire.tenant.aiInterview.dto.request.UpdateAiInterviewRequest;
import com.smarthire.tenant.aiInterview.dto.request.UpsertAiAnswerRequest;
import com.smarthire.tenant.aiInterview.dto.request.ProctorEventRequest;
import com.smarthire.tenant.aiInterview.dto.response.AiAnswerResponse;
import com.smarthire.tenant.aiInterview.dto.response.AiInterviewLogResponse;
import com.smarthire.tenant.aiInterview.dto.response.AiInterviewPage;
import com.smarthire.tenant.aiInterview.dto.response.AiInterviewResponse;
import com.smarthire.tenant.aiInterview.dto.response.AiQuestionResponse;
import com.smarthire.tenant.aiInterview.mapper.AiInterviewMapper;
import com.smarthire.tenant.cv.service.CvAccess;
import java.time.Duration;
import java.time.Instant;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.function.Function;
import java.util.stream.Collectors;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.PageRequest;
import org.springframework.data.domain.Sort;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
public class AiInterviewService {

    private final AiInterviewRepository interviews;
    private final AiQuestionRepository questions;
    private final AiAnswerRepository answers;
    private final AiFeedbackRepository feedbacks;
    private final ApplicationRepository applications;
    private final RecruitmentStageRepository stages;
    private final AiInterviewMapper mapper;
    private final CvAccess access;
    private final AiInterviewInvitationService invitations;
    private final AiInterviewActivityLog activity;
    private final AiInterviewLogRepository logs;
    private final AiInterviewProcessEngine processEngine;
    private final AiInterviewEvaluationService evaluation;
    private final InterviewConversationService conversation;
    @SuppressWarnings("unused")
    private final com.smarthire.domain.tenant.repository.AiInterviewProcessRunRepository processRuns;
    private final com.smarthire.domain.tenant.repository.AiInterviewConsentRepository consents;
    private InterviewRagService ragService;
    private NotificationRepository notifications;
    private JobAssignmentRepository jobAssignments;
    private com.smarthire.tenant.aiInterview.realtime.ProctorTokenService proctorTokens;
    private com.smarthire.tenant.aiInterview.realtime.ProctorSignalingWebSocketHandler proctorSignaling;
    private com.smarthire.common.storage.FileStorageService storage;
    private com.smarthire.domain.tenant.repository.JobTestRepository jobTests;
    private com.smarthire.domain.tenant.repository.SubmissionRepository assessmentSubmissions;
    private com.smarthire.domain.tenant.repository.ApplicationStatusHistoryRepository statusHistory;

    @org.springframework.beans.factory.annotation.Autowired(required = false)
    public void setProctorTokens(com.smarthire.tenant.aiInterview.realtime.ProctorTokenService proctorTokens) {
        this.proctorTokens = proctorTokens;
    }

    @org.springframework.beans.factory.annotation.Autowired(required = false)
    public void setProctorSignaling(com.smarthire.tenant.aiInterview.realtime.ProctorSignalingWebSocketHandler proctorSignaling) {
        this.proctorSignaling = proctorSignaling;
    }

    @org.springframework.beans.factory.annotation.Autowired(required = false)
    public void setRagService(InterviewRagService ragService) {
        this.ragService = ragService;
    }

    @org.springframework.beans.factory.annotation.Autowired(required = false)
    public void setNotifications(NotificationRepository notifications) {
        this.notifications = notifications;
    }

    @org.springframework.beans.factory.annotation.Autowired(required = false)
    public void setJobAssignments(JobAssignmentRepository jobAssignments) {
        this.jobAssignments = jobAssignments;
    }

    @org.springframework.beans.factory.annotation.Autowired(required = false)
    public void setStorage(com.smarthire.common.storage.FileStorageService storage) {
        this.storage = storage;
    }

    @org.springframework.beans.factory.annotation.Autowired(required = false)
    public void setAssessmentGates(
            com.smarthire.domain.tenant.repository.JobTestRepository jobTests,
            com.smarthire.domain.tenant.repository.SubmissionRepository assessmentSubmissions,
            com.smarthire.domain.tenant.repository.ApplicationStatusHistoryRepository statusHistory) {
        this.jobTests = jobTests;
        this.assessmentSubmissions = assessmentSubmissions;
        this.statusHistory = statusHistory;
    }

    @org.springframework.beans.factory.annotation.Autowired(required = false)
    private com.smarthire.tenant.workflow.service.RecruitmentWorkflowService workflow;

    private void requireAssessmentPassedIfConfigured(Application application) {
        if (workflow != null) {
            workflow.requirePrerequisites(application, RecruitmentStageCode.INTERVIEW);
            return;
        }
        if (application.getCvScreeningStatus() != com.smarthire.domain.enums.CvScreeningStatus.PASSED) {
            throw new BusinessException("Ứng viên phải vượt qua vòng lọc CV trước khi phỏng vấn AI",
                    HttpStatus.CONFLICT, "CV_SCREENING_NOT_PASSED");
        }
        if (jobTests != null && assessmentSubmissions != null
                && !com.smarthire.tenant.interview.service.HumanInterviewGate.officialAssessmentPassed(
                        jobTests, assessmentSubmissions, application.getId())) {
            throw new BusinessException("Ứng viên phải vượt qua bài kiểm tra kỹ thuật trước khi phỏng vấn AI",
                    HttpStatus.CONFLICT, "ASSESSMENT_NOT_PASSED");
        }
    }

    private boolean shouldAdvanceToInterviewForCreate(Application application) {
        if (application == null || application.getArchivedAt() != null || application.getWithdrawnAt() != null) {
            return false;
        }
        var status = application.getStatus();
        if (workflow != null) {
            return status == com.smarthire.domain.enums.ApplicationStatus.NEW
                    || status == com.smarthire.domain.enums.ApplicationStatus.IN_REVIEW
                    || status == com.smarthire.domain.enums.ApplicationStatus.ASSESSMENT
                    || status == com.smarthire.domain.enums.ApplicationStatus.HUMAN_INTERVIEW;
        }
        return status == com.smarthire.domain.enums.ApplicationStatus.ASSESSMENT
                || status == com.smarthire.domain.enums.ApplicationStatus.HUMAN_INTERVIEW;
    }

    public AiInterviewService(
            AiInterviewRepository interviews,
            AiQuestionRepository questions,
            AiAnswerRepository answers,
            AiFeedbackRepository feedbacks,
            ApplicationRepository applications,
            RecruitmentStageRepository stages,
            AiInterviewMapper mapper,
            CvAccess access, AiInterviewInvitationService invitations,
            AiInterviewActivityLog activity, AiInterviewLogRepository logs, AiInterviewProcessEngine processEngine,
            com.smarthire.domain.tenant.repository.AiInterviewProcessRunRepository processRuns,
            com.smarthire.domain.tenant.repository.AiInterviewConsentRepository consents, AiInterviewEvaluationService evaluation, InterviewConversationService conversation) {
        this.interviews = interviews;
        this.questions = questions;
        this.answers = answers;
        this.feedbacks = feedbacks;
        this.applications = applications;
        this.stages = stages;
        this.mapper = mapper;
        this.access = access;
        this.invitations = invitations;
        this.activity = activity;
        this.evaluation = evaluation; this.conversation = conversation;
        this.logs = logs; this.processEngine = processEngine; this.processRuns = processRuns; this.consents = consents;
    }

    /**
     * Candidate asks to begin the AI Interview round of an application. Creates the next allowed attempt
     * (first questions are generated directly) or starts it once questions are ready.
     */
    @Transactional
    public AiInterviewResponse requestStart(long applicationId) {
        if (!access.candidate()) {
            throw new BusinessException("Candidate access required", HttpStatus.FORBIDDEN, "AI_INTERVIEW_FORBIDDEN");
        }
        Candidate actor = access.candidateActor();
        Application application = applications.findById(applicationId)
                .filter(a -> a.getCandidate() != null && a.getCandidate().getId().equals(actor.getId()))
                .orElseThrow(() -> new BusinessException("Application not found", HttpStatus.NOT_FOUND, "APPLICATION_NOT_FOUND"));
        var existing = interviews.findByApplication_IdOrderByIdDesc(applicationId);
        if (!existing.isEmpty() && isFinished(existing.get(0).getStatus())) {
            if (InterviewPolicies.canRetry(existing.get(0), Instant.now())) {
                return generateForStart(invitations.openNextAttempt(applicationId));
            }
            throw new BusinessException("AI interview attempt already completed", HttpStatus.CONFLICT, "AI_INTERVIEW_ALREADY_COMPLETED");
        }
        if (existing.isEmpty()) {
            requireAssessmentPassedIfConfigured(application);
            boolean requireCv = workflow == null || workflow.isEnabled(application.getJob(), RecruitmentStageCode.SCREENING);
            AiInterviewEligibility.require(application, requireCv);
            return generateForStart(invitations.invite(applicationId, null));
        }
        AiInterview current = existing.get(0);
        requireActiveApplication(current);
        return switch (current.getStatus()) {
            case QUESTIONS_READY, IN_PROGRESS -> mapper.toResponse(current);
            case CREATED, ERROR -> {
                if (current.getCompletedAt() == null) {
                    requeueGeneration(current.getId());
                    yield generateForStart(current);
                }
                yield mapper.toResponse(current);
            }
            case GENERATING -> generateForStart(current);
            default -> mapper.toResponse(current);
        };
    }

    private AiInterviewResponse generateForStart(AiInterview interview) {
        // Uses the existing tenant context and locked, idempotent generation path.
        if (interview.getStatus() == AiInterviewStatus.GENERATING) evaluation.process(interview.getId());
        return mapper.toResponse(interview);
    }

    @Transactional(readOnly = true)
    public List<AiInterviewLogResponse> logs(long id) {
        requireStaff();
        load(id);
        return logs.findByAiInterview_IdOrderByIdAsc(id).stream().map(mapper::toLog).toList();
    }

    private static boolean isFinished(AiInterviewStatus status) {
        return status == AiInterviewStatus.PASSED || status == AiInterviewStatus.FAILED || status == AiInterviewStatus.SCORED;
    }

    /** Re-queues generation only for attempts that never received questions; otherwise returns the current state. */
    private AiInterviewResponse requeueGeneration(long id) {
        AiInterview interview = loadAccessibleForUpdate(id);
        boolean untouched = interview.getStartedAt() == null && interview.getCompletedAt() == null
                && questions.findByAiInterview_IdOrderByQuestionOrderAscIdAsc(id).isEmpty();
        if ((interview.getStatus() == AiInterviewStatus.CREATED || interview.getStatus() == AiInterviewStatus.ERROR) && untouched) {
            interview.setErrorMessage(null);
            interview.setStatus(AiInterviewStatus.GENERATING);
            activity.record(interview, "GENERATION_QUEUED", "Requested by candidate");
        }
        return mapper.toResponse(interview);
    }

    @Transactional
    public AiInterviewResponse create(CreateAiInterviewRequest request) {
        requireStaff();
        Application application = applications.findById(request.applicationId())
                .orElseThrow(() -> new BusinessException("Application not found", HttpStatus.NOT_FOUND, "APPLICATION_NOT_FOUND"));
        requireAssessmentPassedIfConfigured(application);
        RecruitmentStage stage = resolveStage(request.workflowStageId(), application);

        if (shouldAdvanceToInterviewForCreate(application)) {
            if (statusHistory != null) {
                var row = new com.smarthire.domain.tenant.entity.ApplicationStatusHistory();
                row.setApplication(application);
                row.setFromStatus(application.getStatus().name());
                row.setToStatus(com.smarthire.domain.enums.ApplicationStatus.INTERVIEW.name());
                row.setNote("Mời phỏng vấn AI");
                statusHistory.save(row);
            }
            application.setStatus(com.smarthire.domain.enums.ApplicationStatus.INTERVIEW);
            if (stages != null) {
                stages.findByJob_IdOrderBySortOrderAsc(application.getJob().getId()).stream()
                        .filter(s -> "INTERVIEW".equalsIgnoreCase(s.getStageCode())
                                || "AI Interview".equalsIgnoreCase(s.getName())
                                || "Interview".equalsIgnoreCase(s.getName()))
                        .findFirst()
                        .ifPresent(application::setStage);
            }
            applications.save(application);
        }
        var existing = interviews.findByApplication_IdOrderByIdDesc(application.getId());
        AiInterview interview;
        if (!existing.isEmpty() && isFinished(existing.get(0).getStatus())) {
            interview = invitations.openNextAttempt(application.getId(), true);
        } else {
            interview = invitations.invite(application.getId(), stage);
        }
        if (interview.getStatus() == AiInterviewStatus.GENERATING) {
            try {
                evaluation.process(interview.getId());
            } catch (Exception ex) {
                // Background worker can retry if immediate generation fails
            }
        }
        return mapper.toResponse(interview, loadQuestionResponses(interview));
    }

    @Transactional(readOnly = true)
    public List<AiInterviewResponse> mine() {
        if (!access.candidate()) {
            throw new BusinessException("Candidate access required", HttpStatus.FORBIDDEN, "AI_INTERVIEW_FORBIDDEN");
        }
        Candidate actor = access.candidateActor();
        return interviews.findByApplication_Candidate_IdOrderByIdDesc(actor.getId()).stream()
                .map(mapper::toResponse).toList();
    }

    @Transactional
    public AiInterviewResponse start(long id) {
        AiInterview interview = loadAccessibleForUpdate(id);
        requireCandidateOwns(interview);
        requireActiveApplication(interview);
        if (interview.getStatus() == AiInterviewStatus.IN_PROGRESS) {
            if (InterviewPolicies.expired(interview)) return submitExpired(interview);
            return mapper.toResponse(interview, loadQuestionResponses(interview));
        }
        boolean retryOpening = InterviewPolicies.isConversation(interview) && interview.getStatus() == AiInterviewStatus.ERROR
                && interview.getStartedAt() == null && interview.getCompletedAt() == null;
        if ((interview.getStatus() != AiInterviewStatus.QUESTIONS_READY && !retryOpening)
                || !InterviewPolicies.isConversation(interview) && questions.findByAiInterview_IdOrderByQuestionOrderAscIdAsc(id).isEmpty()) {
            throw new BusinessException("Interview questions are not ready", HttpStatus.CONFLICT, "AI_INTERVIEW_NOT_READY");
        }
        if (!AiInterviewMapper.isQuestionsApproved(interview)) {
            throw new BusinessException("Đề phỏng vấn đang chờ nhà tuyển dụng kiểm tra và duyệt.", HttpStatus.CONFLICT, "AI_QUESTIONS_NOT_APPROVED");
        }
        if (isProctorApprovalRequired(interview) && !AiInterviewMapper.isProctorApproved(interview)) {
            throw new BusinessException("Phiên phỏng vấn đang chờ Giám sát viên (HR/Admin) kiểm tra góc quay camera và phê duyệt bắt đầu.", HttpStatus.CONFLICT, "AI_PROCTOR_NOT_APPROVED");
        }
        if ((InterviewPolicies.voiceEnabled(interview) || isProctorApprovalRequired(interview))
                && !consents.findByAiInterview_Id(id).map(c -> c.isAccepted()).orElse(false)) {
            throw new BusinessException("Recording & proctoring consent is required before starting", HttpStatus.CONFLICT, "AI_VOICE_CONSENT_REQUIRED");
        }
        var now = Instant.now();
        if (interview.getConfigSnapshotJson() != null) {
            var config = InterviewPolicies.config(interview);
            if (config.availableFrom() != null && now.isBefore(config.availableFrom())) {
                throw new BusinessException("AI interview is not available yet", HttpStatus.CONFLICT,
                        "AI_INTERVIEW_NOT_STARTED");
            }
            if (config.availableUntil() != null && !now.isBefore(config.availableUntil())) {
                throw new BusinessException("AI interview is not available for this job", HttpStatus.CONFLICT, "AI_INTERVIEW_UNAVAILABLE");
            }
            interview.setPassingScoreSnapshot(config.passingScore());
            var end = now.plus(Duration.ofMinutes(config.policy().durationMinutes()));
            if (config.availableUntil() != null && config.availableUntil().isBefore(end)) end = config.availableUntil();
            interview.setExpiresAt(end);
        } else {
            interview.setPassingScoreSnapshot(interview.getApplication().getJob().getAiInterviewPassingScore());
        }
        interview.setStatus(AiInterviewStatus.IN_PROGRESS);
        if (InterviewPolicies.isConversation(interview)) {
            interview.setErrorMessage(null);
            conversation.initialize(interview);
            activity.record(interview, "STARTED", "Conversation started with pre-approved questions");
            return mapper.toResponse(interview);
        }
        interview.setStartedAt(now);
        processEngine.start(interview);
        var responses = loadQuestionResponses(interview);
        activity.record(interview, "STARTED", responses.size() + " questions; passing score "
                + interview.getPassingScoreSnapshot());
        return mapper.toResponse(interview, responses);
    }

    @Transactional
    public AiInterviewResponse complete(long id) {
        AiInterview interview = loadAccessibleForUpdate(id);
        requireCandidateOwns(interview);
        requireActiveApplication(interview);
        if (interview.getCompletedAt() != null) return mapper.toResponse(interview, loadQuestionResponses(interview));
        if (interview.getStatus() != AiInterviewStatus.IN_PROGRESS) {
            throw new BusinessException("Interview is not in progress", HttpStatus.CONFLICT, "AI_INTERVIEW_BAD_STATUS");
        }
        if (InterviewPolicies.isConversation(interview) && interview.getStartedAt() == null) {
            throw new BusinessException("Conversation is still being prepared", HttpStatus.CONFLICT, "AI_CONVERSATION_PREPARING");
        }
        if (InterviewPolicies.expired(interview)) return submitExpired(interview);
        boolean allowBlank = interview.getConfigSnapshotJson() != null;
        ensureAnswers(interview, allowBlank);
        markSubmitted(interview);
        var responses = loadQuestionResponses(interview);
        return mapper.toResponse(interview, responses);
    }

    @Transactional(noRollbackFor = BusinessException.class)
    public void recordProctorEvent(long id, ProctorEventRequest request) {
        AiInterview interview = loadAccessibleForUpdate(id);
        requireCandidateOwns(interview);
        if (interview.getStatus() != AiInterviewStatus.IN_PROGRESS || interview.getCompletedAt() != null) {
            throw new BusinessException("Interview is not in progress", HttpStatus.CONFLICT, "AI_INTERVIEW_NOT_ACTIVE");
        }
        if (InterviewPolicies.expired(interview)) {
            submitExpired(interview);
            throw new BusinessException("Interview time is over", HttpStatus.CONFLICT, "AI_INTERVIEW_EXPIRED");
        }
        if ("HEARTBEAT".equals(request.event())) {
            if (request.durationSeconds() != null) {
                String hbDetail = request.detail() == null ? "browser event" : request.detail();
                activity.record(interview, "PROCTOR_HEARTBEAT", hbDetail + "; durationSeconds=" + request.durationSeconds());
            }
            return;
        }
        String detail = request.detail() == null ? "browser event" : request.detail();
        if (request.durationSeconds() != null) detail += "; durationSeconds=" + request.durationSeconds();
        activity.record(interview, "PROCTOR_" + request.event(), detail);
        boolean earlyExit = "PROCTOR_EARLY_EXIT".equals(request.event());
        int nextViolations = incrementProctorViolations(interview);
        if (earlyExit || nextViolations >= 3) {
            String reason = earlyExit
                    ? "Ứng viên thoát phòng thi hoặc vượt quá giới hạn vi phạm: " + detail
                    : "Vượt quá giới hạn vi phạm giám sát (" + nextViolations + "/3): " + detail;
            setProctorTerminated(interview, reason);
            interview.setCompletedAt(Instant.now());
            interview.setStatus(AiInterviewStatus.FAILED);
            interview.setErrorMessage(reason);
            if (InterviewPolicies.isConversation(interview)) {
                try {
                    conversation.end(interview);
                } catch (Exception ignored) {}
            }
            activity.record(interview, "PROCTOR_AUTO_TERMINATED", reason);
            notifyProctorTerminated(id, reason);
        }
    }

    private int incrementProctorViolations(AiInterview interview) {
        com.fasterxml.jackson.databind.node.ObjectNode ctx = getContextNode(interview);
        int next = ctx.path("proctorViolationCount").asInt(0) + 1;
        ctx.put("proctorViolationCount", next);
        interview.setContextSnapshotJson(ctx.toString());
        return next;
    }

    @Transactional
    public void expireDue() {
        for (var row : interviews.findTop50ByStatusAndExpiresAtLessThanEqualOrderByIdAsc(AiInterviewStatus.IN_PROGRESS, Instant.now())) {
            var interview = interviews.findByIdForUpdate(row.getId()).orElse(null);
            if (interview == null || interview.getStatus() != AiInterviewStatus.IN_PROGRESS || !InterviewPolicies.expired(interview)) continue;
            ensureAnswers(interview, true);
            markSubmitted(interview);
        }
    }

    private AiInterviewResponse submitExpired(AiInterview interview) {
        ensureAnswers(interview, true);
        markSubmitted(interview);
        return mapper.toResponse(interview, loadQuestionResponses(interview));
    }

    private void ensureAnswers(AiInterview interview, boolean allowBlank) {
        if (InterviewPolicies.isConversation(interview)) return;
        var paper = questions.findByAiInterview_IdOrderByQuestionOrderAscIdAsc(interview.getId());
        var ids = paper.stream().map(AiQuestion::getId).toList();
        var saved = ids.isEmpty() ? java.util.List.<AiAnswer>of() : answers.findByAiQuestion_IdIn(ids);
        var byQuestion = saved.stream().collect(java.util.stream.Collectors.toMap(a -> a.getAiQuestion().getId(), java.util.function.Function.identity(), (a, b) -> a));
        boolean missing = paper.isEmpty() || paper.stream().anyMatch(q -> {
            var answer = byQuestion.get(q.getId());
            return answer == null || answer.getAnswerText() == null || answer.getAnswerText().isBlank();
        });
        if (missing && !allowBlank) {
            throw new BusinessException("Answer all questions before submitting", HttpStatus.CONFLICT, "AI_INTERVIEW_INCOMPLETE");
        }
        if (!allowBlank) return;
        for (var question : paper) {
            if (byQuestion.containsKey(question.getId())) continue;
            answers.save(AiAnswer.builder().aiQuestion(question).answerText("").answeredAt(Instant.now()).build());
        }
    }

    private void markSubmitted(AiInterview interview) {
        if (interview.getCompletedAt() != null || interview.getStatus() != AiInterviewStatus.IN_PROGRESS) return;
        interview.setCompletedAt(Instant.now());
        interview.setStatus(AiInterviewStatus.SCORING);
        if (InterviewPolicies.isConversation(interview)) conversation.end(interview);
        activity.record(interview, "SUBMITTED", "Answers submitted; evaluation queued");
        notifyProctorCompleted(interview.getId());
    }

    private void requireActiveApplication(AiInterview interview) {
        InterviewPolicies.requireCommunicationOnly(interview);
        boolean requireCv = workflow == null || workflow.isEnabled(interview.getApplication().getJob(), RecruitmentStageCode.SCREENING);
        if (interview.getConfigSnapshotJson() == null) AiInterviewEligibility.require(interview.getApplication(), requireCv);
        else AiInterviewEligibility.requireExisting(interview, requireCv);
        var application = interview.getApplication();
        if (!AiInterviewEligibility.openRound(application.getStatus())
                || application.getArchivedAt() != null || application.getWithdrawnAt() != null) {
            throw new BusinessException("Application is no longer in the interview round", HttpStatus.CONFLICT, "AI_INTERVIEW_NOT_ELIGIBLE");
        }
    }

    @Transactional(readOnly = true)
    public AiInterviewPage list(Long applicationId, AiInterviewStatus status, int page, int size) {
        requireStaff();
        int safePage = Math.max(page, 0);
        int safeSize = Math.min(Math.max(size, 1), 50);
        var pageable = PageRequest.of(safePage, safeSize, Sort.by(Sort.Direction.DESC, "id"));

        Page<AiInterview> result;
        if (applicationId != null && status != null) {
            result = interviews.findByApplication_IdAndStatus(applicationId, status, pageable);
        } else if (applicationId != null) {
            result = interviews.findByApplication_Id(applicationId, pageable);
        } else if (status != null) {
            result = interviews.findByStatus(status, pageable);
        } else {
            result = interviews.findAll(pageable);
        }

        List<AiInterviewResponse> items = result.getContent().stream()
                .map(mapper::toResponse)
                .toList();
        return new AiInterviewPage(items, result.getTotalElements(), safePage, safeSize);
    }

    @Transactional
    public AiInterviewResponse get(long id) {
        AiInterview interview = loadAccessible(id);
        if (interview.getStatus() == AiInterviewStatus.IN_PROGRESS && InterviewPolicies.expired(interview)) {
            interview = loadAccessibleForUpdate(id);
            if (interview.getStatus() == AiInterviewStatus.IN_PROGRESS && InterviewPolicies.expired(interview)) {
                ensureAnswers(interview, true);
                markSubmitted(interview);
            }
        }
        return mapper.toResponse(interview, loadQuestionResponses(interview));
    }

    @Transactional
    public AiInterviewResponse update(long id, UpdateAiInterviewRequest request) {
        requireStaff();
        AiInterview interview = loadAccessibleForUpdate(id);
        requireEditable(interview);
        if (request.overallScore() != null || request.startedAt() != null || request.completedAt() != null
                || request.status() != null) {
            throw new BusinessException("Interview outcomes are computed by the system", HttpStatus.CONFLICT, "AI_INTERVIEW_SYSTEM_MANAGED");
        }
        if (request.workflowStageId() != null) {
            interview.setWorkflowStage(resolveStage(request.workflowStageId(), interview.getApplication()));
        }
        activity.record(interview, "UPDATED_BY_STAFF", "Stage " + request.workflowStageId() + ", status " + request.status());
        return mapper.toResponse(interviews.save(interview), loadQuestionResponses(interview));
    }

    @Transactional
    public void delete(long id) {
        requireStaff();
        AiInterview interview = loadAccessibleForUpdate(id);
        requireEditable(interview);
        feedbacks.deleteByAiAnswer_AiQuestion_AiInterview_Id(id);
        answers.deleteByAiQuestion_AiInterview_Id(id);
        questions.deleteByAiInterview_Id(id);
        interviews.delete(interview);
    }

    @Transactional
    public AiQuestionResponse addQuestion(long interviewId, AiQuestionRequest request) {
        requireStaff();
        AiInterview interview = loadAccessibleForUpdate(interviewId);
        if (InterviewPolicies.isConversation(interview)) throw new BusinessException("Use the conversation endpoint", HttpStatus.CONFLICT, "AI_CONVERSATION_REQUIRED");
        requireEditable(interview);
        requireUnplanned(interview);
        AiQuestion question = AiQuestion.builder()
                .aiInterview(interview)
                .questionText(request.questionText().trim())
                .questionType(request.questionType().trim().toUpperCase())
                .questionOrder(request.questionOrder())
                .build();
        AiQuestion saved = questions.save(question);
        syncQuestionStatus(interview);
        activity.record(interview, "QUESTION_ADDED", "Question " + saved.getId() + " at order " + saved.getQuestionOrder());
        return mapper.toQuestion(saved, null, null, false, false, true);
    }

    @Transactional
    public AiQuestionResponse updateQuestion(long interviewId, long questionId, AiQuestionRequest request) {
        requireStaff();
        AiInterview interview = loadAccessibleForUpdate(interviewId);
        if (InterviewPolicies.isConversation(interview)) throw new BusinessException("Use the conversation endpoint", HttpStatus.CONFLICT, "AI_CONVERSATION_REQUIRED");
        requireEditable(interview);
        AiQuestion question = loadQuestion(interviewId, questionId);
        if (question.getRubricJson() != null) {
            // Planned slots keep their rubric, order and answer key; only open-question wording may change.
            if (question.getCorrectOption() != null || !question.getQuestionType().equalsIgnoreCase(request.questionType().trim())
                    || question.getQuestionOrder() != request.questionOrder()) {
                throw new BusinessException("Only the wording of planned open questions can be edited", HttpStatus.CONFLICT, "AI_INTERVIEW_PLANNED");
            }
            if (!question.getQuestionText().equals(request.questionText().trim())) {
                question.setRubricJson(InterviewRubric.withoutReference(question.getRubricJson()));
            }
            question.setQuestionText(request.questionText().trim());
        } else {
            question.setQuestionText(request.questionText().trim());
            question.setQuestionType(request.questionType().trim().toUpperCase());
            question.setQuestionOrder(request.questionOrder());
        }
        syncQuestionStatus(interview);
        activity.record(interview, "QUESTION_UPDATED", "Question " + questionId);
        AiAnswer answer = answers.findByAiQuestion_Id(questionId).orElse(null);
        AiFeedback feedback = answer == null ? null : feedbacks.findByAiAnswer_Id(answer.getId()).orElse(null);
        return mapper.toQuestion(questions.save(question), answer, feedback, false, false, true);
    }

    @Transactional
    public void deleteQuestion(long interviewId, long questionId) {
        requireStaff();
        AiInterview interview = loadAccessibleForUpdate(interviewId);
        if (InterviewPolicies.isConversation(interview)) throw new BusinessException("Use the conversation endpoint", HttpStatus.CONFLICT, "AI_CONVERSATION_REQUIRED");
        requireEditable(interview);
        requireUnplanned(interview);
        AiQuestion question = loadQuestion(interviewId, questionId);
        answers.findByAiQuestion_Id(questionId).ifPresent(answer -> {
            feedbacks.findByAiAnswer_Id(answer.getId()).ifPresent(feedbacks::delete);
            answers.delete(answer);
        });
        questions.delete(question);
        syncQuestionStatus(interview);
        activity.record(interview, "QUESTION_DELETED", "Question " + questionId);
    }

    // Expiration submits the saved paper before returning a conflict for the late answer.
    @Transactional(noRollbackFor = BusinessException.class)
    public AiAnswerResponse upsertAnswer(long interviewId, long questionId, UpsertAiAnswerRequest request) {
        AiInterview interview = loadAccessibleForUpdate(interviewId);
        if (InterviewPolicies.isConversation(interview)) throw new BusinessException("Use the conversation endpoint", HttpStatus.CONFLICT, "AI_CONVERSATION_REQUIRED");
        requireCandidateOwns(interview);
        AiQuestion question = loadQuestion(interviewId, questionId);
        if (!access.staff()) {
            requireCandidateOwns(interview);
            requireActiveApplication(interview);
            if (interview.getStatus() == AiInterviewStatus.IN_PROGRESS && InterviewPolicies.expired(interview)) {
                ensureAnswers(interview, true);
                markSubmitted(interview);
                throw new BusinessException("Interview time is over", HttpStatus.CONFLICT, "AI_INTERVIEW_EXPIRED");
            }
            if (interview.getStatus() != AiInterviewStatus.IN_PROGRESS || interview.getCompletedAt() != null) {
                throw new BusinessException("Interview is not in progress", HttpStatus.CONFLICT, "AI_INTERVIEW_BAD_STATUS");
            }
            if (request.answerText() == null || request.answerText().isBlank()) {
                throw new BusinessException("Answer is required", HttpStatus.BAD_REQUEST, "AI_ANSWER_REQUIRED");
            }
            if (InterviewChoiceAnswers.isV2Choice(question)) InterviewChoiceAnswers.parse(question, request.answerText());
            else if (question.getCorrectOption() != null && !request.answerText().matches("[0-3]")) {
                throw new BusinessException("Choose one of the four options", HttpStatus.BAD_REQUEST, "AI_ANSWER_BAD_OPTION");
            }
        }

        if (InterviewPolicies.isV2(interview) && question.getProcessRun() != null) {
            var next = questions.findByProcessRun_IdOrderBySequenceNoAscIdAsc(question.getProcessRun().getId()).stream()
                    .filter(q -> answers.findByAiQuestion_Id(q.getId()).isEmpty()).findFirst();
            if (next.isPresent() && !next.get().getId().equals(questionId))
                throw new BusinessException("Trả lời câu hiện tại trước khi chuyển câu tiếp theo.", HttpStatus.CONFLICT, "AI_INTERVIEW_QUESTION_ORDER");
        }
        AiAnswer answer = answers.findByAiQuestion_Id(questionId).orElseGet(() ->
                AiAnswer.builder().aiQuestion(question).build());
        answer.setAnswerText(request.answerText());
        answer.setAnswerDuration(request.answerDuration());
        boolean signalsEnabled = question.getProcessRun() != null
                && "COMMUNICATION".equals(question.getProcessRun().getProcessKey())
                && InterviewProcessSettings.bool(InterviewProcessSettings.config(InterviewPolicies.read(
                        question.getProcessRun().getConfigSnapshotJson(),
                        com.smarthire.tenant.aiInterview.dto.request.InterviewPolicy.Process.class)), "speechSignals", true);
        answer.setSpeechMetricsJson(signalsEnabled && request.speechMetrics() != null
                ? InterviewPolicies.json(request.speechMetrics()) : null);
        answer.setAnsweredAt(access.staff() && request.answeredAt() != null ? request.answeredAt() : Instant.now());
        AiAnswer saved = answers.save(answer);
        processEngine.answerSaved(interview, question, saved, request.speechMetrics());
        activity.record(interview, "ANSWER_SAVED", "Question order " + question.getQuestionOrder()
                + ", duration " + saved.getAnswerDuration() + "s");
        AiFeedback feedback = feedbacks.findByAiAnswer_Id(saved.getId()).orElse(null);
        return mapper.toAnswer(saved, !access.staff() && InterviewPolicies.isV2(interview) ? null : feedback);
    }

    private List<AiQuestionResponse> loadQuestionResponses(AiInterview interview) {
        long interviewId = interview.getId();
        // Candidates must not read the paper before the timer starts.
        if (!access.staff() && interview.getStartedAt() == null) return List.of();
        boolean completed = interview.getStatus() == AiInterviewStatus.PASSED
                || interview.getStatus() == AiInterviewStatus.FAILED || interview.getStatus() == AiInterviewStatus.SCORED;
        boolean isStaff = access.staff();
        boolean revealCorrect = isStaff && completed;
        boolean revealExplanation = isStaff && completed;
        boolean revealReference = isStaff;
        if (!isStaff && InterviewPolicies.isConversation(interview)) {
            return List.of();
        }
        if (!access.staff() && completed && InterviewPolicies.isV2(interview)) {
            var review = InterviewPolicies.config(interview).policy().review();
            revealCorrect = review != null && review.showCorrectAnswer();
            revealExplanation = review != null && review.showExplanationAfterInterview();
        }
        List<AiQuestion> questionList = questions.findByAiInterview_IdOrderByQuestionOrderAscIdAsc(interviewId);
        if (!access.staff() && !completed && InterviewPolicies.isV2(interview)) {
            questionList = questionList.stream().filter(q -> q.getProcessRun() != null
                    && (q.getProcessRun().getStatus() == com.smarthire.domain.enums.AiInterviewProcessStatus.IN_PROGRESS
                    || q.getProcessRun().getStatus() == com.smarthire.domain.enums.AiInterviewProcessStatus.COMPLETED)).toList();
        }
        if (questionList.isEmpty()) {
            return List.of();
        }
        List<Long> questionIds = questionList.stream().map(AiQuestion::getId).toList();
        Map<Long, AiAnswer> answersByQuestion = answers.findByAiQuestion_IdIn(questionIds).stream()
                .collect(Collectors.toMap(a -> a.getAiQuestion().getId(), Function.identity(), (a, b) -> a, HashMap::new));
        List<Long> answerIds = answersByQuestion.values().stream().map(AiAnswer::getId).toList();
        Map<Long, AiFeedback> feedbackByAnswer = answerIds.isEmpty()
                ? Map.of()
                : feedbacks.findByAiAnswer_IdIn(answerIds).stream()
                        .collect(Collectors.toMap(f -> f.getAiAnswer().getId(), Function.identity(), (a, b) -> a, HashMap::new));
        if (!access.staff() && !completed && InterviewPolicies.isV2(interview)) feedbackByAnswer = Map.of();
        if (!access.staff() && completed && InterviewPolicies.isV2(interview)) {
            var review = InterviewPolicies.config(interview).policy().review();
            var feedbackMap = feedbackByAnswer;
            return questionList.stream().map(q -> {
                var answer = answersByQuestion.get(q.getId()); var feedback = answer == null ? null : feedbackMap.get(answer.getId());
                var config = q.getProcessRun() == null ? Map.<String, Object>of() : InterviewProcessSettings.config(
                        InterviewPolicies.read(q.getProcessRun().getConfigSnapshotJson(), com.smarthire.tenant.aiInterview.dto.request.InterviewPolicy.Process.class));
                return mapper.toQuestion(q, answer, feedback, InterviewProcessSettings.bool(config, "showCorrectAnswer", review != null && review.showCorrectAnswer()),
                        InterviewProcessSettings.bool(config, "showExplanationAfterInterview", review != null && review.showExplanationAfterInterview()));
            }).toList();
        }
        return mapper.toQuestions(questionList, answersByQuestion, feedbackByAnswer, revealCorrect, revealExplanation, revealReference);
    }

    private RecruitmentStage resolveStage(Long workflowStageId, Application application) {
        if (workflowStageId == null) {
            return null;
        }
        RecruitmentStage stage = stages.findById(workflowStageId)
                .orElseThrow(() -> new BusinessException("Workflow stage not found", HttpStatus.NOT_FOUND, "STAGE_NOT_FOUND"));
        if (application.getJob() == null || stage.getJob() == null
                || !stage.getJob().getId().equals(application.getJob().getId())) {
            throw new BusinessException(
                    "Workflow stage does not belong to the application job",
                    HttpStatus.BAD_REQUEST,
                    "STAGE_JOB_MISMATCH");
        }
        return stage;
    }

    private AiInterview load(long id) {
        return interviews.findById(id)
                .orElseThrow(() -> new BusinessException("AI interview not found", HttpStatus.NOT_FOUND, "AI_INTERVIEW_NOT_FOUND"));
    }

    private AiInterview loadAccessible(long id) {
        AiInterview interview = load(id);
        if (access.staff()) {
            return interview;
        }
        requireCandidateOwns(interview);
        return interview;
    }

    private AiInterview loadAccessibleForUpdate(long id) {
        if (access.candidate()) access.candidateActor(); else access.actor();
        AiInterview interview = interviews.findByIdForUpdate(id)
                .orElseThrow(() -> new BusinessException("AI interview not found", HttpStatus.NOT_FOUND, "AI_INTERVIEW_NOT_FOUND"));
        if (!access.staff()) requireCandidateOwns(interview);
        return interview;
    }

    private void requireEditable(AiInterview interview) {
        if (interview.getStartedAt() != null || (interview.getStatus() != AiInterviewStatus.CREATED
                && interview.getStatus() != AiInterviewStatus.QUESTIONS_READY && interview.getStatus() != AiInterviewStatus.ERROR)) {
            throw new BusinessException("Interview content is locked", HttpStatus.CONFLICT, "AI_INTERVIEW_LOCKED");
        }
        if (AiInterviewMapper.isQuestionsApproved(interview)) {
            throw new BusinessException("Đề phỏng vấn đã được phê duyệt. Vui lòng mở khóa sửa đề nếu muốn thay đổi.", HttpStatus.CONFLICT, "AI_QUESTIONS_APPROVED");
        }
    }

    private void requireUnplanned(AiInterview interview) {
        InterviewPolicies.requireCommunicationOnly(interview);
        if (interview.getConfigSnapshotJson() != null) {
            throw new BusinessException("Planned interview questions follow the job roadmap", HttpStatus.CONFLICT, "AI_INTERVIEW_PLANNED");
        }
    }

    private void syncQuestionStatus(AiInterview interview) {
        long count = questions.countByAiInterview_Id(interview.getId());
        int required;
        if (interview.getConfigSnapshotJson() != null) {
            var policy = InterviewPolicies.config(interview).policy();
            required = policy.stages() == null || policy.stages().isEmpty()
                    ? InterviewPolicies.config(interview).questionCount()
                    : InterviewRubric.plan(policy).size();
        } else {
            required = Math.clamp(interview.getApplication().getJob().getAiInterviewQuestionCount(),
                    AiInterviewEvaluationService.MIN_QUESTIONS, AiInterviewEvaluationService.MAX_QUESTIONS);
        }
        AiInterviewStatus next = count >= required ? AiInterviewStatus.QUESTIONS_READY : AiInterviewStatus.CREATED;
        if (interview.getStatus() != next) {
            interview.setStatus(next);
            interview.setErrorMessage(null);
            activity.record(interview, "QUESTION_STATUS_UPDATED", count + "/" + required + " questions; " + next);
        }
    }

    @Transactional
    public AiInterviewResponse generate(long id) {
        requireStaff();
        var interview = loadAccessibleForUpdate(id);
        requireActiveApplication(interview);
        if (interview.getStatus() == AiInterviewStatus.GENERATING) return mapper.toResponse(interview);
        requireEditable(interview);
        var draft = questions.findByAiInterview_IdOrderByQuestionOrderAscIdAsc(id);
        if (!draft.isEmpty()) {
            boolean hasAnswers = !answers.findByAiQuestion_IdIn(draft.stream().map(AiQuestion::getId).toList()).isEmpty();
            if (hasAnswers || interview.getStartedAt() != null) {
                throw new BusinessException("Only unanswered process drafts can be regenerated", HttpStatus.CONFLICT, "AI_QUESTIONS_EXIST");
            }
            questions.deleteAll(draft);
        }
        interview.setErrorMessage(null);
        interview.setStatus(AiInterviewStatus.GENERATING);
        activity.record(interview, "GENERATION_QUEUED", "Requested by staff");
        try {
            evaluation.process(interview.getId());
        } catch (Exception ex) {
            // Keep queued if background retry is needed
        }
        return mapper.toResponse(interview, loadQuestionResponses(interview));
    }

    @Transactional
    public AiInterviewResponse approveQuestions(long id) {
        requireStaff();
        var interview = loadAccessibleForUpdate(id);
        requireActiveApplication(interview);
        if (isFinished(interview.getStatus())) {
            throw new BusinessException("AI interview is already finished", HttpStatus.CONFLICT, "AI_INTERVIEW_ALREADY_FINISHED");
        }
        var draft = questions.findByAiInterview_IdOrderByQuestionOrderAscIdAsc(id);
        if (draft.isEmpty()) {
            interview.setStatus(AiInterviewStatus.GENERATING);
            try {
                evaluation.process(interview.getId());
            } catch (Exception ignored) {}
            draft = questions.findByAiInterview_IdOrderByQuestionOrderAscIdAsc(id);
        }
        if (draft.isEmpty()) {
            throw new BusinessException("Chưa có câu hỏi nào được tạo để duyệt", HttpStatus.BAD_REQUEST, "NO_QUESTIONS_TO_APPROVE");
        }
        int indexedCount = 0;
        if (ragService != null) {
            indexedCount = ragService.indexQuestionsKeyPoints(draft);
        }
        interview.setStatus(AiInterviewStatus.QUESTIONS_READY);
        interview.setErrorMessage(null);
        setQuestionsApproved(interview, true);
        activity.record(interview, "QUESTIONS_APPROVED",
                "Đề phỏng vấn đã được Recruiter phê duyệt (" + draft.size() + " câu hỏi). Đề thi đã khóa và sẵn sàng cho ứng viên làm bài.");
        return mapper.toResponse(interviews.save(interview), loadQuestionResponses(interview));
    }

    @Transactional
    public AiInterviewResponse unapproveQuestions(long id) {
        requireStaff();
        var interview = loadAccessibleForUpdate(id);
        requireActiveApplication(interview);
        if (interview.getStartedAt() != null
                || interview.getCompletedAt() != null
                || interview.getStatus() == AiInterviewStatus.IN_PROGRESS
                || interview.getStatus() == AiInterviewStatus.SCORING
                || isFinished(interview.getStatus())) {
            throw new BusinessException("Không thể hủy duyệt đề khi ứng viên đã bắt đầu hoặc hoàn tất phỏng vấn", HttpStatus.CONFLICT, "AI_INTERVIEW_ALREADY_STARTED");
        }
        setQuestionsApproved(interview, false);
        activity.record(interview, "QUESTIONS_UNAPPROVED", "Recruiter hủy duyệt để chỉnh sửa lại đề phỏng vấn.");
        return mapper.toResponse(interviews.save(interview), loadQuestionResponses(interview));
    }

    private void setQuestionsApproved(AiInterview interview, boolean approved) {
        com.fasterxml.jackson.databind.node.ObjectNode ctx = getContextNode(interview);
        ctx.put("questionsApproved", approved);
        if (approved) {
            ctx.put("questionsApprovedAt", Instant.now().toString());
            ctx.put("proctorRequired", true);
        } else {
            ctx.remove("questionsApprovedAt");
        }
        interview.setContextSnapshotJson(ctx.toString());
    }

    private void setProctorApproved(AiInterview interview, boolean approved) {
        com.fasterxml.jackson.databind.node.ObjectNode ctx = getContextNode(interview);
        ctx.put("proctorApproved", approved);
        ctx.put("proctorRequired", true);
        if (approved) {
            ctx.put("proctorApprovedAt", Instant.now().toString());
        } else {
            ctx.remove("proctorApprovedAt");
        }
        interview.setContextSnapshotJson(ctx.toString());
    }

    private void setProctorMeetUrl(AiInterview interview, String meetUrl) {
        com.fasterxml.jackson.databind.node.ObjectNode ctx = getContextNode(interview);
        ctx.put("proctorMeetUrl", meetUrl);
        ctx.put("proctorRequired", true);
        interview.setContextSnapshotJson(ctx.toString());
    }

    private void setProctorTerminated(AiInterview interview, String reason) {
        com.fasterxml.jackson.databind.node.ObjectNode ctx = getContextNode(interview);
        ctx.put("proctorTerminated", true);
        ctx.put("proctorTerminatedAt", Instant.now().toString());
        ctx.put("proctorTerminationReason", reason);
        interview.setContextSnapshotJson(ctx.toString());
    }

    private com.fasterxml.jackson.databind.node.ObjectNode getContextNode(AiInterview interview) {
        try {
            return interview.getContextSnapshotJson() == null
                    ? (com.fasterxml.jackson.databind.node.ObjectNode) InterviewPolicies.tree("{}")
                    : ((com.fasterxml.jackson.databind.node.ObjectNode) InterviewPolicies.tree(interview.getContextSnapshotJson())).deepCopy();
        } catch (Exception e) {
            return (com.fasterxml.jackson.databind.node.ObjectNode) InterviewPolicies.tree("{}");
        }
    }

    private boolean isProctorApprovalRequired(AiInterview interview) {
        if (interview.getContextSnapshotJson() == null) return true;
        try {
            var node = InterviewPolicies.tree(interview.getContextSnapshotJson());
            return node.path("proctorRequired").asBoolean(true);
        } catch (Exception e) {
            return true;
        }
    }

    @Transactional
    public AiInterviewResponse approveProctorSetup(long id) {
        requireStaff();
        var interview = loadAccessibleForUpdate(id);
        requireActiveApplication(interview);
        if (isFinished(interview.getStatus())) {
            throw new BusinessException("AI interview is already finished", HttpStatus.CONFLICT, "AI_INTERVIEW_ALREADY_FINISHED");
        }
        setProctorApproved(interview, true);
        activity.record(interview, "PROCTOR_SETUP_APPROVED", "Giám sát viên đã kiểm tra góc quay thiết bị thứ 2 và phê duyệt bắt đầu.");
        return mapper.toResponse(interviews.save(interview), loadQuestionResponses(interview));
    }

    @Transactional
    public AiInterviewResponse unapproveProctorSetup(long id) {
        requireStaff();
        var interview = loadAccessibleForUpdate(id);
        requireActiveApplication(interview);
        if (interview.getStartedAt() != null || isFinished(interview.getStatus())) {
            throw new BusinessException("Không thể hủy duyệt khi ứng viên đã bắt đầu hoặc hoàn tất phỏng vấn", HttpStatus.CONFLICT, "AI_INTERVIEW_ALREADY_STARTED");
        }
        setProctorApproved(interview, false);
        activity.record(interview, "PROCTOR_SETUP_UNAPPROVED", "Giám sát viên yêu cầu kiểm tra lại góc quay camera.");
        return mapper.toResponse(interviews.save(interview), loadQuestionResponses(interview));
    }

    @Transactional
    public AiInterviewResponse updateProctorMeetUrl(long id, String meetUrl) {
        requireStaff();
        var interview = loadAccessibleForUpdate(id);
        requireActiveApplication(interview);
        if (meetUrl == null || meetUrl.isBlank()) {
            throw new BusinessException("Đường dẫn phòng họp không được để trống", HttpStatus.BAD_REQUEST, "INVALID_PROCTOR_MEET_URL");
        }
        setProctorMeetUrl(interview, meetUrl.trim());
        activity.record(interview, "PROCTOR_MEET_URL_UPDATED", "Cập nhật đường dẫn phòng giám sát: " + meetUrl.trim());
        return mapper.toResponse(interviews.save(interview), loadQuestionResponses(interview));
    }

    @Transactional
    public AiInterviewResponse terminateByProctor(long id, String reason) {
        requireStaff();
        var interview = loadAccessibleForUpdate(id);
        requireActiveApplication(interview);
        if (interview.getCompletedAt() != null) {
            throw new BusinessException("AI interview is already finished", HttpStatus.CONFLICT, "AI_INTERVIEW_ALREADY_FINISHED");
        }
        String cleanReason = (reason == null || reason.isBlank()) ? "Giám sát viên phát hiện gian lận trong phiên phỏng vấn." : reason.trim();
        setProctorTerminated(interview, cleanReason);
        interview.setCompletedAt(Instant.now());
        interview.setStatus(AiInterviewStatus.FAILED);
        interview.setErrorMessage("Phiên bị chấm dứt do Giám sát viên phát hiện gian lận: " + cleanReason);
        if (InterviewPolicies.isConversation(interview)) {
            try {
                conversation.end(interview);
            } catch (Exception ignored) {}
        }
        activity.record(interview, "PROCTOR_TERMINATED_FOR_FRAUD", cleanReason);
        var saved = interviews.save(interview);
        notifyProctorTerminated(id, cleanReason);
        return mapper.toResponse(saved, loadQuestionResponses(saved));
    }

    @Transactional
    public void signalProctorCandidateReady(long id) {
        AiInterview interview = loadAccessibleForUpdate(id);
        requireCandidateOwns(interview);
        if (interview.getCompletedAt() != null || isFinished(interview.getStatus()) || AiInterviewMapper.isProctorTerminated(interview)) {
            throw new BusinessException("AI interview is already finished", HttpStatus.CONFLICT, "AI_INTERVIEW_ALREADY_FINISHED");
        }
        markProctorCandidateReady(interview);
    }

    @Transactional
    public void signalProctorCandidateReadyByToken(long id) {
        AiInterview interview = interviews.findByIdForUpdate(id)
                .orElseThrow(() -> new BusinessException("AI interview not found", HttpStatus.NOT_FOUND, "AI_INTERVIEW_NOT_FOUND"));
        if (interview.getCompletedAt() != null || isFinished(interview.getStatus()) || AiInterviewMapper.isProctorTerminated(interview)) {
            throw new BusinessException("AI interview is already finished", HttpStatus.CONFLICT, "AI_INTERVIEW_ALREADY_FINISHED");
        }
        markProctorCandidateReady(interview);
    }

    // Intentionally NOT @Transactional so TenantContext is set BEFORE the repository opens a tenant DB connection.
    public boolean isProctorSessionActive(String tenantId, long id) {
        if (tenantId == null || tenantId.isBlank()) return false;
        String previous = com.smarthire.multitenancy.context.TenantContext.getCurrentTenant();
        try {
            com.smarthire.multitenancy.context.TenantContext.setCurrentTenant(tenantId);
            return interviews.findById(id)
                    .map(i -> i.getCompletedAt() == null && !isFinished(i.getStatus()) && !AiInterviewMapper.isProctorTerminated(i))
                    .orElse(false);
        } finally {
            if (previous != null) com.smarthire.multitenancy.context.TenantContext.setCurrentTenant(previous);
            else com.smarthire.multitenancy.context.TenantContext.clear();
        }
    }

    @Transactional(readOnly = true)
    public java.util.Map<String, Object> publicProctorInfo(long id) {
        AiInterview interview = interviews.findById(id)
                .orElseThrow(() -> new BusinessException("AI interview not found", HttpStatus.NOT_FOUND, "AI_INTERVIEW_NOT_FOUND"));
        var application = interview.getApplication();
        String jobTitle = application != null && application.getJob() != null ? application.getJob().getTitle() : "";
        String candidateName = application != null && application.getCandidate() != null
                ? application.getCandidate().getFullName() : "";
        boolean finished = interview.getCompletedAt() != null || isFinished(interview.getStatus()) || AiInterviewMapper.isProctorTerminated(interview);
        return java.util.Map.of(
                "interviewId", interview.getId(),
                "jobTitle", jobTitle,
                "candidateName", candidateName,
                "proctorApproved", AiInterviewMapper.isProctorApproved(interview),
                "proctorCandidateReady", AiInterviewMapper.isProctorCandidateReady(interview),
                "finished", finished
        );
    }

    @Transactional(readOnly = true)
    public String issueProctorCameraToken(long id) {
        if (proctorTokens == null) {
            throw new BusinessException("Proctor signaling unavailable", HttpStatus.SERVICE_UNAVAILABLE, "PROCTOR_UNAVAILABLE");
        }
        AiInterview interview = loadAccessible(id);
        if (!access.staff()) {
            requireCandidateOwns(interview);
        }
        String tenantId = com.smarthire.multitenancy.context.TenantContext.getCurrentTenant();
        String subject = access.staff() ? "staff" : String.valueOf(interview.getApplication().getCandidate().getId());
        return proctorTokens.createToken(tenantId, id, com.smarthire.tenant.aiInterview.realtime.ProctorTokenService.Role.CANDIDATE, subject, 14400);
    }

    @Transactional(readOnly = true)
    public String issueProctorRoomToken(long id) {
        if (proctorTokens == null) {
            throw new BusinessException("Proctor signaling unavailable", HttpStatus.SERVICE_UNAVAILABLE, "PROCTOR_UNAVAILABLE");
        }
        AiInterview interview = loadAccessible(id);
        if (!access.staff()) {
            requireCandidateOwns(interview);
        }
        String tenantId = com.smarthire.multitenancy.context.TenantContext.getCurrentTenant();
        String subject = access.staff() ? "staff" : String.valueOf(interview.getApplication().getCandidate().getId());
        return proctorTokens.createToken(tenantId, id, com.smarthire.tenant.aiInterview.realtime.ProctorTokenService.Role.CANDIDATE_ROOM, subject, 14400);
    }

    private void notifyProctorTerminated(long id, String reason) {
        if (proctorSignaling == null) return;
        String tenantId = com.smarthire.multitenancy.context.TenantContext.getCurrentTenant();
        proctorSignaling.notifyTerminated(tenantId, id, reason);
    }

    private void notifyProctorCompleted(long id) {
        if (proctorSignaling == null) return;
        String tenantId = com.smarthire.multitenancy.context.TenantContext.getCurrentTenant();
        proctorSignaling.notifyCompleted(tenantId, id);
    }

    @Transactional(readOnly = true)
    public String issueProctorViewerToken(long id) {
        requireStaff();
        if (proctorTokens == null) {
            throw new BusinessException("Proctor signaling unavailable", HttpStatus.SERVICE_UNAVAILABLE, "PROCTOR_UNAVAILABLE");
        }
        loadAccessible(id);
        String tenantId = com.smarthire.multitenancy.context.TenantContext.getCurrentTenant();
        return proctorTokens.createToken(tenantId, id, com.smarthire.tenant.aiInterview.realtime.ProctorTokenService.Role.STAFF, "staff", 14400);
    }

    private void markProctorCandidateReady(AiInterview interview) {
        com.fasterxml.jackson.databind.node.ObjectNode ctx = getContextNode(interview);
        boolean alreadyReady = ctx.path("proctorCandidateReady").asBoolean(false);
        ctx.put("proctorCandidateReady", true);
        if (!alreadyReady) {
            ctx.put("proctorCandidateReadyAt", Instant.now().toString());
        }
        interview.setContextSnapshotJson(ctx.toString());
        interviews.save(interview);
        if (!alreadyReady) {
            activity.record(interview, "PROCTOR_CANDIDATE_READY", "Ứng viên đã kết nối điện thoại và sẵn sàng để HR kiểm tra góc quay.");
            notifyStaffProctorCandidateReady(interview);
        }
    }

    private void notifyStaffProctorCandidateReady(AiInterview interview) {
        if (notifications == null || interview.getApplication() == null || interview.getApplication().getJob() == null) {
            return;
        }
        var application = interview.getApplication();
        var job = application.getJob();
        java.util.Map<Long, User> recipients = new java.util.LinkedHashMap<>();
        if (job.getCreatedBy() != null && job.getCreatedBy().getId() != null) {
            recipients.put(job.getCreatedBy().getId(), job.getCreatedBy());
        }
        if (jobAssignments != null) {
            for (var assignment : jobAssignments.findByJob_IdOrderByIdAsc(job.getId())) {
                if (assignment.getUser() != null && assignment.getUser().getId() != null) {
                    recipients.put(assignment.getUser().getId(), assignment.getUser());
                }
            }
        }
        if (recipients.isEmpty()) return;
        String candidateName = application.getCandidate() != null && application.getCandidate().getFullName() != null
                ? application.getCandidate().getFullName()
                : "Ứng viên";
        String payload = "{\"aiInterviewId\":" + interview.getId()
                + ",\"applicationId\":" + application.getId()
                + ",\"jobId\":" + job.getId()
                + ",\"path\":\"/recruiter/jobs/" + job.getId() + "/ai-interviews/" + interview.getId() + "\"}";
        for (User staff : recipients.values()) {
            notifications.save(Notification.builder()
                    .user(staff)
                    .type("AI_PROCTOR_CANDIDATE_READY")
                    .title("Ứng viên đã đặt xong góc quay camera")
                    .body(candidateName + " đã kết nối điện thoại và xác nhận đặt góc quay cho phiên phỏng vấn #" + interview.getId() + " (" + job.getTitle() + ").")
                    .payloadJson(payload)
                    .build());
        }
    }

    @Transactional(readOnly = true)
    public com.smarthire.common.storage.SignedVideoUploadResponse createScreenRecordingUploadSignature(long id) {
        AiInterview interview = loadAccessible(id);
        requireCandidateOwns(interview);
        if (interview.getStatus() != AiInterviewStatus.IN_PROGRESS
                && interview.getStartedAt() == null
                && interview.getCompletedAt() == null) {
            throw new BusinessException("Phiên phỏng vấn chưa bắt đầu", HttpStatus.CONFLICT, "AI_INTERVIEW_NOT_STARTED");
        }
        if (storage == null) {
            throw new BusinessException("Video storage service is unavailable", HttpStatus.SERVICE_UNAVAILABLE, "VIDEO_STORAGE_UNAVAILABLE");
        }
        String tenantId = com.smarthire.multitenancy.context.TenantContext.getCurrentTenant();
        return storage.createSignedVideoUpload(tenantId, "ai-interviews", id);
    }

    @Transactional
    public AiInterviewResponse saveScreenRecording(long id, com.smarthire.common.storage.SaveScreenRecordingRequest request) {
        AiInterview interview = loadAccessibleForUpdate(id);
        requireCandidateOwns(interview);
        if (interview.getStatus() != AiInterviewStatus.IN_PROGRESS
                && interview.getStartedAt() == null
                && interview.getCompletedAt() == null) {
            throw new BusinessException("Phiên phỏng vấn chưa bắt đầu", HttpStatus.CONFLICT, "AI_INTERVIEW_NOT_STARTED");
        }
        if (storage == null || !storage.isAllowedVideoUrl(request.videoUrl())) {
            throw new BusinessException("URL video không hợp lệ", HttpStatus.BAD_REQUEST, "INVALID_RECORDING_URL");
        }
        interview.setScreenRecordingUrl(request.videoUrl().trim());
        interview.setScreenRecordingPublicId(request.publicId() != null ? request.publicId().trim() : null);
        interview.setScreenRecordingDurationSeconds(request.durationSeconds());
        interview.setScreenRecordingUploadedAt(Instant.now());
        activity.record(interview, "SCREEN_RECORDING_SAVED",
                "Video quay màn hình đã lưu (" + (request.durationSeconds() != null ? request.durationSeconds() + "s" : "unknown") + ").");
        return mapper.toResponse(interviews.save(interview), loadQuestionResponses(interview));
    }

    @Transactional
    public AiInterviewResponse regenerateQuestion(long id, long questionId) {
        requireStaff();
        AiInterview interview = loadAccessibleForUpdate(id);
        requireEditable(interview);
        AiQuestion question = questions.findById(questionId)
                .filter(q -> q.getAiInterview() != null && q.getAiInterview().getId().equals(id))
                .orElseThrow(() -> new BusinessException("Question not found", HttpStatus.NOT_FOUND, "QUESTION_NOT_FOUND"));

        if (!answers.findByAiQuestion_IdIn(List.of(questionId)).isEmpty() || interview.getStartedAt() != null) {
            throw new BusinessException("Cannot regenerate answered question", HttpStatus.CONFLICT, "QUESTION_ALREADY_ANSWERED");
        }

        evaluation.regenerateSingleQuestion(interview, question);
        return mapper.toResponse(interview, loadQuestionResponses(interview));
    }

    @Transactional
    public AiInterviewResponse retryScore(long id) {
        requireStaff();
        var interview = loadAccessibleForUpdate(id);
        requireActiveApplication(interview);
        if (interview.getStatus() == AiInterviewStatus.SCORING) return mapper.toResponse(interview);
        if (interview.getStatus() != AiInterviewStatus.ERROR || interview.getCompletedAt() == null) {
            throw new BusinessException("Only failed evaluations can be retried", HttpStatus.CONFLICT, "AI_INTERVIEW_BAD_STATUS");
        }
        interview.setStatus(AiInterviewStatus.SCORING);
        interview.setErrorMessage(null);
        activity.record(interview, "EVALUATION_QUEUED", "Retry requested by staff");
        return mapper.toResponse(interview);
    }

    private AiQuestion loadQuestion(long interviewId, long questionId) {
        return questions.findByIdAndAiInterview_Id(questionId, interviewId)
                .orElseThrow(() -> new BusinessException("Question not found", HttpStatus.NOT_FOUND, "AI_QUESTION_NOT_FOUND"));
    }

    private void requireCandidateOwns(AiInterview interview) {
        if (!access.candidate()) {
            throw new BusinessException("Access denied", HttpStatus.FORBIDDEN, "AI_INTERVIEW_FORBIDDEN");
        }
        Candidate actor = access.candidateActor();
        Application app = interview.getApplication();
        if (app == null || app.getCandidate() == null || !app.getCandidate().getId().equals(actor.getId())) {
            throw new BusinessException("AI interview not found", HttpStatus.NOT_FOUND, "AI_INTERVIEW_NOT_FOUND");
        }
    }

    private void requireStaff() {
        access.actor();
        if (!access.staff()) {
            throw new BusinessException("Recruiter access required", HttpStatus.FORBIDDEN, "AI_INTERVIEW_FORBIDDEN");
        }
    }
}
