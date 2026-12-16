package com.smarthire.tenant.assessment.dto.response;

import com.smarthire.domain.enums.TestSubmissionStatus;
import com.smarthire.tenant.assessment.service.AssessmentGradingService;
import java.math.BigDecimal;
import java.time.Instant;
import java.util.List;

public record SubmissionGradingDetailResponse(long id, String testTitle, String candidateName, String candidateEmail,
        TestSubmissionStatus status, BigDecimal score, int totalPoints, BigDecimal passingScore,
        boolean emailAvailable, ObjectiveSummary objective, List<AssessmentGradingService.Review> reviews,
        Integrity integrity,
        String screenRecordingUrl, Integer screenRecordingDurationSeconds, Instant screenRecordingUploadedAt,
        boolean autoGradingEnabled, String resultEmailStatus) {
    public SubmissionGradingDetailResponse(long id, String testTitle, String candidateName, String candidateEmail,
            TestSubmissionStatus status, BigDecimal score, int totalPoints, BigDecimal passingScore,
            boolean emailAvailable, ObjectiveSummary objective, List<AssessmentGradingService.Review> reviews,
            Integrity integrity) {
        this(id, testTitle, candidateName, candidateEmail, status, score, totalPoints, passingScore,
                emailAvailable, objective, reviews, integrity, null, null, null, false, null);
    }
    public SubmissionGradingDetailResponse(long id, String testTitle, String candidateName, String candidateEmail,
            TestSubmissionStatus status, BigDecimal score, int totalPoints, BigDecimal passingScore,
            boolean emailAvailable, ObjectiveSummary objective, List<AssessmentGradingService.Review> reviews,
            Integrity integrity,
            String screenRecordingUrl, Integer screenRecordingDurationSeconds, Instant screenRecordingUploadedAt) {
        this(id, testTitle, candidateName, candidateEmail, status, score, totalPoints, passingScore,
                emailAvailable, objective, reviews, integrity, screenRecordingUrl, screenRecordingDurationSeconds,
                screenRecordingUploadedAt, false, null);
    }
    public record ObjectiveSummary(int correctCount, int questionCount, BigDecimal score, int totalPoints) {}
    public record Integrity(int proctorEventCount, List<ProctorRow> proctorEvents, List<CustomRunRow> customRuns,
            java.math.BigDecimal riskScore, String riskLevel, java.util.Map<String, Integer> eventCounts) {}
    public record ProctorRow(String eventType, Instant createdAt, String detail) {}
    public record CustomRunRow(long questionId, String prompt, int count) {}
}
