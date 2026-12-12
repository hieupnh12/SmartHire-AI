package com.smarthire.tenant.aiInterview.service;

import com.smarthire.common.exception.BusinessException;
import com.smarthire.domain.enums.ApplicationStatus;
import com.smarthire.domain.enums.CvScreeningStatus;
import com.smarthire.domain.tenant.entity.Application;
import java.time.Instant;
import java.util.EnumSet;
import java.util.Set;
import org.springframework.http.HttpStatus;

public final class AiInterviewEligibility {
    /** Only applications in INTERVIEW (after CV screening passed) may take AI Interview. */
    private static final Set<ApplicationStatus> OPEN_ROUND = EnumSet.of(ApplicationStatus.INTERVIEW);

    private AiInterviewEligibility() {}

    public static boolean openRound(ApplicationStatus status) {
        return status != null && OPEN_ROUND.contains(status);
    }

    public static void require(Application application) {
        require(application, true);
    }

    public static void require(Application application, boolean requireCvPassed) {
        if (requireCvPassed && application.getCvScreeningStatus() != CvScreeningStatus.PASSED) {
            throw new BusinessException("CV screening must be passed first", HttpStatus.CONFLICT, "CV_SCREENING_NOT_PASSED");
        }
        var job = application.getJob();
        if (!InterviewPolicies.enabled(job) || job.getDeletedAt() != null
                || job.getAiInterviewAvailableUntil() != null && !Instant.now().isBefore(job.getAiInterviewAvailableUntil())) {
            throw new BusinessException("AI interview is not available for this job", HttpStatus.CONFLICT, "AI_INTERVIEW_UNAVAILABLE");
        }
        if (!openRound(application.getStatus()) || application.getArchivedAt() != null
                || application.getWithdrawnAt() != null) {
            throw new BusinessException("Application is not in the interview round", HttpStatus.CONFLICT, "AI_INTERVIEW_NOT_ELIGIBLE");
        }
    }

    /** In-flight sessions keep the snapshot taken when questions were created. */
    public static void requireExisting(com.smarthire.domain.tenant.entity.AiInterview interview) {
        requireExisting(interview, true);
    }

    public static void requireExisting(com.smarthire.domain.tenant.entity.AiInterview interview, boolean requireCvPassed) {
        var application = interview.getApplication();
        if ((requireCvPassed && application.getCvScreeningStatus() != CvScreeningStatus.PASSED)
                || application.getArchivedAt() != null
                || application.getWithdrawnAt() != null) {
            throw new BusinessException("Application is not in the interview round", HttpStatus.CONFLICT, "AI_INTERVIEW_NOT_ELIGIBLE");
        }
    }
}
