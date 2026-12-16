package com.smarthire.tenant.assessment.service;

import com.smarthire.common.exception.BusinessException;
import com.smarthire.domain.enums.AiInterviewStatus;
import com.smarthire.domain.enums.ApplicationStatus;
import com.smarthire.domain.enums.RecruitmentStageCode;
import com.smarthire.domain.enums.TestStatus;
import com.smarthire.domain.enums.TestSubmissionStatus;
import com.smarthire.domain.tenant.entity.*;
import com.smarthire.domain.tenant.repository.*;
import com.smarthire.tenant.assessment.dto.request.SaveAnswersRequest;
import com.smarthire.tenant.assessment.dto.request.StartSubmissionRequest;
import com.smarthire.tenant.assessment.dto.response.SubmissionResponse;
import com.smarthire.tenant.assessment.dto.response.AvailableAssessmentResponse;
import com.smarthire.tenant.assessment.dto.response.SubmissionResponse.SavedAnswer;
import com.smarthire.tenant.assessment.dto.response.SubmissionSummaryResponse;
import com.smarthire.tenant.assessment.mapper.AssessmentMapper;
import com.smarthire.tenant.cv.service.CvAccess;
import java.math.BigDecimal;
import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.ArrayList;
import java.util.HashSet;
import org.springframework.http.HttpStatus;
import org.springframework.data.domain.PageRequest;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.transaction.annotation.Isolation;

@Service
public class SubmissionService {
    private final JobTestRepository tests;
    private final ApplicationRepository applications;
    private final SubmissionRepository submissions;
    private final QuestionRepository questions;
    private final OptionRepository options;
    private final AnswerRepository answers;
    private final CodingProblemRepository codingProblems;
    private final CvAccess access;
    private final AssessmentMapper mapper;
    private final AiInterviewRepository aiInterviews;
    private final JobRepository jobs;
    private final org.springframework.beans.factory.ObjectProvider<com.smarthire.tenant.applicant.service.ApplicantService> applicants;

    @org.springframework.beans.factory.annotation.Autowired
    private org.springframework.context.ApplicationEventPublisher events;
    @org.springframework.beans.factory.annotation.Autowired(required = false)
    private AssessmentDemoSeedService demoSeed;
    @org.springframework.beans.factory.annotation.Autowired(required = false)
    private org.springframework.beans.factory.ObjectProvider<SubmissionGradingDetailService> gradingDetailService;
    @org.springframework.beans.factory.annotation.Autowired(required = false)
    private com.smarthire.common.storage.FileStorageService storage;
    @org.springframework.beans.factory.annotation.Autowired(required = false)
    private com.smarthire.tenant.workflow.service.RecruitmentWorkflowService workflow;

    public SubmissionService(JobTestRepository tests, ApplicationRepository applications, SubmissionRepository submissions,
            QuestionRepository questions, OptionRepository options, AnswerRepository answers,
            CodingProblemRepository codingProblems, CvAccess access, AssessmentMapper mapper,
            AiInterviewRepository aiInterviews, JobRepository jobs,
            org.springframework.beans.factory.ObjectProvider<com.smarthire.tenant.applicant.service.ApplicantService> applicants) {
        this.tests = tests;
        this.applications = applications;
        this.submissions = submissions;
        this.questions = questions;
        this.options = options;
        this.answers = answers;
        this.codingProblems = codingProblems;
        this.access = access;
        this.mapper = mapper;
        this.aiInterviews = aiInterviews;
        this.jobs = jobs;
        this.applicants = applicants;
    }

    @Transactional(isolation = Isolation.READ_COMMITTED)
    public SubmissionResponse start(long testId, StartSubmissionRequest request) {
        Candidate candidate = candidate();
        // Serialize starts on the paper so concurrent requests cannot create duplicate attempts.
        JobTest test = tests.findLockedById(testId).orElseThrow(this::notFound);
        Application application = applications.findById(request.applicationId()).orElseThrow(this::notFound);
        if (!application.getCandidate().getId().equals(candidate.getId())
                || !application.getJob().getId().equals(test.getJob().getId())) throw notFound();
        if (!assignedTo(test, application) && !isDemoPaper(test)) throw notFound();
        requirePlayable(application, test);
        var previous = submissions.findLatestIds(testId, application.getId(), PageRequest.of(0, 1));
        Submission submission = previous.isEmpty() ? new Submission() : owned(previous.getFirst(), candidate);
        if (submission.getId() != null && submission.getStatus() != TestSubmissionStatus.NOT_STARTED) {
            expire(submission);
            boolean finishedBefore = isFinished(submission.getStatus());
            if (!(isDemoPaper(test) && finishedBefore)) return response(submission);
            submission = new Submission();
        }
        if (test.getStatus() != TestStatus.PUBLISHED || test.getJob().getDeletedAt() != null) {
            throw conflict("Test is not available", "TEST_UNAVAILABLE");
        }
        requirePlayable(application, test);
        var paper = questions.findByTest_IdOrderByQuestionOrderAscIdAsc(testId);
        if (paper.isEmpty() || paper.stream().anyMatch(q -> !java.util.Set.of("MCQ", "MULTIPLE_CHOICE", "ESSAY", "CODING").contains(q.getQuestionType()))
                || codingProblems.findByTest_Id(testId).stream().anyMatch(c -> c.getQuestion() == null)) {
            throw conflict("Test contains unsupported question types", "UNSUPPORTED_TEST");
        }
        submission.setTest(test);
        submission.setApplication(application);
        submission.setCandidate(candidate);
        if (test.isStrictProctorEnabled()) {
            if (!submission.isProctorApproved()) {
                throw conflict("Giám sát viên chưa phê duyệt góc máy camera 45° cho bài thi này.", "ASSESSMENT_PROCTOR_NOT_APPROVED");
            }
        } else {
            submission.setProctorApproved(true);
        }
        submission.setStartedAt(Instant.now().truncatedTo(ChronoUnit.SECONDS));
        submission.setStatus(TestSubmissionStatus.IN_PROGRESS);
        return response(submissions.save(submission));
    }

