package com.smarthire.common.export;

import java.util.Collections;
import java.util.HashMap;
import java.util.Locale;
import java.util.Map;

/**
 * Resolves report labels from frontend i18n payloads, with minimal English fallbacks for direct API calls.
 */
public final class ReportLabels {
    private static final Map<String, String> EN_FALLBACK = buildEnglishFallback();

    private final String lang;
    private final Map<String, String> labels;

    public ReportLabels(String locale, Map<String, String> clientLabels) {
        this.lang = normalizeLang(locale);
        if (clientLabels == null || clientLabels.isEmpty()) {
            this.labels = Collections.emptyMap();
        } else {
            Map<String, String> copy = new HashMap<>(clientLabels.size());
            clientLabels.forEach((k, v) -> {
                if (k != null && v != null && !v.isBlank()) {
                    copy.put(k, v);
                }
            });
            this.labels = Collections.unmodifiableMap(copy);
        }
    }

    public String lang() {
        return lang;
    }

    public String t(String key) {
        String custom = labels.get(key);
        if (custom != null) return custom;
        return EN_FALLBACK.getOrDefault(key, key);
    }

    public String get(String key, String fallback) {
        String custom = labels.get(key);
        if (custom != null) return custom;
        return EN_FALLBACK.getOrDefault(key, fallback != null ? fallback : key);
    }

    public String reportTitle(String fallback) {
        return get("reportTitle", fallback);
    }

    public String scopeTitle(String fallback) {
        return get("scopeTitle", fallback);
    }

    public String workspaceScopeLabel() {
        return t("workspaceScope");
    }

    public String dateRangeLabel() {
        return t("dateRangeLabel");
    }

    public String generatedAtLabel() {
        return t("generatedAtLabel");
    }

    public String privacyMaskedBadge() {
        return t("privacyMasked");
    }

    public String privacyInternalBadge() {
        return t("privacyInternal");
    }

    public String sectionTitle(String key) {
        return get("section." + key, key);
    }

    public String sheetName(String key) {
        return get("sheet." + key, key);
    }

    public String stageLabel(String code) {
        return stageLabel(code, code);
    }

    public String stageLabel(String code, String fallback) {
        if (code == null) return fallback == null ? "" : fallback;
        return get("stage." + code, fallback != null ? fallback : code);
    }

    public String jobStatusLabel(String status) {
        if (status == null) return "—";
        return get("status." + status, status);
    }

    public String sourceLabel(String code) {
        return sourceLabel(code, code);
    }

    public String sourceLabel(String code, String fallback) {
        if (code == null) return fallback == null ? "" : fallback;
        return get("source." + code, fallback != null && !fallback.isBlank() ? fallback : code);
    }

    public String roleLabel(String role) {
        if (role == null) return "";
        return get("role." + role, role);
    }

    public String screeningModeLabel(String mode) {
        if (mode == null) return "—";
        return get("screening." + mode, mode);
    }

    public String scoreTypeLabel(String type) {
        if (type == null) return "";
        return get("score." + type, type);
    }

    public String metricLabel(String code) {
        if (code == null) return "";
        return get("metric." + code, code);
    }

    public String unitLabel(String unit) {
        if (unit == null) return "";
        return get("unit." + unit, unit);
    }

    public String yesNo(Boolean val) {
        if (val == null) return "—";
        return val ? t("yes") : t("no");
    }

    public String candidateAnonymizedName(long applicationId) {
        return t("candidateAnonPrefix") + applicationId;
    }

    public String maskedEmail(String email, boolean fullMask) {
        return ExportMasking.maskEmail(email, fullMask, t("anonymizedWord"));
    }

    public String adminMaskedEmail(String email, boolean fullMask) {
        return ExportMasking.maskEmail(email, fullMask, t("emailMaskedLabel"));
    }

    private static String normalizeLang(String locale) {
        String normalized = locale == null ? "vi" : locale.trim().toLowerCase(Locale.ROOT);
        if (normalized.startsWith("en")) return "en";
        if (normalized.startsWith("ja")) return "ja";
        return "vi";
    }

