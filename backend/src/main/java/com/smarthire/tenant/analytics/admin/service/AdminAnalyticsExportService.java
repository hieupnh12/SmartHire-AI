package com.smarthire.tenant.analytics.admin.service;

import static com.smarthire.tenant.analytics.admin.dto.AdminExportModels.*;

import com.smarthire.common.exception.BusinessException;
import com.smarthire.common.export.AnalyticsOpenPdfRenderer;
import com.smarthire.common.export.AnalyticsOpenPdfRenderer.KpiCard;
import com.smarthire.common.export.AnalyticsOpenPdfRenderer.ReportDocument;
import com.smarthire.common.export.AnalyticsOpenPdfRenderer.TableSection;
import com.smarthire.common.export.CsvExportWriter;
import com.smarthire.common.export.ExcelExportBuilder;
import com.smarthire.common.export.ExcelExportBuilder.SheetSpec;
import com.smarthire.common.export.GotenbergPdfClient;
import com.smarthire.common.export.GotenbergPdfClient.PdfPageOptions;
import com.smarthire.common.export.ReportLabels;
import com.smarthire.domain.enums.UserRole;
import com.smarthire.domain.tenant.repository.AdminAnalyticsRepository;
import com.smarthire.multitenancy.context.TenantContext;
import com.smarthire.tenant.company.dto.CompanyProfileResponse;
import com.smarthire.tenant.company.service.CompanyProfileService;
import com.smarthire.tenant.dashboard.dto.DashboardChartsResponse;
import com.smarthire.tenant.dashboard.dto.DashboardChartsResponse.Metric;
import com.smarthire.tenant.dashboard.dto.DashboardChartsResponse.ScoreBucket;
import com.smarthire.tenant.dashboard.dto.DashboardSummaryResponse;
import com.smarthire.tenant.dashboard.dto.DashboardTrendPoint;
import com.smarthire.tenant.dashboard.service.DashboardService;
import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.time.ZoneOffset;
import java.time.format.DateTimeFormatter;
import java.util.ArrayList;
import java.util.EnumSet;
import java.util.HashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.HttpStatus;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.GrantedAuthority;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.thymeleaf.TemplateEngine;
import org.thymeleaf.context.Context;

@Service
@Transactional(readOnly = true)
public class AdminAnalyticsExportService {
    private static final Logger log = LoggerFactory.getLogger(AdminAnalyticsExportService.class);
    private static final DateTimeFormatter DATE_FMT = DateTimeFormatter.ISO_LOCAL_DATE;
    private static final DateTimeFormatter DATETIME_FMT =
            DateTimeFormatter.ofPattern("yyyy-MM-dd HH:mm").withZone(ZoneId.of("Asia/Ho_Chi_Minh"));

    private final DashboardService dashboardService;
    private final AdminAnalyticsRepository adminRepository;
    private final GotenbergPdfClient gotenbergClient;
    private final ObjectProvider<TemplateEngine> templateEngineProvider;
    private final CompanyProfileService companyProfileService;

    @Autowired
    public AdminAnalyticsExportService(
            DashboardService dashboardService,
            AdminAnalyticsRepository adminRepository,
            GotenbergPdfClient gotenbergClient,
            ObjectProvider<TemplateEngine> templateEngineProvider,
            @Autowired(required = false) CompanyProfileService companyProfileService) {
        this.dashboardService = dashboardService;
        this.adminRepository = adminRepository;
        this.gotenbergClient = gotenbergClient;
        this.templateEngineProvider = templateEngineProvider;
        this.companyProfileService = companyProfileService;
    }

