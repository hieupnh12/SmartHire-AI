package com.smarthire.tenant.job.screening;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.node.ObjectNode;
import com.smarthire.domain.enums.AiInterviewStatus;
import com.smarthire.domain.enums.CvScreeningStatus;
import com.smarthire.domain.enums.RecruitmentStageCode;
import com.smarthire.domain.enums.TestSubmissionStatus;
import com.smarthire.domain.tenant.entity.AiInterview;
import com.smarthire.domain.tenant.entity.Application;
import com.smarthire.domain.tenant.entity.Cv;
import com.smarthire.domain.tenant.entity.GateScore;
import com.smarthire.domain.tenant.entity.JobScreeningConfig;
import com.smarthire.domain.tenant.entity.JobTest;
import com.smarthire.domain.tenant.entity.MatchScore;
import com.smarthire.domain.tenant.entity.Submission;
import com.smarthire.domain.tenant.repository.GateScoreRepository;
import com.smarthire.domain.tenant.repository.JobTestRepository;
import com.smarthire.domain.tenant.repository.MatchScoreRepository;
import com.smarthire.domain.tenant.repository.RankingDataRepository;
import com.smarthire.tenant.applicant.dto.ApplicantModels.GateScoreView;
import com.smarthire.tenant.applicant.dto.ApplicantModels.RoundItemView;
import com.smarthire.tenant.applicant.dto.ApplicantModels.ScreeningRoundsView;
import com.smarthire.tenant.cv.service.CvMatchingService;
import com.smarthire.tenant.workflow.service.RecruitmentWorkflowService;
import java.math.BigDecimal;
import java.math.RoundingMode;
import java.util.List;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
public class GateScreeningService {
    private static final BigDecimal HUNDRED = new BigDecimal("100");
    private static final java.util.Set<AiInterviewStatus> SCORED_INTERVIEW = java.util.Set.of(
            AiInterviewStatus.SCORED, AiInterviewStatus.PASSED, AiInterviewStatus.FAILED);

    private final JobScreeningConfigService screening;
    private final RankingDataRepository ranking;
    private final JobTestRepository tests;
    private final MatchScoreRepository matches;
    private final GateScoreRepository gates;
    private final ObjectMapper mapper;
    private RecruitmentWorkflowService workflow;

    public GateScreeningService(
            JobScreeningConfigService screening,
            RankingDataRepository ranking,
            JobTestRepository tests,
            MatchScoreRepository matches,
            GateScoreRepository gates,
            ObjectMapper mapper) {
        this.screening = screening;
        this.ranking = ranking;
        this.tests = tests;
        this.matches = matches;
        this.gates = gates;
        this.mapper = mapper;
    }

    @Autowired(required = false)
    public void setWorkflow(RecruitmentWorkflowService workflow) {
        this.workflow = workflow;
    }

