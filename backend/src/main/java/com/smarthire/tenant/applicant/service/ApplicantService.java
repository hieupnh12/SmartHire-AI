package com.smarthire.tenant.applicant.service;

import com.smarthire.common.exception.BusinessException;
import com.smarthire.domain.enums.ApplicationStatus;
import com.smarthire.domain.enums.CvScreeningStatus;
import com.smarthire.domain.enums.CvStatus;
import com.smarthire.domain.enums.RecruitmentStageCode;
import com.smarthire.domain.enums.ScreeningMode;
import com.smarthire.domain.enums.UserRole;
import com.smarthire.domain.enums.UserStatus;
import com.smarthire.domain.tenant.entity.Application;
import com.smarthire.domain.tenant.entity.ApplicationStatusHistory;
import com.smarthire.domain.tenant.entity.Candidate;
import com.smarthire.domain.tenant.entity.Cv;
import com.smarthire.domain.enums.TestSubmissionStatus;
import com.smarthire.domain.tenant.entity.Job;
import com.smarthire.domain.tenant.entity.JobTest;
import com.smarthire.domain.tenant.entity.MatchScore;
import com.smarthire.domain.tenant.entity.RecruitmentStage;
import com.smarthire.domain.tenant.entity.Submission;
import com.smarthire.domain.tenant.entity.User;
import com.smarthire.domain.tenant.repository.AiInterviewRepository;
import com.smarthire.domain.tenant.repository.ApplicationRepository;
import com.smarthire.domain.tenant.repository.ApplicationStatusHistoryRepository;
import com.smarthire.domain.tenant.repository.CandidateRepository;
import com.smarthire.domain.tenant.repository.CvRepository;
import com.smarthire.domain.tenant.repository.JobRepository;
import com.smarthire.domain.tenant.repository.JobTestRepository;
import com.smarthire.domain.tenant.repository.RecruitmentStageRepository;
import com.smarthire.domain.tenant.repository.SubmissionRepository;
import com.smarthire.domain.tenant.repository.UserRepository;
import com.smarthire.tenant.interview.service.HumanInterviewGate;
import com.smarthire.tenant.applicant.dto.ApplicantModels.ApplicationDetail;
import com.smarthire.tenant.applicant.dto.ApplicantModels.ApplicationSummary;
import com.smarthire.tenant.applicant.dto.ApplicantModels.HistoryView;
import com.smarthire.tenant.applicant.dto.ApplicantModels.ManualCreateRequest;
import com.smarthire.tenant.applicant.dto.ApplicantModels.PageResult;
import com.smarthire.tenant.applicant.dto.ApplicantModels.PatchRequest;
import com.smarthire.messaging.JobPublisher;
import com.smarthire.tenant.aiInterview.service.AiInterviewInvitationService;
import com.smarthire.tenant.aiInterview.service.InterviewPolicies;
import com.smarthire.tenant.applicant.mapper.ApplicantMapper;
import com.smarthire.tenant.auth.service.CandidateErasureService;
import com.smarthire.tenant.cv.service.CvAccess;
import com.smarthire.tenant.cv.service.CvApplicationCopyService;
import com.smarthire.tenant.job.mapper.JobMapper;
import com.smarthire.tenant.job.screening.GateScreeningService;
import com.smarthire.tenant.workflow.service.RecruitmentWorkflowService;
import java.time.Instant;
import java.util.HashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.data.domain.PageRequest;
import org.springframework.data.domain.Sort;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.transaction.support.TransactionSynchronization;
import org.springframework.transaction.support.TransactionSynchronizationManager;
import org.springframework.transaction.support.TransactionSynchronization;
import org.springframework.transaction.support.TransactionSynchronizationManager;

@Service
public class ApplicantService {
    private static final Logger log = LoggerFactory.getLogger(ApplicantService.class);
    private static final Set<ApplicationStatus> TERMINAL = Set.of(ApplicationStatus.HIRED);
    private final ApplicationRepository applications;
    private final ApplicationStatusHistoryRepository history;
    private final JobRepository jobs;
    private final UserRepository users;
    private final CandidateRepository candidates;
    private final CvRepository cvs;
    private final RecruitmentStageRepository stages;
    private final CvAccess access;
    private final JobMapper jobsMapper;
    private final ApplicantMapper mapper;
    private final AiInterviewInvitationService invitations;
    private final JobTestRepository jobTests;
    private final SubmissionRepository assessmentSubmissions;
    private final JobPublisher publisher;
    private final GateScreeningService gateScreening;
    private final CvApplicationCopyService cvCopies;
    private final ApplicationClosureService closures;
    /** Optional in unit tests; required in production for Human Interview unlock gating. */
    private AiInterviewRepository aiInterviews;

    public ApplicantService(
            ApplicationRepository applications,
            ApplicationStatusHistoryRepository history,
            JobRepository jobs,
            UserRepository users,
            CvRepository cvs,
            RecruitmentStageRepository stages,
            CvAccess access,
            JobMapper jobsMapper,
            ApplicantMapper mapper,
            AiInterviewInvitationService invitations,
            JobPublisher publisher,
            GateScreeningService gateScreening,
            CvApplicationCopyService cvCopies,
            ApplicationClosureService closures,
            JobTestRepository jobTests,
            SubmissionRepository assessmentSubmissions) {
        this(applications, history, jobs, users, null, cvs, stages, access, jobsMapper, mapper, invitations, publisher,
                gateScreening, cvCopies, closures, jobTests, assessmentSubmissions);
    }

    @Autowired
    public ApplicantService(
            ApplicationRepository applications,
            ApplicationStatusHistoryRepository history,
            JobRepository jobs,
            UserRepository users,
            CandidateRepository candidates,
            CvRepository cvs,
            RecruitmentStageRepository stages,
            CvAccess access,
            JobMapper jobsMapper,
            ApplicantMapper mapper,
            AiInterviewInvitationService invitations,
            JobPublisher publisher,
            GateScreeningService gateScreening,
            CvApplicationCopyService cvCopies,
            ApplicationClosureService closures,
            JobTestRepository jobTests,
            SubmissionRepository assessmentSubmissions) {
        this.applications = applications;
        this.history = history;
        this.jobs = jobs;
        this.users = users;
        this.candidates = candidates;
        this.cvs = cvs;
        this.stages = stages;
        this.access = access;
        this.jobsMapper = jobsMapper;
        this.mapper = mapper;
        this.invitations = invitations;
        this.jobTests = jobTests;
        this.assessmentSubmissions = assessmentSubmissions;
        this.publisher = publisher;
        this.gateScreening = gateScreening;
        this.cvCopies = cvCopies;
        this.closures = closures;
    }