    public AdminExportedReport export(AdminExportRequest request) {
        requireAdminRole();

        LocalDate resolvedTo = request.to() == null ? LocalDate.now(ZoneOffset.UTC) : request.to();
        LocalDate resolvedFrom = request.from() == null ? resolvedTo.minusDays(29) : request.from();
        if (resolvedFrom.isAfter(resolvedTo) || resolvedFrom.isBefore(resolvedTo.minusDays(366))) {
            throw new BusinessException(
                    "Analytics range must be between 1 and 366 days",
                    HttpStatus.BAD_REQUEST,
                    "ANALYTICS_RANGE_INVALID");
        }

        String granularity = normalizeGranularity(request.granularity());
        Set<AdminExportSection> sections = resolveSections(request.sections());
        boolean anonymizePii = request.anonymizePii() == null || request.anonymizePii();
        ReportLabels labels = new ReportLabels(request.locale(), request.labels());

        Instant fromInstant = resolvedFrom.atStartOfDay().toInstant(ZoneOffset.UTC);
        Instant toInstant = resolvedTo.plusDays(1).atStartOfDay().toInstant(ZoneOffset.UTC);

        DashboardSummaryResponse summary = sections.contains(AdminExportSection.OVERVIEW)
                ? dashboardService.summary()
                : null;
        DashboardChartsResponse charts = (sections.contains(AdminExportSection.OVERVIEW)
                || sections.contains(AdminExportSection.TALENT_QUALITY))
                ? dashboardService.charts(resolvedFrom, resolvedTo)
                : null;
        List<DashboardTrendPoint> trends = sections.contains(AdminExportSection.TRENDS)
                ? dashboardService.trends(resolvedFrom, resolvedTo, granularity)
                : List.of();
        List<JobPipelineStat> jobStats = sections.contains(AdminExportSection.PIPELINE_BY_JOB)
                ? mapJobStats(adminRepository.findJobPipelineStats(fromInstant, toInstant))
                : List.of();
        List<TeamWorkloadStat> teamStats = sections.contains(AdminExportSection.TEAM_WORKLOAD)
                ? mapTeamStats(adminRepository.findTeamWorkloadStats(fromInstant, toInstant), labels, anonymizePii, request.format() == AdminExportFormat.PDF)
                : List.of();

        AdminBundle bundle = new AdminBundle(summary, charts, trends, jobStats, teamStats);
        String companyName = resolveCompanyName();
        String dateRangeText = DATE_FMT.format(resolvedFrom) + " -> " + DATE_FMT.format(resolvedTo);
        String generatedAtText = DATETIME_FMT.format(Instant.now());

        String ext = request.format().name().toLowerCase(Locale.ROOT);
        String filename = "smarthire-tenant-analytics-" + DATE_FMT.format(LocalDate.now(ZoneOffset.UTC)) + "." + ext;

        return switch (request.format()) {
            case PDF -> new AdminExportedReport(
                    renderPdf(bundle, sections, labels, companyName, dateRangeText, generatedAtText, anonymizePii),
                    "application/pdf",
                    filename);
            case XLSX -> new AdminExportedReport(
                    renderXlsx(bundle, sections, labels, companyName, dateRangeText, generatedAtText, anonymizePii),
                    "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
                    filename);
            case CSV -> new AdminExportedReport(
                    renderCsv(bundle, sections, labels),
                    "text/csv; charset=UTF-8",
                    filename);
        };
    }

    private byte[] renderPdf(
            AdminBundle bundle,
            Set<AdminExportSection> sections,
            ReportLabels labels,
            String companyName,
            String dateRangeText,
            String generatedAtText,
            boolean anonymizePii) {
        TemplateEngine engine = templateEngineProvider != null ? templateEngineProvider.getIfAvailable() : null;
        if (engine != null) {
            Context ctx = new Context();
            Map<String, Object> vars = new HashMap<>();
            vars.put("labels", labels);
            vars.put("fontFacesCss", GotenbergPdfClient.BUNDLED_FONT_FACES);
            vars.put("companyName", companyName);
            vars.put("reportTitle", labels.reportTitle("Enterprise Recruitment Analytics Report"));
            vars.put("scopeTitle", labels.scopeTitle("Organization-Wide Executive Summary"));
            vars.put("dateRangeText", dateRangeText);
            vars.put("generatedAtText", generatedAtText);
            vars.put("anonymizePii", anonymizePii);
            vars.put("privacyBadge", anonymizePii ? labels.privacyMaskedBadge() : labels.privacyInternalBadge());
            vars.put("summary", bundle.summary());
            vars.put("charts", bundle.charts());
            vars.put("trends", bundle.trends());
            vars.put("jobStats", bundle.jobStats());
            vars.put("teamStats", bundle.teamStats());
            vars.put("showOverview", sections.contains(AdminExportSection.OVERVIEW) && bundle.summary() != null);
            vars.put("showTrends", sections.contains(AdminExportSection.TRENDS) && !bundle.trends().isEmpty());
            vars.put("showPipeline", sections.contains(AdminExportSection.PIPELINE_BY_JOB));
            vars.put("showTalent", sections.contains(AdminExportSection.TALENT_QUALITY) && bundle.charts() != null);
            vars.put("showTeam", sections.contains(AdminExportSection.TEAM_WORKLOAD));
            ctx.setVariables(vars);

            String html = engine.process("reports/admin-analytics-report", ctx);
            try {
                return gotenbergClient.renderHtmlToPdf(
                        html,
                        PdfPageOptions.a4Report(),
                        GotenbergPdfClient.BUNDLED_FONT_FILES,
                        "ANALYTICS_PDF_UNAVAILABLE");
            } catch (BusinessException ex) {
                if (ex.getStatus() != HttpStatus.SERVICE_UNAVAILABLE) {
                    throw ex;
                }
                log.warn("Gotenberg unavailable for admin PDF export ({}), falling back to OpenPDF", ex.getMessage());
            }
        }
        return renderFallbackPdf(bundle, sections, labels, companyName, dateRangeText, generatedAtText, anonymizePii);
    }