    @Transactional
    public GateScore recalculate(Application application) {
        if (application == null || application.getId() == null || application.getJob() == null) return null;
        JobScreeningConfig config = screening.require(application.getJob().getId());
        BigDecimal cvWeight = nz(config.getGateCvWeight());
        BigDecimal interviewWeight = nz(config.getGateInterviewWeight());
        BigDecimal assessmentWeight = nz(config.getGateAssessmentWeight());
        BigDecimal threshold = nz(config.getGatePassThreshold());
        if (workflow != null) {
            boolean interviewActive = workflow.isEnabled(application.getJob(), RecruitmentStageCode.INTERVIEW);
            boolean assessmentActive = workflow.isEnabled(application.getJob(), RecruitmentStageCode.ASSESSMENT);
            if (!interviewActive) interviewWeight = BigDecimal.ZERO.setScale(2, RoundingMode.HALF_UP);
            if (!assessmentActive) assessmentWeight = BigDecimal.ZERO.setScale(2, RoundingMode.HALF_UP);
            BigDecimal activeSum = cvWeight.add(interviewWeight).add(assessmentWeight);
            if ((!interviewActive || !assessmentActive) && activeSum.compareTo(HUNDRED) != 0) {
                if (activeSum.signum() > 0) {
                    cvWeight = cvWeight.multiply(HUNDRED).divide(activeSum, 2, RoundingMode.HALF_UP);
                    interviewWeight = interviewActive
                            ? interviewWeight.multiply(HUNDRED).divide(activeSum, 2, RoundingMode.HALF_UP)
                            : BigDecimal.ZERO.setScale(2, RoundingMode.HALF_UP);
                    assessmentWeight = assessmentActive
                            ? assessmentWeight.multiply(HUNDRED).divide(activeSum, 2, RoundingMode.HALF_UP)
                            : BigDecimal.ZERO.setScale(2, RoundingMode.HALF_UP);
                    BigDecimal diff = HUNDRED.subtract(cvWeight.add(interviewWeight).add(assessmentWeight));
                    cvWeight = cvWeight.add(diff);
                } else {
                    cvWeight = HUNDRED.setScale(2, RoundingMode.HALF_UP);
                }
            }
        }

        MatchScore match = latestMatch(application);
        AiInterview interview = latestInterview(application.getId());
        Submission assessment = latestAssessment(application.getId());

        boolean cvPresent = match != null && match.getScore() != null;
        boolean interviewPresent = interview != null && interview.getOverallScore() != null;
        BigDecimal assessmentPercent = assessment == null ? null : ranking.assessmentPercent(assessment);
        boolean assessmentPresent = assessmentPercent != null;
        BigDecimal cvScore = cvPresent ? match.getScore() : BigDecimal.ZERO;
        BigDecimal interviewScore = interviewPresent ? interview.getOverallScore() : BigDecimal.ZERO;
        BigDecimal assessmentScore = assessmentPresent ? assessmentPercent : BigDecimal.ZERO;

        BigDecimal score = weighted(cvScore, cvWeight)
                .add(weighted(interviewScore, interviewWeight))
                .add(weighted(assessmentScore, assessmentWeight))
                .setScale(2, RoundingMode.HALF_UP);
        boolean hasAnyWeight = cvWeight.signum() > 0 || interviewWeight.signum() > 0 || assessmentWeight.signum() > 0;
        boolean complete = presentOrUnused(cvWeight, cvPresent)
                && presentOrUnused(interviewWeight, interviewPresent)
                && presentOrUnused(assessmentWeight, assessmentPresent);
        boolean passed = complete && (!hasAnyWeight || score.compareTo(threshold) >= 0);

        ObjectNode breakdown = mapper.createObjectNode();
        breakdown.put("cvScore", cvScore);
        breakdown.put("aiInterviewScore", interviewScore);
        breakdown.put("assessmentScore", assessmentScore);
        breakdown.put("cvPresent", cvPresent);
        breakdown.put("aiInterviewPresent", interviewPresent);
        breakdown.put("assessmentPresent", assessmentPresent);
        breakdown.put("complete", complete);
        breakdown.put("passed", passed);
        breakdown.put("passThreshold", threshold);
        ObjectNode weights = breakdown.putObject("weights");
        weights.put("cv", cvWeight);
        weights.put("aiInterview", interviewWeight);
        weights.put("assessment", assessmentWeight);

        GateScore saved = gates.findByApplication_Id(application.getId()).orElseGet(GateScore::new);
        saved.setApplication(application);
        saved.setScore(score);
        saved.setBreakdownJson(breakdown.toString());
        saved.setPassed(passed);
        return gates.save(saved);
    }

    @Transactional(readOnly = true)
    public ScreeningRoundsView rounds(Application application) {
        if (application == null || application.getId() == null || application.getJob() == null) return null;
        JobScreeningConfig config = screening.require(application.getJob().getId());
        MatchScore match = latestMatch(application);
        AiInterview interview = latestInterviewAny(application.getId());
        Submission assessment = latestAssessmentAny(application.getId());
        Boolean cvPassed = cvRoundPassed(application, match);
        Boolean interviewPassed = interviewRoundPassed(interview);
        BigDecimal assessmentThresholdRaw = assessment == null || assessment.getTest() == null ? null : assessment.getTest().getPassingScore();
        BigDecimal assessmentScorePercent = assessment == null ? null : ranking.assessmentPercent(assessment);
        BigDecimal assessmentThresholdPercent = assessment == null ? null : ranking.assessmentPassingPercent(assessment);
        Boolean assessmentPassed = assessmentRoundPassed(assessment, assessmentThresholdRaw);
        return new ScreeningRoundsView(
                new RoundItemView(
                        cvPassed == null ? "MISSING" : (cvPassed ? "PASSED" : "FAILED"),
                        match == null ? null : match.getScore(),
                        config.getCvPassThreshold(),
                        cvPassed,
                        null),
                new RoundItemView(
                        interview == null
                                ? (application.getAiInterviewInvitedAt() != null ? "INVITED" : "MISSING")
                                : interview.getStatus().name(),
                        interview == null ? null : interview.getOverallScore(),
                        interview == null ? null : interview.getPassingScoreSnapshot(),
                        interviewPassed,
                        config.getGateInterviewWeight()),
                new RoundItemView(
                        assessment == null ? "MISSING" : assessment.getStatus().name(),
                        assessmentScorePercent != null ? assessmentScorePercent : (assessment == null ? null : assessment.getScore()),
                        assessmentThresholdPercent != null ? assessmentThresholdPercent : assessmentThresholdRaw,
                        assessmentPassed,
                        config.getGateAssessmentWeight()),
                application.getAiInterviewInvitedAt());
    }

    private static Boolean interviewRoundPassed(AiInterview interview) {
        if (interview == null) return null;
        if (interview.getStatus() == AiInterviewStatus.PASSED) return Boolean.TRUE;
        if (interview.getStatus() == AiInterviewStatus.FAILED) return Boolean.FALSE;
        if (interview.getStatus() != AiInterviewStatus.SCORED || interview.getOverallScore() == null
                || interview.getPassingScoreSnapshot() == null) return null;
        return interview.getOverallScore().compareTo(interview.getPassingScoreSnapshot()) >= 0;
    }

