package com.smarthire.tenant.aiInterview.dto.response;

import com.smarthire.domain.enums.AiInterviewStatus;
import java.math.BigDecimal;
import java.time.Instant;
import java.util.List;

public record AiInterviewResponse(
        Long id,
        Long applicationId,
        Long jobId,
        Long candidateId,
        Long workflowStageId,
        Instant startedAt,
        Instant completedAt,
        BigDecimal overallScore,
        AiInterviewStatus status,
        Instant createdAt,
        List<AiQuestionResponse> questions,
        String jobTitle,
        BigDecimal passingScore,
        String errorMessage,
        int questionCount,
        Instant expiresAt,
        int attemptNumber,
        boolean canRetry,
        String reportJson,
        Integer durationMinutes,
        Integer maxAttempts,
        Instant availableFrom,
        Instant availableUntil,
        List<RoadmapStep> roadmap,
        boolean processBased, boolean voiceEnabled, boolean recordingEnabled, boolean conversational,
        int maxQuestionCount,
        boolean questionsApproved,
        Instant questionsApprovedAt,
        String proctorMeetUrl,
        boolean proctorApproved,
        Instant proctorApprovedAt,
        boolean proctorCandidateReady,
        Instant proctorCandidateReadyAt,
        boolean proctorTerminated,
        String proctorTerminationReason,
        String screenRecordingUrl,
        Integer screenRecordingDurationSeconds,
        Instant screenRecordingUploadedAt) {
    public AiInterviewResponse(
            Long id, Long applicationId, Long jobId, Long candidateId, Long workflowStageId,
            Instant startedAt, Instant completedAt, BigDecimal overallScore, AiInterviewStatus status,
            Instant createdAt, List<AiQuestionResponse> questions, String jobTitle, BigDecimal passingScore,
            String errorMessage, int questionCount, Instant expiresAt, int attemptNumber, boolean canRetry,
            String reportJson, Integer durationMinutes, Integer maxAttempts, Instant availableFrom,
            Instant availableUntil, List<RoadmapStep> roadmap, boolean processBased, boolean voiceEnabled,
            boolean recordingEnabled, boolean conversational, int maxQuestionCount, boolean questionsApproved,
            Instant questionsApprovedAt, String proctorMeetUrl, boolean proctorApproved, Instant proctorApprovedAt,
            boolean proctorTerminated, String proctorTerminationReason) {
        this(id, applicationId, jobId, candidateId, workflowStageId, startedAt, completedAt, overallScore, status,
                createdAt, questions, jobTitle, passingScore, errorMessage, questionCount, expiresAt, attemptNumber,
                canRetry, reportJson, durationMinutes, maxAttempts, availableFrom, availableUntil, roadmap,
                processBased, voiceEnabled, recordingEnabled, conversational, maxQuestionCount, questionsApproved,
                questionsApprovedAt, proctorMeetUrl, proctorApproved, proctorApprovedAt, false, null, proctorTerminated,
                proctorTerminationReason, null, null, null);
    }
}
