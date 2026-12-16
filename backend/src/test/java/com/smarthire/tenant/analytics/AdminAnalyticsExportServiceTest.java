package com.smarthire.tenant.analytics;

import static com.smarthire.tenant.analytics.admin.dto.AdminExportModels.*;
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
import com.smarthire.domain.tenant.repository.AdminAnalyticsRepository;
import com.smarthire.tenant.analytics.admin.service.AdminAnalyticsExportService;
import com.smarthire.tenant.dashboard.dto.DashboardChartsResponse;
import com.smarthire.tenant.dashboard.dto.DashboardChartsResponse.Metric;
import com.smarthire.tenant.dashboard.dto.DashboardChartsResponse.ScoreBucket;
import com.smarthire.tenant.dashboard.dto.DashboardSummaryResponse;
import com.smarthire.tenant.dashboard.dto.DashboardTrendPoint;
import com.smarthire.tenant.dashboard.service.DashboardService;
import java.io.ByteArrayInputStream;
import java.math.BigDecimal;
import java.nio.charset.StandardCharsets;
import java.time.LocalDate;
import java.util.List;
import java.util.Map;
import org.apache.poi.xssf.usermodel.XSSFWorkbook;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.http.HttpStatus;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.authority.SimpleGrantedAuthority;
import org.springframework.security.core.context.SecurityContextHolder;
import org.thymeleaf.TemplateEngine;
import org.thymeleaf.spring6.SpringTemplateEngine;
import org.thymeleaf.templatemode.TemplateMode;
import org.thymeleaf.templateresolver.ClassLoaderTemplateResolver;

class AdminAnalyticsExportServiceTest {

    private DashboardService dashboardService;
    private AdminAnalyticsRepository adminRepository;
    private GotenbergPdfClient gotenberg;
    private AdminAnalyticsExportService exportService;

    @BeforeEach
    void setUp() {
        SecurityContextHolder.getContext().setAuthentication(
                new UsernamePasswordAuthenticationToken(
                        "admin@acme.com",
                        null,
                        List.of(new SimpleGrantedAuthority("ROLE_TENANT_ADMIN"))));

        dashboardService = mock(DashboardService.class);
        adminRepository = mock(AdminAnalyticsRepository.class);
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

        exportService = new AdminAnalyticsExportService(dashboardService, adminRepository, gotenberg, provider, null);

        when(dashboardService.summary()).thenReturn(new DashboardSummaryResponse(
                5, 12, 4, new BigDecimal("14.5"), new BigDecimal("79.2"),
                8, 5, 1, 2, 1, 120, new BigDecimal("24.0"), 6));
        when(dashboardService.charts(any(), any())).thenReturn(new DashboardChartsResponse(
                List.of(new Metric("TOTAL", 120), new Metric("HIRED", 17)),
                List.of(new Metric("CAREER_SITE", 80)),
                List.of(new ScoreBucket("80–100", 30, BigDecimal.valueOf(80), BigDecimal.valueOf(100)))));
        when(dashboardService.trends(any(), any(), anyString())).thenReturn(List.of(
                new DashboardTrendPoint("2026-06-01", 25, 3, new BigDecimal("81.0"))));
        when(adminRepository.findJobPipelineStats(any(), any())).thenReturn(List.<Object[]>of(
                new Object[] {10L, "Backend Engineer", "Engineering", "PUBLISHED", 3, 45L, 28L, 8L, 2L, new BigDecimal("82.4"), 18L}));
        when(adminRepository.findTeamWorkloadStats(any(), any())).thenReturn(List.<Object[]>of(
                new Object[] {7L, "Thu Trang", "trang@acme.com", "RECRUITER", 3L, 45L, 8L, 2L}));
    }

    @AfterEach
    void tearDown() {
        SecurityContextHolder.clearContext();
    }

    @Test
    void rejectsNonAdminRoles() {
        SecurityContextHolder.getContext().setAuthentication(
                new UsernamePasswordAuthenticationToken(
                        "recruiter@acme.com",
                        null,
                        List.of(new SimpleGrantedAuthority("ROLE_RECRUITER"))));

        assertThatThrownBy(() -> exportService.export(new AdminExportRequest(
                null, null, "WEEK", AdminExportFormat.XLSX, null, true, "vi")))
                .isInstanceOf(BusinessException.class)
                .hasMessageContaining("Tenant admin role required");
    }

