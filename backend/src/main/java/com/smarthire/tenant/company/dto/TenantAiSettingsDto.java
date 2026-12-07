package com.smarthire.tenant.company.dto;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Pattern;

public final class TenantAiSettingsDto {

    private TenantAiSettingsDto() {}

    public record AiSettingsResponse(String aiLanguage) {}

    public record UpdateAiSettingsRequest(
            @NotBlank(message = "AI language is required")
            @Pattern(regexp = "^(vi|en|ja)$", message = "AI language must be one of: vi, en, ja")
            String aiLanguage) {}
}