    @Autowired(required = false)
    public void setAiInterviews(AiInterviewRepository aiInterviews) {
        this.aiInterviews = aiInterviews;
    }

    private com.smarthire.tenant.matching.service.RankingRecomputeTrigger rankingRecompute;

    @Autowired(required = false)
    public void setRankingRecompute(com.smarthire.tenant.matching.service.RankingRecomputeTrigger rankingRecompute) {
        this.rankingRecompute = rankingRecompute;
    }

    public Map<String, String> health() {
        return Map.of("module", "applicant", "status", "ready");
    }

    /** Optional in unit tests; notifies job staff on web + Gmail. */
    private com.smarthire.tenant.notification.service.StaffNotificationService staffNotifications;

    @Autowired(required = false)
    public void setStaffNotifications(com.smarthire.tenant.notification.service.StaffNotificationService staffNotifications) {
        this.staffNotifications = staffNotifications;
    }

    /** Optional in unit tests; notifies candidate on web + Gmail for stage progression. */
    private com.smarthire.tenant.notification.service.CandidateNotificationService candidateNotifications;

    @Autowired(required = false)
    public void setCandidateNotifications(com.smarthire.tenant.notification.service.CandidateNotificationService candidateNotifications) {
        this.candidateNotifications = candidateNotifications;
    }

    private com.smarthire.tenant.assessment.service.AssessmentGenerationService assessmentGeneration;

    @Autowired(required = false)
    public void setAssessmentGeneration(com.smarthire.tenant.assessment.service.AssessmentGenerationService assessmentGeneration) {
        this.assessmentGeneration = assessmentGeneration;
    }

    private RecruitmentWorkflowService workflow;

    @Autowired(required = false)
    public void setWorkflow(RecruitmentWorkflowService workflow) {
        this.workflow = workflow;
    }

    private RecruitmentWorkflowService wf() {
        return workflow != null
                ? workflow
                : new RecruitmentWorkflowService(stages, jobTests, assessmentSubmissions, aiInterviews);
    }

    private void notifyStaff(Application application, String type, String title, String body) {
        if (staffNotifications == null) return;
        Job job = application.getJob();
        staffNotifications.notifyJobStaff(job, application, com.smarthire.domain.enums.NotificationCategory.APPLICATION,
                type, title, body, "/recruiter/jobs/" + job.getId() + "/applicants");
    }

    @Transactional
    public ApplicationSummary apply(long jobId, String source, String referralCode) {
        return apply(jobId, source, referralCode, null);
    }

    @Transactional
    public ApplicationSummary apply(long jobId, String source, String referralCode, Long cvId) {
        if (!access.candidate()) {
            throw new BusinessException("Only candidates can apply", HttpStatus.FORBIDDEN,
                    "APPLICATION_CANDIDATE_ONLY");
        }
        Job job = job(jobId);
        if (!jobsMapper.accepting(job)) {
            throw new BusinessException("Job is not open for applications", HttpStatus.BAD_REQUEST,
                    "JOB_NOT_PUBLISHED");
        }
        requireHeadcountAvailable(job);
        Candidate actor = lockCandidate(access.candidateActor());
        var existing = applications.findByJob_IdAndCandidate_Id(jobId, actor.getId());
        if (existing.isPresent()) {
            Application current = existing.get();
            if (current.getStatus() == ApplicationStatus.WITHDRAWN) {
                requireNoOpenApplication(actor, true);
                current.setWithdrawnAt(null);
                current.setWithdrawReason(null);
                current.setArchivedAt(null);
                current.setRejectReason(null);
                current.setCvScreeningStatus(CvScreeningStatus.PENDING);
                closures.onReopened(current);
                attachCv(cvId, job, current, actor);
                record(current, ApplicationStatus.NEW, "Re-applied");
                notifyStaff(current, "STAFF_NEW_APPLICATION", "Ứng viên mới ứng tuyển",
                        actor.getFullName() + " vừa ứng tuyển lại vị trí " + job.getTitle() + ".");
                return mapper.summary(current, false, wf().workflowSteps(job));
            }
            if (current.getStatus() == ApplicationStatus.REJECTED || current.getStatus() == ApplicationStatus.FAILED) {
                throw new BusinessException("Hồ sơ của bạn đã bị loại ở vị trí này nên không thể ứng tuyển lại",
                        HttpStatus.CONFLICT, "APPLICATION_CLOSED");
            }
            throw new BusinessException("Already applied to this job", HttpStatus.CONFLICT, "APPLICATION_EXISTS");
        }
        requireNoOpenApplication(actor, true);
        Application application = new Application();
        application.setJob(job);
        application.setCandidate(actor);
        application.setStatus(ApplicationStatus.NEW);
        application.setSource(blankToValue(source, "CAREER"));
        application.setReferralCode(blankToNull(referralCode));
        application.setStage(firstActiveStage(jobId));
        applications.save(application);
        attachCv(cvId, job, application, actor);
        record(application, ApplicationStatus.NEW, "Applied");
        notifyStaff(application, "STAFF_NEW_APPLICATION", "Ứng viên mới ứng tuyển",
                actor.getFullName() + " vừa nộp hồ sơ vào vị trí " + job.getTitle() + ".");
        if (candidateNotifications != null) {
            candidateNotifications.notifyApplicationSubmitted(application);
        }
        return mapper.summary(application, false, wf().workflowSteps(job));
    }