    private static Boolean assessmentRoundPassed(Submission assessment, BigDecimal threshold) {
        if (assessment == null || !assessment.getStatus().isFinished() || assessment.getScore() == null) {
            return null;
        }
        if (threshold == null) return Boolean.TRUE;
        return assessment.getScore().compareTo(threshold) >= 0;
    }

    @Transactional(readOnly = true)
    public GateScoreView view(Application application) {
        if (application == null || application.getId() == null) return null;
        GateScore row = gates.findByApplication_Id(application.getId()).orElse(null);
        if (row == null) return null;
        JobScreeningConfig config = screening.require(application.getJob().getId());
        return toView(row, config);
    }

    public static GateScoreView toView(GateScore row, JobScreeningConfig config) {
        if (row == null) return null;
        return new GateScoreView(
                row.getScore(),
                row.isPassed(),
                complete(row.getBreakdownJson()),
                decimal(row.getBreakdownJson(), "cvScore"),
                decimal(row.getBreakdownJson(), "aiInterviewScore"),
                decimal(row.getBreakdownJson(), "assessmentScore"),
                config == null ? null : config.getGateCvWeight(),
                config == null ? null : config.getGateInterviewWeight(),
                config == null ? null : config.getGateAssessmentWeight(),
                config == null ? null : config.getGatePassThreshold());
    }

    /** A recorded CV-round decision (AUTO result or recruiter override) wins over the raw score. */
    public static Boolean cvRoundPassed(Application application, MatchScore match) {
        CvScreeningStatus decision = application == null ? null : application.getCvScreeningStatus();
        if (decision == CvScreeningStatus.PASSED) return Boolean.TRUE;
        if (decision == CvScreeningStatus.FAILED) return Boolean.FALSE;
        return match == null ? null : CvMatchingService.passed(match);
    }

    public MatchScore latestMatch(Application application) {
        List<Cv> cvs = ranking.cvs(application.getId());
        for (int i = cvs.size() - 1; i >= 0; i--) {
            Cv cv = cvs.get(i);
            MatchScore score = matches.findByJob_IdAndCv_Id(application.getJob().getId(), cv.getId()).orElse(null);
            if (score != null) return score;
        }
        return null;
    }

    private AiInterview latestInterviewAny(long applicationId) {
        List<AiInterview> interviews = ranking.aiInterviews(applicationId);
        return interviews.isEmpty() ? null : interviews.get(interviews.size() - 1);
    }

    private Submission latestAssessmentAny(long applicationId) {
        return submissionsOfAssignedPaper(applicationId).reduce((first, second) -> second).orElse(null);
    }

    private AiInterview latestInterview(long applicationId) {
        List<AiInterview> interviews = ranking.aiInterviews(applicationId);
        for (int i = interviews.size() - 1; i >= 0; i--) {
            AiInterview interview = interviews.get(i);
            if (interview.getId() == null || !SCORED_INTERVIEW.contains(interview.getStatus())) continue;
            if (interview.getOverallScore() != null) return interview;
        }
        return null;
    }

    private Submission latestAssessment(long applicationId) {
        Submission chosen = null;
        for (Submission submission : submissionsOfAssignedPaper(applicationId).toList()) {
            if (submission.getId() == null || submission.getScore() == null) continue;
            if (!submission.getStatus().isFinished() && submission.getStatus() != TestSubmissionStatus.EXPIRED) continue;
            if (chosen == null || submission.getId() > chosen.getId()) chosen = submission;
        }
        return chosen;
    }

    private java.util.stream.Stream<Submission> submissionsOfAssignedPaper(long applicationId) {
        JobTest paper = tests.findByAssignedApplication_Id(applicationId).orElse(null);
        if (paper == null || paper.getId() == null) return java.util.stream.Stream.empty();
        return ranking.submissions(applicationId).stream()
                .filter(submission -> submission.getTest() != null && paper.getId().equals(submission.getTest().getId()));
    }

    private static boolean presentOrUnused(BigDecimal weight, boolean present) {
        return weight == null || weight.signum() == 0 || present;
    }

    private static BigDecimal weighted(BigDecimal component, BigDecimal weight) {
        if (component == null || weight == null || weight.signum() <= 0) return BigDecimal.ZERO;
        return component.multiply(weight).divide(HUNDRED, 4, RoundingMode.HALF_UP);
    }

    private static BigDecimal nz(BigDecimal value) {
        return value == null ? BigDecimal.ZERO : value;
    }

    private static boolean complete(String json) {
        try {
            return json != null && new ObjectMapper().readTree(json).path("complete").asBoolean(false);
        } catch (Exception ex) {
            return false;
        }
    }

    private static BigDecimal decimal(String json, String field) {
        try {
            var node = new ObjectMapper().readTree(json == null ? "{}" : json).path(field);
            return node.isNumber() ? node.decimalValue() : null;
        } catch (Exception ex) {
            return null;
        }
    }
}
