import { useEffect, useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import {
  AlertTriangle,
  ArrowRight,
  ChevronRight,
  Clock3,
  HelpCircle,
  Layers,
  Loader2,
  Timer,
  TrendingDown,
  Users,
  X,
} from "lucide-react";
import { Link } from "react-router-dom";
import { recruiterAnalyticsApi } from "@/api/tenant/recruiterAnalyticsApi";
import { Tooltip } from "@/components/ux/Tooltip";
import { ApplicantAvatar, ApplicantStatusPill } from "@/features/tenant/recruiter/applicants/components/applicantUi";
import { formatNumber, useLocale, useT } from "@/i18n";
import { getApiErrorMessage } from "@/lib/axios";
import { cn } from "@/lib/utils";
import { rangeFilter } from "../hooks/useRecruiterAnalytics";
import type { AnalyticsRange, PipelineData } from "../types/recruiterAnalytics";
import { AnalyticsEmptyState } from "./AnalyticsEmptyState";

type DrilldownSelection = {
  stageCode: string;
  stageLabel: string;
  mode: "STAGE" | "SLA";
  defaultFilter: "ALL" | "CURRENT";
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
  const [selection, setSelection] = useState<DrilldownSelection | null>(null);
  const [stageFilter, setStageFilter] = useState<"ALL" | "CURRENT">("ALL");

  useEffect(() => {
    if (!selection) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setSelection(null);
      }
    };
    document.addEventListener("keydown", handleKeyDown);
    return () => document.removeEventListener("keydown", handleKeyDown);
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
    setSelection({
      stageCode: alert.stageCode,
      stageLabel: label,
      mode: "SLA",
      defaultFilter: "ALL",
    });
  };

  const allCandidates = candidatesQuery.data?.candidates ?? [];
  const visibleCandidates =
    selection?.mode === "STAGE" && stageFilter === "CURRENT"
      ? allCandidates.filter((c) => c.inCurrentStage)
      : allCandidates;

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

      {/* Candidate Drilldown Modal */}
      {selection && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 p-4 backdrop-blur-[1px]"
          role="dialog"
          aria-modal="true"
          aria-label={selection.stageLabel}
          onClick={() => setSelection(null)}
        >
          <div
            className="flex max-h-[85vh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Header */}
            <div className="flex items-start justify-between gap-3 border-b border-slate-100 px-5 py-4">
              <div className="flex items-start gap-3">
                <div
                  className={cn(
                    "mt-0.5 flex size-9 shrink-0 items-center justify-center rounded-xl",
                    selection.mode === "SLA"
                      ? "bg-amber-50 text-amber-600"
                      : "bg-[var(--color-primary-soft)] text-[var(--color-primary)]",
                  )}
                >
                  {selection.mode === "SLA" ? (
                    <AlertTriangle className="size-4.5" aria-hidden="true" />
                  ) : (
                    <Users className="size-4.5" aria-hidden="true" />
                  )}
                </div>
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <h3 className="text-base font-bold text-[#101828]">{selection.stageLabel}</h3>
                    {selection.mode === "SLA" && (
                      <span className="rounded-full bg-amber-100 px-2.5 py-0.5 text-[11px] font-bold text-amber-800">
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
              <button
                type="button"
                onClick={() => setSelection(null)}
                aria-label={t("recruiter.ops.analytics.pipeline.closeModalAria")}
                className="flex size-8 items-center justify-center rounded-lg text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-700 cursor-pointer"
              >
                <X className="size-4" aria-hidden="true" />
              </button>
            </div>

            {/* Filter bar in STAGE mode */}
            {selection.mode === "STAGE" && candidatesQuery.data && (
              <div className="flex flex-wrap items-center gap-2 border-b border-slate-100 bg-slate-50/60 px-5 py-2.5">
                <button
                  type="button"
                  onClick={() => setStageFilter("CURRENT")}
                  className={cn(
                    "rounded-full px-3 py-1 text-xs font-semibold transition-colors cursor-pointer",
                    stageFilter === "CURRENT"
                      ? "bg-[var(--color-primary)] text-white shadow-2xs"
                      : "bg-white text-[#475467] border border-slate-200 hover:bg-slate-50",
                  )}
                >
                  {t("recruiter.ops.analytics.pipeline.filterCurrentOnly", {
                    count: formatNumber(candidatesQuery.data.currentStageCount, {}, locale),
                  })}
                </button>
                <button
                  type="button"
                  onClick={() => setStageFilter("ALL")}
                  className={cn(
                    "rounded-full px-3 py-1 text-xs font-semibold transition-colors cursor-pointer",
                    stageFilter === "ALL"
                      ? "bg-[var(--color-primary)] text-white shadow-2xs"
                      : "bg-white text-[#475467] border border-slate-200 hover:bg-slate-50",
                  )}
                >
                  {t("recruiter.ops.analytics.pipeline.filterReachedAll", {
                    count: formatNumber(candidatesQuery.data.totalCount, {}, locale),
                  })}
                </button>
              </div>
            )}

            {/* Candidate list */}
            <div className="flex-1 overflow-y-auto px-5 py-3">
              {candidatesQuery.isPending ? (
                <div className="flex items-center justify-center gap-2 py-12 text-xs text-[#667085]">
                  <Loader2 className="size-4 animate-spin text-[var(--color-primary)]" />
                  <span>{t("recruiter.ops.common.loading")}</span>
                </div>
              ) : candidatesQuery.isError ? (
                <div className="py-10 text-center text-xs font-medium text-red-600">
                  {getApiErrorMessage(candidatesQuery.error, t("recruiter.ops.analytics.loadError"))}
                </div>
              ) : visibleCandidates.length === 0 ? (
                <div className="py-10 text-center text-sm text-[#667085]">
                  {t("recruiter.ops.analytics.pipeline.modalEmpty")}
                </div>
              ) : (
                <ul className="divide-y divide-slate-100">
                  {visibleCandidates.map((candidate) => {
                    const waitingHours = Math.round(candidate.waitingMinutes / 60);
                    return (
                      <li key={candidate.applicationId}>
                        <Link
                          to={`/recruiter/jobs/${candidate.jobId}/applicants/${candidate.applicationId}`}
                          onClick={() => setSelection(null)}
                          className="group flex flex-wrap items-center justify-between gap-3 rounded-xl px-2 py-3 transition-colors hover:bg-slate-50"
                        >
                          <div className="flex min-w-0 items-center gap-3">
                            <ApplicantAvatar name={candidate.candidateName || "?"} size="md" />
                            <div className="min-w-0">
                              <p className="truncate text-sm font-semibold text-[#101828] group-hover:text-[var(--color-primary)]">
                                {candidate.candidateName}
                              </p>
                              <p className="truncate text-xs text-[#667085]">
                                {candidate.candidateEmail}
                                {!jobId && candidate.jobTitle ? ` · ${candidate.jobTitle}` : ""}
                              </p>
                            </div>
                          </div>

                          <div className="flex flex-wrap items-center gap-2">
                            {candidate.overallScore != null && (
                              <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-semibold text-[#344054] tabular-nums">
                                {t("recruiter.ops.analytics.pipeline.overallScore", {
                                  score: formatNumber(candidate.overallScore, {}, locale),
                                })}
                              </span>
                            )}
                            <ApplicantStatusPill status={candidate.currentStatus} />
                            {candidate.inCurrentStage && (
                              <span
                                className={cn(
                                  "inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-semibold tabular-nums",
                                  candidate.slaOverdue
                                    ? "bg-amber-100 text-amber-800"
                                    : "bg-slate-100 text-[#475467]",
                                )}
                              >
                                <Clock3 className="size-3" aria-hidden="true" />
                                {t("recruiter.ops.analytics.pipeline.waitingHours", {
                                  hours: waitingHours,
                                })}
                              </span>
                            )}
                            <span className="inline-flex items-center gap-1 text-xs font-semibold text-[var(--color-primary)] opacity-85 group-hover:opacity-100">
                              {t("recruiter.ops.analytics.pipeline.viewProfile")}
                              <ArrowRight className="size-3.5 transition-transform group-hover:translate-x-0.5" aria-hidden="true" />
                            </span>
                          </div>
                        </Link>
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>

            {/* Footer */}
            {jobId != null && (
              <div className="flex items-center justify-end border-t border-slate-100 bg-slate-50/70 px-5 py-3">
                <Link
                  to={`/recruiter/jobs/${jobId}/applicants?status=${selection.stageCode}`}
                  onClick={() => setSelection(null)}
                  className="inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--color-primary)] hover:underline"
                >
                  <span>{t("recruiter.ops.analytics.pipeline.openApplicantsPage")}</span>
                  <ArrowRight className="size-3.5" aria-hidden="true" />
                </Link>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
