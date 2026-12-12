package com.smarthire.tenant.analytics;

import static com.smarthire.tenant.analytics.recruiter.dto.RecruiterAnalyticsModels.*;
import static com.smarthire.tenant.analytics.recruiter.dto.RecruiterExportModels.*;
import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyList;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import com.smarthire.common.exception.BusinessException;
import com.smarthire.common.export.GotenbergPdfClient;
import com.smarthire.tenant.analytics.recruiter.service.RecruiterAnalyticsExportService;
import com.smarthire.tenant.analytics.recruiter.service.RecruiterAnalyticsService;
import java.io.ByteArrayInputStream;
import java.math.BigDecimal;
import java.nio.charset.StandardCharsets;
import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.List;
import java.util.Map;
import org.apache.poi.xssf.usermodel.XSSFWorkbook;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.http.HttpStatus;
import org.thymeleaf.TemplateEngine;
import org.thymeleaf.spring6.SpringTemplateEngine;
import org.thymeleaf.templatemode.TemplateMode;
import org.thymeleaf.templateresolver.ClassLoaderTemplateResolver;

class RecruiterAnalyticsExportServiceTest {

    private RecruiterAnalyticsService analytics;
    private GotenbergPdfClient gotenberg;
    private RecruiterAnalyticsExportService exportService;

    @BeforeEach
    void setUp() {
        analytics = mock(RecruiterAnalyticsService.class);
        gotenberg = mock(GotenbergPdfClient.class);

        ClassLoaderTemplateResolver resolver = new ClassLoaderTemplateResolver();
        resolver.setPrefix("templates/");
        resolver.setSuffix(".html");
        resolver.setTemplateMode(TemplateMode.HTML);
        resolver.setCharacterEncoding("UTF-8");
        SpringTemplateEngine engine = new SpringTemplateEngine();
        engine.setTemplateResolver(resolver);

        @SuppressWarnings("unchecked")
        ObjectProvider<TemplateEngine> provider = mock(ObjectProvider.class);
        when(provider.getIfAvailable()).thenReturn(engine);

        exportService = new RecruiterAnalyticsExportService(analytics, gotenberg, provider, null);

        when(analytics.jobOverview(any())).thenReturn(new JobOverviewResponse(
                30L, "Backend Engineer", "PUBLISHED", "Engineering", "AUTO",
                3, 1L, 1L, 12L, 18L, new BigDecimal("8.3"),
                new BigDecimal("81.0"), 2L, 3L, 1L, 2L, null, null));
        when(analytics.pipeline(any())).thenReturn(new PipelineResponse(
                12L, 1L,
                List.of(new PipelineStage("NEW", "Ứng tuyển", 5, 12, null, new BigDecimal("4.5"))),
                List.of(new SlaAlert("IN_REVIEW", "Sàng lọc", 2, 1800, 1440)),
                List.of(new StageDropOff("IN_REVIEW", "Sàng lọc", 2, 0, 1, 3))));
        when(analytics.performance(any())).thenReturn(new PerformanceResponse(
                List.of(new PerformanceMetric("AVG_TIME_TO_HIRE", new BigDecimal("14.0"), "days", new BigDecimal("21.0"), "LTE", true)),
                1, 1, "Good pacing"));
        when(analytics.quality(any())).thenReturn(new QualityResponse(
                new BigDecimal("82.0"),
                List.of(new SourceQuality("CAREER_SITE", "Career Site", 10, new BigDecimal("80.0"), new BigDecimal("10.0"))),
                List.of(new TrendPoint("2026-06", new BigDecimal("80.0"), 10, 1)),
                new Insight("Quality", "Strong pipeline"),
                List.of(new ScoreDistribution("OVERALL", 10, new BigDecimal("80.0"), new BigDecimal("60"), new BigDecimal("95"), new BigDecimal("70.0"), List.of()))));
        when(analytics.jobInsights(any())).thenReturn(new JobInsightsResponse(
                30L, 10L,
                List.of(new SkillGapItem("Java", "Backend", true, BigDecimal.ONE, "INTERMEDIATE", 8, 10, new BigDecimal("80.0"), new BigDecimal("20.0"))),
                new LossAnalysis(2, 0, 1, List.of(new ReasonStat("Lack of Spring Boot", 2, new BigDecimal("100.0"))), List.of()),
                new ProctorSummary(5, 5, 4, 1, 0, new BigDecimal("12.0"), List.of()),
                new HumanInterviewSummary(2, new BigDecimal("4.2"), new BigDecimal("4.0"), new BigDecimal("4.5"), new BigDecimal("4.2"), Map.of("HIRE", 2L)),
                new AiInterviewSummary(4, 3, 2, new BigDecimal("78.5"), new BigDecimal("70.0"))));
        when(analytics.pipelineCandidates(any(), anyString(), anyString())).thenReturn(new PipelineCandidatesResponse(
                "NEW", "Ứng tuyển", "STAGE", 1, 1,
                List.of(new PipelineCandidateItem(
                        101L, 30L, "Backend Engineer", "Nguyen Van A", "nva@example.com",
                        "IN_REVIEW", true, 1200, 1440L, false, new BigDecimal("84.5"), Instant.now(), Instant.now()))));
    }