    private byte[] renderFallbackPdf(
            AdminBundle bundle,
            Set<AdminExportSection> sections,
            ReportLabels labels,
            String companyName,
            String dateRangeText,
            String generatedAtText,
            boolean anonymizePii) {
        List<KpiCard> kpis = new ArrayList<>();
        if (sections.contains(AdminExportSection.OVERVIEW) && bundle.summary() != null) {
            DashboardSummaryResponse s = bundle.summary();
            kpis.add(new KpiCard(
                    labels.t("kpiOpenJobs"),
                    String.valueOf(s.openJobs()),
                    labels.t("kpiTotalShort") + ": " + s.totalJobs() + " · " + labels.t("kpiDraftShort") + ": " + s.draftJobs()));
            kpis.add(new KpiCard(
                    labels.t("kpiTotalApps"),
                    String.valueOf(s.totalApplications()),
                    labels.t("kpiNewShort") + ": " + s.newApplicants() + " · " + labels.t("kpiScreeningShort") + ": " + s.pendingCvScreening()));
            kpis.add(new KpiCard(
                    labels.t("kpiHireRate"),
                    s.hireRate() != null ? s.hireRate() + "%" : "—",
                    labels.t("kpiInterviewsScheduled") + ": " + s.interviewsScheduled()));
            kpis.add(new KpiCard(
                    labels.t("kpiAvgMatchScore"),
                    s.avgMatchScore() != null ? s.avgMatchScore() + " / 100" : "—",
                    labels.t("kpiAvgAppsPerJob") + ": " + (s.averageApplicationsPerOpenJob() != null ? s.averageApplicationsPerOpenJob() : "0")));
        }

        List<TableSection> tableSections = new ArrayList<>();
        if (sections.contains(AdminExportSection.OVERVIEW) && bundle.charts() != null && bundle.charts().funnel() != null && !bundle.charts().funnel().isEmpty()) {
            tableSections.add(new TableSection(
                    labels.sectionTitle("overview"),
                    List.of(labels.t("colFunnelStage"), labels.t("colCandidatesReached")),
                    bundle.charts().funnel().stream()
                            .map(m -> List.of(labels.stageLabel(m.label()), String.valueOf(m.value())))
                            .toList(),
                    List.of(false, true),
                    null,
                    null));
        }

        if (sections.contains(AdminExportSection.TRENDS) && !bundle.trends().isEmpty()) {
            tableSections.add(new TableSection(
                    labels.sectionTitle("trends"),
                    List.of(labels.t("colPeriod"), labels.t("colApplications"), labels.t("colHires"), labels.t("colAvgScore")),
                    bundle.trends().stream()
                            .map(pt -> List.of(
                                    safe(pt.period()),
                                    String.valueOf(pt.applications()),
                                    String.valueOf(pt.hires()),
                                    pt.avgScore() != null ? pt.avgScore().toPlainString() : "—"))
                            .toList(),
                    List.of(false, true, true, true),
                    null,
                    null));
        }

        if (sections.contains(AdminExportSection.PIPELINE_BY_JOB)) {
            tableSections.add(new TableSection(
                    labels.sectionTitle("pipeline"),
                    List.of(labels.t("colJobTitle"), labels.t("colDepartment"), labels.t("colStatus"), labels.t("colApps"), labels.t("colScreened"), labels.t("colInterview"), labels.t("colHired"), labels.t("colAvgScore")),
                    bundle.jobStats().stream()
                            .map(j -> List.of(
                                    safe(j.title()),
                                    j.department() != null ? j.department() : "—",
                                    labels.jobStatusLabel(j.status()),
                                    String.valueOf(j.totalApplicants()),
                                    String.valueOf(j.screenedCount()),
                                    String.valueOf(j.interviewingCount()),
                                    String.valueOf(j.hiredCount()),
                                    j.avgScore() != null ? j.avgScore().toPlainString() : "—"))
                            .toList(),
                    List.of(false, false, false, true, true, true, true, true),
                    labels.t("emptyJobs"),
                    null));
        }

        if (sections.contains(AdminExportSection.TALENT_QUALITY) && bundle.charts() != null) {
            if (bundle.charts().sources() != null && !bundle.charts().sources().isEmpty()) {
                tableSections.add(new TableSection(
                        labels.t("subCandidateSources"),
                        List.of(labels.t("colSource"), labels.t("colVolume")),
                        bundle.charts().sources().stream()
                                .map(s -> List.of(labels.sourceLabel(s.label()), String.valueOf(s.value())))
                                .toList(),
                        List.of(false, true),
                        null,
                        null));
            }
            if (bundle.charts().scoreDistribution() != null && !bundle.charts().scoreDistribution().isEmpty()) {
                tableSections.add(new TableSection(
                        labels.t("subScoreDistribution"),
                        List.of(labels.t("colBucket"), labels.t("colCount")),
                        bundle.charts().scoreDistribution().stream()
                                .map(b -> List.of(safe(b.label()), String.valueOf(b.value())))
                                .toList(),
                        List.of(false, true),
                        null,
                        null));
            }
        }

        if (sections.contains(AdminExportSection.TEAM_WORKLOAD)) {
            tableSections.add(new TableSection(
                    labels.sectionTitle("team"),
                    List.of(labels.t("colStaffMember"), labels.t("colEmail"), labels.t("colRole"), labels.t("colJobs"), labels.t("colApplicants"), labels.t("colHired")),
                    bundle.teamStats().stream()
                            .map(m -> List.of(
                                    safe(m.fullName()),
                                    safe(m.email()),
                                    labels.roleLabel(m.role()),
                                    String.valueOf(m.assignedJobsCount()),
                                    String.valueOf(m.totalApplicants()),
                                    String.valueOf(m.hiredCount())))
                            .toList(),
                    List.of(false, false, false, true, true, true),
                    labels.t("emptyTeam"),
                    null));
        }

        return AnalyticsOpenPdfRenderer.render(new ReportDocument(
                companyName + " · SmartHire-AI",
                labels.reportTitle("Enterprise Recruitment Analytics Report"),
                labels.scopeTitle("Organization-Wide Executive Summary"),
                anonymizePii ? labels.privacyMaskedBadge() : labels.privacyInternalBadge(),
                List.of(
                        labels.dateRangeLabel() + ": " + dateRangeText,
                        labels.generatedAtLabel() + ": " + generatedAtText),
                labels.t("footerExecutive"),
                kpis,
                tableSections));
    }