    @Transactional(isolation = Isolation.READ_COMMITTED)
    public SubmissionResponse prepare(long testId, StartSubmissionRequest request) {
        Candidate candidate = candidate();
        JobTest test = tests.findLockedById(testId).orElseThrow(this::notFound);
        Application application = applications.findById(request.applicationId()).orElseThrow(this::notFound);
        if (!application.getCandidate().getId().equals(candidate.getId())
                || !application.getJob().getId().equals(test.getJob().getId())) throw notFound();
        if (!assignedTo(test, application) && !isDemoPaper(test)) throw notFound();
        requirePlayable(application, test);
        var previous = submissions.findLatestIds(testId, application.getId(), PageRequest.of(0, 1));
        Submission submission = previous.isEmpty() ? new Submission() : owned(previous.getFirst(), candidate);
        if (submission.getId() != null) {
            expire(submission);
            if (!isDemoPaper(test) || !isFinished(submission.getStatus())) {
                return response(submission);
            }
            submission = new Submission();
        }
        if (test.getStatus() != TestStatus.PUBLISHED || test.getJob().getDeletedAt() != null) {
            throw conflict("Test is not available", "TEST_UNAVAILABLE");
        }
        submission.setTest(test);
        submission.setApplication(application);
        submission.setCandidate(candidate);
        submission.setStatus(TestSubmissionStatus.NOT_STARTED);
        submission.setProctorApproved(!test.isStrictProctorEnabled());
        submission.setProctorMeetUrl(test.getProctorMeetUrl());
        return response(submissions.save(submission));
    }

    @Transactional(isolation = Isolation.READ_COMMITTED)
    public java.util.List<AvailableAssessmentResponse> available(long applicationId) {
        Candidate candidate = candidate();
        Application application = applications.findById(applicationId).orElseThrow(this::notFound);
        if (!application.getCandidate().getId().equals(candidate.getId())) throw notFound();
        try {
            requireVisible(application);
        } catch (BusinessException ex) {
            if ("APPLICATION_NOT_ELIGIBLE".equals(ex.getCode())) {
                return java.util.List.of();
            }
            throw ex;
        }
        if (demoSeed != null && application.getJob().getDeletedAt() == null) demoSeed.ensurePublishedDemo(application.getJob());
        return tests.findByJob_IdAndStatusOrderByIdDesc(application.getJob().getId(), TestStatus.PUBLISHED).stream()
                .filter(test -> assignedTo(test, application) || isDemoPaper(test))
                .map(test -> {
                    var ids = submissions.findLatestIds(test.getId(), applicationId, PageRequest.of(0, 1));
                    Submission latest = ids.isEmpty() ? null : submissions.findById(ids.getFirst()).orElse(null);
                    return new AvailableAssessmentResponse(test.getId(), test.getTitle(), test.getDescription(),
                            test.getDurationMinutes(), test.getPassingScore(), latest == null ? null : latest.getId(),
                            latest == null ? null : latest.getStatus(),
                            test.isStrictProctorEnabled(), test.getProctorMeetUrl(),
                            latest == null ? null : latest.isProctorApproved(),
                            latest == null ? null : latest.isProctorCandidateReady());
                }).toList();
    }

    @Transactional(isolation = Isolation.READ_COMMITTED)
    public SubmissionResponse get(long id) {
        Submission submission = owned(id, candidate());
        requireVisible(submission.getApplication());
        expire(submission);
        return response(submission);
    }

    @Transactional(isolation = Isolation.READ_COMMITTED, noRollbackFor = SubmissionExpiredException.class)
    public SubmissionResponse save(long id, SaveAnswersRequest request) {
        Submission submission = owned(id, candidate());
        if (expire(submission) || submission.getStatus() == TestSubmissionStatus.EXPIRED) {
            // Keep the expiration/score committed while rejecting the late payload.
            throw new SubmissionExpiredException();
        }
        if (submission.getStatus() != TestSubmissionStatus.IN_PROGRESS) {
            throw conflict("Submission is closed", "SUBMISSION_CLOSED");
        }
        requirePlayable(submission.getApplication(), submission.getTest());
        var seen = new HashSet<Long>();
        var changed = new ArrayList<Answer>();
        for (var input : request.answers()) {
            if (!seen.add(input.questionId())) throw invalid("Duplicate questionId in answers");
            Question question = questions.findByIdAndTest_Id(input.questionId(), submission.getTest().getId())
                    .orElseThrow(() -> invalid("Question does not belong to this test"));
            if (submission.getObjectiveCompletedAt() != null && isQuizSection(question)) throw conflict("Quiz section is locked", "SECTION_LOCKED");
            if (submission.getObjectiveCompletedAt() == null && hasQuizSection(submission) && !isQuizSection(question)) throw conflict("Complete quiz section first", "SECTION_NOT_STARTED");
            Answer answer = answers.findBySubmission_IdAndQuestion_Id(id, question.getId()).orElseGet(Answer::new);
            answer.setSubmission(submission);
            answer.setQuestion(question);
            applyAnswer(answer, question, input);
            answer.setCorrect(null);
            answer.setScore(null);
            changed.add(answer);
        }
        answers.saveAll(changed);
        return response(submission);
    }

    @Transactional(isolation = Isolation.READ_COMMITTED)
    public SubmissionResponse submit(long id) {
        Submission submission = owned(id, candidate());
        if (!expire(submission) && submission.getStatus() == TestSubmissionStatus.IN_PROGRESS) {
            requirePlayable(submission.getApplication(), submission.getTest());
            grade(submission, false);
            if (proctorSignaling != null) {
                proctorSignaling.notifyAssessmentCompleted(
                        com.smarthire.multitenancy.context.TenantContext.getCurrentTenant(),
                        submission.getId());
            }
        } else if (!submission.getStatus().isFinished()
                && !submission.getStatus().isPendingOrSubmitted()
                && !submission.getStatus().isGrading()
                && submission.getStatus() != TestSubmissionStatus.FAILED
                && submission.getStatus() != TestSubmissionStatus.EXPIRED) {
            throw conflict("Submission cannot be submitted in its current state", "SUBMISSION_CLOSED");
        }
        return response(submission);
    }

