package com.smarthire.tenant.analytics.admin.controller;

import static com.smarthire.tenant.analytics.admin.dto.AdminExportModels.*;

import com.smarthire.tenant.analytics.admin.service.AdminAnalyticsExportService;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.Valid;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/v1/analytics/admin")
@Tag(name = "Admin Analytics")
public class AdminAnalyticsController {
    private final AdminAnalyticsExportService exportService;

    public AdminAnalyticsController(AdminAnalyticsExportService exportService) {
        this.exportService = exportService;
    }

    @PostMapping("/export")
    @Operation(summary = "Export tenant-wide admin analytics report as PDF, XLSX, or CSV")
    public ResponseEntity<byte[]> export(@Valid @RequestBody AdminExportRequest request) {
        AdminExportedReport report = exportService.export(request);
        return ResponseEntity.ok()
                .header(HttpHeaders.CONTENT_DISPOSITION, "attachment; filename=\"" + report.filename() + "\"")
                .header("X-Content-Type-Options", "nosniff")
                .contentType(MediaType.parseMediaType(report.contentType()))
                .body(report.content());
    }
}