    private byte[] renderXlsx(
            AdminBundle bundle,
            Set<AdminExportSection> sections,
            ReportLabels labels,
            String companyName,
            String dateRangeText,
            String generatedAtText,
            boolean anonymizePii) {
        String subtitle = companyName + " | " + labels.dateRangeLabel() + ": " + dateRangeText
                + " | " + labels.generatedAtLabel() + ": " + generatedAtText
                + " | " + (anonymizePii ? labels.privacyMaskedBadge() : labels.privacyInternalBadge());

        List<SheetSpec> sheets = new ArrayList<>();

        if (sections.contains(AdminExportSection.OVERVIEW) && bundle.summary() != null) {
            DashboardSummaryResponse s = bundle.summary();
            List<List<Object>> rows = new ArrayList<>();
            rows.add(List.of(labels.t("groupKpi"), labels.t("kpiOpenJobsPublished"), s.openJobs()));
            rows.add(List.of(labels.t("groupKpi"), labels.t("kpiTotalJobs"), s.totalJobs()));
            rows.add(List.of(labels.t("groupKpi"), labels.t("kpiPausedJobs"), s.pausedJobs()));
            rows.add(List.of(labels.t("groupKpi"), labels.t("kpiDraftJobs"), s.draftJobs()));
            rows.add(List.of(labels.t("groupKpi"), labels.t("kpiJobsNearDeadline"), s.jobsNearDeadline()));
            rows.add(List.of(labels.t("groupKpi"), labels.t("kpiNewApplicants"), s.newApplicants()));
            rows.add(List.of(labels.t("groupKpi"), labels.t("kpiPendingCvScreening"), s.pendingCvScreening()));
            rows.add(List.of(labels.t("groupKpi"), labels.t("kpiInterviewsScheduledLabel"), s.interviewsScheduled()));
            rows.add(List.of(labels.t("groupKpi"), labels.t("kpiTotalAppsRow"), s.totalApplications()));
            rows.add(List.of(labels.t("groupKpi"), labels.t("kpiAvgAppsPerOpenJob"), s.averageApplicationsPerOpenJob() == null ? "—" : s.averageApplicationsPerOpenJob()));
            rows.add(List.of(labels.t("groupKpi"), labels.t("kpiHireRatePct"), s.hireRate() == null ? "—" : s.hireRate()));
            rows.add(List.of(labels.t("groupKpi"), labels.t("kpiAvgMatchScoreRow"), s.avgMatchScore() == null ? "—" : s.avgMatchScore()));
            if (bundle.charts() != null && bundle.charts().funnel() != null) {
                for (Metric m : bundle.charts().funnel()) {
                    rows.add(List.of(labels.t("groupFunnel"), labels.stageLabel(m.label()), m.value()));
                }
            }
            sheets.add(new SheetSpec(
                    labels.sheetName("overview"),
                    labels.sectionTitle("overview"),
                    subtitle,
                    List.of(labels.t("colGroup"), labels.t("colMetric"), labels.t("colValue")),
                    rows));
        }

        if (sections.contains(AdminExportSection.TRENDS)) {
            List<List<Object>> rows = bundle.trends().stream()
                    .map(pt -> List.<Object>of(
                            safe(pt.period()),
                            pt.applications(),
                            pt.hires(),
                            pt.avgScore() == null ? "" : pt.avgScore()))
                    .toList();
            sheets.add(new SheetSpec(
                    labels.sheetName("trends"),
                    labels.sectionTitle("trends"),
                    subtitle,
                    List.of(labels.t("colPeriod"), labels.t("colApplications"), labels.t("colHires"), labels.t("colAvgScore")),
                    rows));
        }

        if (sections.contains(AdminExportSection.PIPELINE_BY_JOB)) {
            List<List<Object>> rows = bundle.jobStats().stream()
                    .map(j -> List.<Object>of(
                            j.jobId(),
                            safe(j.title()),
                            safe(j.department()),
                            labels.jobStatusLabel(j.status()),
                            j.headcount() == null ? "—" : j.headcount(),
                            j.totalApplicants(),
                            j.screenedCount(),
                            j.interviewingCount(),
                            j.hiredCount(),
                            j.avgScore() == null ? "" : j.avgScore(),
                            j.daysOpen()))
                    .toList();
            sheets.add(new SheetSpec(
                    labels.sheetName("jobsPipeline"),
                    labels.sectionTitle("pipeline"),
                    subtitle,
                    jobPipelineHeaders(labels),
                    rows));
        }

        if (sections.contains(AdminExportSection.TALENT_QUALITY) && bundle.charts() != null) {
            List<List<Object>> rows = new ArrayList<>();
            if (bundle.charts().sources() != null) {
                for (Metric m : bundle.charts().sources()) {
                    rows.add(List.of(labels.t("dimSource"), labels.sourceLabel(m.label()), m.value()));
                }
            }
            if (bundle.charts().scoreDistribution() != null) {
                for (ScoreBucket b : bundle.charts().scoreDistribution()) {
                    rows.add(List.of(labels.t("dimScoreBucket"), safe(b.label()), b.value()));
                }
            }
            sheets.add(new SheetSpec(
                    labels.sheetName("talent"),
                    labels.sectionTitle("talent"),
                    subtitle,
                    List.of(labels.t("colDimension"), labels.t("colLabelBucket"), labels.t("colCandidateCount")),
                    rows));
        }

        if (sections.contains(AdminExportSection.TEAM_WORKLOAD)) {
            List<List<Object>> rows = bundle.teamStats().stream()
                    .map(m -> List.<Object>of(
                            m.userId(),
                            safe(m.fullName()),
                            safe(m.email()),
                            labels.roleLabel(m.role()),
                            m.assignedJobsCount(),
                            m.totalApplicants(),
                            m.interviewingCount(),
                            m.hiredCount()))
                    .toList();
            sheets.add(new SheetSpec(
                    labels.sheetName("team"),
                    labels.sectionTitle("team"),
                    subtitle,
                    teamHeaders(labels),
                    rows));
        }

        if (sheets.isEmpty()) {
            sheets.add(new SheetSpec(
                    labels.sheetName("overview"),
                    labels.reportTitle("Enterprise Recruitment Analytics Report"),
                    subtitle,
                    List.of(labels.t("colInfo")),
                    List.of(List.of(labels.t("noData")))));
        }

        return ExcelExportBuilder.build(sheets);
    }

