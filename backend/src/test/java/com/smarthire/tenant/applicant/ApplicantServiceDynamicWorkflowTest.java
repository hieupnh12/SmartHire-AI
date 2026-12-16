package com.smarthire.tenant.applicant;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.lenient;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import com.smarthire.domain.enums.ApplicationStatus;
import com.smarthire.domain.enums.CvScreeningStatus;
import com.smarthire.domain.enums.HiringDecisionType;
import com.smarthire.domain.enums.JobStatus;
import com.smarthire.domain.enums.RecruitmentStageCode;
import com.smarthire.domain.enums.ScreeningMode;
import com.smarthire.domain.enums.TestSubmissionStatus;
import com.smarthire.domain.enums.UserRole;
import com.smarthire.domain.tenant.entity.Application;
import com.smarthire.domain.tenant.entity.Candidate;
import com.smarthire.domain.tenant.entity.Cv;
import com.smarthire.domain.tenant.entity.HiringDecision;
import com.smarthire.domain.tenant.entity.Job;
import com.smarthire.domain.tenant.entity.JobTest;
import com.smarthire.domain.tenant.entity.MatchScore;
import com.smarthire.domain.tenant.entity.RecruitmentStage;
import com.smarthire.domain.tenant.entity.Submission;
import com.smarthire.domain.tenant.entity.User;
import com.smarthire.domain.tenant.repository.AiInterviewRepository;
import com.smarthire.domain.tenant.repository.ApplicationRepository;
import com.smarthire.domain.tenant.repository.ApplicationStatusHistoryRepository;
import com.smarthire.domain.tenant.repository.CvRepository;
import com.smarthire.domain.tenant.repository.EmailOutboxRepository;
import com.smarthire.domain.tenant.repository.HiringDecisionRepository;
import com.smarthire.domain.tenant.repository.JobRepository;
import com.smarthire.domain.tenant.repository.JobScreeningConfigRepository;
import com.smarthire.domain.tenant.repository.JobTestRepository;
import com.smarthire.domain.tenant.repository.NotificationRepository;
import com.smarthire.domain.tenant.repository.RecruitmentStageRepository;
import com.smarthire.domain.tenant.repository.SubmissionRepository;
import com.smarthire.domain.tenant.repository.UserRepository;
import com.smarthire.messaging.JobPublisher;
import com.smarthire.tenant.aiInterview.service.AiInterviewInvitationService;
import com.smarthire.tenant.applicant.mapper.ApplicantMapper;
import com.smarthire.tenant.applicant.service.ApplicantService;
import com.smarthire.tenant.applicant.service.ApplicationClosureService;
import com.smarthire.tenant.cv.service.CvAccess;
import com.smarthire.tenant.cv.service.CvApplicationCopyService;
import com.smarthire.tenant.job.mapper.JobMapper;
import com.smarthire.tenant.job.screening.GateScreeningService;
import com.smarthire.tenant.job.screening.JobScreeningConfigService;
import com.smarthire.tenant.job.screening.ScreeningConfigValidator;
import com.smarthire.tenant.notification.service.NotificationPreferenceService;
import com.smarthire.tenant.workflow.dto.HiringDecisionModels.DecisionRequest;
import com.smarthire.tenant.workflow.service.HiringDecisionService;
import com.smarthire.tenant.workflow.service.RecruitmentWorkflowService;
import com.smarthire.tenant.job.dto.JobModels.StageItem;
import java.math.BigDecimal;
import java.util.List;
import java.util.Optional;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;

@ExtendWith(MockitoExtension.class)
class ApplicantServiceDynamicWorkflowTest {

