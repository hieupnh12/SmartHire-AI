package com.smarthire.tenant.applicant.dto;

import com.smarthire.tenant.job.dto.JobModels.WorkflowStepView;
import jakarta.validation.constraints.Email;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;
import java.math.BigDecimal;
import java.time.Instant;
import java.util.List;
import java.util.Map;

public final class ApplicantModels {
    private ApplicantModels() {}

    public record ApplyRequest(String source, String referralCode) {}

    public record ManualCreateRequest(
            @NotBlank @Email String email,
            @NotBlank String fullName,
            String source,
            String referralCode,
            String notes,
            String tags) {}

    public record PatchRequest(
            String notes,
            String tags,
            String assigneeEmail,
            String source,
            String referralCode) {}

    public record StatusRequest(String status, String note) {}

    public record CvScreeningDecisionRequest(@NotNull Boolean passed, String note) {}

    public record PageResult<T>(List<T> items, int page, int size, long total) {}

    public record CvRef(
            long id,
            String originalFilename,
            String status,
            Instant createdAt,
            Instant retainUntil,
            boolean expired) {}

    public record HistoryView(String fromStatus, String toStatus, String note, Instant createdAt, Long changedBy) {}

    public record ApplicationSummary(
            long id,
            long jobId,
            String jobTitle,
            long candidateId,
            String candidateName,
            String candidateEmail,
            Long stageId,
            String status,
            String source,
            String referralCode,
            String tags,
            String assigneeName,
            boolean archived,
            boolean duplicate,
            Instant createdAt,
            String jobLocation,
            String jobDepartment,
            String jobWorkMode,
            String jobEmploymentType,
            boolean withdrawable,
            List<WorkflowStepView> workflowSteps) {
        public ApplicationSummary(
                long id, long jobId, String jobTitle, long candidateId, String candidateName, String candidateEmail,
                Long stageId, String status, String source, String referralCode, String tags, String assigneeName,
                boolean archived, boolean duplicate, Instant createdAt, String jobLocation, String jobDepartment,
                String jobWorkMode, String jobEmploymentType, boolean withdrawable) {
            this(id, jobId, jobTitle, candidateId, candidateName, candidateEmail, stageId, status, source, referralCode,
                    tags, assigneeName, archived, duplicate, createdAt, jobLocation, jobDepartment, jobWorkMode,
                    jobEmploymentType, withdrawable, List.of());
        }
    }

    public record WithdrawRequest(@Size(max = 255) String reason) {}

    public record ApplicationDetail(
            long id,
            long jobId,
            String jobTitle,
            long candidateId,
            String candidateName,
            String candidateEmail,
            Long stageId,
            String status,
            String source,
            String referralCode,
            String tags,
            String notes,
            String rejectReason,
            Long assigneeId,
            String assigneeName,
            boolean archived,
            Instant archivedAt,
            Instant withdrawnAt,
            Instant createdAt,
            long candidateApplicationCount,
            List<CvRef> cvs,
            List<HistoryView> history,
            String jobLocation,
            String jobDepartment,
            String jobWorkMode,
            String jobEmploymentType,
            GateScoreView gateScore,
            ScreeningRoundsView rounds,
            String cvScreeningStatus,
            String screeningMode,
            String withdrawReason,
            boolean withdrawable,
            List<WorkflowStepView> workflowSteps,
            boolean canOffer) {
        public ApplicationDetail(
                long id, long jobId, String jobTitle, long candidateId, String candidateName, String candidateEmail,
                Long stageId, String status, String source, String referralCode, String tags, String notes,
                String rejectReason, Long assigneeId, String assigneeName, boolean archived, Instant archivedAt,
                Instant withdrawnAt, Instant createdAt, long candidateApplicationCount, List<CvRef> cvs,
                List<HistoryView> history, String jobLocation, String jobDepartment, String jobWorkMode,
                String jobEmploymentType, GateScoreView gateScore, ScreeningRoundsView rounds,
                String cvScreeningStatus, String screeningMode, String withdrawReason, boolean withdrawable) {
            this(id, jobId, jobTitle, candidateId, candidateName, candidateEmail, stageId, status, source, referralCode,
                    tags, notes, rejectReason, assigneeId, assigneeName, archived, archivedAt, withdrawnAt, createdAt,
                    candidateApplicationCount, cvs, history, jobLocation, jobDepartment, jobWorkMode, jobEmploymentType,
                    gateScore, rounds, cvScreeningStatus, screeningMode, withdrawReason, withdrawable, List.of(), false);
        }
    }

    public record ScreeningRoundsView(
            RoundItemView cv,
            RoundItemView aiInterview,
            RoundItemView assessment,
            Instant aiInterviewInvitedAt) {}

    public record RoundItemView(
            String status,
            BigDecimal score,
            BigDecimal threshold,
            Boolean passed,
            BigDecimal weight) {}

    public record GateScoreView(
            BigDecimal score,
            boolean passed,
            boolean complete,
            BigDecimal cvScore,
            BigDecimal aiInterviewScore,
            BigDecimal assessmentScore,
            BigDecimal cvWeight,
            BigDecimal aiInterviewWeight,
            BigDecimal assessmentWeight,
            BigDecimal passThreshold) {}

    public record CandidateEvaluationView(
            CvEvaluationView cv,
            List<AiInterviewEvaluationView> aiInterviews,
            List<AssessmentEvaluationView> assessments) {}

    public record CvEvaluationView(
            BigDecimal score,
            BigDecimal threshold,
            boolean passed,
            String explanation,
            String candidateAdvice,
            List<String> matchedSkills,
            List<String> partialSkills,
            List<String> missingSkills,
            List<String> requiredMissingSkills,
            BigDecimal requiredYears,
            BigDecimal candidateYears,
            String requiredEducation,
            String candidateEducation) {}

    public record AiInterviewEvaluationView(
            long id,
            int attemptNumber,
            String status,
            BigDecimal score,
            BigDecimal passingScore,
            Boolean passed,
            Instant completedAt,
            String summary,
            String strengths,
            String weaknesses,
            Map<String, BigDecimal> criteria) {}

    public record AssessmentEvaluationView(
            long id,
            String testTitle,
            String status,
            BigDecimal score,
            BigDecimal passingScore,
            Boolean passed,
            Instant submittedAt) {}
}
