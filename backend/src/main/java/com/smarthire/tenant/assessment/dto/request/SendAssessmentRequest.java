package com.smarthire.tenant.assessment.dto.request;

import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Positive;
import jakarta.validation.constraints.Size;

public record SendAssessmentRequest(
        @NotNull @Positive Long applicationId,
        @Size(max = 255) String displayTimeNote) {
    public SendAssessmentRequest(Long applicationId) {
        this(applicationId, null);
    }
}