    @Transactional
    public ApplicationSummary createManual(long jobId, ManualCreateRequest request) {
        Job job = job(jobId);
        access.requireJob(job);
        String email = request.email().trim().toLowerCase(Locale.ROOT);
        if (users != null && users.findByEmailIgnoreCase(email).isPresent()) {
            throw new BusinessException("Email belongs to a staff account", HttpStatus.BAD_REQUEST,
                    "EMAIL_NOT_CANDIDATE");
        }
        Candidate candidate = candidates.findByEmailIgnoreCase(email)
                .or(() -> candidates.findByEmailIgnoreCase(CandidateErasureService.erasedEmail(email)).map(erased -> {
                    erased.setEmail(email);
                    erased.setFullName(request.fullName().trim());
                    erased.setStatus(UserStatus.ACTIVE);
                    return erased;
                }))
                .orElse(null);
        if (candidate == null) {
            candidate = new Candidate();
            candidate.setEmail(email);
            candidate.setFullName(request.fullName().trim());
            candidate.setStatus(UserStatus.ACTIVE);
            candidates.save(candidate);
        }
        candidate = lockCandidate(candidate);
        var existing = applications.findByJob_IdAndCandidate_Id(jobId, candidate.getId());
        if (existing.isPresent()) {
            throw new BusinessException("Candidate already applied to this job", HttpStatus.CONFLICT,
                    "APPLICATION_EXISTS");
        }
        requireNoOpenApplication(candidate, false);
        Application application = new Application();
        application.setJob(job);
        application.setCandidate(candidate);
        application.setStatus(ApplicationStatus.NEW);
        application.setSource(blankToValue(request.source(), "MANUAL"));
        application.setReferralCode(blankToNull(request.referralCode()));
        application.setNotes(blankToNull(request.notes()));
        application.setTags(blankToNull(request.tags()));
        application.setAssignee(access.actor());
        application.setStage(firstActiveStage(jobId));
        applications.save(application);
        record(application, ApplicationStatus.NEW, "Created by recruiter");
        return mapper.summary(application, false, wf().workflowSteps(job));
    }

    @Transactional(readOnly = true)
    public PageResult<ApplicationSummary> list(long jobId, String q, ApplicationStatus status, String source,
            boolean archived, boolean includeWithdrawn, int page, int size) {
        access.requireJob(job(jobId));
        var result = applications.search(
                jobId,
                q == null ? null : q.trim(),
                status,
                blankToNull(source),
                archived,
                includeWithdrawn,
                PageRequest.of(Math.max(page, 0), Math.min(Math.max(size, 1), 50), Sort.by(Sort.Direction.DESC, "id")));
        List<ApplicationSummary> items = result.getContent().stream()
                .map(app -> mapper.summary(app, applications.countByCandidate_Id(app.getCandidate().getId()) > 1,
                        wf().workflowSteps(app.getJob())))
                .toList();
        return new PageResult<>(items, result.getNumber(), result.getSize(), result.getTotalElements());
    }

    @Transactional(readOnly = true)
    public PageResult<ApplicationSummary> listVisible(Long jobId, String q, ApplicationStatus status, String source,
            boolean archived, int page, int size) {
        if (!access.staff()) {
            throw new BusinessException("Recruiter access required", HttpStatus.FORBIDDEN, "APPLICATION_FORBIDDEN");
        }
        var result = applications.searchVisible(
                jobId,
                access.jobScopeUserId(),
                q == null ? null : q.trim(),
                status,
                blankToNull(source),
                archived,
                PageRequest.of(Math.max(page, 0), Math.min(Math.max(size, 1), 50), Sort.by(Sort.Direction.DESC, "id")));
        List<ApplicationSummary> items = result.getContent().stream()
                .map(app -> mapper.summary(app, applications.countByCandidate_Id(app.getCandidate().getId()) > 1,
                        wf().workflowSteps(app.getJob())))
                .toList();
        return new PageResult<>(items, result.getNumber(), result.getSize(), result.getTotalElements());
    }

    @Transactional(readOnly = true)
    public Map<String, Long> statusCounts(long jobId) {
        if (!access.staff()) {
            throw new BusinessException("Recruiter access required", HttpStatus.FORBIDDEN, "APPLICATION_FORBIDDEN");
        }
        Map<String, Long> counts = new HashMap<>();
        long total = 0;
        for (Object[] row : applications.countStatusesGroupedByJobIds(List.of(jobId))) {
            ApplicationStatus status = (ApplicationStatus) row[1];
            long count = ((Number) row[2]).longValue();
            if (status != ApplicationStatus.WITHDRAWN) {
                counts.put(status.name(), count);
                total += count;
            }
        }
        counts.put("ALL", total);
        return counts;
    }

    @Transactional(readOnly = true)
    public List<ApplicationSummary> mine() {
        Candidate actor = access.candidateActor();
        return applications.findByCandidate_IdOrderByIdDesc(actor.getId()).stream()
                .filter(app -> app.getStatus() != ApplicationStatus.WITHDRAWN)
                .map(app -> mapper.summary(app, false, wf().workflowSteps(app.getJob())))
                .toList();
    }

    @Transactional
    public ApplicationDetail get(long id) {
        Application application = load(id);
        gateScreening.recalculate(application);
        return toDetail(application);
    }

    @Transactional
    public ApplicationDetail patch(long id, PatchRequest request) {
        Application application = loadForStaff(id);
        if (request.notes() != null)
            application.setNotes(blankToNull(request.notes()));
        if (request.tags() != null)
            application.setTags(blankToNull(request.tags()));
        if (request.source() != null)
            application.setSource(blankToNull(request.source()));
        if (request.referralCode() != null)
            application.setReferralCode(blankToNull(request.referralCode()));
        if (request.assigneeEmail() != null) {
            if (request.assigneeEmail().isBlank()) {
                application.setAssignee(null);
            } else {
                User assignee = users.findByEmailIgnoreCase(request.assigneeEmail().trim())
                        .orElseThrow(() -> new BusinessException("Assignee not found", HttpStatus.NOT_FOUND,
                                "USER_NOT_FOUND"));
                if (UserRole.isCandidate(assignee.getRole())) {
                    throw new BusinessException("Assignee must be staff", HttpStatus.BAD_REQUEST, "ASSIGNEE_NOT_STAFF");
                }
                application.setAssignee(assignee);
            }
        }
        return toDetail(application);
    }

