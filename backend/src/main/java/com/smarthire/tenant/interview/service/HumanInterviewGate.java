package com.smarthire.tenant.interview.service;

import com.smarthire.domain.enums.AiInterviewStatus;
import com.smarthire.domain.enums.CvScreeningStatus;
import com.smarthire.domain.tenant.entity.Application;
import com.smarthire.domain.tenant.entity.JobTest;
import com.smarthire.domain.tenant.entity.Submission;
import com.smarthire.domain.tenant.repository.AiInterviewRepository;
import com.smarthire.domain.tenant.repository.JobTestRepository;
import com.smarthire.domain.tenant.repository.SubmissionRepository;
import com.smarthire.tenant.assessment.service.AssessmentDemoSeedService;
import java.util.List;
import org.springframework.data.domain.PageRequest;

/** Shared rules: CV -> Technical Assessment -> AI Interview -> Human Interview. */
public final class HumanInterviewGate {
    private HumanInterviewGate() {}

    public static boolean cvPassed(Application application) {
        return application != null && application.getCvScreeningStatus() == CvScreeningStatus.PASSED;
    }

    public static boolean aiInterviewPassed(AiInterviewRepository aiInterviews, long applicationId) {
        return aiInterviews != null && aiInterviews.existsByApplication_IdAndStatus(applicationId, AiInterviewStatus.PASSED);
    }

    public static boolean assessmentPassed(List<Submission> submissions) {
        if (submissions == null) return false;
        for (Submission submission : submissions) {
            if (!submission.getStatus().isFinished() || submission.getScore() == null) continue;
            if (AssessmentDemoSeedService.isDemoPaper(submission.getTest())) continue;
            var threshold = submission.getTest() == null ? null : submission.getTest().getPassingScore();
            if (threshold == null || submission.getScore().compareTo(threshold) >= 0) return true;
        }
        return false;
    }

    public static boolean officialAssessmentPassed(
            JobTestRepository jobTests, SubmissionRepository submissions, long applicationId) {
        if (jobTests == null || submissions == null) return false;
        JobTest paper = jobTests.findByAssignedApplication_Id(applicationId).orElse(null);
        if (paper == null || paper.getId() == null || AssessmentDemoSeedService.isDemoPaper(paper)) return false;
        var ids = submissions.findLatestIds(paper.getId(), applicationId, PageRequest.of(0, 1));
        if (ids.isEmpty()) return false;
        Submission latest = submissions.findById(ids.getFirst()).orElse(null);
        if (latest == null || latest.getScore() == null || !latest.getStatus().isFinished()) return false;
        var threshold = paper.getPassingScore();
        return threshold == null || latest.getScore().compareTo(threshold) >= 0;
    }

    public static boolean allRoundsPassed(Application application, AiInterviewRepository aiInterviews, List<Submission> submissions) {
        return cvPassed(application)
                && application.getId() != null
                && aiInterviewPassed(aiInterviews, application.getId())
                && assessmentPassed(submissions);
    }
}