    @Test
    void exportsFiveSheetXlsxAndMasksStaffEmailByDefault() throws Exception {
        AdminExportedReport report = exportService.export(new AdminExportRequest(
                null, null, "WEEK", AdminExportFormat.XLSX, null, null, "en"));

        assertThat(report.filename()).endsWith(".xlsx");
        try (XSSFWorkbook wb = new XSSFWorkbook(new ByteArrayInputStream(report.content()))) {
            assertThat(wb.getNumberOfSheets()).isEqualTo(5);
            assertThat(wb.getSheet("Overview_KPIs")).isNotNull();
            assertThat(wb.getSheet("Trends")).isNotNull();
            assertThat(wb.getSheet("Jobs_Pipeline")).isNotNull();
            assertThat(wb.getSheet("Talent_Quality")).isNotNull();
            var teamSheet = wb.getSheet("Team_Workload");
            assertThat(teamSheet).isNotNull();
            assertThat(teamSheet.getRow(4).getCell(1).getStringCellValue()).isEqualTo("Thu Trang");
            assertThat(teamSheet.getRow(4).getCell(2).getStringCellValue()).isEqualTo("Masked");
        }
    }

    @Test
    void rendersThymeleafHtmlForAdminPdfAndAppliesFrontendLabels() {
        when(gotenberg.renderHtmlToPdf(anyString(), any(), anyList(), anyString()))
                .thenReturn("%PDF-1.4 admin".getBytes(StandardCharsets.UTF_8));

        Map<String, String> viLabels = Map.of(
                "footerExecutive", "SmartHire-AI · Báo cáo điều hành",
                "kpiOpenJobs", "Vị trí đang tuyển",
                "kpiTotalApps", "Tổng hồ sơ",
                "status.PUBLISHED", "Đang tuyển",
                "role.RECRUITER", "Nhà tuyển dụng");

        AdminExportedReport report = exportService.export(new AdminExportRequest(
                LocalDate.now().minusDays(30), LocalDate.now(), "WEEK",
                AdminExportFormat.PDF, null, false, "vi", viLabels));

        assertThat(report.filename()).endsWith(".pdf");
        assertThat(new String(report.content(), StandardCharsets.UTF_8)).startsWith("%PDF-");

        ArgumentCaptor<String> htmlCaptor = ArgumentCaptor.forClass(String.class);
        verify(gotenberg).renderHtmlToPdf(htmlCaptor.capture(), any(), anyList(), anyString());
        assertThat(htmlCaptor.getValue())
                .contains("SmartHire-AI · Báo cáo điều hành")
                .contains("Vị trí đang tuyển")
                .contains("Tổng hồ sơ")
                .contains("Đang tuyển")
                .contains("Nhà tuyển dụng")
                .contains("Backend Engineer")
                .contains("Thu Trang")
                .contains("t***@acme.com")
                .doesNotContain("trang@acme.com");
    }

    @Test
    void exportsCsvWithFrontendLabelsAndEnglishFallback() {
        AdminExportedReport fallbackReport = exportService.export(new AdminExportRequest(
                null, null, "WEEK", AdminExportFormat.CSV,
                List.of(AdminExportSection.PIPELINE_BY_JOB), true, "en", null));

        String fallbackCsv = new String(fallbackReport.content(), 3, fallbackReport.content().length - 3, StandardCharsets.UTF_8);
        assertThat(fallbackCsv)
                .contains("Job ID,Job Title,Department")
                .contains("Backend Engineer");

        AdminExportedReport jaReport = exportService.export(new AdminExportRequest(
                null, null, "WEEK", AdminExportFormat.CSV,
                List.of(AdminExportSection.PIPELINE_BY_JOB), true, "ja",
                Map.of("colJobId", "求人ID", "colJobTitle", "求人名", "colDepartment", "部署", "status.PUBLISHED", "公開中")));

        String jaCsv = new String(jaReport.content(), 3, jaReport.content().length - 3, StandardCharsets.UTF_8);
        assertThat(jaCsv)
                .contains("求人ID,求人名,部署")
                .contains("公開中");
    }

    @Test
    void fallsBackToOpenPdfWhenGotenbergIsUnavailable() {
        when(gotenberg.renderHtmlToPdf(anyString(), any(), anyList(), anyString()))
                .thenThrow(new BusinessException("PDF service is unavailable", HttpStatus.SERVICE_UNAVAILABLE, "ANALYTICS_PDF_UNAVAILABLE"));

        AdminExportedReport report = exportService.export(new AdminExportRequest(
                LocalDate.now().minusDays(30), LocalDate.now(), "WEEK",
                AdminExportFormat.PDF, null, true, "vi",
                Map.of("reportTitle", "Báo Cáo Phân Tích Tuyển Dụng Doanh Nghiệp")));

        assertThat(report.filename()).endsWith(".pdf");
        assertThat(new String(report.content(), 0, 5, StandardCharsets.US_ASCII)).isEqualTo("%PDF-");
    }
}

