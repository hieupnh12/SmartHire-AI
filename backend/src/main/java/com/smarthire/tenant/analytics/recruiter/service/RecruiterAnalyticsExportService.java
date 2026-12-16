package com.smarthire.tenant.analytics.recruiter.service;

import static com.smarthire.tenant.analytics.recruiter.dto.RecruiterAnalyticsModels.*;
import static com.smarthire.tenant.analytics.recruiter.dto.RecruiterExportModels.*;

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
import com.smarthire.multitenancy.context.TenantContext;
import com.smarthire.tenant.company.dto.CompanyProfileResponse;
import com.smarthire.tenant.company.service.CompanyProfileService;
import java.math.BigDecimal;
import java.time.Instant;
import java.time.ZoneId;
import java.time.format.DateTimeFormatter;
import java.time.temporal.ChronoUnit;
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
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.thymeleaf.TemplateEngine;
import org.thymeleaf.context.Context;

@Service
@Transactional(readOnly = true)
public class RecruiterAnalyticsExportService {
    private static final Logger log = LoggerFactory.getLogger(RecruiterAnalyticsExportService.class);
    private static final DateTimeFormatter DATE_FMT =
            DateTimeFormatter.ofPattern("yyyy-MM-dd").withZone(ZoneId.of("Asia/Ho_Chi_Minh"));
    private static final DateTimeFormatter DATETIME_FMT =
            DateTimeFormatter.ofPattern("yyyy-MM-dd HH:mm").withZone(ZoneId.of("Asia/Ho_Chi_Minh"));

    private final RecruiterAnalyticsService analytics;
    private final GotenbergPdfClient gotenbergClient;
    private final ObjectProvider<TemplateEngine> templateEngineProvider;
    private final CompanyProfileService companyProfileService;

    @Autowired
    public RecruiterAnalyticsExportService(
            RecruiterAnalyticsService analytics,
            GotenbergPdfClient gotenbergClient,
            ObjectProvider<TemplateEngine> templateEngineProvider,
            @Autowired(required = false) CompanyProfileService companyProfileService) {
        this.analytics = analytics;
        this.gotenbergClient = gotenbergClient;
        this.templateEngineProvider = templateEngineProvider;
        this.companyProfileService = companyProfileService;
    }

    public ExportedReport export(RecruiterExportRequest request) {
        Instant resolvedTo = request.to() == null ? Instant.now() : request.to();
        Instant resolvedFrom = request.from() == null ? resolvedTo.minus(30, ChronoUnit.DAYS) : request.from();
        if (!resolvedFrom.isBefore(resolvedTo) || resolvedFrom.isBefore(resolvedTo.minus(365, ChronoUnit.DAYS))) {
            throw new BusinessException(
                    "Analytics range must be between 1 and 365 days",
                    HttpStatus.BAD_REQUEST,
                    "ANALYTICS_RANGE_INVALID");
        }

        Filter filter = new Filter(resolvedFrom, resolvedTo, request.jobId());
        Set<ExportSection> sections = resolveSections(request.sections(), request.jobId() != null);
        boolean anonymizePii = request.anonymizePii() == null || request.anonymizePii();
        ReportLabels labels = new ReportLabels(request.locale(), request.labels());

        ReportBundle bundle = collectBundle(filter, sections, request.stageCode(), request.stageMode());
        String companyName = resolveCompanyName();
        String dateRangeText = DATE_FMT.format(resolvedFrom) + " -> " + DATE_FMT.format(resolvedTo);
        String generatedAtText = DATETIME_FMT.format(Instant.now());

        String ext = request.format().name().toLowerCase(Locale.ROOT);
        String baseName = request.jobId() != null
                ? "smarthire-job-" + request.jobId() + "-analytics"
                : "smarthire-recruiter-analytics";
        String filename = baseName + "-" + DATE_FMT.format(Instant.now()) + "." + ext;

        return switch (request.format()) {
            case PDF -> new ExportedReport(
                    renderPdf(bundle, sections, labels, companyName, dateRangeText, generatedAtText, anonymizePii),
                    "application/pdf",
                    filename);
            case XLSX -> new ExportedReport(
                    renderXlsx(bundle, sections, labels, companyName, dateRangeText, generatedAtText, anonymizePii),
                    "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
                    filename);
            case CSV -> new ExportedReport(
                    renderCsv(bundle, sections, labels, anonymizePii),
                    "text/csv; charset=UTF-8",
                    filename);
        };
    }