    @Test
    void exportsAnonymizedCsvByDefaultAndAllowsExplicitUnmaskedInternalCsv() {
        RecruiterExportRequest maskedReq = new RecruiterExportRequest(
                30L, null, null, ExportFormat.CSV, List.of(ExportSection.CANDIDATES), null, null, null, "en", null);
        ExportedReport masked = exportService.export(maskedReq);
        String maskedCsv = new String(masked.content(), 3, masked.content().length - 3, StandardCharsets.UTF_8);

        assertThat(masked.filename()).endsWith(".csv");
        assertThat(maskedCsv)
                .contains("Candidate #101")
                .contains("Anonymized")
                .doesNotContain("Nguyen Van A")
                .doesNotContain("nva@example.com");

        RecruiterExportRequest internalReq = new RecruiterExportRequest(
                30L, null, null, ExportFormat.CSV, List.of(ExportSection.CANDIDATES), false, null, null, "en", null);
        ExportedReport internal = exportService.export(internalReq);
        String internalCsv = new String(internal.content(), 3, internal.content().length - 3, StandardCharsets.UTF_8);

        assertThat(internalCsv)
                .contains("Nguyen Van A")
                .contains("nva@example.com");
    }

    @Test
    void exportsMultiSheetXlsxWorkbook() throws Exception {
        ExportedReport report = exportService.export(new RecruiterExportRequest(
                30L, null, null, ExportFormat.XLSX, null, true, null, null, "en"));

        assertThat(report.filename()).endsWith(".xlsx");
        try (XSSFWorkbook wb = new XSSFWorkbook(new ByteArrayInputStream(report.content()))) {
            assertThat(wb.getNumberOfSheets()).isEqualTo(5);
            assertThat(wb.getSheet("Summary")).isNotNull();
            assertThat(wb.getSheet("Pipeline")).isNotNull();
            assertThat(wb.getSheet("Quality_Sources")).isNotNull();
            assertThat(wb.getSheet("Job_Insights")).isNotNull();
            assertThat(wb.getSheet("Candidates")).isNotNull();
        }
    }

    @Test
    void rendersThymeleafHtmlAndCallsGotenbergForPdfAndMasksEmailEvenWhenUnanonymized() {
        when(gotenberg.renderHtmlToPdf(anyString(), any(), anyList(), anyString()))
                .thenReturn("%PDF-1.4 mock".getBytes(StandardCharsets.UTF_8));

        ExportedReport report = exportService.export(new RecruiterExportRequest(
                30L, null, null, ExportFormat.PDF, null, false, null, null, "en"));

        assertThat(report.filename()).endsWith(".pdf");
        assertThat(new String(report.content(), StandardCharsets.UTF_8)).startsWith("%PDF-");

        ArgumentCaptor<String> htmlCaptor = ArgumentCaptor.forClass(String.class);
        verify(gotenberg).renderHtmlToPdf(htmlCaptor.capture(), any(), anyList(), anyString());
        assertThat(htmlCaptor.getValue())
                .contains("SmartHire-AI · Confidential")
                .contains("Headcount")
                .contains("Backend Engineer")
                .contains("Nguyen Van A")
                .contains("n***@example.com")
                .doesNotContain("nva@example.com");
    }