    private byte[] renderCsv(AdminBundle bundle, Set<AdminExportSection> sections, ReportLabels labels) {
        if (sections.contains(AdminExportSection.PIPELINE_BY_JOB) && !bundle.jobStats().isEmpty()) {
            List<List<Object>> rows = bundle.jobStats().stream()
                    .map(j -> List.<Object>of(
                            j.jobId(),
                            safe(j.title()),
                            safe(j.department()),
                            labels.jobStatusLabel(j.status()),
                            j.headcount() == null ? "" : j.headcount(),
                            j.totalApplicants(),
                            j.screenedCount(),
                            j.interviewingCount(),
                            j.hiredCount(),
                            j.avgScore() == null ? "" : j.avgScore(),
                            j.daysOpen()))
                    .toList();
            return CsvExportWriter.write(jobPipelineHeaders(labels), rows);
        }
        if (sections.contains(AdminExportSection.TEAM_WORKLOAD) && !bundle.teamStats().isEmpty()) {
            List<List<Object>> rows = bundle.teamStats().stream()
                    .map(m -> List.<Object>of(
                            m.userId(),
                            safe(m.fullName()),
                            safe(m.email()),
                            labels.roleLabel(m.role()),
                            m.assignedJobsCount(),
                            m.totalApplicants(),
                            m.interviewingCount(),
                            m.hiredCount()))
                    .toList();
            return CsvExportWriter.write(teamHeaders(labels), rows);
        }
        if (sections.contains(AdminExportSection.TRENDS) && !bundle.trends().isEmpty()) {
            List<List<Object>> rows = bundle.trends().stream()
                    .map(pt -> List.<Object>of(
                            safe(pt.period()),
                            pt.applications(),
                            pt.hires(),
                            pt.avgScore() == null ? "" : pt.avgScore()))
                    .toList();
            return CsvExportWriter.write(
                    List.of(labels.t("colPeriod"), labels.t("colApplications"), labels.t("colHires"), labels.t("colAvgScore")),
                    rows);
        }
        if (bundle.summary() != null) {
            DashboardSummaryResponse s = bundle.summary();
            return CsvExportWriter.write(
                    List.of(labels.t("colMetric"), labels.t("colValue")),
                    List.of(
                            List.of(labels.t("kpiOpenJobsPublished"), s.openJobs()),
                            List.of(labels.t("kpiTotalAppsRow"), s.totalApplications()),
                            List.of(labels.t("kpiHireRatePct"), s.hireRate() == null ? "" : s.hireRate()),
                            List.of(labels.t("kpiAvgMatchScoreRow"), s.avgMatchScore() == null ? "" : s.avgMatchScore())));
        }
        return CsvExportWriter.write(
                List.of(labels.t("colNotice")),
                List.of(List.of(labels.t("noSectionData"))));
    }