    @Mock ApplicationRepository applications;
    @Mock ApplicationStatusHistoryRepository history;
    @Mock JobRepository jobs;
    @Mock UserRepository users;
    @Mock CvRepository cvs;
    @Mock RecruitmentStageRepository stages;
    @Mock CvAccess access;
    @Mock AiInterviewInvitationService invitations;
    @Mock JobTestRepository jobTests;
    @Mock SubmissionRepository assessmentSubmissions;
    @Mock JobPublisher publisher;
    @Mock GateScreeningService gateScreening;
    @Mock CvApplicationCopyService cvCopies;
    @Mock ApplicationClosureService closures;
    @Mock AiInterviewRepository aiInterviews;
    @Mock HiringDecisionRepository decisions;
    @Mock NotificationRepository notifications;
    @Mock EmailOutboxRepository emails;
    @Mock NotificationPreferenceService preferences;
    @Mock JobScreeningConfigRepository screeningConfigs;

    RecruitmentWorkflowService workflow;
    ApplicantService applicants;
    HiringDecisionService hiringDecisions;
    Job job;
    Candidate candidate;
    User recruiter;
    Application application;

    @BeforeEach
    void setUp() {
        workflow = new RecruitmentWorkflowService(stages, jobTests, assessmentSubmissions, aiInterviews);
        applicants = new ApplicantService(
                applications, history, jobs, users, cvs, stages, access, new JobMapper(), new ApplicantMapper(),
                invitations, publisher, gateScreening, cvCopies, closures, jobTests, assessmentSubmissions);
        applicants.setAiInterviews(aiInterviews);
        applicants.setWorkflow(workflow);

        hiringDecisions = new HiringDecisionService(
                applications, decisions, users, applicants, access, notifications, emails, preferences);
        // wire workflow via reflection/field? Wait: add package or setter if needed; let's check
        recruiter = new User();
        recruiter.setId(2L);
        recruiter.setFullName("Recruiter");
        recruiter.setEmail("rec@se36.local");
        recruiter.setRole(UserRole.RECRUITER.name());

        candidate = new Candidate();
        candidate.setId(9L);
        candidate.setFullName("Candidate");
        candidate.setEmail("can@se36.local");

        job = new Job();
        job.setId(1L);
        job.setTitle("Java Dev");
        job.setStatus(JobStatus.PUBLISHED);
        job.setScreeningMode(ScreeningMode.AUTO);
        job.setCreatedBy(recruiter);

        application = new Application();
        application.setId(4L);
        application.setJob(job);
        application.setCandidate(candidate);
        application.setStatus(ApplicationStatus.NEW);

        lenient().when(access.staff()).thenReturn(true);
        lenient().when(access.actor()).thenReturn(recruiter);
        lenient().when(applications.findById(4L)).thenReturn(Optional.of(application));
        lenient().when(applications.findByIdForUpdate(4L)).thenReturn(Optional.of(application));
        lenient().when(cvs.findByCandidate_IdAndJob_IdOrderByIdDesc(9L, 1L)).thenReturn(List.of());
        lenient().when(history.findByApplication_IdOrderByIdDesc(4L)).thenReturn(List.of());
        lenient().when(applications.countByCandidate_Id(9L)).thenReturn(1L);
    }

    @Test
    void legacyDisabledScreeningStageIsNormalizedActiveAndAdvancesOnAutoPass() {
        when(stages.findByJob_IdOrderBySortOrderAsc(1L)).thenReturn(List.of(
                stage(RecruitmentStageCode.APPLIED, 0, true),
                stage(RecruitmentStageCode.SCREENING, 1, false),
                stage(RecruitmentStageCode.ASSESSMENT, 2, true),
                stage(RecruitmentStageCode.INTERVIEW, 3, false),
                stage(RecruitmentStageCode.HUMAN_INTERVIEW, 4, true),
                stage(RecruitmentStageCode.OFFER, 5, true),
                stage(RecruitmentStageCode.HIRED, 6, true)));

        Cv cv = new Cv();
        cv.setJob(job);
        cv.setCandidate(candidate);
        cv.setApplication(application);
        MatchScore score = new MatchScore();
        score.setScore(new BigDecimal("92"));
        score.setBreakdownJson("{\"passed\":true}");

        applicants.advanceFromCvScreening(cv, score);
        assertThat(application.getStatus()).isEqualTo(ApplicationStatus.ASSESSMENT);
        assertThat(workflow.workflowSteps(job)).extracting("stageCode")
                .containsExactly("APPLIED", "SCREENING", "ASSESSMENT", "HUMAN_INTERVIEW", "OFFER", "HIRED");
        verify(closures, never()).onClosed(any(), any());
    }