    @Transactional(isolation = Isolation.READ_COMMITTED)
    public SubmissionResponse staffResult(long id) {
        if (!access.staff()) throw new BusinessException("Staff access required", HttpStatus.FORBIDDEN, "ASSESSMENT_FORBIDDEN");
        access.actor();
        Submission submission = submissions.findLockedById(id).orElseThrow(this::notFound);
        access.requireJob(submission.getTest().getJob());
        expire(submission);
        return response(submission);
    }

    @Transactional(readOnly = true)
    public java.util.List<SubmissionSummaryResponse> staffList(long jobId) {
        if (!access.staff()) throw new BusinessException("Staff access required", HttpStatus.FORBIDDEN, "ASSESSMENT_FORBIDDEN");
        Job job = jobs.findById(jobId).orElseThrow(() ->
                new BusinessException("Job not found", HttpStatus.NOT_FOUND, "JOB_NOT_FOUND"));
        access.requireJob(job);
        Instant now = Instant.now();
        var totals = new java.util.HashMap<Long, Integer>();
        return submissions.findByJobId(jobId).stream()
                // TEMP_DEMO_PROCTOR_TEST: include strict-proctored demo submissions for WebRTC + AI grading test
                .filter(s -> !AssessmentDemoSeedService.isDemoPaper(s.getTest()) || s.getTest().isStrictProctorEnabled())
                .map(submission -> {
            JobTest test = submission.getTest();
            int totalPoints = totals.computeIfAbsent(test.getId(), id ->
                    questions.findByTest_IdOrderByQuestionOrderAscIdAsc(id).stream().mapToInt(Question::getPoints).sum());
            Instant expiresAt = submission.getStartedAt() == null ? null : deadline(submission);
            // Read-only view: overdue papers are reported as EXPIRED; they are finalized on the next locked access.
            boolean overdue = submission.getStatus() == TestSubmissionStatus.IN_PROGRESS
                    && expiresAt != null && !now.isBefore(expiresAt);
            TestSubmissionStatus status = overdue ? TestSubmissionStatus.EXPIRED : submission.getStatus();
            long remaining = status == TestSubmissionStatus.IN_PROGRESS && expiresAt != null
                    ? Math.max(0, expiresAt.getEpochSecond() - now.getEpochSecond()) : 0;
            BigDecimal score = overdue ? null : submission.getScore();
            BigDecimal threshold = test.getPassingScore();
            Boolean passed = threshold == null || score == null ? null : score.compareTo(threshold) >= 0;
            Candidate candidate = submission.getCandidate();
            String meetUrl = submission.getProctorMeetUrl() != null && !submission.getProctorMeetUrl().isBlank()
                    ? submission.getProctorMeetUrl()
                    : test.getProctorMeetUrl();
            return new SubmissionSummaryResponse(submission.getId(), test.getId(), test.getTitle(),
                    submission.getApplication().getId(), candidate.getId(), candidate.getFullName(), candidate.getEmail(),
                    status, submission.getStartedAt(), expiresAt, overdue ? null : submission.getSubmittedAt(),
                    remaining, score, totalPoints, threshold, passed,
                    submission.isProctorApproved(), submission.isProctorCandidateReady(),
                    submission.getProctorTerminatedReason(), test.isStrictProctorEnabled(), meetUrl,
                    submission.getProctorViolationsCount(),
                    submission.getScreenRecordingUrl(), submission.getScreenRecordingDurationSeconds());
        }).toList();
    }

    @org.springframework.beans.factory.annotation.Autowired
    private CodingJudge judge;
    @org.springframework.beans.factory.annotation.Autowired
    private CodingLocalRunner localRunner;
    @org.springframework.beans.factory.annotation.Autowired(required = false)
    private org.springframework.beans.factory.ObjectProvider<AssessmentGradingService> gradingService;
    public record SampleRun(@jakarta.validation.constraints.NotNull @jakarta.validation.constraints.Size(max=10000) String source,
            @jakarta.validation.constraints.NotBlank String language) {}
    public record CustomRun(@jakarta.validation.constraints.NotNull @jakarta.validation.constraints.Size(max=10000) String source,
            @jakarta.validation.constraints.NotBlank String language,
            @jakarta.validation.constraints.NotNull @jakarta.validation.constraints.Size(max=10000) String input) {}
    @Transactional(isolation = Isolation.READ_COMMITTED)
    public java.util.List<com.fasterxml.jackson.databind.JsonNode> runSamples(long id, long questionId, SampleRun body) {
        CodingProblem problem = codingProblemForRun(id, questionId, body.language());
        return problem.getTestCases().stream().filter(TestCase::isSample).limit(5)
                .map(c -> {
                    try {
                        return judge.run(problem, body.language(), body.source(), c.getInputData(), c.getExpectedOutput());
                    } catch (Exception ex) {
                        return localRunner.run(problem, body.language(), body.source(), c.getInputData(), c.getExpectedOutput());
                    }
                }).toList();
    }
    @Transactional(isolation = Isolation.READ_COMMITTED)
    public com.fasterxml.jackson.databind.JsonNode runCustom(long id, long questionId, CustomRun body) {
        CodingProblem problem = codingProblemForRun(id, questionId, body.language());
        Submission submission = owned(id, candidate());
        Question question = questions.findByIdAndTest_Id(questionId, submission.getTest().getId()).orElseThrow(this::notFound);
        Answer answer = answers.findBySubmission_IdAndQuestion_Id(id, questionId).orElseGet(() -> {
            Answer created = new Answer();
            created.setSubmission(submission);
            created.setQuestion(question);
            return answers.save(created);
        });
        answer.setCustomRunCount(answer.getCustomRunCount() + 1);
        try {
            return judge.run(problem, body.language(), body.source(), body.input(), null);
        } catch (Exception ex) {
            return localRunner.run(problem, body.language(), body.source(), body.input(), null);
        }
    }
    private CodingProblem codingProblemForRun(long id, long questionId, String language) {
        Submission submission = owned(id, candidate());
        if (expire(submission) || submission.getStatus() != TestSubmissionStatus.IN_PROGRESS) throw conflict("Submission closed", "SUBMISSION_CLOSED");
        requirePlayable(submission.getApplication(), submission.getTest());
        if (hasQuizSection(submission) && submission.getObjectiveCompletedAt() == null) throw conflict("Complete quiz section first", "SECTION_NOT_STARTED");
        Question question = questions.findByIdAndTest_Id(questionId, submission.getTest().getId()).orElseThrow(this::notFound);
        var problem = question.getCodingProblem();
        if (problem == null || !problem.getStarterCodeJson().has(language)) throw invalid("Unsupported coding language");
        return problem;
    }

