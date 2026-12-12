package com.smarthire.tenant.analytics.recruiter.dto;

import jakarta.validation.constraints.NotNull;
import java.time.Instant;
import java.util.List;
import java.util.Map;

public final class RecruiterExportModels {
    private RecruiterExportModels() {}

    public enum ExportFormat {
        PDF,
        XLSX,
        CSV
    }

    public enum ExportSection {
        OVERVIEW,
        PIPELINE,
        QUALITY,
        PERFORMANCE,
        INSIGHTS,
        CANDIDATES
    }

    public record RecruiterExportRequest(
            Long jobId,
            Instant from,
            Instant to,
            @NotNull(message = "Export format is required") ExportFormat format,
            List<ExportSection> sections,
            Boolean anonymizePii,
            String stageCode,
            String stageMode,
            String locale,
            Map<String, String> labels) {

        public RecruiterExportRequest(
                Long jobId,
                Instant from,
                Instant to,
                ExportFormat format,
                List<ExportSection> sections,
                Boolean anonymizePii,
                String stageCode,
                String stageMode,
                String locale) {
            this(jobId, from, to, format, sections, anonymizePii, stageCode, stageMode, locale, null);
        }
    }

    public record ExportedReport(byte[] content, String contentType, String filename) {}
}