    @Test
    void cvPassSkipsAssessmentAndAiAndMovesDirectlyToHumanInterview() {
        when(stages.findByJob_IdOrderBySortOrderAsc(1L)).thenReturn(List.of(
                stage(RecruitmentStageCode.APPLIED, 0, true),
                stage(RecruitmentStageCode.SCREENING, 1, true),
                stage(RecruitmentStageCode.ASSESSMENT, 2, false),
                stage(RecruitmentStageCode.INTERVIEW, 3, false),
                stage(RecruitmentStageCode.HUMAN_INTERVIEW, 4, true),
                stage(RecruitmentStageCode.OFFER, 5, true),
                stage(RecruitmentStageCode.HIRED, 6, true)));
        application.setStatus(ApplicationStatus.IN_REVIEW);

        var detail = applicants.decideCvScreening(4L, true, "Good CV");

        assertThat(detail.status()).isEqualTo("HUMAN_INTERVIEW");
        verify(invitations, never()).invite(any(Long.class), any());
    }

    @Test
    void aiInterviewBeforeAssessmentInvitesAiRightAfterCvPass() {
        job.setAiInterviewEnabled(true);
        when(stages.findByJob_IdOrderBySortOrderAsc(1L)).thenReturn(List.of(
                stage(RecruitmentStageCode.APPLIED, 0, true),
                stage(RecruitmentStageCode.SCREENING, 1, true),
                stage(RecruitmentStageCode.INTERVIEW, 2, true),
                stage(RecruitmentStageCode.ASSESSMENT, 3, true),
                stage(RecruitmentStageCode.HUMAN_INTERVIEW, 4, true),
                stage(RecruitmentStageCode.OFFER, 5, true),
                stage(RecruitmentStageCode.HIRED, 6, true)));
        application.setStatus(ApplicationStatus.IN_REVIEW);

        var detail = applicants.decideCvScreening(4L, true, null);

        assertThat(detail.status()).isEqualTo("INTERVIEW");
        verify(invitations).invite(4L, null);
    }

    @Test
    void settleAfterAssessmentLeavesReadyForOfferWhenHumanInterviewDisabled() {
        when(stages.findByJob_IdOrderBySortOrderAsc(1L)).thenReturn(List.of(
                stage(RecruitmentStageCode.APPLIED, 0, true),
                stage(RecruitmentStageCode.SCREENING, 1, true),
                stage(RecruitmentStageCode.ASSESSMENT, 2, true),
                stage(RecruitmentStageCode.INTERVIEW, 3, false),
                stage(RecruitmentStageCode.HUMAN_INTERVIEW, 4, false),
                stage(RecruitmentStageCode.OFFER, 5, true),
                stage(RecruitmentStageCode.HIRED, 6, true)));
        application.setCvScreeningStatus(CvScreeningStatus.PASSED);
        application.setStatus(ApplicationStatus.ASSESSMENT);

        JobTest paper = new JobTest();
        paper.setId(8L);
        paper.setPassingScore(new BigDecimal("50"));
        Submission submission = new Submission();
        submission.setId(3L);
        submission.setStatus(TestSubmissionStatus.GRADED);
        submission.setScore(new BigDecimal("85"));
        when(jobTests.findByAssignedApplication_Id(4L)).thenReturn(Optional.of(paper));
        when(assessmentSubmissions.findLatestIds(org.mockito.ArgumentMatchers.eq(8L), org.mockito.ArgumentMatchers.eq(4L),
                any())).thenReturn(List.of(3L));
        when(assessmentSubmissions.findById(3L)).thenReturn(Optional.of(submission));

        applicants.settleAfterAssessment(4L);

        assertThat(application.getStatus()).isEqualTo(ApplicationStatus.ASSESSMENT);
        assertThat(workflow.canExtendOffer(application)).isTrue();
    }