    @Transactional
    public ApplicationDetail changeStatus(long id, String status, String note) {
        Application application = loadForStaff(id);
        ApplicationStatus next = parseStatus(status);
        if (next == ApplicationStatus.WITHDRAWN) {
            throw new BusinessException("Candidates withdraw their own applications", HttpStatus.BAD_REQUEST,
                    "APPLICATION_BAD_STATUS");
        }
        requireNotClosed(application);
        if (TERMINAL.contains(application.getStatus()) && next != ApplicationStatus.IN_REVIEW) {
            throw new BusinessException("Application is in a terminal state", HttpStatus.CONFLICT,
                    "APPLICATION_BAD_STATUS");
        }
        RecruitmentStageCode targetCode = RecruitmentWorkflowService.stageForStatus(next);
        if (workflow != null && targetCode != null && targetCode != RecruitmentStageCode.APPLIED) {
            workflow.requirePrerequisites(application, targetCode);
        } else {
            if (next == ApplicationStatus.INTERVIEW) {
                if (application.getCvScreeningStatus() != CvScreeningStatus.PASSED) {
                    throw new BusinessException("Ứng viên phải vượt qua vòng lọc CV trước khi chuyển sang Phỏng vấn AI",
                            HttpStatus.CONFLICT, "CV_SCREENING_NOT_PASSED");
                }
                if (!HumanInterviewGate.officialAssessmentPassed(jobTests, assessmentSubmissions, application.getId())) {
                    throw new BusinessException("Ứng viên phải vượt qua bài kiểm tra kỹ thuật trước khi chuyển sang Phỏng vấn AI",
                            HttpStatus.CONFLICT, "ASSESSMENT_NOT_PASSED");
                }
            }
            if (next == ApplicationStatus.ASSESSMENT && application.getCvScreeningStatus() != CvScreeningStatus.PASSED) {
                throw new BusinessException("Ứng viên phải vượt qua vòng lọc CV trước khi chuyển sang Assessment",
                        HttpStatus.CONFLICT, "CV_SCREENING_NOT_PASSED");
            }
        }
        if (next == ApplicationStatus.REJECTED) {
            application.setRejectReason(blankToNull(note));
        }
        if (next == ApplicationStatus.HIRED && application.getStatus() != ApplicationStatus.HIRED) {
            requireHeadcountAvailable(application.getJob());
        }
        ApplicationStatus oldStatus = application.getStatus();
        record(application, next, note);
        attachStageForStatus(application, next);
        if (next == ApplicationStatus.HIRED) {
            autoCloseJobIfHeadcountFilled(application);
        }
        if (next == ApplicationStatus.INTERVIEW) {
            inviteAiInterview(application);
        } else if (next == ApplicationStatus.ASSESSMENT && oldStatus != ApplicationStatus.ASSESSMENT) {
            triggerAssessmentGeneration(application);
        }
        if (ApplicationClosureService.closed(next)) {
            closures.onClosed(application, "Nhà tuyển dụng đã quyết định không tiếp tục với hồ sơ này.");
        } else if (candidateNotifications != null) {
            candidateNotifications.notifyStageChanged(application, oldStatus, next, note);
        }
        return toDetail(application);
    }

    /** Starts an application sitting at NEW when CV Screening is skipped (moves to the first active round). */
    @Transactional
    public ApplicationDetail startWorkflow(long id) {
        Application application = loadForStaff(id);
        application = applications.findByIdForUpdate(application.getId()).orElseThrow();
        requireNotClosed(application);
        if (application.getArchivedAt() != null || application.getWithdrawnAt() != null) {
            throw new BusinessException("Application is unavailable", HttpStatus.CONFLICT, "APPLICATION_UNAVAILABLE");
        }
        if (application.getStatus() != ApplicationStatus.NEW) {
            throw new BusinessException("Hồ sơ đã bắt đầu quy trình tuyển dụng", HttpStatus.CONFLICT, "APPLICATION_ALREADY_STARTED");
        }
        RecruitmentStageCode first = wf().firstRoundAfterApplied(application.getJob()).orElse(RecruitmentStageCode.OFFER);
        if (first == RecruitmentStageCode.OFFER || first == RecruitmentStageCode.HIRED) {
            return toDetail(application);
        }
        ApplicationStatus nextStatus = RecruitmentWorkflowService.statusForStage(first);
        if (nextStatus == null) {
            return toDetail(application);
        }
        ApplicationStatus oldStatus = application.getStatus();
        record(application, nextStatus, "Bắt đầu quy trình: chuyển sang " + first.defaultName());
        attachStageForStatus(application, nextStatus);
        if (nextStatus == ApplicationStatus.ASSESSMENT) {
            triggerAssessmentGeneration(application);
        } else if (nextStatus == ApplicationStatus.INTERVIEW) {
            inviteAiInterview(application);
        }
        if (candidateNotifications != null) {
            candidateNotifications.notifyStageChanged(application, oldStatus, nextStatus, null);
        }
        return toDetail(application);
    }

    @Transactional
    public ApplicationDetail reject(long id, String reason) {
        return changeStatus(id, ApplicationStatus.REJECTED.name(), reason);
    }

    @Transactional
    public ApplicationDetail archive(long id) {
        Application application = loadForStaff(id);
        application.setArchivedAt(Instant.now());
        record(application, application.getStatus(), "Archived");
        return toDetail(application);
    }

    @Transactional
    public ApplicationDetail restore(long id) {
        Application application = loadForStaff(id);
        application.setArchivedAt(null);
        record(application, application.getStatus(), "Restored");
        return toDetail(application);
    }

    @Transactional
    public ApplicationDetail withdraw(long id, String reason) {
        if (!access.candidate()) {
            throw new BusinessException("Only the candidate can withdraw", HttpStatus.FORBIDDEN,
                    "APPLICATION_FORBIDDEN");
        }
        Application application = load(id);
        Candidate actor = access.candidateActor();
        if (!application.getCandidate().getId().equals(actor.getId())) {
            throw new BusinessException("Only the candidate can withdraw", HttpStatus.FORBIDDEN,
                    "APPLICATION_FORBIDDEN");
        }
        application = applications.findByIdForUpdate(application.getId()).orElseThrow();
        if (!withdrawable(application)) {
            throw new BusinessException("Không thể rút đơn đã kết thúc hoặc đã lưu trữ", HttpStatus.CONFLICT,
                    "APPLICATION_WITHDRAW_LOCKED");
        }
        application.setWithdrawnAt(Instant.now());
        application.setWithdrawReason(blankToNull(reason));
        record(application, ApplicationStatus.WITHDRAWN, "Withdrawn by candidate");
        notifyStaff(application, "STAFF_APPLICATION_WITHDRAWN", "Ứng viên rút hồ sơ",
                actor.getFullName() + " đã rút hồ sơ khỏi vị trí " + application.getJob().getTitle()
                        + (application.getWithdrawReason() == null ? "." : ". Lý do: " + application.getWithdrawReason()));
        if (candidateNotifications != null) {
            candidateNotifications.notifyApplicationWithdrawn(application);
        }
        closures.onClosed(application, null);
        return toDetail(application);
    }

