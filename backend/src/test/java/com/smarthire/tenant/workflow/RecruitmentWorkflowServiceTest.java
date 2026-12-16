package com.smarthire.tenant.workflow;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.Mockito.when;

import com.smarthire.common.exception.BusinessException;
import com.smarthire.domain.enums.AiInterviewStatus;
import com.smarthire.domain.enums.ApplicationStatus;
import com.smarthire.domain.enums.CvScreeningStatus;
import com.smarthire.domain.enums.RecruitmentStageCode;
import com.smarthire.domain.enums.TestSubmissionStatus;
import com.smarthire.domain.tenant.entity.Application;
import com.smarthire.domain.tenant.entity.Job;
import com.smarthire.domain.tenant.entity.JobTest;
import com.smarthire.domain.tenant.entity.RecruitmentStage;
import com.smarthire.domain.tenant.entity.Submission;
import com.smarthire.domain.tenant.repository.AiInterviewRepository;
import com.smarthire.domain.tenant.repository.JobTestRepository;
import com.smarthire.domain.tenant.repository.RecruitmentStageRepository;
import com.smarthire.domain.tenant.repository.SubmissionRepository;
import com.smarthire.tenant.job.dto.JobModels.StageItem;
import com.smarthire.tenant.workflow.service.RecruitmentWorkflowService;
import com.smarthire.tenant.workflow.service.StageCatalogRules;
import java.math.BigDecimal;
import java.util.List;
import java.util.Optional;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;

@ExtendWith(MockitoExtension.class)
class RecruitmentWorkflowServiceTest {

    @Mock RecruitmentStageRepository stages;
    @Mock JobTestRepository jobTests;
    @Mock SubmissionRepository submissions;
    @Mock AiInterviewRepository aiInterviews;

    RecruitmentWorkflowService service;
    Job job;
    Application app;

    @BeforeEach
    void setUp() {
        service = new RecruitmentWorkflowService(stages, jobTests, submissions, aiInterviews);
        job = new Job();
        job.setId(10L);
        app = new Application();
        app.setId(20L);
        app.setJob(job);
        app.setStatus(ApplicationStatus.NEW);
    }

    @Test
    void reorderedAiInterviewBeforeAssessmentDoesNotRequireAssessmentFirst() {
        when(stages.findByJob_IdOrderBySortOrderAsc(10L)).thenReturn(List.of(
                stage(RecruitmentStageCode.APPLIED, 0, true),
                stage(RecruitmentStageCode.SCREENING, 1, true),
                stage(RecruitmentStageCode.INTERVIEW, 2, true),
                stage(RecruitmentStageCode.ASSESSMENT, 3, true),
                stage(RecruitmentStageCode.HUMAN_INTERVIEW, 4, true),
                stage(RecruitmentStageCode.OFFER, 5, true),
                stage(RecruitmentStageCode.HIRED, 6, true)));
        app.setCvScreeningStatus(CvScreeningStatus.PASSED);

        service.requirePrerequisites(app, RecruitmentStageCode.INTERVIEW);

        assertThat(service.nextActiveAfter(job, RecruitmentStageCode.SCREENING))
                .contains(RecruitmentStageCode.INTERVIEW);
        assertThat(service.nextActiveAfter(job, RecruitmentStageCode.INTERVIEW))
                .contains(RecruitmentStageCode.ASSESSMENT);
    }

    @Test
    void skippingAssessmentAndAiAllowsDirectHumanInterviewAndOffer() {
        when(stages.findByJob_IdOrderBySortOrderAsc(10L)).thenReturn(List.of(
                stage(RecruitmentStageCode.APPLIED, 0, true),
                stage(RecruitmentStageCode.SCREENING, 1, true),
                stage(RecruitmentStageCode.ASSESSMENT, 2, false),
                stage(RecruitmentStageCode.INTERVIEW, 3, false),
                stage(RecruitmentStageCode.HUMAN_INTERVIEW, 4, true),
                stage(RecruitmentStageCode.OFFER, 5, true),
                stage(RecruitmentStageCode.HIRED, 6, true)));
        app.setCvScreeningStatus(CvScreeningStatus.PASSED);

        service.requirePrerequisites(app, RecruitmentStageCode.HUMAN_INTERVIEW);
        assertThat(service.nextActiveAfter(job, RecruitmentStageCode.SCREENING))
                .contains(RecruitmentStageCode.HUMAN_INTERVIEW);

        assertThatThrownBy(() -> service.requireStageEnabled(job, RecruitmentStageCode.ASSESSMENT))
                .isInstanceOf(BusinessException.class)
                .extracting(ex -> ((BusinessException) ex).getCode())
                .isEqualTo("STAGE_DISABLED");
    }