    /** Auto-gradable choice questions (MCQ / multi-select). */
    public static boolean isObjective(Question question) {
        return "MCQ".equals(question.getQuestionType()) || "MULTIPLE_CHOICE".equals(question.getQuestionType());
    }

    /** Quizizz section: choice + essay, locked after complete_objective. */
    public static boolean isQuizSection(Question question) {
        return isObjective(question) || "ESSAY".equals(question.getQuestionType());
    }

    private boolean hasQuizSection(Submission submission) {
        return questions.findByTest_IdOrderByQuestionOrderAscIdAsc(submission.getTest().getId()).stream()
                .anyMatch(SubmissionService::isQuizSection);
    }
    @Transactional(isolation = Isolation.READ_COMMITTED, noRollbackFor = SubmissionExpiredException.class)
    public SubmissionResponse completeObjective(long id) {
        Submission submission = owned(id, candidate());
        if (expire(submission)) throw new SubmissionExpiredException();
        if (submission.getStatus() != TestSubmissionStatus.IN_PROGRESS) throw conflict("Submission closed", "SUBMISSION_CLOSED");
        requirePlayable(submission.getApplication(), submission.getTest());
        if (submission.getObjectiveCompletedAt() == null) submission.setObjectiveCompletedAt(Instant.now());
        return response(submission);
    }



    @Transactional
    public int expireOverdueSubmissions() {
        var inProgress = submissions.findInProgressWithTest();
        int count = 0;
        for (var sub : inProgress) {
            if (expire(sub)) {
                count++;
            }
        }
        return count;
    }

    private Candidate candidate() {
        if (!access.candidate()) throw new BusinessException("Candidate access required", HttpStatus.FORBIDDEN, "ASSESSMENT_FORBIDDEN");
        return access.candidateActor();
    }

    private Submission owned(long id, Candidate candidate) {
        return submissions.findOwnedLocked(id, candidate.getId()).orElseThrow(this::notFound);
    }

    private static boolean assignedTo(JobTest test, Application application) {
        return test.getAssignedApplication() != null && test.getAssignedApplication().getId().equals(application.getId());
    }

    private void requirePlayable(Application application, JobTest test) {
        if (isDemoPaper(test)) {
            requireVisible(application);
            return;
        }
        requireEligible(application);
    }

    private void requireEligible(Application application) {
        if (workflow != null) {
            workflow.requireStageEnabled(application.getJob(), RecruitmentStageCode.ASSESSMENT);
        }
        if (application.getArchivedAt() != null || application.getWithdrawnAt() != null
                || application.getJob().getDeletedAt() != null
                || application.getStatus() != ApplicationStatus.ASSESSMENT) {
            throw conflict("Application is not eligible for assessment", "APPLICATION_NOT_ELIGIBLE");
        }
    }

    private static boolean isDemoPaper(JobTest test) {
        return AssessmentDemoSeedService.isDemoPaper(test);
    }

    private static boolean isFinished(TestSubmissionStatus status) {
        if (status == null) return false;
        return status == TestSubmissionStatus.SUBMITTED
                || status == TestSubmissionStatus.PENDING
                || status == TestSubmissionStatus.GRADING
                || status == TestSubmissionStatus.COMPLETED
                || status == TestSubmissionStatus.GRADED
                || status == TestSubmissionStatus.FAILED
                || status == TestSubmissionStatus.EXPIRED;
    }

    /** Finished papers stay readable after the round moves on from ASSESSMENT (e.g. INTERVIEW, HUMAN_INTERVIEW, OFFER, HIRED). */
    private void requireVisible(Application application) {
        if (application.getArchivedAt() != null || application.getWithdrawnAt() != null
                || application.getJob().getDeletedAt() != null
                || (application.getStatus() != ApplicationStatus.ASSESSMENT
                && application.getStatus() != ApplicationStatus.INTERVIEW
                && application.getStatus() != ApplicationStatus.HUMAN_INTERVIEW
                && application.getStatus() != ApplicationStatus.OFFER
                && application.getStatus() != ApplicationStatus.HIRED
                && application.getStatus() != ApplicationStatus.FAILED
                && application.getStatus() != ApplicationStatus.REJECTED)) {
            throw conflict("Application is not eligible for assessment", "APPLICATION_NOT_ELIGIBLE");
        }
    }

    private Instant deadline(Submission submission) {
        return submission.getStartedAt().plusSeconds(submission.getTest().getDurationMinutes() * 60L);
    }