    /** Candidate answers an OFFER: accept hires immediately, decline closes the application as withdrawn. */
    @Transactional
    public ApplicationDetail respondToOffer(long id, boolean accept, String reason) {
        if (!access.candidate()) {
            throw new BusinessException("Only the candidate can respond to an offer", HttpStatus.FORBIDDEN,
                    "APPLICATION_FORBIDDEN");
        }
        Application application = load(id);
        application = applications.findByIdForUpdate(application.getId()).orElseThrow();
        if (application.getStatus() != ApplicationStatus.OFFER || application.getArchivedAt() != null) {
            throw new BusinessException("Application has no open offer", HttpStatus.CONFLICT, "APPLICATION_NO_OFFER");
        }
        if (accept) {
            requireHeadcountAvailable(application.getJob());
            record(application, ApplicationStatus.HIRED, noteOr(reason, "Candidate accepted the offer"));
            autoCloseJobIfHeadcountFilled(application);
        } else {
            application.setWithdrawnAt(Instant.now());
            application.setWithdrawReason(blankToValue(reason, "Declined offer"));
            record(application, ApplicationStatus.WITHDRAWN, noteOr(reason, "Candidate declined the offer"));
            closures.onClosed(application, null);
        }
        return toDetail(application);
    }

    /**
     * Candidates may withdraw any open application, including after CV screening.
     */
    public static boolean withdrawable(Application application) {
        return application.getArchivedAt() == null && !CLOSED_STATUSES.contains(application.getStatus());
    }

    private static final java.util.Set<ApplicationStatus> CLOSED_STATUSES = java.util.EnumSet.of(
            ApplicationStatus.HIRED, ApplicationStatus.REJECTED, ApplicationStatus.FAILED, ApplicationStatus.WITHDRAWN);

    /**
     * After CV screening. AUTO: pass → AI interview; fail → REJECTED. MANUAL: the
     * score is only a
     * recommendation; the recruiter decides via {@link #decideCvScreening}.
     */
    @Transactional
    public void advanceFromCvScreening(Cv cv, MatchScore score) {
        if (cv.getJob() == null || cv.getCandidate() == null)
            return;
        Application application = cv.getApplication();
        if (application == null) {
            application = applications.findByJob_IdAndCandidate_Id(cv.getJob().getId(), cv.getCandidate().getId())
                    .orElse(null);
        }
        if (application == null)
            return;
        application = applications.findByIdForUpdate(application.getId()).orElse(null);
        if (application == null || application.getArchivedAt() != null || application.getWithdrawnAt() != null)
            return;
        ApplicationStatus current = application.getStatus();
        if (ApplicationClosureService.closed(current))
            return;
        if (!wf().isEnabled(application.getJob(), RecruitmentStageCode.SCREENING)) {
            gateScreening.recalculate(application);
            return;
        }
        if (application.getJob().getScreeningMode() != ScreeningMode.AUTO) {
            if (current == ApplicationStatus.NEW) {
                record(application, ApplicationStatus.IN_REVIEW, "CV scored by AI; awaiting recruiter decision", null);
                attachStageForStatus(application, ApplicationStatus.IN_REVIEW);
            }
            gateScreening.recalculate(application);
            return;
        }
        boolean passed = com.smarthire.tenant.cv.service.CvMatchingService.passed(score);
        application.setCvScreeningStatus(passed ? com.smarthire.domain.enums.CvScreeningStatus.PASSED
                : com.smarthire.domain.enums.CvScreeningStatus.FAILED);
        if (current != ApplicationStatus.NEW && current != ApplicationStatus.IN_REVIEW) {
            gateScreening.recalculate(application);
            return;
        }
        if (passed) {
            advanceAfterPassedRound(application, RecruitmentStageCode.SCREENING, "CV passed screening", null);
        } else {
            rejectAtCvRound(application, "CV did not pass screening", null);
        }
        gateScreening.recalculate(application);
    }

    /**
     * Recruiter decision on the CV round: pass → next active round (Assessment / AI Interview / Human Interview / ready for Offer);
     * fail → REJECTED.
     */
    @Transactional
    public ApplicationDetail decideCvScreening(long id, boolean passed, String note) {
        Application application = loadForStaff(id);
        application = applications.findByIdForUpdate(application.getId()).orElseThrow();
        wf().requireStageEnabled(application.getJob(), RecruitmentStageCode.SCREENING);
        ApplicationStatus current = application.getStatus();
        if (application.getArchivedAt() != null || application.getWithdrawnAt() != null
                || (current != ApplicationStatus.NEW && current != ApplicationStatus.IN_REVIEW)) {
            throw new BusinessException("Application is not in the CV screening round", HttpStatus.CONFLICT,
                    "APPLICATION_NOT_IN_CV_ROUND");
        }
        if (passed) {
            application.setCvScreeningStatus(CvScreeningStatus.PASSED);
            advanceAfterPassedRound(application, RecruitmentStageCode.SCREENING,
                    noteOr(note, "Recruiter passed CV screening"), actorIdOrNull());
        } else {
            application.setCvScreeningStatus(CvScreeningStatus.FAILED);
            rejectAtCvRound(application, noteOr(note, "Recruiter marked CV screening as not passed"), actorIdOrNull());
        }
        gateScreening.recalculate(application);
        return toDetail(application);
    }