    private static List<String> jobPipelineHeaders(ReportLabels labels) {
        return List.of(
                labels.t("colJobId"),
                labels.t("colJobTitle"),
                labels.t("colDepartment"),
                labels.t("colStatus"),
                labels.t("colHeadcount"),
                labels.t("colApps"),
                labels.t("colScreened"),
                labels.t("colInterview"),
                labels.t("colHired"),
                labels.t("colAvgScore"),
                labels.t("colDays"));
    }

    private static List<String> teamHeaders(ReportLabels labels) {
        return List.of(
                labels.t("colUserId"),
                labels.t("colStaffMember"),
                labels.t("colEmail"),
                labels.t("colRole"),
                labels.t("colJobs"),
                labels.t("colApplicants"),
                labels.t("colInterviewing"),
                labels.t("colHired"));
    }

    private List<JobPipelineStat> mapJobStats(List<Object[]> rows) {
        if (rows == null) return List.of();
        List<JobPipelineStat> result = new ArrayList<>(rows.size());
        for (Object[] r : rows) {
            result.add(new JobPipelineStat(
                    num(r[0]),
                    text(r[1]),
                    text(r[2]),
                    text(r[3]),
                    r[4] == null ? null : ((Number) r[4]).intValue(),
                    num(r[5]),
                    num(r[6]),
                    num(r[7]),
                    num(r[8]),
                    dec(r[9]),
                    Math.max(0L, num(r[10]))));
        }
        return result;
    }