    @Test
    void gateWeightsRebalanceWhenRoundsAreDisabled() {
        JobScreeningConfigService configService = new JobScreeningConfigService(screeningConfigs, new ScreeningConfigValidator());
        when(screeningConfigs.findById(1L)).thenReturn(Optional.empty());
        when(screeningConfigs.save(any())).thenAnswer(inv -> inv.getArgument(0));

        var screeningAndAssessment = List.of(
                new StageItem("APPLIED", 0, true),
                new StageItem("SCREENING", 1, true),
                new StageItem("ASSESSMENT", 2, true),
                new StageItem("INTERVIEW", 3, false),
                new StageItem("HUMAN_INTERVIEW", 4, false),
                new StageItem("OFFER", 5, true),
                new StageItem("HIRED", 6, true));

        var saved = configService.syncGateWeightsForStages(job, screeningAndAssessment);
        assertThat(saved.getGateInterviewWeight()).isEqualByComparingTo("0.00");
        assertThat(saved.getGateCvWeight().add(saved.getGateAssessmentWeight())).isEqualByComparingTo("100.00");

        var onlyScreening = List.of(
                new StageItem("APPLIED", 0, true),
                new StageItem("SCREENING", 1, true),
                new StageItem("ASSESSMENT", 2, false),
                new StageItem("INTERVIEW", 3, false),
                new StageItem("HUMAN_INTERVIEW", 4, true),
                new StageItem("OFFER", 5, true),
                new StageItem("HIRED", 6, true));

        var savedCvOnly = configService.syncGateWeightsForStages(job, onlyScreening);
        assertThat(savedCvOnly.getGateCvWeight()).isEqualByComparingTo("100.00");
        assertThat(savedCvOnly.getGateInterviewWeight()).isEqualByComparingTo("0.00");
        assertThat(savedCvOnly.getGateAssessmentWeight()).isEqualByComparingTo("0.00");
    }

    @Test
    void hiringDecisionServiceWorksWithWorkflowWhenHumanInterviewSkipped() throws Exception {
        var field = HiringDecisionService.class.getDeclaredField("workflow");
        field.setAccessible(true);
        field.set(hiringDecisions, workflow);

        when(stages.findByJob_IdOrderBySortOrderAsc(1L)).thenReturn(List.of(
                stage(RecruitmentStageCode.APPLIED, 0, true),
                stage(RecruitmentStageCode.SCREENING, 1, true),
                stage(RecruitmentStageCode.ASSESSMENT, 2, false),
                stage(RecruitmentStageCode.INTERVIEW, 3, false),
                stage(RecruitmentStageCode.HUMAN_INTERVIEW, 4, false),
                stage(RecruitmentStageCode.OFFER, 5, true),
                stage(RecruitmentStageCode.HIRED, 6, true)));
        application.setCvScreeningStatus(CvScreeningStatus.PASSED);
        application.setStatus(ApplicationStatus.IN_REVIEW);
        when(decisions.save(any())).thenAnswer(inv -> {
            HiringDecision d = inv.getArgument(0);
            d.setId(99L);
            return d;
        });

        var view = hiringDecisions.decide(4L, new DecisionRequest(HiringDecisionType.HIRE, "Direct offer"));

        assertThat(view.decision()).isEqualTo(HiringDecisionType.HIRE);
        assertThat(application.getStatus()).isEqualTo(ApplicationStatus.OFFER);
    }

    private static RecruitmentStage stage(RecruitmentStageCode code, int order, boolean active) {
        return RecruitmentStage.builder()
                .stageCode(code.name())
                .name(code.defaultName())
                .sortOrder(order)
                .terminal(code.terminal())
                .active(active)
                .build();
    }
}