    private void advanceAfterPassedRound(Application application, RecruitmentStageCode completedRound, String note, Long actorId) {
        Job job = application.getJob();
        RecruitmentStageCode nextStage = wf().nextActiveAfter(job, completedRound).orElse(RecruitmentStageCode.OFFER);
        ApplicationStatus oldStatus = application.getStatus();
        if (nextStage == RecruitmentStageCode.OFFER || nextStage == RecruitmentStageCode.HIRED) {
            if (completedRound == RecruitmentStageCode.SCREENING && oldStatus == ApplicationStatus.NEW) {
                record(application, ApplicationStatus.IN_REVIEW, note, actorId);
                attachStageForStatus(application, ApplicationStatus.IN_REVIEW);
            }
            if (completedRound == RecruitmentStageCode.SCREENING && candidateNotifications != null) {
                candidateNotifications.notifyCvPassed(application, note);
            }
            return;
        }
        ApplicationStatus nextStatus = RecruitmentWorkflowService.statusForStage(nextStage);
        if (nextStatus == null) return;
        record(application, nextStatus, note + "; moved to " + nextStage.defaultName(), actorId);
        attachStageForStatus(application, nextStatus);
        if (nextStatus == ApplicationStatus.ASSESSMENT) {
            triggerAssessmentGeneration(application);
        } else if (nextStatus == ApplicationStatus.INTERVIEW) {
            inviteAiInterview(application);
        }
        if (completedRound == RecruitmentStageCode.SCREENING && candidateNotifications != null) {
            candidateNotifications.notifyCvPassed(application, note);
        } else if (candidateNotifications != null) {
            candidateNotifications.notifyStageChanged(application, oldStatus, nextStatus, note);
        }
    }

    private void triggerAssessmentGeneration(Application application) {
        if (assessmentGeneration == null || application == null) return;
        Long applicationId = application.getId();
        if (TransactionSynchronizationManager.isSynchronizationActive()) {
            // Run after commit so the REQUIRES_NEW transaction in generateForApplication
            // does not deadlock on the row lock held by this transaction.
            TransactionSynchronizationManager.registerSynchronization(new TransactionSynchronization() {
                @Override
                public void afterCommit() {
                    runAssessmentGeneration(applicationId);
                }
            });
        } else {
            runAssessmentGeneration(applicationId);
        }
    }

    private void runAssessmentGeneration(long applicationId) {
        try {
            assessmentGeneration.generateForApplication(applicationId);
        } catch (Exception ex) {
            log.warn("Automatic assessment generation deferred for application {}: {}", applicationId, ex.getMessage());
        }
    }

    /**
     * Vòng 2 sang Vòng 3: Sau khi ứng viên hoàn thành đạt bài kiểm tra kỹ thuật,
     * nhà tuyển dụng bấm mời phỏng vấn AI. Hồ sơ chuyển sang Vòng 3 (INTERVIEW).
     */
    @Transactional
    public ApplicationDetail inviteAiInterview(long id) {
        Application application = loadForStaff(id);
        application = applications.findByIdForUpdate(application.getId()).orElseThrow();
        if (application.getArchivedAt() != null || application.getWithdrawnAt() != null) {
            throw new BusinessException("Application is unavailable", HttpStatus.CONFLICT, "APPLICATION_UNAVAILABLE");
        }
        if (ApplicationClosureService.closed(application.getStatus())) {
            throw new BusinessException("Cannot invite closed application to AI Interview", HttpStatus.CONFLICT, "APPLICATION_CLOSED");
        }
        wf().requirePrerequisites(application, RecruitmentStageCode.INTERVIEW);

        record(application, ApplicationStatus.INTERVIEW, "Mời phỏng vấn AI");
        attachInterviewStage(application);

        if (invitations != null) {
            invitations.invite(application.getId(), null);
        }
        gateScreening.recalculate(application);
        return toDetail(application);
    }

    /**
     * Invites the candidate to AI Interview when entering the INTERVIEW round.
     */
    private void inviteAiInterview(Application application) {
        if (!wf().isEnabled(application.getJob(), RecruitmentStageCode.INTERVIEW)
                || !InterviewPolicies.enabled(application.getJob()))
            return;
        try {
            invitations.invite(application.getId(), null);
        } catch (RuntimeException ex) {
            log.warn("AI interview invite failed for application {}: {}", application.getId(), ex.getMessage());
        }
    }

    /**
     * Moves the application when the assigned paper has an official score.
     * Next round follows the job's configured stage order; Offer waits for HiringDecision.
     * A miss closes the application. No threshold leaves the decision to the recruiter.
     */
    @Transactional
    public void settleAfterAssessment(long applicationId) {
        if (jobTests == null || assessmentSubmissions == null)
            return;
        Application application = applications.findByIdForUpdate(applicationId).orElse(null);
        if (application == null || application.getArchivedAt() != null || application.getWithdrawnAt() != null)
            return;
        if (rankingRecompute != null)
            rankingRecompute.request(application.getJob().getId());
        boolean recoverableAssessmentFail = application.getStatus() == ApplicationStatus.FAILED
                && isAssessmentFailReason(application.getRejectReason());
        if (application.getStatus() != ApplicationStatus.ASSESSMENT && !recoverableAssessmentFail) {
            gateScreening.recalculate(application);
            return;
        }
        JobTest paper = jobTests.findByAssignedApplication_Id(applicationId).orElse(null);
        Submission latest = paper == null ? null : latestScored(paper.getId(), applicationId);
        gateScreening.recalculate(application);
        if (paper == null || paper.getPassingScore() == null || latest == null)
            return;
        boolean passed = latest.getScore().compareTo(paper.getPassingScore()) >= 0;
        if (passed) {
            if (recoverableAssessmentFail) {
                application.setRejectReason(null);
            }
            var workflowSvc = wf();
            var nextOpt = workflowSvc.nextActiveAfter(application.getJob(), RecruitmentStageCode.ASSESSMENT);
            if (nextOpt.isPresent() && nextOpt.get() == RecruitmentStageCode.INTERVIEW) {
                if (!HumanInterviewGate.aiInterviewPassed(aiInterviews, applicationId)) {
                    if (invitations != null && InterviewPolicies.enabled(application.getJob())) {
                        record(application, ApplicationStatus.INTERVIEW,
                                "Mời phỏng vấn AI sau khi đạt vòng Bài đánh giá", null);
                        attachInterviewStage(application);
                        try {
                            invitations.invite(application.getId(), null);
                        } catch (RuntimeException ex) {
                            log.warn("Automatic AI interview invite failed for application {}: {}", application.getId(), ex.getMessage());
                        }
                        gateScreening.recalculate(application);
                    } else if (recoverableAssessmentFail) {
                        record(application, ApplicationStatus.INTERVIEW,
                                "Đạt vòng Bài kiểm tra sau khi cập nhật điểm; chuyển sang vòng Phỏng vấn AI", null);
                        attachInterviewStage(application);
                        gateScreening.recalculate(application);
                    }
                    return;
                }
                nextOpt = workflowSvc.nextActiveAfter(application.getJob(), RecruitmentStageCode.INTERVIEW);
            }
            if (nextOpt.isPresent() && nextOpt.get() == RecruitmentStageCode.HUMAN_INTERVIEW) {
                if (!workflowSvc.areAllPrerequisitesMet(application, RecruitmentStageCode.HUMAN_INTERVIEW)) {
                    if (recoverableAssessmentFail) {
                        record(application, ApplicationStatus.ASSESSMENT,
                                "Khôi phục trạng thái Đạt vòng Bài kiểm tra sau khi cập nhật điểm", null);
                        attachStageForStatus(application, ApplicationStatus.ASSESSMENT);
                    }
                    return;
                }
                record(application, ApplicationStatus.HUMAN_INTERVIEW, "Assessment passed; moved to Human Interview", null);
                attachStageForStatus(application, ApplicationStatus.HUMAN_INTERVIEW);
                return;
            }
            if (recoverableAssessmentFail) {
                record(application, ApplicationStatus.ASSESSMENT,
                        "Khôi phục trạng thái Đạt vòng Bài kiểm tra sau khi cập nhật điểm", null);
                attachStageForStatus(application, ApplicationStatus.ASSESSMENT);
            }
            return;
        }
        if (recoverableAssessmentFail) {
            return;
        }
        String note = "Điểm bài kiểm tra chưa đạt ngưỡng qua vòng";
        application.setRejectReason(note);
        record(application, ApplicationStatus.FAILED, note, null);
        closures.onClosed(application, "Hồ sơ chưa đạt yêu cầu ở vòng bài kiểm tra.");
    }