    private Instant objectiveDeadline(Submission submission) {
        Integer minutes = submission.getTest().getObjectiveDurationMinutes();
        return minutes == null || submission.getStartedAt() == null ? null : submission.getStartedAt().plusSeconds(minutes * 60L);
    }
    private boolean expire(Submission submission) {
        Instant objectiveDeadline = objectiveDeadline(submission);
        if (submission.getStatus() == TestSubmissionStatus.IN_PROGRESS && submission.getObjectiveCompletedAt() == null
                && objectiveDeadline != null && !Instant.now().isBefore(objectiveDeadline)) {
            submission.setObjectiveCompletedAt(objectiveDeadline);
        }
        if (submission.getStatus() == TestSubmissionStatus.IN_PROGRESS
                && !Instant.now().isBefore(deadline(submission))) {
            grade(submission, true);
            if (proctorSignaling != null) {
                proctorSignaling.notifyAssessmentCompleted(
                        com.smarthire.multitenancy.context.TenantContext.getCurrentTenant(),
                        submission.getId());
            }
            return true;
        }
        return false;
    }

    private void grade(Submission submission, boolean expired) {
        BigDecimal total = BigDecimal.ZERO;
        boolean needsReview = questions.findByTest_IdOrderByQuestionOrderAscIdAsc(submission.getTest().getId())
                .stream().anyMatch(q -> !isObjective(q));
        var saved = answers.findBySubmission_IdOrderByQuestion_QuestionOrderAscQuestion_IdAsc(submission.getId());
        for (Answer answer : saved) {
            if (!isObjective(answer.getQuestion())) {
                answer.setCorrect(null);
                answer.setScore(null);
                continue;
            }
            boolean correct;
            if ("MULTIPLE_CHOICE".equals(answer.getQuestion().getQuestionType())) {
                var expected = options.findByQuestion_IdOrderByIdAsc(answer.getQuestion().getId()).stream()
                        .filter(Option::isCorrect).map(Option::getId).collect(java.util.stream.Collectors.toSet());
                var selected = answer.getSelectedOptions().stream()
                        .map(row -> row.getOption().getId()).collect(java.util.stream.Collectors.toSet());
                correct = !expected.isEmpty() && expected.equals(selected);
            } else {
                correct = answer.getSelectedOption() != null && answer.getSelectedOption().isCorrect();
            }
            answer.setCorrect(correct);
            answer.setScore(correct ? BigDecimal.valueOf(answer.getQuestion().getPoints()) : BigDecimal.ZERO);
            total = total.add(answer.getScore());
        }
        var paper = questions.findByTest_IdOrderByQuestionOrderAscIdAsc(submission.getTest().getId());
        for (Question question : paper) {
            if (isObjective(question) || saved.stream().anyMatch(a -> a.getQuestion().getId().equals(question.getId()))) continue;
            Answer empty = new Answer(); empty.setQuestion(question); empty.setSubmission(submission); empty.setAnswerText("");
            saved.add(empty);
        }
        answers.saveAll(saved);
        boolean flaggedForProctorReview = !isDemoPaper(submission.getTest())
                && submission.getTest().isStrictProctorEnabled()
                && submission.getProctorViolationsCount() > 0;
        if (events != null && needsReview) events.publishEvent(new AssessmentGradeEvent(submission.getId(),
                com.smarthire.multitenancy.context.TenantContext.getCurrentTenant()));
        submission.setScore(needsReview ? null : total);
        submission.setSubmittedAt(expired ? deadline(submission) : Instant.now().truncatedTo(ChronoUnit.SECONDS));
        submission.setStatus(expired ? TestSubmissionStatus.EXPIRED
                : (needsReview || flaggedForProctorReview) ? TestSubmissionStatus.SUBMITTED : TestSubmissionStatus.GRADED);
        submissions.save(submission);
        var applicantService = applicants.getIfAvailable();
        if (applicantService != null && !flaggedForProctorReview && submission.getTest().isAutoGradingEnabled()) {
            applicantService.settleAfterAssessment(submission.getApplication().getId());
        }
        if (!needsReview && !flaggedForProctorReview && submission.getTest().isAutoGradingEnabled() && !expired && gradingDetailService != null) {
            var detailSvc = gradingDetailService.getIfAvailable();
            if (detailSvc != null) {
                detailSvc.sendResultEmailSilently(submission.getId());
            }
        }
        if (staffNotifications != null && !isDemoPaper(submission.getTest())) {
            var application = submission.getApplication();
            var job = application.getJob();
            String result = needsReview ? "Cần chấm phần tự luận/coding." : "Điểm tự động: " + total.stripTrailingZeros().toPlainString() + ".";
            if (flaggedForProctorReview) {
                result += " Phát hiện " + submission.getProctorViolationsCount() + " cảnh báo chống gian lận — cần HR hậu kiểm trước khi chốt kết quả.";
            }
            staffNotifications.notifyJobStaff(job, application, com.smarthire.domain.enums.NotificationCategory.ASSESSMENT,
                    "STAFF_ASSESSMENT_SUBMITTED", expired ? "Bài đánh giá hết giờ" : "Ứng viên đã nộp bài đánh giá",
                    submission.getCandidate().getFullName() + (expired ? " hết thời gian làm bài " : " đã hoàn thành bài ")
                            + submission.getTest().getTitle() + " — vị trí " + job.getTitle() + ". " + result,
                    "/recruiter/jobs/" + job.getId() + "/assessments/submissions");
        }
    }

    /** Optional in unit tests; notifies job staff on web + Gmail. */
    @org.springframework.beans.factory.annotation.Autowired(required = false)
    private com.smarthire.tenant.notification.service.StaffNotificationService staffNotifications;