    private ReportBundle collectBundle(
            Filter filter,
            Set<ExportSection> sections,
            String stageCode,
            String stageMode) {
        JobOverviewResponse overview = filter.jobId() != null && sections.contains(ExportSection.OVERVIEW)
                ? analytics.jobOverview(filter)
                : null;
        PipelineResponse pipeline = sections.contains(ExportSection.PIPELINE)
                ? analytics.pipeline(filter)
                : null;
        PerformanceResponse performance = sections.contains(ExportSection.PERFORMANCE)
                ? analytics.performance(filter)
                : null;
        QualityResponse quality = sections.contains(ExportSection.QUALITY)
                ? analytics.quality(filter)
                : null;
        JobInsightsResponse insights = filter.jobId() != null && sections.contains(ExportSection.INSIGHTS)
                ? analytics.jobInsights(filter)
                : null;
        PipelineCandidatesResponse candidates = null;
        if (sections.contains(ExportSection.CANDIDATES)) {
            String targetStage = (stageCode == null || stageCode.isBlank()) ? "NEW" : stageCode;
            String targetMode = (stageMode == null || stageMode.isBlank()) ? "STAGE" : stageMode;
            candidates = analytics.pipelineCandidates(filter, targetStage, targetMode);
        }
        return new ReportBundle(overview, pipeline, performance, quality, insights, candidates);
    }

