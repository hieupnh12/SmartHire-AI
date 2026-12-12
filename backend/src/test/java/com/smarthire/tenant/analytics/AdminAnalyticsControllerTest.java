package com.smarthire.tenant.analytics;

import static com.smarthire.tenant.analytics.admin.dto.AdminExportModels.AdminExportedReport;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.content;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.header;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.smarthire.common.exception.GlobalExceptionHandler;
import com.smarthire.tenant.analytics.admin.controller.AdminAnalyticsController;
import com.smarthire.tenant.analytics.admin.service.AdminAnalyticsExportService;
import org.junit.jupiter.api.Test;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;

class AdminAnalyticsControllerTest {

    @Test
    void exportsAdminReportAndValidatesRequest() throws Exception {
        AdminAnalyticsExportService exportService = mock(AdminAnalyticsExportService.class);
        when(exportService.export(any())).thenReturn(new AdminExportedReport(
                new byte[] {1, 2, 3},
                "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
                "smarthire-tenant-analytics-2026-12-13.xlsx"));

        MockMvc mvc = MockMvcBuilders.standaloneSetup(new AdminAnalyticsController(exportService))
                .setControllerAdvice(new GlobalExceptionHandler())
                .build();

        mvc.perform(post("/api/v1/analytics/admin/export")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"format\":\"XLSX\",\"granularity\":\"WEEK\",\"anonymizePii\":true}"))
                .andExpect(status().isOk())
                .andExpect(header().string(
                        "Content-Disposition",
                        "attachment; filename=\"smarthire-tenant-analytics-2026-12-13.xlsx\""))
                .andExpect(content().contentType("application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"));

        mvc.perform(post("/api/v1/analytics/admin/export")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"granularity\":\"WEEK\"}"))
                .andExpect(status().isBadRequest());
    }
}

