package com.smarthire.tenant.assessment.dto.request;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Positive;
import java.math.BigDecimal;
import java.util.List;

public record CreateManualTestRequest(
        @NotNull Long jobId,
        @NotBlank String title,
        String description,
        @Positive int durationMinutes,
        BigDecimal passingScore,
        List<Long> questionIds) {}

