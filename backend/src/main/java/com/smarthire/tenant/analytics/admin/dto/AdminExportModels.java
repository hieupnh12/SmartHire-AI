package com.smarthire.tenant.analytics.admin.dto;

import jakarta.validation.constraints.NotNull;
import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.List;
import java.util.Map;

public final class AdminExportModels {
    private AdminExportModels() {}

    public enum AdminExportFormat {
        PDF,
        XLSX,
        CSV
    }

    public enum AdminExportSection {
        OVERVIEW,
        TRENDS,
        PIPELINE_BY_JOB,
        TALENT_QUALITY,
        TEAM_WORKLOAD
    }

    public record AdminExportRequest(
            LocalDate from,
            LocalDate to,
            String granularity,
            @NotNull(message = "Export format is required") AdminExportFormat format,
            List<AdminExportSection> sections,
            Boolean anonymizePii,
            String locale,
            Map<String, String> labels) {

        public AdminExportRequest(
                LocalDate from,
                LocalDate to,
                String granularity,
                AdminExportFormat format,
                List<AdminExportSection> sections,
                Boolean anonymizePii,
                String locale) {
            this(from, to, granularity, format, sections, anonymizePii, locale, null);
        }
    }

    public record JobPipelineStat(
            long jobId,
            String title,
            String department,
            String status,
            Integer headcount,
            long totalApplicants,
            long screenedCount,
            long interviewingCount,
            long hiredCount,
            BigDecimal avgScore,
            long daysOpen) {}

    public record TeamWorkloadStat(
            long userId,
            String fullName,
            String email,
            String role,
            long assignedJobsCount,
            long totalApplicants,
            long interviewingCount,
            long hiredCount) {}

    public record AdminExportedReport(byte[] content, String contentType, String filename) {}
}

