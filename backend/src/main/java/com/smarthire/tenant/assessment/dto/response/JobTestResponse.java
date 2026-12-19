package com.smarthire.tenant.assessment.dto.response;

import com.smarthire.domain.enums.TestOrigin;
import com.smarthire.domain.enums.TestStatus;
import java.math.BigDecimal;
import java.time.Instant;

public record JobTestResponse(
        Long id,
        Long jobId,
        String title,
        String description,
        int durationMinutes,
        BigDecimal passingScore,
        TestStatus status,
        Instant createdAt,
        Instant updatedAt,
        Long createdById,
        String createdByName,
        Integer objectiveDurationMinutes,
        int codingTestWeightPercent,
        Long assignedApplicationId,
        TestOrigin origin,
        boolean autoGradingEnabled,
        boolean strictProctorEnabled,
        String proctorMeetUrl,
        String displayTimeNote) {
    public JobTestResponse(
            Long id,
            Long jobId,
            String title,
            String description,
            int durationMinutes,
            BigDecimal passingScore,
            TestStatus status,
            Instant createdAt,
            Instant updatedAt,
            Long createdById,
            String createdByName,
            Integer objectiveDurationMinutes,
            int codingTestWeightPercent,
            Long assignedApplicationId,
            TestOrigin origin,
            boolean autoGradingEnabled,
            boolean strictProctorEnabled,
            String proctorMeetUrl) {
        this(id, jobId, title, description, durationMinutes, passingScore, status, createdAt, updatedAt,
                createdById, createdByName, objectiveDurationMinutes, codingTestWeightPercent,
                assignedApplicationId, origin, autoGradingEnabled, strictProctorEnabled, proctorMeetUrl, null);
    }
}