    @Test
    void disabledHumanInterviewAllowsOfferAfterFinalAutomatedRound() {
        when(stages.findByJob_IdOrderBySortOrderAsc(10L)).thenReturn(List.of(
                stage(RecruitmentStageCode.APPLIED, 0, true),
                stage(RecruitmentStageCode.SCREENING, 1, true),
                stage(RecruitmentStageCode.ASSESSMENT, 2, true),
                stage(RecruitmentStageCode.INTERVIEW, 3, false),
                stage(RecruitmentStageCode.HUMAN_INTERVIEW, 4, false),
                stage(RecruitmentStageCode.OFFER, 5, true),
                stage(RecruitmentStageCode.HIRED, 6, true)));
        app.setCvScreeningStatus(CvScreeningStatus.PASSED);

        JobTest paper = new JobTest();
        paper.setId(5L);
        paper.setPassingScore(new BigDecimal("50"));
        Submission sub = new Submission();
        sub.setId(7L);
        sub.setStatus(TestSubmissionStatus.GRADED);
        sub.setScore(new BigDecimal("80"));
        when(jobTests.findByAssignedApplication_Id(20L)).thenReturn(Optional.of(paper));
        when(submissions.findLatestIds(org.mockito.ArgumentMatchers.eq(5L), org.mockito.ArgumentMatchers.eq(20L),
                org.mockito.ArgumentMatchers.any())).thenReturn(List.of(7L));
        when(submissions.findById(7L)).thenReturn(Optional.of(sub));

        app.setStatus(ApplicationStatus.ASSESSMENT);
        assertThat(service.canExtendOffer(app)).isTrue();
    }

    @Test
    void stageCatalogRulesEnforcesLockedAnchorsAndUniqueOrders() {
        List<StageItem> hidingOffer = List.of(
                new StageItem("APPLIED", 0, true),
                new StageItem("SCREENING", 1, true),
                new StageItem("ASSESSMENT", 2, true),
                new StageItem("INTERVIEW", 3, true),
                new StageItem("HUMAN_INTERVIEW", 4, true),
                new StageItem("OFFER", 5, false),
                new StageItem("HIRED", 6, true));

        assertThatThrownBy(() -> StageCatalogRules.validateAndNormalize(hidingOffer))
                .isInstanceOf(BusinessException.class)
                .extracting(ex -> ((BusinessException) ex).getCode())
                .isEqualTo("STAGE_LOCKED");

        List<StageItem> wrongOfferOrder = List.of(
                new StageItem("APPLIED", 0, true),
                new StageItem("OFFER", 1, true),
                new StageItem("SCREENING", 2, true),
                new StageItem("ASSESSMENT", 3, true),
                new StageItem("INTERVIEW", 4, true),
                new StageItem("HUMAN_INTERVIEW", 5, true),
                new StageItem("HIRED", 6, true));

        assertThatThrownBy(() -> StageCatalogRules.validateAndNormalize(wrongOfferOrder))
                .isInstanceOf(BusinessException.class)
                .extracting(ex -> ((BusinessException) ex).getCode())
                .isEqualTo("STAGE_ORDER_INVALID");

        List<StageItem> hidingScreening = List.of(
                new StageItem("APPLIED", 0, true),
                new StageItem("SCREENING", 1, false),
                new StageItem("ASSESSMENT", 2, true),
                new StageItem("INTERVIEW", 3, true),
                new StageItem("HUMAN_INTERVIEW", 4, true),
                new StageItem("OFFER", 5, true),
                new StageItem("HIRED", 6, true));

        assertThatThrownBy(() -> StageCatalogRules.validateAndNormalize(hidingScreening))
                .isInstanceOf(BusinessException.class)
                .extracting(ex -> ((BusinessException) ex).getCode())
                .isEqualTo("STAGE_LOCKED");

        List<StageItem> screeningNotSecond = List.of(
                new StageItem("APPLIED", 0, true),
                new StageItem("ASSESSMENT", 1, true),
                new StageItem("SCREENING", 2, true),
                new StageItem("INTERVIEW", 3, true),
                new StageItem("HUMAN_INTERVIEW", 4, true),
                new StageItem("OFFER", 5, true),
                new StageItem("HIRED", 6, true));

        assertThatThrownBy(() -> StageCatalogRules.validateAndNormalize(screeningNotSecond))
                .isInstanceOf(BusinessException.class)
                .extracting(ex -> ((BusinessException) ex).getCode())
                .isEqualTo("STAGE_ORDER_INVALID");
    }