    private static boolean isAssessmentFailReason(String reason) {
        if (reason == null || reason.isBlank()) return false;
        String lower = reason.toLowerCase();
        return lower.contains("assessment score did not reach")
                || lower.contains("điểm bài kiểm tra chưa đạt");
    }

    private Submission latestScored(long testId, long applicationId) {
        var ids = assessmentSubmissions.findLatestIds(testId, applicationId, PageRequest.of(0, 1));
        if (ids.isEmpty())
            return null;
        Submission latest = assessmentSubmissions.findById(ids.getFirst()).orElse(null);
        if (latest == null || latest.getScore() == null)
            return null;
        if (!latest.getStatus().isFinished() && latest.getStatus() != TestSubmissionStatus.EXPIRED)
            return null;
        return latest;
    }

    private void attachStageForStatus(Application application, ApplicationStatus status) {
        if (stages == null || application == null || application.getJob() == null) return;
        RecruitmentStageCode code = RecruitmentWorkflowService.stageForStatus(status);
        if (code == null) return;
        stages.findByJob_IdOrderBySortOrderAsc(application.getJob().getId()).stream()
                .filter(stage -> code.name().equalsIgnoreCase(stage.getStageCode())
                        || code.defaultName().equalsIgnoreCase(stage.getName()))
                .findFirst()
                .ifPresent(application::setStage);
    }

    private void attachInterviewStage(Application application) {
        attachStageForStatus(application, ApplicationStatus.INTERVIEW);
    }

    private void rejectAtCvRound(Application application, String note, Long actorId) {
        application.setRejectReason(note);
        record(application, ApplicationStatus.REJECTED, note, actorId);
        closures.onClosed(application, "Hồ sơ chưa đạt yêu cầu ở vòng lọc CV.");
    }

    private static String noteOr(String note, String fallback) {
        return note == null || note.isBlank() ? fallback : note.trim();
    }

    @Transactional(readOnly = true)
    public List<HistoryView> history(long id) {
        load(id);
        return history.findByApplication_IdOrderByIdDesc(id).stream().map(mapper::history).toList();
    }

    private ApplicationDetail toDetail(Application application) {
        var rounds = gateScreening.rounds(application);
        if (rounds != null && access.candidate() && application.getCvScreeningStatus() != CvScreeningStatus.PASSED) {
            rounds = new com.smarthire.tenant.applicant.dto.ApplicantModels.ScreeningRoundsView(
                    new com.smarthire.tenant.applicant.dto.ApplicantModels.RoundItemView("PENDING", null, null, null, null),
                    rounds.aiInterview(),
                    rounds.assessment(),
                    rounds.aiInterviewInvitedAt());
        }
        return mapper.detail(
                application,
                applications.countByCandidate_Id(application.getCandidate().getId()),
                cvs.findByCandidate_IdAndJob_IdOrderByIdDesc(application.getCandidate().getId(),
                        application.getJob().getId()),
                history.findByApplication_IdOrderByIdDesc(application.getId()),
                gateScreening.view(application),
                rounds,
                wf().workflowSteps(application.getJob()),
                wf().canExtendOffer(application));
    }

    private void record(Application application, ApplicationStatus next, String note) {
        record(application, next, note, actorIdOrNull());
    }

    private Long actorIdOrNull() {
        try {
            return access.candidate() ? access.candidateActor().getId() : access.actor().getId();
        } catch (RuntimeException ignored) {
            // Rabbit / job-close scanner has tenant context but no logged-in recruiter.
            return null;
        }
    }

    /**
     * Serializes concurrent applies of the same candidate so the
     * one-open-application rule holds.
     */
    private Candidate lockCandidate(Candidate candidate) {
        if (candidates == null)
            return candidate;
        return candidates.findLockedById(candidate.getId()).orElse(candidate);
    }

    private void requireNoOpenApplication(Candidate candidate, boolean self) {
        applications.findByCandidate_IdAndStatusNotIn(candidate.getId(), ApplicationClosureService.CLOSED).stream()
                .findFirst()
                .ifPresent(open -> {
                    String who = self ? "Bạn" : "Ứng viên";
                    String message = open.getStatus() == ApplicationStatus.HIRED
                            ? who + " đã trúng tuyển vị trí " + open.getJob().getTitle()
                                    + " nên không thể ứng tuyển thêm"
                            : who + " đang ứng tuyển vị trí " + open.getJob().getTitle()
                                    + ". Mỗi ứng viên chỉ được tham gia một vị trí tại một thời điểm";
                    throw new BusinessException(message, HttpStatus.CONFLICT, "APPLICATION_ACTIVE_EXISTS");
                });
    }