    private List<TeamWorkloadStat> mapTeamStats(
            List<Object[]> rows,
            ReportLabels labels,
            boolean anonymizePii,
            boolean isPdf) {
        if (rows == null) return List.of();
        List<TeamWorkloadStat> result = new ArrayList<>(rows.size());
        for (Object[] r : rows) {
            String rawEmail = text(r[2]);
            String email = (anonymizePii || isPdf) ? labels.adminMaskedEmail(rawEmail, anonymizePii) : safe(rawEmail);
            result.add(new TeamWorkloadStat(
                    num(r[0]),
                    safe(text(r[1])),
                    email,
                    safe(text(r[3])),
                    num(r[4]),
                    num(r[5]),
                    num(r[6]),
                    num(r[7])));
        }
        return result;
    }

    private void requireAdminRole() {
        String role = currentRole();
        if (!UserRole.isCompanyAdmin(role)) {
            throw new BusinessException(
                    "Tenant admin role required to export organization analytics",
                    HttpStatus.FORBIDDEN,
                    "ANALYTICS_ADMIN_FORBIDDEN");
        }
    }

    private static String currentRole() {
        Authentication authentication = SecurityContextHolder.getContext().getAuthentication();
        if (authentication == null || !authentication.isAuthenticated()) {
            return null;
        }
        for (GrantedAuthority authority : authentication.getAuthorities()) {
            String value = authority.getAuthority();
            if (value != null && value.startsWith("ROLE_")) {
                return value.substring("ROLE_".length());
            }
        }
        return null;
    }

    private static String normalizeGranularity(String raw) {
        String upper = raw == null ? "WEEK" : raw.trim().toUpperCase(Locale.ROOT);
        return List.of("DAY", "WEEK", "MONTH").contains(upper) ? upper : "WEEK";
    }

    private static Set<AdminExportSection> resolveSections(List<AdminExportSection> requested) {
        if (requested == null || requested.isEmpty()) {
            return EnumSet.allOf(AdminExportSection.class);
        }
        return EnumSet.copyOf(requested);
    }

    private String resolveCompanyName() {
        if (companyProfileService != null) {
            try {
                CompanyProfileResponse profile = companyProfileService.getProfile();
                if (profile != null && profile.getCompanyName() != null && !profile.getCompanyName().isBlank()) {
                    return profile.getCompanyName();
                }
            } catch (Exception ex) {
                log.debug("Company profile unavailable for admin export: {}", ex.getMessage());
            }
        }
        String tenant = TenantContext.getCurrentTenant();
        return (tenant == null || tenant.isBlank()) ? "SmartHire-AI" : tenant;
    }

    private static long num(Object v) {
        return v == null ? 0L : ((Number) v).longValue();
    }

    private static String text(Object v) {
        return v == null ? null : String.valueOf(v);
    }

    private static BigDecimal dec(Object v) {
        if (v == null) return null;
        BigDecimal d = v instanceof BigDecimal bd ? bd : new BigDecimal(v.toString());
        return d.setScale(1, RoundingMode.HALF_UP);
    }

    private static String safe(String v) {
        return v == null ? "" : v;
    }

    private record AdminBundle(
            DashboardSummaryResponse summary,
            DashboardChartsResponse charts,
            List<DashboardTrendPoint> trends,
            List<JobPipelineStat> jobStats,
            List<TeamWorkloadStat> teamStats) {}
}