    @Test
    void humanInterviewBeforeAssessmentRequiresAssessmentBeforeOffer() {
        when(stages.findByJob_IdOrderBySortOrderAsc(10L)).thenReturn(List.of(
                stage(RecruitmentStageCode.APPLIED, 0, true),
                stage(RecruitmentStageCode.SCREENING, 1, true),
                stage(RecruitmentStageCode.HUMAN_INTERVIEW, 2, true),
                stage(RecruitmentStageCode.ASSESSMENT, 3, true),
                stage(RecruitmentStageCode.INTERVIEW, 4, false),
                stage(RecruitmentStageCode.OFFER, 5, true),
                stage(RecruitmentStageCode.HIRED, 6, true)));
        app.setCvScreeningStatus(CvScreeningStatus.PASSED);
        app.setStatus(ApplicationStatus.HUMAN_INTERVIEW);

        // Assessment is still after Human Interview and not passed yet -> cannot extend offer
        assertThat(service.canExtendOffer(app)).isFalse();

        JobTest paper = new JobTest();
        paper.setId(5L);
        paper.setPassingScore(new BigDecimal("50"));
        Submission sub = new Submission();
        sub.setId(7L);
        sub.setStatus(TestSubmissionStatus.GRADED);
        sub.setScore(new BigDecimal("85"));
        when(jobTests.findByAssignedApplication_Id(20L)).thenReturn(Optional.of(paper));
        when(submissions.findLatestIds(org.mockito.ArgumentMatchers.eq(5L), org.mockito.ArgumentMatchers.eq(20L),
                org.mockito.ArgumentMatchers.any())).thenReturn(List.of(7L));
        when(submissions.findById(7L)).thenReturn(Optional.of(sub));

        app.setStatus(ApplicationStatus.ASSESSMENT);
        assertThat(service.canExtendOffer(app)).isTrue();
    }

    @Test
    void aiInterviewPassedChecksNoLongerBlockedWhenAssessmentIsDisabled() {
        when(stages.findByJob_IdOrderBySortOrderAsc(10L)).thenReturn(List.of(
                stage(RecruitmentStageCode.APPLIED, 0, true),
                stage(RecruitmentStageCode.SCREENING, 1, true),
                stage(RecruitmentStageCode.INTERVIEW, 2, true),
                stage(RecruitmentStageCode.ASSESSMENT, 3, false),
                stage(RecruitmentStageCode.HUMAN_INTERVIEW, 4, true),
                stage(RecruitmentStageCode.OFFER, 5, true),
                stage(RecruitmentStageCode.HIRED, 6, true)));
        app.setCvScreeningStatus(CvScreeningStatus.PASSED);
        when(aiInterviews.existsByApplication_IdAndStatus(20L, AiInterviewStatus.PASSED)).thenReturn(true);

        assertThat(service.areAllPrerequisitesMet(app, RecruitmentStageCode.HUMAN_INTERVIEW)).isTrue();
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