    private SubmissionResponse response(Submission submission) {
        var paper = questions.findByTest_IdOrderByQuestionOrderAscIdAsc(submission.getTest().getId());
        Instant now = Instant.now();
        Instant expiresAt = submission.getStartedAt() == null ? null : deadline(submission);
        long remaining = submission.getStatus() == TestSubmissionStatus.IN_PROGRESS && expiresAt != null
                ? Math.max(0, expiresAt.getEpochSecond() - now.getEpochSecond()) : 0;
        var saved = answers.findBySubmission_IdOrderByQuestion_QuestionOrderAscQuestion_IdAsc(submission.getId()).stream()
                .map(answer -> new SavedAnswer(answer.getQuestion().getId(),
                        answer.getSelectedOption() == null ? null : answer.getSelectedOption().getId(),
                        answer.getSelectedOptions().stream().map(row -> row.getOption().getId()).sorted().toList(),
                        answer.getAnswerText(), answer.getLanguage(),
                        answer.getScore(), answer.getSuggestedScore(), answer.getEvaluationJson())).toList();
        BigDecimal threshold = submission.getTest().getPassingScore();
        Boolean passed = threshold == null || submission.getScore() == null ? null : submission.getScore().compareTo(threshold) >= 0;
        boolean sanitizeForCandidate = submission.getStatus() != TestSubmissionStatus.IN_PROGRESS && !access.staff();
        var questionDtos = paper.stream().map(q -> {
            if (sanitizeForCandidate) {
                return new SubmissionResponse.CandidateQuestion(q.getId(), null, q.getQuestionType(), q.getPoints(), q.getQuestionOrder(), java.util.List.of(), null);
            }
            return mapper.candidateQuestion(q, options.findByQuestion_IdOrderByIdAsc(q.getId()));
        }).toList();
        return new SubmissionResponse(submission.getId(), submission.getTest().getId(), submission.getApplication().getId(),
                submission.getTest().getTitle(), submission.getStatus(), submission.getStartedAt(), expiresAt,
                submission.getSubmittedAt(), now, remaining, submission.getScore(),
                paper.stream().mapToInt(Question::getPoints).sum(), passed,
                questionDtos, saved, submission.getObjectiveCompletedAt(), objectiveDeadline(submission),
                submission.isProctorApproved(), submission.getProctorApprovedAt(),
                submission.isProctorCandidateReady(), submission.getProctorMeetUrl(),
                submission.getProctorViolationsCount(), submission.getProctorTerminatedReason(),
                submission.getScreenRecordingUrl(), submission.getScreenRecordingDurationSeconds(),
                submission.getScreenRecordingUploadedAt());
    }

    private void applyAnswer(Answer answer, Question question, SaveAnswersRequest.AnswerInput input) {
        var ids = input.selectedOptionIds() == null ? java.util.List.<Long>of() : input.selectedOptionIds();
        String type = question.getQuestionType();
        if (isObjective(question) && input.language() != null) throw invalid("Choice answer cannot specify language");
        if ("ESSAY".equals(type) || "CODING".equals(type)) {
            if ("CODING".equals(type)) {
                if (input.language() == null || question.getCodingProblem() == null || !question.getCodingProblem().getStarterCodeJson().has(input.language())) throw invalid("Unsupported coding language");
                answer.setLanguage(input.language());
            } else if (input.language() != null) throw invalid("Essay cannot specify language");
            if (input.selectedOptionId() != null || !ids.isEmpty()) throw invalid("Essay answers cannot select options");
            if (input.answerText() != null && input.answerText().length() > 10000) throw invalid("Essay answer is too long");
            answer.setSelectedOption(null);
            answer.getSelectedOptions().clear();
            answer.setAnswerText(input.answerText());
        } else if ("MCQ".equals(type)) {
            if (!ids.isEmpty() || input.answerText() != null) throw invalid("MCQ requires selectedOptionId only");
            answer.setSelectedOption(input.selectedOptionId() == null ? null : option(question, input.selectedOptionId()));
            answer.getSelectedOptions().clear();
            answer.setAnswerText(null);
        } else if ("MULTIPLE_CHOICE".equals(type)) {
            if (input.selectedOptionId() != null || input.answerText() != null) throw invalid("Multiple-choice requires selectedOptionIds only");
            if (ids.size() > 10 || ids.stream().anyMatch(java.util.Objects::isNull) || new HashSet<>(ids).size() != ids.size()) throw invalid("Invalid or duplicate selectedOptionIds");
            var selected = ids.stream().map(id -> option(question, id)).toList();
            answer.setSelectedOption(null);
            answer.setAnswerText(null);
            replaceSelectedOptions(answer, selected);
        } else {
            throw invalid("Unsupported question type");
        }
    }

    private void replaceSelectedOptions(Answer answer, java.util.Collection<Option> options) {
        // Diff instead of clear+re-add: Hibernate flushes inserts before orphan deletes,
        // so re-adding a kept (answer_id, option_id) row would collide with its own primary key.
        var wanted = options.stream().map(Option::getId).collect(java.util.stream.Collectors.toSet());
        answer.getSelectedOptions().removeIf(row -> !wanted.contains(row.getOption().getId()));
        var kept = answer.getSelectedOptions().stream()
                .map(row -> row.getOption().getId()).collect(java.util.stream.Collectors.toSet());
        for (Option option : options) {
            if (kept.contains(option.getId())) continue;
            answer.getSelectedOptions().add(AnswerSelectedOption.builder()
                    .answer(answer)
                    .option(option)
                    .build());
        }
    }

    private Option option(Question question, Long id) {
        return options.findByIdAndQuestion_Id(id, question.getId())
                .orElseThrow(() -> invalid("Option does not belong to this question"));
    }

    private BusinessException notFound() {
        return new BusinessException("Assessment resource not found", HttpStatus.NOT_FOUND, "ASSESSMENT_NOT_FOUND");
    }

    private BusinessException conflict(String message, String code) {
        return new BusinessException(message, HttpStatus.CONFLICT, code);
    }

    private BusinessException invalid(String message) {
        return new BusinessException(message, HttpStatus.BAD_REQUEST, "INVALID_ANSWERS");
    }

    @org.springframework.beans.factory.annotation.Autowired(required = false)
    private com.smarthire.tenant.aiInterview.realtime.ProctorTokenService proctorTokens;

    @org.springframework.beans.factory.annotation.Autowired(required = false)
    private com.smarthire.tenant.aiInterview.realtime.ProctorSignalingWebSocketHandler proctorSignaling;

