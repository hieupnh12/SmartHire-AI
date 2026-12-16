import type { TranslateFn } from "@/i18n";

const STAGE_KEYS = [
  "TOTAL",
  "NEW",
  "IN_REVIEW",
  "SCREENING",
  "ASSESSMENT",
  "INTERVIEW",
  "ANY_INTERVIEW",
  "HUMAN_INTERVIEW",
  "OFFER",
  "HIRED",
  "REJECTED",
  "FAILED",
  "WITHDRAWN",
] as const;

const JOB_STATUS_KEYS = ["PUBLISHED", "DRAFT", "PAUSED", "CLOSED"] as const;

const SOURCE_KEYS = [
  "CAREER_SITE",
  "DIRECT",
  "REFERRAL",
  "LINKEDIN",
  "IMPORT",
  "MANUAL",
  "UNKNOWN",
] as const;

const ROLE_KEYS = [
  "TENANT_ADMIN",
  "ADMIN",
  "HR",
  "RECRUITER",
  "HIRING_MANAGER",
  "INTERVIEWER",
  "STAFF",
] as const;

function commonReportLabels(t: TranslateFn): Record<string, string> {
  const out: Record<string, string> = {
    dateRangeLabel: t("export.report.dateRangeLabel"),
    generatedAtLabel: t("export.report.generatedAtLabel"),
    footerConfidential: t("export.report.footerConfidential"),
    footerExecutive: t("export.report.footerExecutive"),
    emailMaskedLabel: t("export.report.emailMaskedLabel"),
    anonymizedWord: t("export.report.anonymizedWord"),
    colEmail: t("export.report.colEmail"),
    colInfo: t("export.report.colInfo"),
    noData: t("export.report.noData"),
    colNotice: t("export.report.colNotice"),
    noTabularData: t("export.report.noTabularData"),
  };

  for (const code of STAGE_KEYS) {
    out[`stage.${code}`] = t(`export.report.stages.${code}`);
  }
  for (const status of JOB_STATUS_KEYS) {
    out[`status.${status}`] = t(`export.report.jobStatuses.${status}`);
  }
  for (const source of SOURCE_KEYS) {
    out[`source.${source}`] = t(`export.report.sources.${source}`);
  }
  for (const role of ROLE_KEYS) {
    out[`role.${role}`] = t(`export.report.roles.${role}`);
  }
  return out;
}

const RECRUITER_KEYS = [
  "department",
  "status",
  "kpiHeadcount",
  "pendingOffers",
  "kpiApplications",
  "allTime",
  "convShort",
  "kpiAvgScore",
  "screeningMode",
  "kpiWorkloadSla",
  "slaUnit",
  "cvsShort",
  "testsShort",
  "colStage",
  "colStageCode",
  "colFunnel",
  "colCurrent",
  "colReached",
  "colConv",
  "colAvgHours",
  "slaAlertsTitle",
  "colOverdue",
  "colOldest",
  "dropOffsTitle",
  "colRejected",
  "colFailed",
  "colWithdrawn",
  "colMetric",
  "colValue",
  "colTarget",
  "colDetail",
  "tqiLabel",
  "qualityBySource",
  "colSource",
  "colApps",
  "colAvg",
  "scoreDistributions",
  "colRound",
  "colCount",
  "colPass",
  "colSkill",
  "colRequired",
  "requiredLabel",
  "optionalLabel",
  "colGap",
  "colMatched",
  "colCoverage",
  "proctoringTitle",
  "aiInterviewTitle",
  "submissionsLabel",
  "riskTripletLabel",
  "completedLabel",
  "passedLabel",
  "colId",
  "colApplicationId",
  "colCandidate",
  "colJobTitle",
  "colScore",
  "colWaitHours",
  "colSla",
  "colAppliedAt",
  "slaOverdue",
  "slaOk",
  "hourUnit",
  "colCategory",
  "colLabelPeriod",
  "colVolumeApps",
  "colConvPassHired",
  "colItem",
  "colTypeDetail",
  "colCountRatio",
  "colRateScore",
  "colGapThreshold",
  "catSource",
  "catScoreDist",
  "catTrend",
  "catSkillGap",
  "catRejectReason",
  "catWithdrawReason",
  "catProctoring",
  "catAiInterview",
  "riskSummaryItem",
  "submissionsUnit",
  "aiSummaryItem",
  "passThreshold",
  "rowJobId",
  "rowJobTitle",
  "rowStatusScreening",
  "rowHeadcount",
  "rowPendingOffers",
  "rowAppsRangeAll",
  "rowConvRate",
  "rowAvgOverallScore",
  "rowOverdueSla",
  "rowCvsToScreen",
  "rowPendingAssessments",
  "rowUpcomingInterviews",
  "yes",
  "no",
] as const;

