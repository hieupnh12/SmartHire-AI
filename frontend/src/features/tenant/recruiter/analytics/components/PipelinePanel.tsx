import { useEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import { useQuery } from "@tanstack/react-query";
import {
  AlertTriangle,
  ArrowRight,
  ChevronRight,
  Clock3,
  Download,
  HelpCircle,
  Layers,
  Loader2,
  Search,
  Timer,
  TrendingDown,
  Users,
  X,
} from "lucide-react";
import { Link, useNavigate } from "react-router-dom";
import { recruiterAnalyticsApi } from "@/api/tenant/recruiterAnalyticsApi";
import { Tooltip } from "@/components/ux/Tooltip";
import { ApplicantAvatar, ApplicantStatusPill } from "@/features/tenant/recruiter/applicants/components/applicantUi";
import { formatNumber, useLocale, useT } from "@/i18n";
import { getApiErrorMessage } from "@/lib/axios";
import { downloadBlobFile, extractBlobErrorMessage } from "@/lib/downloadBlob";
import { buildRecruiterReportLabels } from "@/lib/exportReportLabels";
import { getTenantIdFromWindow } from "@/lib/tenant";
import { getTenantTheme, getTenantThemeStyle } from "@/lib/tenantTheme";
import { cn } from "@/lib/utils";
import { toast } from "@/stores/toastStore";
import { rangeFilter } from "../hooks/useRecruiterAnalytics";
import type { AnalyticsRange, PipelineData } from "../types/recruiterAnalytics";
import { AnalyticsEmptyState } from "./AnalyticsEmptyState";

type DrilldownSelection = {
  stageCode: string;
  stageLabel: string;
  mode: "STAGE" | "SLA";
  defaultFilter: "ALL" | "CURRENT";
  slaHours?: number;
  slaCount?: number;
};

export function PipelinePanel({
  data,
  jobId,
  range = "LAST_30_DAYS",
}: {
  data: PipelineData;
  jobId?: number;
  range?: AnalyticsRange;
}) {
  const t = useT();
  const locale = useLocale();
  const navigate = useNavigate();
  const [selection, setSelection] = useState<DrilldownSelection | null>(null);
  const [stageFilter, setStageFilter] = useState<"ALL" | "CURRENT">("ALL");
  const [searchQuery, setSearchQuery] = useState("");
  const [exportingStage, setExportingStage] = useState(false);

  const tenantTheme = getTenantTheme(getTenantIdFromWindow() ?? "acme");
  const tenantThemeStyle = getTenantThemeStyle(tenantTheme);

  useEffect(() => {
    if (!selection) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setSelection(null);
      }
    };
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [selection]);

  const filter = useMemo(() => rangeFilter(range, new Date(), jobId), [range, jobId]);

  const candidatesQuery = useQuery({
    queryKey: [
      "recruiter-analytics",
      "pipeline-candidates",
      jobId ?? null,
      range,
      selection?.stageCode ?? null,
      selection?.mode ?? null,
    ],
    queryFn: () =>
      recruiterAnalyticsApi.pipelineCandidates({
        ...filter,
        stageCode: selection!.stageCode,
        mode: selection!.mode,
      }),
    enabled: Boolean(selection),
    staleTime: 30_000,
  });

  if (!data.totalCandidates) {
    return <AnalyticsEmptyState>{t("recruiter.ops.analytics.pipelineEmpty")}</AnalyticsEmptyState>;
  }

  const maxReached = Math.max(...data.stages.map((s) => Math.max(s.reachedCount ?? s.count, s.count)), 1);
  const dropOffs = data.dropOffs ?? [];
  const totalDropOff = dropOffs.reduce((sum, item) => sum + item.totalDropOff, 0);

  const stageLabel = (code: string, fallback: string) => {
    const key = `recruiter.ops.analytics.stageLabels.${code}`;
    const resolved = t(key);
    return resolved === key ? fallback : resolved;
  };

  const formatDuration = (hours: number | null | undefined) => {
    if (hours == null) return null;
    if (hours >= 24) {
      const days = Number((hours / 24).toFixed(1));
      return t("recruiter.ops.analytics.pipeline.durationDays", {
        value: formatNumber(days, {}, locale),
      });
    }
    return t("recruiter.ops.analytics.pipeline.durationHours", {
      value: formatNumber(hours, {}, locale),
    });
  };

  const openStageDrilldown = (stage: PipelineData["stages"][number]) => {
    const label = stageLabel(stage.code, stage.label);
    const defaultFilter = stage.count > 0 ? "CURRENT" : "ALL";
    setStageFilter(defaultFilter);
    setSearchQuery("");
    setSelection({
      stageCode: stage.code,
      stageLabel: label,
      mode: "STAGE",
      defaultFilter,
    });
  };

  const openSlaDrilldown = (alert: PipelineData["slaAlerts"][number]) => {
    const label = stageLabel(alert.stageCode, alert.stageLabel);
    setStageFilter("ALL");
    setSearchQuery("");
    setSelection({
      stageCode: alert.stageCode,
      stageLabel: label,
      mode: "SLA",
      defaultFilter: "ALL",
      slaHours: Math.round(alert.thresholdMinutes / 60),
      slaCount: alert.candidateCount,
    });
  };

  const allCandidates = candidatesQuery.data?.candidates ?? [];
  const stageFilteredCandidates =
    selection?.mode === "STAGE" && stageFilter === "CURRENT"
      ? allCandidates.filter((c) => c.inCurrentStage)
      : allCandidates;
  const trimmedSearch = searchQuery.trim().toLowerCase();
  const visibleCandidates = trimmedSearch
    ? stageFilteredCandidates.filter(
        (c) =>
          c.candidateName?.toLowerCase().includes(trimmedSearch) ||
          c.candidateEmail?.toLowerCase().includes(trimmedSearch) ||
          c.jobTitle?.toLowerCase().includes(trimmedSearch),
      )
    : stageFilteredCandidates;

  return (
    <div className="space-y-4">
      <div className="grid gap-4 lg:grid-cols-[1.25fr_0.75fr]">
        {/* 1. Phễu tuyển dụng 7 vòng */}
        <div className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-2xs">
          <div className="mb-4 flex items-center justify-between border-b border-slate-100 pb-3">
            <div className="flex items-center gap-2">
              <Layers className="size-4 text-[var(--color-primary)]" aria-hidden="true" />
              <h2 className="text-sm font-bold text-[#101828]">
                {t("recruiter.ops.analytics.funnelTitle")}
              </h2>
              <Tooltip content={t("recruiter.ops.analytics.funnelTooltip")} side="top">
                <button
                  type="button"
                  aria-label={t("recruiter.ops.analytics.funnelTitle")}
                  className="inline-flex cursor-help items-center text-slate-400 transition-colors hover:text-[var(--color-primary)] focus-visible:text-[var(--color-primary)] focus-visible:outline-none"
                >
                  <HelpCircle className="size-4" aria-hidden="true" />
                </button>
              </Tooltip>
            </div>
            <span className="text-xs font-medium text-[#475467]">
              {t("recruiter.ops.analytics.totalCandidatesPrefix")}{" "}
              <strong className="font-semibold text-[#101828]">
                {formatNumber(data.totalCandidates, {}, locale)}
              </strong>{" "}
              {t("recruiter.ops.analytics.totalCandidatesSuffix")}
            </span>
          </div>

          <div className="space-y-2.5">
            {data.stages.map((stage) => {
              const reached = stage.reachedCount ?? stage.count;
              const percent = Math.max(reached > 0 ? 6 : 0, Math.round((reached / maxReached) * 100));
              const durationLabel = formatDuration(stage.avgHoursInStage);
              const clickable = reached > 0;

              return (
                <button
                  key={stage.code}
                  type="button"
                  disabled={!clickable}
                  onClick={() => clickable && openStageDrilldown(stage)}
                  title={clickable ? t("recruiter.ops.analytics.pipeline.clickToViewCandidates") : undefined}
                  className={cn(
                    "group w-full space-y-1.5 rounded-xl p-1.5 -mx-1.5 text-left transition-colors",
                    clickable
                      ? "cursor-pointer hover:bg-slate-50/90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--color-primary)]/30"
                      : "cursor-default",
                  )}
                >
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                    <div className="flex items-center gap-2">
                      <span className="font-semibold text-[#101828] group-hover:text-[var(--color-primary)] transition-colors">
                        {stageLabel(stage.code, stage.label)}
                      </span>
                      {durationLabel && (
                        <span className="inline-flex items-center gap-1 rounded-full bg-slate-100 px-2 py-0.5 text-xs font-medium text-[#475467]">
                          <Clock3 className="size-3" aria-hidden="true" />
                          {t("recruiter.ops.analytics.pipeline.avgTimeInStage", { duration: durationLabel })}
                        </span>
                      )}
                      {clickable && (
                        <ChevronRight
                          className="size-3.5 text-slate-300 opacity-0 transition-all group-hover:translate-x-0.5 group-hover:text-[var(--color-primary)] group-hover:opacity-100"
                          aria-hidden="true"
                        />
                      )}
                    </div>
                    <div className="flex items-center gap-2.5 tabular-nums">
                      <span className="text-xs text-[#667085]">
                        {t("recruiter.ops.analytics.pipeline.stageActiveCount", {
                          count: formatNumber(stage.count, {}, locale),
                        })}
                      </span>
                      {stage.conversionRate != null && (
                        <Tooltip content={t("recruiter.ops.analytics.conversionTooltip")} side="top">
                          <span
                            onClick={(e) => e.stopPropagation()}
                            className="inline-flex cursor-help items-center gap-1 font-semibold text-[var(--color-primary)]"
                          >
                            <span>{formatNumber(stage.conversionRate, {}, locale)}%</span>
                            <HelpCircle className="size-3.5 text-slate-400" aria-hidden="true" />
                          </span>
                        </Tooltip>
                      )}
                      <strong className="min-w-6 text-right text-sm font-bold text-[#101828]">
                        {formatNumber(reached, {}, locale)}
                      </strong>
                    </div>
                  </div>

                  <div className="h-6 w-full rounded-lg bg-slate-100 p-0.5">
                    {reached > 0 && (
                      <div
                        className="flex h-full min-w-6 items-center rounded-md bg-[var(--color-primary)] px-2 text-xs font-semibold text-white transition-all duration-300 group-hover:brightness-105"
                        style={{ width: `${percent}%` }}
                      >
                        {formatNumber(reached, {}, locale)}
                      </div>
                    )}
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        {/* 2. Cảnh báo SLA */}
        <div className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-2xs">
          <div className="mb-4 flex items-center justify-between border-b border-slate-100 pb-3">
            <div className="flex items-center gap-2">
              <Timer className="size-4 text-amber-600" aria-hidden="true" />
              <h2 className="text-sm font-bold text-[#101828]">
                {t("recruiter.ops.analytics.slaTitle")}
              </h2>
              <Tooltip content={t("recruiter.ops.analytics.slaTooltip")} side="top">
                <button
                  type="button"
                  aria-label={t("recruiter.ops.analytics.slaTitle")}
                  className="inline-flex cursor-help items-center text-slate-400 transition-colors hover:text-amber-600 focus-visible:text-amber-600 focus-visible:outline-none"
                >
                  <HelpCircle className="size-4" aria-hidden="true" />
                </button>
              </Tooltip>
            </div>
            <span className="text-xs font-medium text-[#667085]">
              {t("recruiter.ops.analytics.slaAlertCount", { count: data.slaAlerts.length })}
            </span>
          </div>

          {data.slaAlerts.length === 0 ? (
            <div className="py-10 text-center text-sm text-[#475467]">
              <p className="font-medium text-emerald-700">{t("recruiter.ops.analytics.slaAllClear")}</p>
            </div>
          ) : (
            <div className="space-y-2.5">
              {data.slaAlerts.map((alert) => (
                <button
                  key={alert.stageCode}
                  type="button"
                  onClick={() => openSlaDrilldown(alert)}
                  title={t("recruiter.ops.analytics.pipeline.clickToViewCandidates")}
                  className="group flex w-full cursor-pointer items-center justify-between gap-3 rounded-xl border border-amber-200 bg-amber-50/40 p-3 text-left text-xs transition-all hover:border-amber-300 hover:bg-amber-50/80 hover:shadow-2xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400/50"
                >
                  <div>
                    <div className="flex items-center gap-1.5">
                      <AlertTriangle className="size-4 shrink-0 text-amber-600" aria-hidden="true" />
                      <strong className="text-sm font-semibold text-[#101828] group-hover:text-amber-900">
                        {stageLabel(alert.stageCode, alert.stageLabel)}
                      </strong>
                    </div>
                    <p className="mt-1 text-xs text-[#475467]">
                      {t("recruiter.ops.analytics.slaWaitingSummary", {
                        count: alert.candidateCount,
                        hours: Math.round(alert.thresholdMinutes / 60),
                      })}
                    </p>
                  </div>

                  <div className="flex shrink-0 items-center gap-1.5 text-right">
                    <span className="rounded-full bg-amber-100 px-2.5 py-1 text-xs font-bold text-amber-800">
                      {t("recruiter.ops.analytics.slaWaitingHours", {
                        hours: Math.round(alert.oldestWaitingMinutes / 60),
                      })}
                    </span>
                    <ChevronRight
                      className="size-4 text-amber-500 transition-transform group-hover:translate-x-0.5"
                      aria-hidden="true"
                    />
                  </div>
                </button>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* 3. Rớt & rút đơn theo vòng */}
      <div className="overflow-hidden rounded-2xl border border-slate-200/80 bg-white shadow-2xs">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 px-5 py-3.5">
          <div className="flex items-center gap-2">
            <TrendingDown className="size-4 text-rose-600" aria-hidden="true" />
            <div>
              <h2 className="text-sm font-bold text-[#101828]">
                {t("recruiter.ops.analytics.pipeline.dropOffTitle")}
              </h2>
              <p className="text-xs text-[#667085]">
                {t("recruiter.ops.analytics.pipeline.dropOffSubtitle")}
              </p>
            </div>
          </div>
          <span className="rounded-full bg-rose-50 px-2.5 py-1 text-xs font-semibold text-rose-700 tabular-nums">
            {t("recruiter.ops.analytics.pipeline.dropOffTotal", {
              count: formatNumber(totalDropOff, {}, locale),
            })}
          </span>
        </div>

        {totalDropOff === 0 ? (
          <div className="px-5 py-8 text-center text-sm text-[#667085]">
            {t("recruiter.ops.analytics.pipeline.dropOffEmpty")}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[520px] text-left text-sm">
              <thead className="border-b border-slate-100 bg-slate-50/70 text-xs font-semibold text-[#475467]">
                <tr>
                  <th scope="col" className="px-5 py-3">{t("recruiter.ops.analytics.pipeline.colStage")}</th>
                  <th scope="col" className="px-3 py-3 text-right">{t("recruiter.ops.analytics.pipeline.colRejected")}</th>
                  <th scope="col" className="px-3 py-3 text-right">{t("recruiter.ops.analytics.pipeline.colFailed")}</th>
                  <th scope="col" className="px-3 py-3 text-right">{t("recruiter.ops.analytics.pipeline.colWithdrawn")}</th>
                  <th scope="col" className="px-5 py-3 text-right">{t("recruiter.ops.analytics.pipeline.colDropTotal")}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-xs">
                {dropOffs.map((row) => (
                  <tr key={row.stageCode} className="transition-colors hover:bg-slate-50/60">
                    <td className="px-5 py-3 text-sm font-semibold text-[#101828]">
                      {stageLabel(row.stageCode, row.stageLabel)}
                    </td>
                    <td className="px-3 py-3 text-right tabular-nums text-[#475467]">
                      {formatNumber(row.rejectedCount, {}, locale)}
                    </td>
                    <td className="px-3 py-3 text-right tabular-nums text-[#475467]">
                      {formatNumber(row.failedCount, {}, locale)}
                    </td>
                    <td className="px-3 py-3 text-right tabular-nums text-[#475467]">
                      {formatNumber(row.withdrawnCount, {}, locale)}
                    </td>
                    <td className="px-5 py-3 text-right text-sm font-bold tabular-nums text-rose-700">
                      {formatNumber(row.totalDropOff, {}, locale)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Candidate Drilldown Modal (Portaled to document.body to stay viewport-fixed) */}
      {selection && createPortal(
        <div
          className="tenant-workspace-theme fixed inset-0 z-[80] flex items-center justify-center bg-slate-950/50 p-4 backdrop-blur-[2px] animate-in fade-in duration-150 sm:p-6"
          style={tenantThemeStyle}
          role="dialog"
          aria-modal="true"
          aria-labelledby="pipeline-drilldown-title"
          data-lenis-prevent
          onClick={() => setSelection(null)}
        >
          <div
            className="flex max-h-[min(86vh,720px)] w-full max-w-4xl flex-col overflow-hidden rounded-2xl border border-slate-200/90 bg-white shadow-[0_24px_64px_-16px_rgba(15,23,42,0.3)] animate-in zoom-in-95 duration-150"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Header */}
            <div className="flex items-start justify-between gap-4 border-b border-slate-100 bg-white px-6 py-4">
              <div className="flex items-start gap-3.5">
                <div
                  className={cn(
                    "mt-0.5 flex size-10 shrink-0 items-center justify-center rounded-xl border",
                    selection.mode === "SLA"
                      ? "border-amber-200/80 bg-amber-50 text-amber-600"
                      : "border-[var(--color-primary)]/20 bg-[var(--color-primary-soft)] text-[var(--color-primary)]",
                  )}
                >
                  {selection.mode === "SLA" ? (
                    <AlertTriangle className="size-5" aria-hidden="true" />
                  ) : (
                    <Users className="size-5" aria-hidden="true" />
                  )}
                </div>
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <h3 id="pipeline-drilldown-title" className="text-base font-bold text-[#101828]">
                      {selection.stageLabel}
                    </h3>
                    {selection.mode === "SLA" && (
                      <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-2.5 py-0.5 text-[11px] font-bold text-amber-800">
                        <Timer className="size-3" aria-hidden="true" />
                        {t("recruiter.ops.analytics.pipeline.slaOverdueBadge")}
                      </span>
                    )}
                  </div>
                  <p className="mt-0.5 text-xs text-[#667085]">
                    {selection.mode === "SLA"
                      ? t("recruiter.ops.analytics.pipeline.modalSlaSubtitle")
                      : t("recruiter.ops.analytics.pipeline.modalStageSubtitle")}
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-2">
                {!candidatesQuery.isPending && (candidatesQuery.data?.candidates.length ?? 0) > 0 && (
                  <button
                    type="button"
                    disabled={exportingStage}
                    onClick={async () => {
                      setExportingStage(true);
                      try {
                        const { blob, filename } = await recruiterAnalyticsApi.exportReport({
                          ...filter,
                          format: "XLSX",
                          sections: ["CANDIDATES"],
                          stageCode: selection.stageCode,
                          stageMode: selection.mode,
                          anonymizePii: true,
                          locale,
                          labels: buildRecruiterReportLabels(t),
                        });
                        downloadBlobFile(blob, filename);
                        toast.success(t("export.successToast"));
                      } catch (err) {
                        const msg = await extractBlobErrorMessage(err, t("export.errorToast"));
                        toast.error(msg);
                      } finally {
                        setExportingStage(false);
                      }
                    }}
                    className="inline-flex h-8 items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 text-xs font-semibold text-[#101828] transition-colors hover:border-[var(--color-primary)] hover:text-[var(--color-primary)] disabled:opacity-50 cursor-pointer"
                  >
                    {exportingStage ? (
                      <Loader2 className="size-3.5 animate-spin" aria-hidden="true" />
                    ) : (
                      <Download className="size-3.5" aria-hidden="true" />
                    )}
                    {t("recruiter.ops.analytics.export.quickExcelBtn")}
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setSelection(null)}
                  aria-label={t("recruiter.ops.analytics.pipeline.closeModalAria")}
                  className="flex size-8 shrink-0 items-center justify-center rounded-xl border border-transparent text-slate-400 transition-colors hover:border-slate-200 hover:bg-slate-50 hover:text-slate-700 cursor-pointer"
                >
                  <X className="size-4" aria-hidden="true" />
                </button>
              </div>
            </div>

            {/* Filter & Search Toolbar */}
            <div className="flex flex-col gap-2.5 border-b border-slate-100 bg-slate-50/75 px-6 py-3 sm:flex-row sm:items-center sm:justify-between">
              {selection.mode === "STAGE" ? (
                <div className="inline-flex w-fit items-center rounded-xl border border-slate-200/80 bg-white p-1 shadow-2xs">
                  <button
                    type="button"
                    onClick={() => setStageFilter("CURRENT")}
                    className={cn(
                      "rounded-lg px-3 py-1.5 text-xs font-semibold transition-all cursor-pointer",
                      stageFilter === "CURRENT"
                        ? "bg-[var(--color-primary)] text-white shadow-xs"
                        : "text-[#475467] hover:text-[#101828]",
                    )}
                  >
                    {t("recruiter.ops.analytics.pipeline.filterCurrentOnly", {
                      count: formatNumber(candidatesQuery.data?.currentStageCount ?? 0, {}, locale),
                    })}
                  </button>
                  <button
                    type="button"
                    onClick={() => setStageFilter("ALL")}
                    className={cn(
                      "rounded-lg px-3 py-1.5 text-xs font-semibold transition-all cursor-pointer",
                      stageFilter === "ALL"
                        ? "bg-[var(--color-primary)] text-white shadow-xs"
                        : "text-[#475467] hover:text-[#101828]",
                    )}
                  >
                    {t("recruiter.ops.analytics.pipeline.filterReachedAll", {
                      count: formatNumber(candidatesQuery.data?.totalCount ?? 0, {}, locale),
                    })}
                  </button>
                </div>
              ) : (
                <div className="inline-flex items-center gap-2 rounded-xl border border-amber-200/80 bg-amber-50/70 px-3 py-1.5 text-xs font-semibold text-amber-900">
                  <Clock3 className="size-3.5 text-amber-600" aria-hidden="true" />
                  <span>
                    {t("recruiter.ops.analytics.pipeline.thresholdSummary", {
                      hours: selection.slaHours ?? 24,
                      count: formatNumber(candidatesQuery.data?.totalCount ?? selection.slaCount ?? 0, {}, locale),
                    })}
                  </span>
                </div>
              )}

              <div className="relative w-full sm:w-64">
                <Search className="pointer-events-none absolute left-3 top-1/2 size-3.5 -translate-y-1/2 text-slate-400" aria-hidden="true" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder={t("recruiter.ops.analytics.pipeline.searchPlaceholder")}
                  className="h-8 w-full rounded-xl border border-slate-200 bg-white pl-8 pr-7 text-xs text-[#101828] placeholder:text-slate-400 focus:border-[var(--color-primary)] focus:outline-none focus:ring-2 focus:ring-[var(--color-primary)]/15"
                />
                {searchQuery && (
                  <button
                    type="button"
                    onClick={() => setSearchQuery("")}
                    aria-label={t("recruiter.ops.analytics.pipeline.closeModalAria")}
                    className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 cursor-pointer"
                  >
                    <X className="size-3.5" aria-hidden="true" />
                  </button>
                )}
              </div>
            </div>

            {/* Structured Candidate Table */}
            <div className="flex-1 overflow-y-auto overscroll-contain">
              {candidatesQuery.isPending ? (
                <div className="flex flex-col items-center justify-center gap-2.5 py-16 text-xs text-[#667085]">
                  <Loader2 className="size-5 animate-spin text-[var(--color-primary)]" />
                  <span>{t("recruiter.ops.common.loading")}</span>
                </div>
              ) : candidatesQuery.isError ? (
                <div className="px-6 py-14 text-center text-xs font-medium text-red-600">
                  {getApiErrorMessage(candidatesQuery.error, t("recruiter.ops.analytics.loadError"))}
                </div>
              ) : visibleCandidates.length === 0 ? (
                <div className="flex flex-col items-center justify-center gap-2 px-6 py-14 text-center">
                  <div className="flex size-10 items-center justify-center rounded-full bg-slate-100 text-slate-400">
                    <Users className="size-5" aria-hidden="true" />
                  </div>
                  <p className="text-sm font-medium text-[#475467]">
                    {t("recruiter.ops.analytics.pipeline.modalEmpty")}
                  </p>
                </div>
              ) : (
                <table className="w-full border-collapse text-left">
                  <thead className="sticky top-0 z-10 border-b border-slate-200/80 bg-slate-50/95 text-[11px] font-semibold uppercase tracking-wider text-[#667085] backdrop-blur-xs">
                    <tr>
                      <th scope="col" className="py-2.5 pl-6 pr-3">
                        {t("recruiter.ops.analytics.pipeline.colCandidate")}
                      </th>
                      <th scope="col" className="px-3 py-2.5 text-center">
                        {t("recruiter.ops.analytics.pipeline.colScore")}
                      </th>
                      <th scope="col" className="px-3 py-2.5">
                        {t("recruiter.ops.analytics.pipeline.colStatus")}
                      </th>
                      <th scope="col" className="px-3 py-2.5">
                        {t("recruiter.ops.analytics.pipeline.colWaiting")}
                      </th>
                      <th scope="col" className="py-2.5 pl-3 pr-6 text-right">
                        <span className="sr-only">{t("recruiter.ops.analytics.pipeline.viewProfile")}</span>
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 text-sm">
                    {visibleCandidates.map((candidate) => {
                      const waitingHours = Math.round(candidate.waitingMinutes / 60);
                      const detailUrl = `/recruiter/jobs/${candidate.jobId}/applicants/${candidate.applicationId}`;
                      return (
                        <tr
                          key={candidate.applicationId}
                          onClick={() => {
                            setSelection(null);
                            navigate(detailUrl);
                          }}
                          className="group cursor-pointer transition-colors hover:bg-slate-50/90"
                        >
                          <td className="py-3 pl-6 pr-3">
                            <div className="flex min-w-0 items-center gap-3">
                              <ApplicantAvatar name={candidate.candidateName || "?"} size="md" />
                              <div className="min-w-0">
                                <p className="truncate font-semibold text-[#101828] group-hover:text-[var(--color-primary)] transition-colors">
                                  {candidate.candidateName}
                                </p>
                                <p className="truncate text-xs text-[#667085]">
                                  {candidate.candidateEmail}
                                  {!jobId && candidate.jobTitle ? ` · ${candidate.jobTitle}` : ""}
                                </p>
                              </div>
                            </div>
                          </td>
                          <td className="px-3 py-3 text-center tabular-nums">
                            {candidate.overallScore != null ? (
                              <span className="inline-flex min-w-[3.25rem] items-center justify-center rounded-lg bg-slate-100 px-2 py-1 text-xs font-bold text-[#101828]">
                                {formatNumber(candidate.overallScore, {}, locale)}
                              </span>
                            ) : (
                              <span className="text-xs text-slate-400">—</span>
                            )}
                          </td>
                          <td className="px-3 py-3">
                            <ApplicantStatusPill status={candidate.currentStatus} />
                          </td>
                          <td className="px-3 py-3 tabular-nums">
                            {candidate.inCurrentStage ? (
                              <span
                                className={cn(
                                  "inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-semibold whitespace-nowrap",
                                  candidate.slaOverdue
                                    ? "bg-amber-100 text-amber-800"
                                    : "bg-slate-100 text-[#475467]",
                                )}
                              >
                                <Clock3 className="size-3" aria-hidden="true" />
                                {t("recruiter.ops.analytics.pipeline.waitingHours", { hours: waitingHours })}
                              </span>
                            ) : (
                              <span className="inline-flex items-center rounded-full bg-emerald-50 px-2.5 py-0.5 text-xs font-medium text-emerald-700 whitespace-nowrap">
                                {t("recruiter.ops.analytics.pipeline.passedStageBadge")}
                              </span>
                            )}
                          </td>
                          <td className="py-3 pl-3 pr-6 text-right">
                            <Link
                              to={detailUrl}
                              onClick={(e) => {
                                e.stopPropagation();
                                setSelection(null);
                              }}
                              className="inline-flex items-center gap-1 rounded-lg border border-slate-200/80 bg-white px-2.5 py-1.5 text-xs font-semibold text-[#344054] shadow-2xs transition-all group-hover:border-[var(--color-primary)]/40 group-hover:bg-[var(--color-primary-soft)] group-hover:text-[var(--color-primary)] whitespace-nowrap"
                            >
                              <span>{t("recruiter.ops.analytics.pipeline.viewProfile")}</span>
                              <ArrowRight className="size-3.5 transition-transform group-hover:translate-x-0.5" aria-hidden="true" />
                            </Link>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              )}
            </div>

            {/* Footer */}
            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 bg-slate-50/75 px-6 py-3">
              <span className="text-xs font-medium text-[#667085] tabular-nums">
                {t("recruiter.ops.analytics.pipeline.showingCandidatesCount", {
                  visible: formatNumber(visibleCandidates.length, {}, locale),
                  total: formatNumber(stageFilteredCandidates.length, {}, locale),
                })}
              </span>
              <div className="flex items-center gap-3">
                {jobId != null && (
                  <Link
                    to={`/recruiter/jobs/${jobId}/applicants?status=${selection.stageCode}`}
                    onClick={() => setSelection(null)}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-[var(--color-primary)] px-3.5 py-1.5 text-xs font-semibold text-white shadow-2xs transition-colors hover:bg-[var(--color-primary-hover)]"
                  >
                    <span>{t("recruiter.ops.analytics.pipeline.openApplicantsPage")}</span>
                    <ArrowRight className="size-3.5" aria-hidden="true" />
                  </Link>
                )}
                <button
                  type="button"
                  onClick={() => setSelection(null)}
                  className="inline-flex items-center rounded-xl border border-slate-200 bg-white px-3.5 py-1.5 text-xs font-semibold text-[#344054] transition-colors hover:bg-slate-50 cursor-pointer"
                >
                  {t("recruiter.ops.analytics.pipeline.closeBtn")}
                </button>
              </div>
            </div>
          </div>
        </div>,
        document.body,
      )}
    </div>
  );
}