    @Transactional(readOnly = true)
    public String issueProctorCameraToken(long id) {
        Candidate currentCandidate = candidate();
        Submission submission = submissions.findById(id)
                .filter(s -> s.getCandidate() != null && s.getCandidate().getId().equals(currentCandidate.getId()))
                .orElseThrow(this::notFound);
        if (submission.getStatus() != TestSubmissionStatus.NOT_STARTED && submission.getStatus() != TestSubmissionStatus.IN_PROGRESS) {
            throw conflict("Lượt thi đã kết thúc", "SUBMISSION_CLOSED");
        }
        String tenantId = com.smarthire.multitenancy.context.TenantContext.getCurrentTenant();
        if (proctorTokens == null || tenantId == null || tenantId.isBlank()) {
            throw conflict("Không thể khởi tạo phiên giám sát camera", "PROCTOR_UNAVAILABLE");
        }
        String subject = "candidate:" + currentCandidate.getId();
        return proctorTokens.createToken(
                tenantId,
                submission.getId(),
                com.smarthire.tenant.aiInterview.realtime.ProctorTokenService.Role.CANDIDATE,
                subject,
                4 * 3600L,
                com.smarthire.tenant.aiInterview.realtime.ProctorTokenService.SCOPE_ASSESSMENT);
    }

    @Transactional(readOnly = true)
    public String issueProctorViewerToken(long id) {
        requireStaff();
        var staff = access.actor();
        Submission submission = submissions.findById(id)
                .orElseThrow(() -> new BusinessException("Submission not found", HttpStatus.NOT_FOUND, "SUBMISSION_NOT_FOUND"));
        access.requireJob(submission.getApplication().getJob());
        String tenantId = com.smarthire.multitenancy.context.TenantContext.getCurrentTenant();
        if (proctorTokens == null || tenantId == null || tenantId.isBlank()) {
            throw conflict("Không thể khởi tạo phiên xem camera giám sát", "PROCTOR_UNAVAILABLE");
        }
        String subject = staff != null ? "staff:" + staff.getId() : "staff";
        return proctorTokens.createToken(
                tenantId,
                submission.getId(),
                com.smarthire.tenant.aiInterview.realtime.ProctorTokenService.Role.STAFF,
                subject,
                4 * 3600L,
                com.smarthire.tenant.aiInterview.realtime.ProctorTokenService.SCOPE_ASSESSMENT);
    }

    public boolean isProctorSessionActive(String tenantId, long id) {
        if (tenantId == null || tenantId.isBlank()) return false;
        String previous = com.smarthire.multitenancy.context.TenantContext.getCurrentTenant();
        try {
            com.smarthire.multitenancy.context.TenantContext.setCurrentTenant(tenantId);
            return submissions.findById(id)
                    .map(s -> (s.getStatus() == TestSubmissionStatus.NOT_STARTED || s.getStatus() == TestSubmissionStatus.IN_PROGRESS)
                            && (s.getProctorTerminatedReason() == null || s.getProctorTerminatedReason().isBlank()))
                    .orElse(false);
        } finally {
            if (previous != null) com.smarthire.multitenancy.context.TenantContext.setCurrentTenant(previous);
            else com.smarthire.multitenancy.context.TenantContext.clear();
        }
    }

    @Transactional(readOnly = true)
    public java.util.Map<String, Object> publicProctorInfo(long id) {
        Submission submission = submissions.findById(id)
                .orElseThrow(() -> new BusinessException("Submission not found", HttpStatus.NOT_FOUND, "SUBMISSION_NOT_FOUND"));
        boolean finished = isFinished(submission.getStatus())
                || (submission.getProctorTerminatedReason() != null && !submission.getProctorTerminatedReason().isBlank());
        java.util.Map<String, Object> info = new java.util.LinkedHashMap<>();
        info.put("interviewId", submission.getId());
        info.put("submissionId", submission.getId());
        info.put("candidateName", submission.getCandidate() != null ? submission.getCandidate().getFullName() : "Ứng viên");
        info.put("jobTitle", submission.getTest() != null ? submission.getTest().getTitle() : "Bài kiểm tra kỹ thuật");
        info.put("status", submission.getStatus().name());
        info.put("proctorApproved", submission.isProctorApproved());
        info.put("proctorCandidateReady", submission.isProctorCandidateReady());
        info.put("finished", finished);
        return info;
    }

    @Transactional
    public void signalProctorCandidateReadyByToken(long id) {
        Submission submission = submissions.findById(id)
                .orElseThrow(() -> new BusinessException("Submission not found", HttpStatus.NOT_FOUND, "SUBMISSION_NOT_FOUND"));
        if (submission.getStatus() != TestSubmissionStatus.NOT_STARTED && submission.getStatus() != TestSubmissionStatus.IN_PROGRESS) {
            return;
        }
        boolean wasReady = submission.isProctorCandidateReady();
        submission.setProctorCandidateReady(true);
        Submission saved = submissions.save(submission);
        if (!wasReady && staffNotifications != null && !isDemoPaper(saved.getTest())) {
            var application = saved.getApplication();
            var job = application.getJob();
            staffNotifications.notifyJobStaff(job, application, com.smarthire.domain.enums.NotificationCategory.ASSESSMENT,
                    "STAFF_PROCTOR_CANDIDATE_READY",
                    "Ứng viên đang chờ duyệt góc máy camera",
                    saved.getCandidate().getFullName() + " đã kết nối điện thoại góc 45° cho bài \""
                            + saved.getTest().getTitle() + "\" — vị trí " + job.getTitle()
                            + ". Vui lòng mở Xem Camera trực tiếp để kiểm tra và duyệt góc máy.",
                    "/recruiter/jobs/" + job.getId() + "/assessments/submissions");
        }
    }