    private byte[] renderPdf(
            ReportBundle bundle,
            Set<ExportSection> sections,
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
            vars.put("reportTitle", labels.reportTitle("Recruitment Analytics Report"));
            vars.put("scopeTitle", bundle.overview() != null ? bundle.overview().title() : labels.workspaceScopeLabel());
            vars.put("dateRangeText", dateRangeText);
            vars.put("generatedAtText", generatedAtText);
            vars.put("anonymizePii", anonymizePii);
            vars.put("privacyBadge", anonymizePii ? labels.privacyMaskedBadge() : labels.privacyInternalBadge());
            vars.put("overview", bundle.overview());
            vars.put("pipeline", bundle.pipeline());
            vars.put("pipelineMaxReached", computeMaxReached(bundle.pipeline()));
            vars.put("performance", bundle.performance());
            vars.put("quality", bundle.quality());
            vars.put("insights", bundle.insights());
            vars.put("candidates", prepareCandidateRows(bundle.candidates(), labels, anonymizePii, true));
            vars.put("showOverview", sections.contains(ExportSection.OVERVIEW) && bundle.overview() != null);
            vars.put("showPipeline", sections.contains(ExportSection.PIPELINE) && bundle.pipeline() != null);
            vars.put("showPerformance", sections.contains(ExportSection.PERFORMANCE) && bundle.performance() != null);
            vars.put("showQuality", sections.contains(ExportSection.QUALITY) && bundle.quality() != null);
            vars.put("showInsights", sections.contains(ExportSection.INSIGHTS) && bundle.insights() != null);
            vars.put("showCandidates", sections.contains(ExportSection.CANDIDATES) && bundle.candidates() != null);
            ctx.setVariables(vars);

            String html = engine.process("reports/recruiter-analytics-report", ctx);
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
                log.warn("Gotenberg unavailable for recruiter PDF export ({}), falling back to OpenPDF", ex.getMessage());
            }
        }
        return renderFallbackPdf(bundle, sections, labels, companyName, dateRangeText, generatedAtText, anonymizePii);
    }

    private byte[] renderFallbackPdf(
            ReportBundle bundle,
            Set<ExportSection> sections,
            ReportLabels labels,
            String companyName,
            String dateRangeText,
            String generatedAtText,
            boolean anonymizePii) {
        List<KpiCard> kpis = new ArrayList<>();
        List<String> meta = new ArrayList<>();
        meta.add(labels.dateRangeLabel() + ": " + dateRangeText);
        meta.add(labels.generatedAtLabel() + ": " + generatedAtText);

        if (bundle.overview() != null) {
            JobOverviewResponse ov = bundle.overview();
            if (ov.department() != null) {
                meta.add(labels.t("department") + ": " + ov.department());
            }
            meta.add(labels.t("status") + ": " + labels.jobStatusLabel(ov.status()));
            if (sections.contains(ExportSection.OVERVIEW)) {
                String headcountVal = ov.headcount() != null && ov.headcount() > 0
                        ? ov.hiredCount() + " / " + ov.headcount()
                        : String.valueOf(ov.hiredCount());
                kpis.add(new KpiCard(labels.t("kpiHeadcount"), headcountVal, labels.t("pendingOffers") + ": " + ov.pendingOfferCount()));
                kpis.add(new KpiCard(labels.t("kpiApplications"), String.valueOf(ov.totalApplications()),
                        labels.t("allTime") + ": " + ov.allTimeApplications() + " · " + labels.t("convShort") + ": " + ov.conversionRate() + "%"));
                kpis.add(new KpiCard(labels.t("kpiAvgScore"),
                        ov.averageOverallScore() != null ? ov.averageOverallScore() + " / 100" : "—",
                        labels.t("screeningMode") + ": " + labels.screeningModeLabel(ov.screeningMode())));
                kpis.add(new KpiCard(labels.t("kpiWorkloadSla"), ov.overdueCount() + " " + labels.t("slaUnit"),
                        labels.t("cvsShort") + ": " + ov.cvsToScreen() + " · " + labels.t("testsShort") + ": " + ov.pendingAssessments()));
            }
        }

        List<TableSection> tableSections = new ArrayList<>();
        if (sections.contains(ExportSection.PIPELINE) && bundle.pipeline() != null) {
            PipelineResponse p = bundle.pipeline();
            tableSections.add(new TableSection(
                    labels.sectionTitle("pipeline"),
                    List.of(labels.t("colStage"), labels.t("colCurrent"), labels.t("colReached"), labels.t("colConv"), labels.t("colAvgHours")),
                    p.stages().stream()
                            .map(st -> List.of(
                                    labels.stageLabel(st.code(), st.label()),
                                    String.valueOf(st.count()),
                                    String.valueOf(st.reachedCount()),
                                    st.conversionRate() != null ? st.conversionRate() + "%" : "—",
                                    st.avgHoursInStage() != null ? st.avgHoursInStage() + labels.t("hourUnit") : "—"))
                            .toList(),
                    List.of(false, true, true, true, true),
                    null,
                    null));
        }

        if (sections.contains(ExportSection.PERFORMANCE) && bundle.performance() != null) {
            tableSections.add(new TableSection(
                    labels.sectionTitle("performance"),
                    List.of(labels.t("colMetric"), labels.t("colValue"), labels.t("colTarget"), labels.t("status")),
                    bundle.performance().metrics().stream()
                            .map(m -> List.of(
                                    labels.metricLabel(m.code()),
                                    m.value() != null ? m.value() + " " + labels.unitLabel(m.unit()) : "—",
                                    m.target() != null ? m.target() + " " + labels.unitLabel(m.unit()) : "—",
                                    labels.yesNo(m.achieved())))
                            .toList(),
                    List.of(false, true, true, true),
                    null,
                    bundle.performance().recommendation()));
        }

        if (sections.contains(ExportSection.QUALITY) && bundle.quality() != null) {
            QualityResponse q = bundle.quality();
            if (q.sources() != null && !q.sources().isEmpty()) {
                tableSections.add(new TableSection(
                        labels.t("qualityBySource"),
                        List.of(labels.t("colSource"), labels.t("colApps"), labels.t("colAvg"), labels.t("convShort")),
                        q.sources().stream()
                                .map(s -> List.of(
                                        labels.sourceLabel(s.code(), s.label()),
                                        String.valueOf(s.candidateCount()),
                                        s.averageQualityScore() != null ? s.averageQualityScore().toPlainString() : "—",
                                        s.conversionRate() != null ? s.conversionRate() + "%" : "—"))
                                .toList(),
                        List.of(false, true, true, true),
                        null,
                        q.talentQualityIndex() != null ? labels.t("tqiLabel") + ": " + q.talentQualityIndex() + " / 100" : null));
            }
        }

        if (sections.contains(ExportSection.INSIGHTS) && bundle.insights() != null && bundle.insights().skillGaps() != null && !bundle.insights().skillGaps().isEmpty()) {
            tableSections.add(new TableSection(
                    labels.sectionTitle("insights"),
                    List.of(labels.t("colSkill"), labels.t("colRequired"), labels.t("colMatched"), labels.t("colCoverage")),
                    bundle.insights().skillGaps().stream()
                            .map(sg -> List.of(
                                    safe(sg.skillName()),
                                    sg.required() ? labels.t("requiredLabel") : labels.t("optionalLabel"),
                                    sg.matchedCandidates() + "/" + sg.totalCandidates(),
                                    sg.coveragePercent() + "%"))
                            .toList(),
                    List.of(false, false, true, true),
                    null,
                    null));
        }

        if (sections.contains(ExportSection.CANDIDATES) && bundle.candidates() != null) {
            List<CandidateExportRow> cRows = prepareCandidateRows(bundle.candidates(), labels, anonymizePii, true);
            tableSections.add(new TableSection(
                    labels.sectionTitle("candidates"),
                    List.of(labels.t("colId"), labels.t("colCandidate"), labels.t("colEmail"), labels.t("colStage"), labels.t("colScore"), labels.t("colWaitHours"), labels.t("colSla")),
                    cRows.stream()
                            .map(c -> List.of(
                                    "#" + c.applicationId(),
                                    c.candidateName(),
                                    c.candidateEmail(),
                                    c.currentStatus(),
                                    c.overallScore() != null ? c.overallScore().toPlainString() : "—",
                                    c.waitingHours() + labels.t("hourUnit"),
                                    c.slaOverdue() ? labels.t("slaOverdue") : labels.t("slaOk")))
                            .toList(),
                    List.of(false, false, false, false, true, true, true),
                    labels.t("noData"),
                    null));
        }

        return AnalyticsOpenPdfRenderer.render(new ReportDocument(
                companyName + " · SmartHire-AI",
                labels.reportTitle("Recruitment Analytics Report"),
                bundle.overview() != null ? bundle.overview().title() : labels.workspaceScopeLabel(),
                anonymizePii ? labels.privacyMaskedBadge() : labels.privacyInternalBadge(),
                meta,
                labels.t("footerConfidential"),
                kpis,
                tableSections));
    }

    private byte[] renderXlsx(
            ReportBundle bundle,
            Set<ExportSection> sections,
            ReportLabels labels,
            String companyName,
            String dateRangeText,
            String generatedAtText,
            boolean anonymizePii) {
        String subtitle = companyName + " | " + labels.dateRangeLabel() + ": " + dateRangeText
                + " | " + labels.generatedAtLabel() + ": " + generatedAtText
                + " | " + (anonymizePii ? labels.privacyMaskedBadge() : labels.privacyInternalBadge());

        List<SheetSpec> sheets = new ArrayList<>();

        if (bundle.overview() != null || bundle.performance() != null) {
            List<List<Object>> summaryRows = new ArrayList<>();
            if (bundle.overview() != null) {
                JobOverviewResponse ov = bundle.overview();
                summaryRows.add(List.of(labels.t("rowJobId"), ov.jobId(), ""));
                summaryRows.add(List.of(labels.t("rowJobTitle"), safe(ov.title()), safe(ov.department())));
                summaryRows.add(List.of(labels.t("rowStatusScreening"), labels.jobStatusLabel(ov.status()), labels.screeningModeLabel(ov.screeningMode())));
                summaryRows.add(List.of(labels.t("rowHeadcount"), ov.hiredCount(), ov.headcount() == null ? "—" : ov.headcount()));
                summaryRows.add(List.of(labels.t("rowPendingOffers"), ov.pendingOfferCount(), ""));
                summaryRows.add(List.of(labels.t("rowAppsRangeAll"), ov.totalApplications(), ov.allTimeApplications()));
                summaryRows.add(List.of(labels.t("rowConvRate"), decimalOrDash(ov.conversionRate()), "%"));
                summaryRows.add(List.of(labels.t("rowAvgOverallScore"), decimalOrDash(ov.averageOverallScore()), "/ 100"));
                summaryRows.add(List.of(labels.t("rowOverdueSla"), ov.overdueCount(), ""));
                summaryRows.add(List.of(labels.t("rowCvsToScreen"), ov.cvsToScreen(), ""));
                summaryRows.add(List.of(labels.t("rowPendingAssessments"), ov.pendingAssessments(), ""));
                summaryRows.add(List.of(labels.t("rowUpcomingInterviews"), ov.upcomingInterviews(), ""));
            }
            if (bundle.performance() != null) {
                for (PerformanceMetric m : bundle.performance().metrics()) {
                    String unit = labels.unitLabel(m.unit());
                    summaryRows.add(List.of(
                            labels.metricLabel(m.code()),
                            m.value() == null ? "—" : m.value(),
                            unit + " (" + labels.t("colTarget") + ": " + (m.target() == null ? "—" : m.target()) + ", " + labels.yesNo(m.achieved()) + ")"));
                }
            }
            sheets.add(new SheetSpec(
                    labels.sheetName("summary"),
                    labels.sectionTitle("overview"),
                    subtitle,
                    List.of(labels.t("colMetric"), labels.t("colValue"), labels.t("colDetail")),
                    summaryRows));
        }

        if (sections.contains(ExportSection.PIPELINE) && bundle.pipeline() != null) {
            PipelineResponse p = bundle.pipeline();
            List<List<Object>> rows = new ArrayList<>();
            Map<String, StageDropOff> dropMap = new HashMap<>();
            if (p.dropOffs() != null) {
                for (StageDropOff d : p.dropOffs()) {
                    dropMap.put(d.stageCode(), d);
                }
            }
            for (PipelineStage st : p.stages()) {
                StageDropOff d = dropMap.get(st.code());
                rows.add(List.of(
                        st.code(),
                        labels.stageLabel(st.code(), st.label()),
                        st.count(),
                        st.reachedCount(),
                        st.conversionRate() == null ? "" : st.conversionRate(),
                        st.avgHoursInStage() == null ? "" : st.avgHoursInStage(),
                        d == null ? 0 : d.rejectedCount(),
                        d == null ? 0 : d.failedCount(),
                        d == null ? 0 : d.withdrawnCount()));
            }
            sheets.add(new SheetSpec(
                    labels.sheetName("pipeline"),
                    labels.sectionTitle("pipeline"),
                    subtitle,
                    List.of(
                            labels.t("colStageCode"),
                            labels.t("colStage"),
                            labels.t("colCurrent"),
                            labels.t("colReached"),
                            labels.t("colConv"),
                            labels.t("colAvgHours"),
                            labels.t("colRejected"),
                            labels.t("colFailed"),
                            labels.t("colWithdrawn")),
                    rows));
        }

        if (sections.contains(ExportSection.QUALITY) && bundle.quality() != null) {
            QualityResponse q = bundle.quality();
            List<List<Object>> rows = new ArrayList<>();
            if (q.sources() != null) {
                for (SourceQuality src : q.sources()) {
                    rows.add(List.of(
                            labels.t("catSource"),
                            labels.sourceLabel(src.code(), src.label()),
                            src.candidateCount(),
                            src.averageQualityScore() == null ? "" : src.averageQualityScore(),
                            src.conversionRate() == null ? "" : src.conversionRate()));
                }
            }
            if (q.scoreDistributions() != null) {
                for (ScoreDistribution dist : q.scoreDistributions()) {
                    rows.add(List.of(
                            labels.t("catScoreDist"),
                            labels.scoreTypeLabel(dist.type()),
                            dist.count(),
                            dist.average() == null ? "" : dist.average(),
                            dist.passRate() == null ? "" : dist.passRate()));
                }
            }
            if (q.trend() != null) {
                for (TrendPoint pt : q.trend()) {
                    rows.add(List.of(
                            labels.t("catTrend"),
                            safe(pt.period()),
                            pt.applications(),
                            pt.score() == null ? "" : pt.score(),
                            pt.hired()));
                }
            }
            sheets.add(new SheetSpec(
                    labels.sheetName("quality"),
                    labels.sectionTitle("quality"),
                    subtitle,
                    List.of(
                            labels.t("colCategory"),
                            labels.t("colLabelPeriod"),
                            labels.t("colVolumeApps"),
                            labels.t("colAvg"),
                            labels.t("colConvPassHired")),
                    rows));
        }

        if (sections.contains(ExportSection.INSIGHTS) && bundle.insights() != null) {
            JobInsightsResponse ins = bundle.insights();
            List<List<Object>> rows = new ArrayList<>();
            if (ins.skillGaps() != null) {
                for (SkillGapItem sg : ins.skillGaps()) {
                    rows.add(List.of(
                            labels.t("catSkillGap"),
                            safe(sg.skillName()),
                            sg.required() ? labels.t("requiredLabel") : labels.t("optionalLabel"),
                            sg.matchedCandidates() + "/" + sg.totalCandidates(),
                            sg.coveragePercent() == null ? "" : sg.coveragePercent() + "%",
                            sg.gapPercent() == null ? "" : sg.gapPercent() + "%"));
                }
            }
            if (ins.lossAnalysis() != null) {
                for (ReasonStat rs : ins.lossAnalysis().rejectReasons()) {
                    rows.add(List.of(labels.t("catRejectReason"), safe(rs.reason()), "", rs.count(), rs.sharePercent() + "%", ""));
                }
                for (ReasonStat rs : ins.lossAnalysis().withdrawReasons()) {
                    rows.add(List.of(labels.t("catWithdrawReason"), safe(rs.reason()), "", rs.count(), rs.sharePercent() + "%", ""));
                }
            }
            if (ins.proctoring() != null) {
                ProctorSummary pr = ins.proctoring();
                rows.add(List.of(
                        labels.t("catProctoring"),
                        labels.t("riskSummaryItem"),
                        pr.totalSubmissions() + " " + labels.t("submissionsUnit"),
                        pr.lowRiskCount() + "/" + pr.mediumRiskCount() + "/" + pr.highRiskCount(),
                        pr.averageRiskScore() == null ? "" : pr.averageRiskScore(),
                        ""));
            }
            if (ins.aiInterviews() != null) {
                AiInterviewSummary ai = ins.aiInterviews();
                rows.add(List.of(
                        labels.t("catAiInterview"),
                        labels.t("aiSummaryItem"),
                        ai.totalSessions() + "/" + ai.completedSessions() + "/" + ai.passedCount(),
                        ai.averageScore() == null ? "" : ai.averageScore(),
                        ai.passingScore() == null ? "" : labels.t("passThreshold") + ai.passingScore(),
                        ""));
            }
            sheets.add(new SheetSpec(
                    labels.sheetName("insights"),
                    labels.sectionTitle("insights"),
                    subtitle,
                    List.of(
                            labels.t("colCategory"),
                            labels.t("colItem"),
                            labels.t("colTypeDetail"),
                            labels.t("colCountRatio"),
                            labels.t("colRateScore"),
                            labels.t("colGapThreshold")),
                    rows));
        }

        if (sections.contains(ExportSection.CANDIDATES) && bundle.candidates() != null) {
            List<CandidateExportRow> cRows = prepareCandidateRows(bundle.candidates(), labels, anonymizePii, false);
            List<List<Object>> rows = cRows.stream()
                    .map(c -> List.<Object>of(
                            c.applicationId(),
                            c.candidateName(),
                            c.candidateEmail(),
                            c.jobTitle(),
                            c.currentStatus(),
                            c.overallScore() == null ? "" : c.overallScore(),
                            c.waitingHours(),
                            c.slaOverdue() ? labels.t("slaOverdue") : labels.t("slaOk"),
                            c.appliedAt() == null ? "" : c.appliedAt()))
                    .toList();
            sheets.add(new SheetSpec(
                    labels.sheetName("candidates"),
                    labels.sectionTitle("candidates"),
                    subtitle,
                    candidateHeaders(labels),
                    rows));
        }

        if (sheets.isEmpty()) {
            sheets.add(new SheetSpec(
                    labels.sheetName("summary"),
                    labels.reportTitle("Recruitment Analytics Report"),
                    subtitle,
                    List.of(labels.t("colInfo")),
                    List.of(List.of(labels.t("noData")))));
        }

        return ExcelExportBuilder.build(sheets);
    }

    private byte[] renderCsv(
            ReportBundle bundle,
            Set<ExportSection> sections,
            ReportLabels labels,
            boolean anonymizePii) {
        if (sections.contains(ExportSection.CANDIDATES) && bundle.candidates() != null) {
            List<CandidateExportRow> cRows = prepareCandidateRows(bundle.candidates(), labels, anonymizePii, false);
            List<List<Object>> rows = cRows.stream()
                    .map(c -> List.<Object>of(
                            c.applicationId(),
                            c.candidateName(),
                            c.candidateEmail(),
                            c.jobTitle(),
                            c.currentStatus(),
                            c.overallScore() == null ? "" : c.overallScore(),
                            c.waitingHours(),
                            c.slaOverdue() ? labels.t("slaOverdue") : labels.t("slaOk"),
                            c.appliedAt() == null ? "" : c.appliedAt()))
                    .toList();
            return CsvExportWriter.write(candidateHeaders(labels), rows);
        }

        if (bundle.pipeline() != null) {
            List<List<Object>> rows = bundle.pipeline().stages().stream()
                    .map(st -> List.<Object>of(
                            st.code(),
                            labels.stageLabel(st.code(), st.label()),
                            st.count(),
                            st.reachedCount(),
                            st.conversionRate() == null ? "" : st.conversionRate(),
                            st.avgHoursInStage() == null ? "" : st.avgHoursInStage()))
                    .toList();
            return CsvExportWriter.write(
                    List.of(
                            labels.t("colStageCode"),
                            labels.t("colStage"),
                            labels.t("colCurrent"),
                            labels.t("colReached"),
                            labels.t("colConv"),
                            labels.t("colAvgHours")),
                    rows);
        }

        return CsvExportWriter.write(
                List.of(labels.t("colNotice")),
                List.of(List.of(labels.t("noTabularData"))));
    }

    private static List<String> candidateHeaders(ReportLabels labels) {
        return List.of(
                labels.t("colApplicationId"),
                labels.t("colCandidate"),
                labels.t("colEmail"),
                labels.t("colJobTitle"),
                labels.t("colStage"),
                labels.t("colScore"),
                labels.t("colWaitHours"),
                labels.t("colSla"),
                labels.t("colAppliedAt"));
    }

    private List<CandidateExportRow> prepareCandidateRows(
            PipelineCandidatesResponse response,
            ReportLabels labels,
            boolean anonymizePii,
            boolean isPdf) {
        if (response == null || response.candidates() == null) return List.of();
        return response.candidates().stream()
                .map(c -> {
                    String name = anonymizePii
                            ? labels.candidateAnonymizedName(c.applicationId())
                            : safe(c.candidateName());
                    // PDF executive reports never expose raw candidate email addresses.
                    String email = (anonymizePii || isPdf)
                            ? labels.maskedEmail(c.candidateEmail(), anonymizePii)
                            : safe(c.candidateEmail());
                    long waitingHours = Math.round(c.waitingMinutes() / 60.0);
                    return new CandidateExportRow(
                            c.applicationId(),
                            name,
                            email,
                            safe(c.jobTitle()),
                            labels.stageLabel(c.currentStatus(), c.currentStatus()),
                            c.overallScore(),
                            waitingHours,
                            c.slaOverdue(),
                            c.appliedAt());
                })
                .toList();
    }

    private static Set<ExportSection> resolveSections(List<ExportSection> requested, boolean hasJobId) {
        EnumSet<ExportSection> set = EnumSet.noneOf(ExportSection.class);
        if (requested == null || requested.isEmpty()) {
            set.add(ExportSection.PIPELINE);
            set.add(ExportSection.QUALITY);
            set.add(ExportSection.PERFORMANCE);
            set.add(ExportSection.CANDIDATES);
            if (hasJobId) {
                set.add(ExportSection.OVERVIEW);
                set.add(ExportSection.INSIGHTS);
            }
            return set;
        }
        set.addAll(requested);
        if (!hasJobId) {
            set.remove(ExportSection.OVERVIEW);
            set.remove(ExportSection.INSIGHTS);
        }
        return set;
    }

    private String resolveCompanyName() {
        if (companyProfileService != null) {
            try {
                CompanyProfileResponse profile = companyProfileService.getProfile();
                if (profile != null && profile.getCompanyName() != null && !profile.getCompanyName().isBlank()) {
                    return profile.getCompanyName();
                }
            } catch (Exception ex) {
                log.debug("Company profile unavailable for export header: {}", ex.getMessage());
            }
        }
        String tenant = TenantContext.getCurrentTenant();
        return (tenant == null || tenant.isBlank()) ? "SmartHire-AI" : tenant;
    }

    private static long computeMaxReached(PipelineResponse pipeline) {
        if (pipeline == null || pipeline.stages() == null || pipeline.stages().isEmpty()) return 1L;
        return Math.max(1L, pipeline.stages().stream()
                .mapToLong(s -> Math.max(s.reachedCount(), s.count()))
                .max()
                .orElse(1L));
    }

    private static String safe(String value) {
        return value == null ? "" : value;
    }

    private static String decimalOrDash(BigDecimal val) {
        return val == null ? "—" : val.toPlainString();
    }

    public record CandidateExportRow(
            long applicationId,
            String candidateName,
            String candidateEmail,
            String jobTitle,
            String currentStatus,
            BigDecimal overallScore,
            long waitingHours,
            boolean slaOverdue,
            Instant appliedAt) {}

    private record ReportBundle(
            JobOverviewResponse overview,
            PipelineResponse pipeline,
            PerformanceResponse performance,
            QualityResponse quality,
            JobInsightsResponse insights,
            PipelineCandidatesResponse candidates) {}
}