    @Test
    void appliesFrontendProvidedI18nLabelsToPdfAndXlsx() throws Exception {
        when(gotenberg.renderHtmlToPdf(anyString(), any(), anyList(), anyString()))
                .thenReturn("%PDF-1.4 vi".getBytes(StandardCharsets.UTF_8));

        Map<String, String> viLabels = Map.ofEntries(
                Map.entry("reportTitle", "Báo Cáo Phân Tích Tuyển Dụng"),
                Map.entry("footerConfidential", "SmartHire-AI · Tài liệu bảo mật"),
                Map.entry("kpiHeadcount", "Chỉ tiêu tuyển"),
                Map.entry("status.PUBLISHED", "Đang tuyển"),
                Map.entry("candidateAnonPrefix", "Ứng viên #"),
                Map.entry("anonymizedWord", "Đã ẩn danh"),
                Map.entry("sheet.candidates", "Ung_Vien"),
                Map.entry("colCandidate", "Ứng viên"),
                Map.entry("colSla", "Trạng thái SLA"));

        exportService.export(new RecruiterExportRequest(
                30L, null, null, ExportFormat.PDF, null, true, null, null, "vi", viLabels));

        ArgumentCaptor<String> htmlCaptor = ArgumentCaptor.forClass(String.class);
        verify(gotenberg).renderHtmlToPdf(htmlCaptor.capture(), any(), anyList(), anyString());
        assertThat(htmlCaptor.getValue())
                .contains("SmartHire-AI · Tài liệu bảo mật")
                .contains("Báo Cáo Phân Tích Tuyển Dụng")
                .contains("Chỉ tiêu tuyển")
                .contains("Đang tuyển")
                .contains("Ứng viên #101");

        ExportedReport viXlsx = exportService.export(new RecruiterExportRequest(
                30L, null, null, ExportFormat.XLSX, null, true, null, null, "vi", viLabels));
        try (XSSFWorkbook wb = new XSSFWorkbook(new ByteArrayInputStream(viXlsx.content()))) {
            var candidatesSheet = wb.getSheet("Ung_Vien");
            assertThat(candidatesSheet).isNotNull();
            assertThat(candidatesSheet.getRow(3).getCell(1).getStringCellValue()).isEqualTo("Ứng viên");
            assertThat(candidatesSheet.getRow(3).getCell(7).getStringCellValue()).isEqualTo("Trạng thái SLA");
        }
    }

    @Test
    void rejectsInvalidRangeOver365Days() {
        Instant to = Instant.now();
        Instant from = to.minus(400, ChronoUnit.DAYS);

        assertThatThrownBy(() -> exportService.export(new RecruiterExportRequest(
                30L, from, to, ExportFormat.XLSX, null, true, null, null, "vi")))
                .isInstanceOf(BusinessException.class)
                .hasMessageContaining("between 1 and 365 days");
    }

    @Test
    void fallsBackToOpenPdfWhenGotenbergIsUnavailable() {
        when(gotenberg.renderHtmlToPdf(anyString(), any(), anyList(), anyString()))
                .thenThrow(new BusinessException("PDF service is unavailable", HttpStatus.SERVICE_UNAVAILABLE, "ANALYTICS_PDF_UNAVAILABLE"));

        ExportedReport report = exportService.export(new RecruiterExportRequest(
                30L, null, null, ExportFormat.PDF, null, true, null, null, "vi",
                Map.of("reportTitle", "Báo Cáo Phân Tích Tuyển Dụng")));

        assertThat(report.filename()).endsWith(".pdf");
        assertThat(new String(report.content(), 0, 5, StandardCharsets.US_ASCII)).isEqualTo("%PDF-");
    }
}

