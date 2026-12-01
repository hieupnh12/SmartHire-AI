package com.smarthire.tenant.assessment.dto.response;

import com.smarthire.domain.enums.TestSubmissionStatus;
import java.math.BigDecimal;
import java.time.Instant;
import java.util.List;

public record SubmissionResponse(Long id, Long testId, Long applicationId, String title,
        TestSubmissionStatus status, Instant startedAt, Instant expiresAt, Instant submittedAt,
        Instant serverTime, long remainingSeconds, BigDecimal score, int totalPoints, Boolean passed,
        List<CandidateQuestion> questions, List<SavedAnswer> answers, Instant objectiveCompletedAt, Instant objectiveExpiresAt,
        boolean proctorApproved, Instant proctorApprovedAt, boolean proctorCandidateReady, String proctorMeetUrl,
        int proctorViolationsCount, String proctorTerminatedReason,
        String screenRecordingUrl, Integer screenRecordingDurationSeconds, Instant screenRecordingUploadedAt) {
    public SubmissionResponse(Long id, Long testId, Long applicationId, String title,
            TestSubmissionStatus status, Instant startedAt, Instant expiresAt, Instant submittedAt,
            Instant serverTime, long remainingSeconds, BigDecimal score, int totalPoints, Boolean passed,
            List<CandidateQuestion> questions, List<SavedAnswer> answers, Instant objectiveCompletedAt, Instant objectiveExpiresAt,
            boolean proctorApproved, Instant proctorApprovedAt, boolean proctorCandidateReady, String proctorMeetUrl,
            int proctorViolationsCount, String proctorTerminatedReason) {
        this(id, testId, applicationId, title, status, startedAt, expiresAt, submittedAt, serverTime, remainingSeconds, score, totalPoints, passed,
                questions, answers, objectiveCompletedAt, objectiveExpiresAt, proctorApproved, proctorApprovedAt,
                proctorCandidateReady, proctorMeetUrl, proctorViolationsCount, proctorTerminatedReason, null, null, null);
    }
    public SubmissionResponse(Long id, Long testId, Long applicationId, String title,
            TestSubmissionStatus status, Instant startedAt, Instant expiresAt, Instant submittedAt,
            Instant serverTime, long remainingSeconds, BigDecimal score, int totalPoints, Boolean passed,
            List<CandidateQuestion> questions, List<SavedAnswer> answers, Instant objectiveCompletedAt, Instant objectiveExpiresAt) {
        this(id, testId, applicationId, title, status, startedAt, expiresAt, submittedAt, serverTime, remainingSeconds, score, totalPoints, passed,
                questions, answers, objectiveCompletedAt, objectiveExpiresAt, true, null, false, null, 0, null, null, null, null);
    }
    public record CandidateQuestion(Long id, String questionText, String questionType, int points,
            int questionOrder, List<CandidateOption> options, com.smarthire.tenant.assessment.dto.request.CodingRequest coding) {}
    public record CandidateOption(Long id, String optionText) {}
    public record SavedAnswer(Long questionId, Long selectedOptionId, List<Long> selectedOptionIds,
            @com.fasterxml.jackson.annotation.JsonInclude(com.fasterxml.jackson.annotation.JsonInclude.Include.NON_NULL)
            String answerText, String language,
            @com.fasterxml.jackson.annotation.JsonInclude(com.fasterxml.jackson.annotation.JsonInclude.Include.NON_NULL)
            BigDecimal score,
            @com.fasterxml.jackson.annotation.JsonInclude(com.fasterxml.jackson.annotation.JsonInclude.Include.NON_NULL)
            BigDecimal suggestedScore,
            @com.fasterxml.jackson.annotation.JsonInclude(com.fasterxml.jackson.annotation.JsonInclude.Include.NON_NULL)
            com.fasterxml.jackson.databind.JsonNode evaluation) {
        public SavedAnswer(Long questionId, Long selectedOptionId, List<Long> selectedOptionIds, String answerText, String language) {
            this(questionId, selectedOptionId, selectedOptionIds, answerText, language, null, null, null);
        }
    }
}
