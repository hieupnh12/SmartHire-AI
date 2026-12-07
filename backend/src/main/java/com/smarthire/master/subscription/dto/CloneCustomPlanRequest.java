package com.smarthire.master.subscription.dto;

import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;
import lombok.*;
import lombok.experimental.FieldDefaults;

import java.math.BigDecimal;

@Data
@Builder
@NoArgsConstructor
@AllArgsConstructor
@FieldDefaults(level = AccessLevel.PRIVATE)
public class CloneCustomPlanRequest {

    @NotNull(message = "Target tenant ID is required")
    Long targetTenantId;

    @Size(max = 64, message = "Custom code must not exceed 64 characters")
    @Pattern(regexp = "^[A-Za-z0-9_-]+$", message = "Custom code must contain only letters, digits, underscores, or hyphens")
    String customCode;

    @Size(max = 128, message = "Name must not exceed 128 characters")
    String name;
    String description;

    @Min(0)
    BigDecimal priceYearly;

    @Min(-1)
    Integer maxJobs;

    @Min(-1)
    Integer maxCvParses;

    @Min(-1)
    Integer maxAiInterviewHours;

    @Min(-1)
    Integer maxStorageGb;

    @Min(-1)
    Integer maxProctoringHours;

    @Min(-1)
    Integer videoRetentionDays;

    String featuresJson;

    @Builder.Default
    Boolean activateImmediately = true;
}