    @Transactional
    public SubmissionResponse signalProctorCandidateReady(long id) {
        Submission submission = owned(id, candidate());
        if (submission.getStatus() != TestSubmissionStatus.NOT_STARTED && submission.getStatus() != TestSubmissionStatus.IN_PROGRESS) {
            throw conflict("Lượt thi đã kết thúc", "SUBMISSION_CLOSED");
        }
        boolean wasReady = submission.isProctorCandidateReady();
        submission.setProctorCandidateReady(true);
        Submission saved = submissions.save(submission);
        if (!wasReady && staffNotifications != null && !isDemoPaper(saved.getTest())) {
            var application = saved.getApplication();
            var job = application.getJob();
            staffNotifications.notifyJobStaff(job, application, com.smarthire.domain.enums.NotificationCategory.ASSESSMENT,
                    "STAFF_PROCTOR_CANDIDATE_READY",
                    "Ứng viên đang chờ duyệt góc máy camera",
                    saved.getCandidate().getFullName() + " đã kết nối điện thoại góc 45° cho bài \""
                            + saved.getTest().getTitle() + "\" — vị trí " + job.getTitle()
                            + ". Vui lòng mở Xem Camera trực tiếp để kiểm tra và bấm Duyệt góc máy.",
                    "/recruiter/jobs/" + job.getId() + "/assessments/submissions");
        }
        return response(saved);
    }

    @Transactional
    public SubmissionResponse approveProctorSetup(long id) {
        requireStaff();
        access.actor();
        Submission submission = submissions.findById(id).orElseThrow(this::notFound);
        access.requireJob(submission.getTest().getJob());
        if (isFinished(submission.getStatus())) {
            throw conflict("Bài thi đã hoàn thành", "SUBMISSION_CLOSED");
        }
        submission.setProctorApproved(true);
        submission.setProctorApprovedAt(Instant.now());
        return response(submissions.save(submission));
    }

    @Transactional
    public SubmissionResponse unapproveProctorSetup(long id) {
        requireStaff();
        access.actor();
        Submission submission = submissions.findById(id).orElseThrow(this::notFound);
        access.requireJob(submission.getTest().getJob());
        if (submission.getStartedAt() != null || isFinished(submission.getStatus())) {
            throw conflict("Không thể hủy duyệt khi ứng viên đã bắt đầu bài thi", "SUBMISSION_ALREADY_STARTED");
        }
        submission.setProctorApproved(false);
        submission.setProctorApprovedAt(null);
        return response(submissions.save(submission));
    }

    @Transactional
    public SubmissionResponse terminateByProctor(long id, String reason) {
        requireStaff();
        access.actor();
        Submission submission = submissions.findById(id).orElseThrow(this::notFound);
        access.requireJob(submission.getTest().getJob());
        if (isFinished(submission.getStatus())
                || (submission.getProctorTerminatedReason() != null && !submission.getProctorTerminatedReason().isBlank())) {
            throw conflict("Bài thi đã kết thúc", "SUBMISSION_CLOSED");
        }
        String cleanReason = (reason == null || reason.isBlank()) ? "Giám sát viên phát hiện gian lận trong quá trình làm bài." : reason.trim();
        submission.setStatus(TestSubmissionStatus.FAILED);
        submission.setSubmittedAt(Instant.now());
        submission.setProctorTerminatedReason(cleanReason);
        submission.setNotes((submission.getNotes() == null ? "" : submission.getNotes() + "\n") + "[PROCTOR_TERMINATED] " + cleanReason);
        Submission saved = submissions.save(submission);
        if (proctorSignaling != null) {
            proctorSignaling.notifyAssessmentTerminated(
                    com.smarthire.multitenancy.context.TenantContext.getCurrentTenant(),
                    saved.getId(),
                    cleanReason);
        }
        return response(saved);
    }

    @Transactional
    public void recordProctorViolation(long id) {
        Submission submission = owned(id, candidate());
        if (submission.getStatus() == TestSubmissionStatus.IN_PROGRESS) {
            submission.setProctorViolationsCount(submission.getProctorViolationsCount() + 1);
            submissions.save(submission);
        }
    }

    @Transactional(readOnly = true)
    public com.smarthire.common.storage.SignedVideoUploadResponse createScreenRecordingUploadSignature(long id) {
        Submission submission = submissions.findOwned(id, candidate().getId()).orElseThrow(this::notFound);
        if (isDemoPaper(submission.getTest())) {
            throw conflict("Bài thi thử không hỗ trợ lưu video màn hình", "SCREEN_RECORDING_DISABLED_FOR_DEMO");
        }
        if (submission.getStartedAt() == null) {
            throw conflict("Bài thi chưa bắt đầu", "SUBMISSION_NOT_STARTED");
        }
        if (storage == null) {
            throw new BusinessException("Video storage service is unavailable", HttpStatus.SERVICE_UNAVAILABLE, "VIDEO_STORAGE_UNAVAILABLE");
        }
        String tenantId = com.smarthire.multitenancy.context.TenantContext.getCurrentTenant();
        return storage.createSignedVideoUpload(tenantId, "assessments", id);
    }

    @Transactional
    public SubmissionResponse saveScreenRecording(long id, com.smarthire.common.storage.SaveScreenRecordingRequest request) {
        Submission submission = owned(id, candidate());
        if (isDemoPaper(submission.getTest())) {
            throw conflict("Bài thi thử không hỗ trợ lưu video màn hình", "SCREEN_RECORDING_DISABLED_FOR_DEMO");
        }
        if (submission.getStartedAt() == null) {
            throw conflict("Bài thi chưa bắt đầu", "SUBMISSION_NOT_STARTED");
        }
        if (storage == null || !storage.isAllowedVideoUrl(request.videoUrl())) {
            throw new BusinessException("URL video không hợp lệ", HttpStatus.BAD_REQUEST, "INVALID_RECORDING_URL");
        }
        submission.setScreenRecordingUrl(request.videoUrl().trim());
        submission.setScreenRecordingPublicId(request.publicId() != null ? request.publicId().trim() : null);
        submission.setScreenRecordingDurationSeconds(request.durationSeconds());
        submission.setScreenRecordingUploadedAt(Instant.now());
        return response(submissions.save(submission));
    }

    private void requireStaff() {
        if (!access.staff()) throw new BusinessException("Staff access required", HttpStatus.FORBIDDEN, "ASSESSMENT_FORBIDDEN");
    }
}