    private static Map<String, String> buildEnglishFallback() {
        Map<String, String> m = new HashMap<>();
        m.put("dateRangeLabel", "Period");
        m.put("generatedAtLabel", "Generated at");
        m.put("footerConfidential", "SmartHire-AI · Confidential");
        m.put("footerExecutive", "SmartHire-AI · Executive Analytics");
        m.put("emailMaskedLabel", "Masked");
        m.put("anonymizedWord", "Anonymized");
        m.put("candidateAnonPrefix", "Candidate #");
        m.put("colEmail", "Email");
        m.put("colInfo", "Info");
        m.put("noData", "No data");
        m.put("colNotice", "Notice");
        m.put("noTabularData", "No data for selected sections");
        m.put("privacyMasked", "PII Anonymized (PDPL 2025)");
        m.put("privacyInternal", "Internal Confidential");
        m.put("workspaceScope", "Assigned Jobs Scope");
        m.put("reportTitle", "Recruitment Analytics Report");
        m.put("scopeTitle", "Organization-Wide Executive Summary");
        m.put("yes", "Achieved");
        m.put("no", "Not met");
        m.put("department", "Department");
        m.put("status", "Status");
        m.put("kpiHeadcount", "Headcount");
        m.put("pendingOffers", "Pending Offers");
        m.put("kpiApplications", "Applications");
        m.put("allTime", "All-time");
        m.put("convShort", "Conv");
        m.put("kpiAvgScore", "Avg Overall Score");
        m.put("screeningMode", "Screening");
        m.put("kpiWorkloadSla", "Workload & SLA");
        m.put("slaUnit", "SLA overdue");
        m.put("cvsShort", "CVs");
        m.put("testsShort", "Tests");
        m.put("colStage", "Stage");
        m.put("colStageCode", "Stage Code");
        m.put("colFunnel", "Funnel");
        m.put("colCurrent", "Current");
        m.put("colReached", "Reached");
        m.put("colConv", "Conv (%)");
        m.put("colAvgHours", "Avg Hours");
        m.put("slaAlertsTitle", "SLA Alerts");
        m.put("colOverdue", "Overdue");
        m.put("colOldest", "Oldest");
        m.put("dropOffsTitle", "Stage Drop-Offs");
        m.put("colRejected", "Rejected");
        m.put("colFailed", "Failed");
        m.put("colWithdrawn", "Withdrawn");
        m.put("colMetric", "Metric");
        m.put("colValue", "Value");
        m.put("colTarget", "Target");
        m.put("colDetail", "Detail");
        m.put("tqiLabel", "Talent Quality Index (TQI)");
        m.put("qualityBySource", "Quality by Source");
        m.put("colSource", "Source");
        m.put("colApps", "Apps");
        m.put("colAvg", "Avg");
        m.put("scoreDistributions", "Score Distributions");
        m.put("colRound", "Round");
        m.put("colCount", "Count");
        m.put("colPass", "Pass");
        m.put("colSkill", "Skill");
        m.put("colRequired", "Requirement");
        m.put("requiredLabel", "Required");
        m.put("optionalLabel", "Optional");
        m.put("colGap", "Gap");
        m.put("colMatched", "Matched");
        m.put("colCoverage", "Coverage");
        m.put("proctoringTitle", "Proctoring Summary");
        m.put("aiInterviewTitle", "AI Interview Summary");
        m.put("submissionsLabel", "Submissions");
        m.put("riskTripletLabel", "Low/Med/High Risk");
        m.put("completedLabel", "Completed");
        m.put("passedLabel", "Passed");
        m.put("colId", "ID");
        m.put("colApplicationId", "Application ID");
        m.put("colCandidate", "Candidate");
        m.put("colJobTitle", "Job Title");
        m.put("colScore", "Overall Score");
        m.put("colWaitHours", "Wait (h)");
        m.put("colSla", "SLA Status");
        m.put("colAppliedAt", "Applied At");
        m.put("slaOverdue", "OVERDUE");
        m.put("slaOk", "OK");
        m.put("hourUnit", "h");
        m.put("colCategory", "Category");
        m.put("colLabelPeriod", "Label / Period");
        m.put("colVolumeApps", "Volume / Apps");
        m.put("colConvPassHired", "Conversion / Pass (%) / Hired");
        m.put("colItem", "Item");
        m.put("colTypeDetail", "Type / Detail");
        m.put("colCountRatio", "Count / Ratio");
        m.put("colRateScore", "Rate / Score");
        m.put("colGapThreshold", "Gap / Threshold");
        m.put("catSource", "Source");
        m.put("catScoreDist", "Score Distribution");
        m.put("catTrend", "Trend");
        m.put("catSkillGap", "Skill Gap");
        m.put("catRejectReason", "Reject Reason");
        m.put("catWithdrawReason", "Withdraw Reason");
        m.put("catProctoring", "Proctoring");
        m.put("catAiInterview", "AI Interview");
        m.put("riskSummaryItem", "Risk Summary (Low/Med/High)");
        m.put("submissionsUnit", "submissions");
        m.put("aiSummaryItem", "Sessions / Completed / Passed");
        m.put("passThreshold", "Pass >= ");
        m.put("rowJobId", "Job ID");
        m.put("rowJobTitle", "Job Title & Department");
        m.put("rowStatusScreening", "Status & Screening");
        m.put("rowHeadcount", "Hired / Target Headcount");
        m.put("rowPendingOffers", "Pending Offers");
        m.put("rowAppsRangeAll", "Applications (Range / All-Time)");
        m.put("rowConvRate", "Conversion Rate (%)");
        m.put("rowAvgOverallScore", "Average Overall Score");
        m.put("rowOverdueSla", "Overdue SLA");
        m.put("rowCvsToScreen", "CVs To Screen");
        m.put("rowPendingAssessments", "Pending Assessments");
        m.put("rowUpcomingInterviews", "Upcoming Interviews (48h)");
        m.put("kpiOpenJobs", "Open Jobs");
        m.put("kpiTotalShort", "Total");
        m.put("kpiDraftShort", "Draft");
        m.put("kpiTotalApps", "Total Applications");
        m.put("kpiNewShort", "New");
        m.put("kpiScreeningShort", "Screening");
        m.put("kpiHireRate", "Hire Rate");
        m.put("kpiInterviewsScheduled", "Interviews scheduled");
        m.put("kpiAvgMatchScore", "Avg Match Score");
        m.put("kpiAvgAppsPerJob", "Avg apps / job");
        m.put("colFunnelStage", "Funnel Stage");
        m.put("colCandidatesReached", "Candidates Reached");
        m.put("colPeriod", "Period");
        m.put("colApplications", "Applications");
        m.put("colHires", "Hires");
        m.put("colAvgScore", "Avg Score");
        m.put("emptyJobs", "No jobs in workspace.");
        m.put("colJobId", "Job ID");
        m.put("colDepartment", "Department");
        m.put("colStatus", "Status");
        m.put("colHeadcount", "Headcount");
        m.put("colScreened", "Screened");
        m.put("colInterview", "Interview");
        m.put("colHired", "Hired");
        m.put("colDays", "Days");
        m.put("subCandidateSources", "Candidate Sources");
        m.put("colVolume", "Volume");
        m.put("subScoreDistribution", "Score Distribution");
        m.put("colBucket", "Bucket");
        m.put("emptyTeam", "No active staff members found.");
        m.put("colUserId", "User ID");
        m.put("colStaffMember", "Staff Member");
        m.put("colRole", "Role");
        m.put("colJobs", "Jobs");
        m.put("colApplicants", "Applicants");
        m.put("colInterviewing", "Interviewing");
        m.put("colGroup", "Group");
        m.put("groupKpi", "KPI");
        m.put("groupFunnel", "Funnel Stage");
        m.put("kpiOpenJobsPublished", "Open Jobs (Published)");
        m.put("kpiTotalJobs", "Total Jobs");
        m.put("kpiPausedJobs", "Paused Jobs");
        m.put("kpiDraftJobs", "Draft Jobs");
        m.put("kpiJobsNearDeadline", "Jobs Near Deadline (7d)");
        m.put("kpiNewApplicants", "New Applicants");
        m.put("kpiPendingCvScreening", "Pending CV Screening");
        m.put("kpiInterviewsScheduledLabel", "Interviews Scheduled");
        m.put("kpiTotalAppsRow", "Total Applications");
        m.put("kpiAvgAppsPerOpenJob", "Avg Applications / Open Job");
        m.put("kpiHireRatePct", "Hire Rate (%)");
        m.put("kpiAvgMatchScoreRow", "Avg Match Score");
        m.put("colDimension", "Dimension");
        m.put("colLabelBucket", "Label / Bucket");
        m.put("colCandidateCount", "Candidate Count");
        m.put("dimSource", "Source");
        m.put("dimScoreBucket", "Score Bucket");
        m.put("section.overview", "Overview");
        m.put("section.trends", "Recruitment Activity Trends");
        m.put("section.pipeline", "Pipeline");
        m.put("section.performance", "Performance");
        m.put("section.quality", "Candidate Quality");
        m.put("section.insights", "Insights");
        m.put("section.candidates", "Candidate Roster");
        m.put("section.talent", "Talent Quality");
        m.put("section.team", "Team Workload");
        m.put("sheet.summary", "Summary");
        m.put("sheet.overview", "Overview_KPIs");
        m.put("sheet.trends", "Trends");
        m.put("sheet.pipeline", "Pipeline");
        m.put("sheet.jobsPipeline", "Jobs_Pipeline");
        m.put("sheet.quality", "Quality_Sources");
        m.put("sheet.insights", "Job_Insights");
        m.put("sheet.candidates", "Candidates");
        m.put("sheet.talent", "Talent_Quality");
        m.put("sheet.team", "Team_Workload");
        return Collections.unmodifiableMap(m);
    }
}