    private void requireHeadcountAvailable(Job job) {
        if (job == null || job.getId() == null || job.getHeadcount() == null || job.getHeadcount() <= 0) {
            return;
        }
        long hired = applications.countByJob_IdAndStatusAndArchivedAtIsNull(job.getId(), ApplicationStatus.HIRED);
        if (hired >= job.getHeadcount()) {
            throw new BusinessException(
                    "Vị trí này đã tuyển đủ số lượng yêu cầu (" + hired + "/" + job.getHeadcount() + ")",
                    HttpStatus.CONFLICT,
                    "JOB_HEADCOUNT_FILLED");
        }
    }

    private void autoCloseJobIfHeadcountFilled(Application application) {
        Job job = application.getJob();
        if (job == null || job.getId() == null || job.getHeadcount() == null || job.getHeadcount() <= 0) {
            return;
        }
        long hired = applications.countByJob_IdAndStatusAndArchivedAtIsNull(job.getId(), ApplicationStatus.HIRED);
        if (hired >= job.getHeadcount() && job.getStatus() != com.smarthire.domain.enums.JobStatus.CLOSED) {
            job.setStatus(com.smarthire.domain.enums.JobStatus.CLOSED);
            job.setClosedAt(Instant.now());
            jobs.save(job);
            notifyStaff(application, "STAFF_JOB_HEADCOUNT_FILLED",
                    "Đã tuyển đủ chỉ tiêu — tin tuyển dụng đã tự động đóng",
                    "Vị trí " + job.getTitle() + " đã tuyển đủ " + hired + "/" + job.getHeadcount()
                            + " ứng viên và được hệ thống tự động đóng.");
        }
    }

    private static void requireNotClosed(Application application) {
        if (ApplicationClosureService.closed(application.getStatus())) {
            throw new BusinessException("Application is closed and cannot be reopened", HttpStatus.CONFLICT,
                    "APPLICATION_CLOSED");
        }
    }

    private void record(Application application, ApplicationStatus next, String note, Long actorId) {
        ApplicationStatusHistory row = new ApplicationStatusHistory();
        row.setApplication(application);
        row.setFromStatus(application.getStatus() == null ? null : application.getStatus().name());
        row.setToStatus(next.name());
        row.setChangedBy(actorId);
        row.setNote(blankToNull(note));
        application.setStatus(next);
        history.save(row);
        // The assigned assessment is created by the question-bank dispatcher after this
        // commit.
    }

    private Application load(long id) {
        Application application = applications.findById(id)
                .orElseThrow(() -> new BusinessException("Application not found", HttpStatus.NOT_FOUND,
                        "APPLICATION_NOT_FOUND"));
        if (access.candidate()) {
            Candidate actor = access.candidateActor();
            if (!application.getCandidate().getId().equals(actor.getId())) {
                throw new BusinessException("Application not found", HttpStatus.NOT_FOUND, "APPLICATION_NOT_FOUND");
            }
            return application;
        }
        access.requireJob(application.getJob());
        return application;
    }

    private Application loadForStaff(long id) {
        Application application = load(id);
        if (access.candidate()) {
            throw new BusinessException("Recruiter access required", HttpStatus.FORBIDDEN, "APPLICATION_FORBIDDEN");
        }
        return application;
    }

    private Job job(long jobId) {
        return jobs.findById(jobId)
                .orElseThrow(() -> new BusinessException("Job not found", HttpStatus.NOT_FOUND, "JOB_NOT_FOUND"));
    }

    private void attachCv(Long cvId, Job job, Application application, Candidate actor) {
        if (cvId == null)
            return;
        Cv cv = cvs.findById(cvId)
                .orElseThrow(() -> new BusinessException("CV not found", HttpStatus.NOT_FOUND, "CV_NOT_FOUND"));
        if (!cv.getCandidate().getId().equals(actor.getId())) {
            throw new BusinessException("CV not found", HttpStatus.NOT_FOUND, "CV_NOT_FOUND");
        }
        boolean alreadyThisApplication = cv.getApplication() != null
                && cv.getApplication().getId().equals(application.getId());
        enqueueScreening(alreadyThisApplication ? cv : cvCopies.copyFor(cv, job, application));
    }

    /**
     * Personal CVs are parsed without a job; attach must re-run extract/match
     * against this JD.
     */
    private void enqueueScreening(Cv cv) {
        long cvId = cv.getId();
        CvStatus status = cv.getStatus();
        Runnable run = () -> {
            try {
                if (status == null || status == CvStatus.UPLOADED || status == CvStatus.FAILED) {
                    publisher.publishParse(cvId);
                } else {
                    publisher.publishExtract(cvId);
                }
            } catch (Exception ex) {
                log.warn("Could not enqueue CV screening for application CV {}", cvId, ex);
            }
        };
        if (TransactionSynchronizationManager.isSynchronizationActive()) {
            TransactionSynchronizationManager.registerSynchronization(new TransactionSynchronization() {
                @Override
                public void afterCommit() {
                    run.run();
                }
            });
            return;
        }
        run.run();
    }

    private static ApplicationStatus parseStatus(String status) {
        try {
            return ApplicationStatus.valueOf(status.trim().toUpperCase(Locale.ROOT));
        } catch (Exception ex) {
            throw new BusinessException("Invalid application status", HttpStatus.BAD_REQUEST, "APPLICATION_BAD_STATUS");
        }
    }

    private RecruitmentStage firstActiveStage(long jobId) {
        return stages.findByJob_IdOrderBySortOrderAsc(jobId).stream()
                .filter(RecruitmentStage::isActive)
                .findFirst()
                .orElse(null);
    }

    private static String blankToNull(String value) {
        return value == null || value.isBlank() ? null : value.trim();
    }

    private static String blankToValue(String value, String fallback) {
        return value == null || value.isBlank() ? fallback : value.trim();
    }
}