export function buildRecruiterReportLabels(t: TranslateFn): Record<string, string> {
  const base = "recruiter.ops.analytics.export.report";
  const out = commonReportLabels(t);
  out.reportTitle = t(`${base}.title`);
  out.workspaceScope = t(`${base}.workspaceScope`);
  out.privacyMasked = t(`${base}.privacyMasked`);
  out.privacyInternal = t(`${base}.privacyInternal`);
  out.candidateAnonPrefix = t(`${base}.candidateAnonPrefix`);

  for (const key of RECRUITER_KEYS) {
    out[key] = t(`${base}.${key}`);
  }
  for (const sec of ["overview", "pipeline", "performance", "quality", "insights", "candidates"]) {
    out[`section.${sec}`] = t(`${base}.sections.${sec}`);
  }
  for (const sheet of ["summary", "pipeline", "quality", "insights", "candidates"]) {
    out[`sheet.${sheet}`] = t(`${base}.sheets.${sheet}`);
  }
  out["screening.AUTO"] = t(`${base}.screeningAuto`);
  out["screening.MANUAL"] = t(`${base}.screeningManual`);
  out["score.OVERALL"] = t(`${base}.scoreOverall`);
  out["score.CV_MATCH"] = t(`${base}.scoreCvMatch`);
  out["score.ASSESSMENT"] = t(`${base}.scoreAssessment`);
  out["score.AI_INTERVIEW"] = t(`${base}.scoreAiInterview`);
  out["metric.AVG_TIME_TO_HIRE"] = t(`${base}.metricTimeToHire`);
  out["metric.OFFER_ACCEPTANCE_RATE"] = t(`${base}.metricOfferAccept`);
  out["metric.SCREENING_SLA_RATE"] = t(`${base}.metricScreeningSla`);
  out["metric.PIPELINE_CONVERSION"] = t(`${base}.metricPipelineConv`);
  out["unit.days"] = t(`${base}.unitDays`);
  out["unit.hours"] = t(`${base}.unitHours`);
  return out;
}

const ADMIN_KEYS = [
  "kpiOpenJobs",
  "kpiTotalShort",
  "kpiDraftShort",
  "kpiTotalApps",
  "kpiNewShort",
  "kpiScreeningShort",
  "kpiHireRate",
  "kpiInterviewsScheduled",
  "kpiAvgMatchScore",
  "kpiAvgAppsPerJob",
  "colFunnelStage",
  "colCandidatesReached",
  "colPeriod",
  "colApplications",
  "colHires",
  "colAvgScore",
  "emptyJobs",
  "colJobId",
  "colJobTitle",
  "colDepartment",
  "colStatus",
  "colHeadcount",
  "colApps",
  "colScreened",
  "colInterview",
  "colHired",
  "colDays",
  "subCandidateSources",
  "colSource",
  "colVolume",
  "subScoreDistribution",
  "colBucket",
  "colCount",
  "emptyTeam",
  "colUserId",
  "colStaffMember",
  "colRole",
  "colJobs",
  "colApplicants",
  "colInterviewing",
  "colGroup",
  "colMetric",
  "colValue",
  "groupKpi",
  "groupFunnel",
  "kpiOpenJobsPublished",
  "kpiTotalJobs",
  "kpiPausedJobs",
  "kpiDraftJobs",
  "kpiJobsNearDeadline",
  "kpiNewApplicants",
  "kpiPendingCvScreening",
  "kpiInterviewsScheduledLabel",
  "kpiTotalAppsRow",
  "kpiAvgAppsPerOpenJob",
  "kpiHireRatePct",
  "kpiAvgMatchScoreRow",
  "colDimension",
  "colLabelBucket",
  "colCandidateCount",
  "dimSource",
  "dimScoreBucket",
] as const;

export function buildAdminReportLabels(t: TranslateFn): Record<string, string> {
  const base = "tenantAdmin.analytics.export.report";
  const out = commonReportLabels(t);
  out.reportTitle = t(`${base}.title`);
  out.scopeTitle = t(`${base}.scopeTitle`);
  out.privacyMasked = t(`${base}.privacyMasked`);
  out.privacyInternal = t(`${base}.privacyInternal`);

  for (const key of ADMIN_KEYS) {
    out[key] = t(`${base}.${key}`);
  }
  for (const sec of ["overview", "trends", "pipeline", "talent", "team"]) {
    out[`section.${sec}`] = t(`${base}.sections.${sec}`);
    out[`sheet.${sec}`] = t(`${base}.sheets.${sec}`);
  }
  out["sheet.jobsPipeline"] = t(`${base}.sheets.pipeline`);
  return out;
}

