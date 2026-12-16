import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  AlertTriangle,
  ArrowRight,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Eye,
  FilterX,
  Search,
  SlidersHorizontal,
  Sparkles,
} from "lucide-react";
import { useDeferredValue, useEffect, useMemo, useRef, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { jobApi } from "@/api/tenant/jobApi";
import { matchingApi } from "@/api/tenant/matchingApi";
import { useAuthStore } from "@/features/tenant/auth/stores/authStore";
import { formatNumber, useLocale, useT, type TranslateFn } from "@/i18n";
import { getApiErrorMessage } from "@/lib/axios";
import { queryKeys } from "@/lib/query-keys";
import { getTenantIdFromWindow } from "@/lib/tenant";
import { LoadingState, Skeleton } from "@/components/ux/Skeleton";
import { keepPreviousForScope, TableRefreshBar } from "@/components/ux/TableRefresh";
import { cn } from "@/lib/utils";
import { toast } from "@/stores/toastStore";
import { useUiStore } from "@/stores/uiStore";
import { getRankingPreview, PREVIEW_JOB_ID } from "../data/rankingPreview";
import { applicationStatusLabel, button, getRankingLabel, scoreText } from "../components/rankingUi";
import { useRankingStore } from "../stores/useRankingStore";
import type { RankingConfig, RankingPage as RankingPageType, RankingRow, RankingSummary } from "../types/ranking";

const terminal = new Set(["REJECTED", "WITHDRAWN", "HIRED"]);
const componentScore = (row: RankingRow, key: string) =>
  row.result.components.find((part) => part.key === key)?.score ?? null;

function useAnimatedNumber(target: number | null | undefined, decimals = 0): number | null {
  const [display, setDisplay] = useState<number | null>(target ?? null);
  const currentRef = useRef<number>(target ?? 0);

  useEffect(() => {
    if (target == null) {
      setDisplay(null);
      return;
    }
    const reduced = typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (reduced) {
      currentRef.current = target;
      setDisplay(target);
      return;
    }

    const startVal = currentRef.current;
    const diff = target - startVal;
    if (Math.abs(diff) < 0.01) {
      currentRef.current = target;
      setDisplay(target);
      return;
    }

    const duration = 480;
    let startTime: number | null = null;
    let rafId = 0;

    const tick = (now: number) => {
      if (startTime === null) startTime = now;
      const progress = Math.min(1, (now - startTime) / duration);
      const eased = 1 - Math.pow(1 - progress, 3);
      const next = startVal + diff * eased;
      currentRef.current = next;
      const factor = Math.pow(10, decimals);
      setDisplay(progress >= 1 ? target : Math.round(next * factor) / factor);
      if (progress < 1) rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [decimals, target]);

  return display;
}

function renderHighlightedRange(template: string, range: string, total: string) {
  const parts = template.split(/(__RANGE__|__TOTAL__)/g);
  return parts.map((part, idx) => {
    if (part === "__RANGE__") {
      return <strong key={idx} className="font-semibold text-slate-900">{range}</strong>;
    }
    if (part === "__TOTAL__") {
      return <strong key={idx} className="font-semibold text-slate-900">{total}</strong>;
    }
    return part;
  });
}

function RankingLoadingState() {
  const t = useT();
  return (
    <LoadingState label={t("recruiter.screening.ranking.loadingLabel")} className="space-y-3">
      <div className="rounded-xl border border-slate-200/80 bg-white p-4 shadow-2xs">
        <Skeleton className="h-10 w-full" />
      </div>
      <div className="rounded-xl border border-slate-200/80 bg-white p-4 shadow-2xs">
        <Skeleton className="h-16 w-full" />
      </div>
      <div className="overflow-hidden rounded-xl border border-slate-200/80 bg-white shadow-2xs">
        <div className="grid grid-cols-6 gap-4 bg-slate-50 px-4 py-3">
          {Array.from({ length: 6 }, (_, index) => (
            <Skeleton key={index} className="h-3 w-3/4" />
          ))}
        </div>
        {Array.from({ length: 7 }, (_, row) => (
          <div key={row} className="grid grid-cols-6 gap-4 border-t border-slate-100 px-4 py-4">
            {Array.from({ length: 6 }, (_, column) => (
              <Skeleton key={column} className={column === 1 ? "h-5 w-full" : "h-5 w-2/3"} />
            ))}
          </div>
        ))}
      </div>
    </LoadingState>
  );
}

function statusTone(status: string) {
  if (status === "HIRED" || status === "OFFER") return "bg-emerald-50 text-emerald-700";
  if (status === "REJECTED" || status === "WITHDRAWN") return "bg-red-50 text-red-700";
  return "bg-brand-primary/10 text-brand-primary";
}

function getScoreTier(score: number | null, t: TranslateFn) {
  if (score == null) {
    return { text: "text-slate-400", label: t("recruiter.screening.ranking.tiers.none"), bar: "bg-slate-300" };
  }
  const num = Number(score);
  if (num >= 80) {
    return { text: "text-emerald-700", label: t("recruiter.screening.ranking.tiers.excellent"), bar: "bg-emerald-500" };
  }
  if (num >= 70) {
    return { text: "text-blue-700", label: t("recruiter.screening.ranking.tiers.good"), bar: "bg-blue-500" };
  }
  if (num >= 50) {
    return { text: "text-amber-700", label: t("recruiter.screening.ranking.tiers.consider"), bar: "bg-amber-500" };
  }
  return { text: "text-rose-600", label: t("recruiter.screening.ranking.tiers.below"), bar: "bg-rose-500" };
}

function TableScoreCell({
  score,
  showBar = false,
  delayMs = 0,
}: {
  score: number | null;
  showBar?: boolean;
  delayMs?: number;
}) {
  const t = useT();
  const locale = useLocale();
  if (score == null) {
    return <span className="text-xs italic text-slate-400">{t("recruiter.screening.common.notAvailable")}</span>;
  }
  const num = Number(score);
  const tier = getScoreTier(num, t);
  return (
    <div className="flex flex-col gap-1">
      <span className={cn("text-xs font-bold tabular-nums transition-colors duration-200", tier.text)}>
        {scoreText(num, locale)}
        <span className="font-normal text-slate-400"> /100</span>
      </span>
      {showBar && (
        <div className="h-1.5 w-16 overflow-hidden rounded-full bg-slate-100">
          <div
            className={cn("animate-ranking-bar h-full rounded-full transition-[width,filter] duration-500 group-hover:brightness-110", tier.bar)}
            style={{ width: `${Math.min(Math.max(num, 0), 100)}%`, animationDelay: `${delayMs}ms` }}
          />
        </div>
      )}
    </div>
  );
}

function RankBadge({ rank, status }: { rank: number | null; status?: string }) {
  const t = useT();
  if (rank === null) {
    if (status === "REJECTED" || status === "FAILED" || status === "WITHDRAWN") {
      return (
        <span className="inline-flex size-7 items-center justify-center rounded-full bg-slate-100 text-xs font-medium text-slate-400 select-none">
          —
        </span>
      );
    }
    return (
      <span
        className="inline-flex items-center rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-500 select-none whitespace-nowrap"
        title={t("recruiter.screening.ranking.badges.pendingRankTitle")}
      >
        {t("recruiter.screening.ranking.badges.pendingRank")}
      </span>
    );
  }
  if (rank === 1) {
    return (
      <span
        className="flex size-7 items-center justify-center rounded-full bg-amber-100 border border-amber-300 text-xs font-bold text-amber-900 shadow-2xs ring-2 ring-amber-200/60 transition-transform duration-200 group-hover:scale-110"
        title={t("recruiter.screening.ranking.badges.rankTitle", { rank: 1 })}
      >
        #1
      </span>
    );
  }
  if (rank === 2) {
    return (
      <span
        className="flex size-7 items-center justify-center rounded-full bg-slate-200 border border-slate-300 text-xs font-bold text-slate-800 shadow-2xs transition-transform duration-200 group-hover:scale-110"
        title={t("recruiter.screening.ranking.badges.rankTitle", { rank: 2 })}
      >
        #2
      </span>
    );
  }
  if (rank === 3) {
    return (
      <span
        className="flex size-7 items-center justify-center rounded-full bg-amber-700/10 border border-amber-700/20 text-xs font-bold text-amber-800 shadow-2xs transition-transform duration-200 group-hover:scale-110"
        title={t("recruiter.screening.ranking.badges.rankTitle", { rank: 3 })}
      >
        #3
      </span>
    );
  }
  return (
    <span className="flex size-7 items-center justify-center rounded-full bg-slate-100 text-xs font-semibold text-slate-700 transition-colors duration-200 group-hover:bg-slate-200/80">
      #{rank}
    </span>
  );
}

function RankingSummaryBar({
  summary,
}: {
  summary: RankingSummary | undefined;
}) {
  const t = useT();
  const locale = useLocale();
  const animTotal = useAnimatedNumber(summary?.totalCandidates ?? 0, 0) ?? 0;
  const animActive = useAnimatedNumber(summary?.activeCandidates ?? 0, 0) ?? 0;
  const animComplete = useAnimatedNumber(summary?.completeCandidates ?? 0, 0) ?? 0;
  const pendingTarget = (summary?.totalCandidates ?? 0) - (summary?.completeCandidates ?? 0);
  const animPending = useAnimatedNumber(pendingTarget, 0) ?? 0;
  const animTopScore = useAnimatedNumber(summary?.topScore, 2);
  const animAvgScore = useAnimatedNumber(summary?.averageScore, 2);

  return (
    <div className="animate-ranking-in flex flex-col gap-2 rounded-xl border border-slate-200/80 bg-white p-3.5 shadow-2xs transition-all duration-300 hover:border-slate-300/90 hover:shadow-md hover:shadow-slate-200/45">
      <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-2">
        <div className="flex flex-wrap items-center gap-x-5 gap-y-2">
          <div className="-mx-2 -my-1 flex items-baseline gap-2 rounded-lg px-2 py-1 transition-colors duration-200 hover:bg-slate-50/90">
            <span className="text-[13px] sm:text-sm font-medium text-slate-700">
              {t("recruiter.screening.ranking.summary.totalCandidates")}
            </span>
            <span className="text-xl sm:text-2xl font-bold tracking-tight text-slate-900 tabular-nums">
              {animTotal}
            </span>
            <span className="text-xs text-slate-400 tabular-nums">
              {t("recruiter.screening.ranking.summary.activeSub", { count: animActive })}
            </span>
          </div>

          <div className="hidden h-5 w-px bg-slate-200 sm:block" aria-hidden="true" />

          <div className="-mx-2 -my-1 flex items-baseline gap-2 rounded-lg px-2 py-1 transition-colors duration-200 hover:bg-emerald-50/40">
            <span className="text-[13px] sm:text-sm font-medium text-slate-700">
              {t("recruiter.screening.ranking.summary.completeResults")}
            </span>
            <span className="text-xl sm:text-2xl font-bold tracking-tight text-emerald-700 tabular-nums">
              {animComplete}
            </span>
            <span className="text-xs text-slate-400 tabular-nums">
              {t("recruiter.screening.ranking.summary.pendingSub", {
                count: animPending,
              })}
            </span>
          </div>

          <div className="hidden h-5 w-px bg-slate-200 sm:block" aria-hidden="true" />

          <div className="-mx-2 -my-1 flex items-baseline gap-2 rounded-lg px-2 py-1 transition-colors duration-200 hover:bg-brand-primary/[0.04]">
            <span className="text-[13px] sm:text-sm font-medium text-slate-700">
              {t("recruiter.screening.ranking.summary.topCandidate")}
            </span>
            <span className="text-xl sm:text-2xl font-bold tracking-tight text-brand-primary tabular-nums">
              {animTopScore == null ? "—" : scoreText(animTopScore, locale)}
            </span>
            {summary?.topCandidateName && (
              <span
                className="max-w-[130px] truncate text-xs font-medium text-slate-500 hidden md:inline"
                title={summary.topCandidateName}
              >
                · {summary.topCandidateName}
              </span>
            )}
          </div>

          <div className="hidden h-5 w-px bg-slate-200 sm:block" aria-hidden="true" />

          <div className="-mx-2 -my-1 flex items-baseline gap-2 rounded-lg px-2 py-1 transition-colors duration-200 hover:bg-slate-50/90">
            <span className="text-[13px] sm:text-sm font-medium text-slate-700">
              {t("recruiter.screening.ranking.summary.averageScore")}
            </span>
            <span className="text-xl sm:text-2xl font-bold tracking-tight text-slate-900 tabular-nums">
              {animAvgScore == null ? "—" : scoreText(animAvgScore, locale)}
            </span>
            <span className="text-xs text-slate-400">/ 100</span>
          </div>
        </div>
      </div>
    </div>
  );
}

function WeightDistributionWidget({ config }: { config: RankingConfig }) {
  const t = useT();
  const [collapsed, setCollapsed] = useState(false);
  const [hoveredWeight, setHoveredWeight] = useState<string | null>(null);
  const componentWeights = [
    { key: "skills", label: getRankingLabel("skills", t), weight: config.weights.skills ?? 0, bg: "bg-blue-500" },
    { key: "experience", label: getRankingLabel("experience", t), weight: config.weights.experience ?? 0, bg: "bg-indigo-500" },
    { key: "assessment", label: getRankingLabel("assessment", t), weight: config.weights.assessment ?? 0, bg: "bg-amber-500" },
    { key: "interview", label: getRankingLabel("interview", t), weight: config.weights.interview ?? 0, bg: "bg-emerald-500" },
  ];
  const activeWeights = componentWeights.filter((c) => c.weight > 0);
  const skillGroups = Object.entries(config.groups);

  return (
    <div
      style={{ animationDelay: "60ms" }}
      className="animate-ranking-in flex flex-col gap-2.5 rounded-xl border border-slate-200/80 bg-white p-3 shadow-2xs transition-all duration-300 hover:border-slate-300/90 hover:shadow-md hover:shadow-slate-200/45"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <SlidersHorizontal className="size-4 text-brand-primary transition-transform duration-300 hover:rotate-90" aria-hidden="true" />
          <span className="text-[13px] font-semibold text-slate-800">
            {t("recruiter.screening.ranking.weights.title")}
          </span>
          <span className="rounded-full border border-slate-200 bg-slate-50 px-2 py-0.5 text-[11px] font-semibold text-slate-600">
            {config.revision === 0 ? t("recruiter.screening.ranking.weights.byJob") : `R${config.revision}`}
          </span>
          {config.requiredExperienceMonths > 0 && (
            <span className="text-xs text-slate-500 hidden sm:inline">
              · {t("recruiter.screening.ranking.weights.requiredExp")}{" "}
              <strong className="font-semibold text-slate-700">
                {t("recruiter.screening.ranking.weights.expMonths", { months: config.requiredExperienceMonths })}
              </strong>
            </span>
          )}
        </div>

        <button
          type="button"
          onClick={() => setCollapsed((v) => !v)}
          className="inline-flex items-center gap-1 text-xs font-semibold text-brand-primary hover:text-brand-primary-hover transition-colors cursor-pointer"
        >
          <span>
            {collapsed
              ? t("recruiter.screening.ranking.weights.expandDetails")
              : t("recruiter.screening.ranking.weights.collapse")}
          </span>
          <ChevronDown
            className={cn("size-3.5 transition-transform duration-300", collapsed ? "rotate-0" : "rotate-180")}
            aria-hidden="true"
          />
        </button>
      </div>

      <div
        onMouseLeave={() => setHoveredWeight(null)}
        className="flex h-2.5 w-full overflow-hidden rounded-full bg-slate-100 shadow-inner"
      >
        {activeWeights.map((c, index) => {
          const isActive = hoveredWeight === c.key;
          const isDimmed = hoveredWeight !== null && !isActive;
          return (
            <div
              key={c.key}
              style={{ width: `${c.weight}%`, animationDelay: `${index * 60 + 100}ms` }}
              onMouseEnter={() => setHoveredWeight(c.key)}
              className={cn(
                "animate-ranking-bar h-full cursor-pointer transition-all duration-200",
                c.bg,
                isActive && "brightness-110 scale-y-125",
                isDimmed && "opacity-40",
              )}
              title={`${c.label}: ${c.weight}%`}
            />
          );
        })}
      </div>

      <div
        className={cn(
          "grid transition-[grid-template-rows,opacity] duration-300 ease-out",
          collapsed ? "grid-rows-[0fr] opacity-0" : "grid-rows-[1fr] opacity-100",
        )}
      >
        <div className="overflow-hidden">
          <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 pt-0.5 text-xs">
            <div
              onMouseLeave={() => setHoveredWeight(null)}
              className="flex flex-wrap items-center gap-x-2 gap-y-1"
            >
              {activeWeights.map((c) => {
                const isActive = hoveredWeight === c.key;
                const isDimmed = hoveredWeight !== null && !isActive;
                return (
                  <div
                    key={c.key}
                    onMouseEnter={() => setHoveredWeight(c.key)}
                    className={cn(
                      "flex cursor-pointer items-center gap-1.5 rounded-md px-1.5 py-0.5 transition-all duration-200",
                      isActive && "bg-slate-100 ring-1 ring-slate-200/80 scale-[1.03]",
                      isDimmed && "opacity-45",
                    )}
                  >
                    <span
                      className={cn(
                        "size-2.5 rounded-full shrink-0 transition-transform duration-200",
                        c.bg,
                        isActive && "scale-125",
                      )}
                      aria-hidden="true"
                    />
                    <span className="text-slate-600">{c.label}:</span>
                    <strong className="font-semibold text-slate-900 tabular-nums">{c.weight}%</strong>
                  </div>
                );
              })}
            </div>

            {skillGroups.length > 0 && (
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="text-[11px] font-semibold text-slate-500 uppercase tracking-wide">
                  {t("recruiter.screening.ranking.weights.skillGroups")}
                </span>
                {skillGroups.map(([key, val]) => (
                  <span
                    key={key}
                    className="rounded-md border border-slate-200/90 bg-slate-50 px-2 py-0.5 text-[11px] font-medium text-slate-700 transition-colors duration-200 hover:border-slate-300 hover:bg-slate-100"
                  >
                    {getRankingLabel(key, t)} <strong className="font-semibold text-slate-900">{val}%</strong>
                  </span>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

function RankingFilterToolbar({
  cohorts,
  assessmentEnabled,
  interviewEnabled,
  humanInterviewEnabled,
}: {
  cohorts: string[];
  assessmentEnabled: boolean;
  interviewEnabled: boolean;
  humanInterviewEnabled: boolean;
}) {
  const t = useT();
  const state = useRankingStore();
  const isFiltered =
    state.search !== "" ||
    state.cohort !== "ALL" ||
    state.status !== "ALL" ||
    state.sort !== "score" ||
    state.minimum !== "";

  return (
    <div
      style={{ animationDelay: "120ms" }}
      className="animate-ranking-in flex flex-col gap-2 rounded-xl border border-slate-200/80 bg-white p-2 shadow-2xs transition-all duration-300 hover:border-slate-300/90 focus-within:border-brand-primary/40 focus-within:shadow-md focus-within:shadow-brand-primary/5 lg:flex-row lg:items-center lg:justify-between"
    >
      <div className="relative flex items-center min-w-0 flex-1 sm:max-w-xs">
        <Search className="pointer-events-none absolute left-3 size-4 text-slate-400 transition-colors duration-200" aria-hidden="true" />
        <input
          value={state.search}
          onChange={(e) => state.filter({ search: e.target.value })}
          placeholder={t("recruiter.screening.ranking.filters.searchPlaceholder")}
          aria-label={t("recruiter.screening.ranking.filters.searchAria")}
          className="h-8.5 w-full rounded-lg border border-slate-200 bg-slate-50/60 pl-9 pr-3 text-[13px] text-slate-900 placeholder:text-slate-400 outline-none transition-all duration-200 focus:border-brand-primary focus:bg-white focus:ring-1 focus:ring-brand-primary"
        />
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <select
          aria-label={t("recruiter.screening.ranking.filters.cohortAria")}
          value={state.cohort}
          onChange={(e) => state.filter({ cohort: e.target.value })}
          className="h-8.5 max-w-[200px] cursor-pointer rounded-lg border border-slate-200 bg-white px-2.5 text-[13px] font-medium text-slate-700 outline-none transition-all duration-200 hover:border-slate-300 focus:border-brand-primary focus:ring-1 focus:ring-brand-primary shadow-2xs"
        >
          <option value="ALL">{t("recruiter.screening.ranking.filters.cohortAll")}</option>
          <option value="COMPLETE">{t("recruiter.screening.ranking.filters.cohortComplete")}</option>
          {cohorts.map((cohort) => (
            <option key={cohort} value={cohort}>
              {cohort.split("+").map((part) => getRankingLabel(part, t)).join(" + ")}
            </option>
          ))}
        </select>

        <select
          aria-label={t("recruiter.screening.ranking.filters.statusAria")}
          value={state.status}
          onChange={(e) => state.filter({ status: e.target.value })}
          className="h-8.5 max-w-[170px] cursor-pointer rounded-lg border border-slate-200 bg-white px-2.5 text-[13px] font-medium text-slate-700 outline-none transition-all duration-200 hover:border-slate-300 focus:border-brand-primary focus:ring-1 focus:ring-brand-primary shadow-2xs"
        >
          <option value="ACTIVE">{t("recruiter.screening.ranking.filters.statusActive")}</option>
          <option value="ALL">{t("recruiter.screening.ranking.filters.statusAll")}</option>
          {["NEW", "IN_REVIEW", "ASSESSMENT", "INTERVIEW", "HUMAN_INTERVIEW", "OFFER", "HIRED", "REJECTED", "WITHDRAWN"]
            .filter((status) => {
              if (status === "ASSESSMENT") return assessmentEnabled;
              if (status === "INTERVIEW") return interviewEnabled;
              if (status === "HUMAN_INTERVIEW") return humanInterviewEnabled;
              return true;
            })
            .map((status) => (
            <option key={status} value={status}>
              {getRankingLabel(status, t)}
            </option>
          ))}
        </select>

        <select
          aria-label={t("recruiter.screening.ranking.filters.sortAria")}
          value={state.sort}
          onChange={(e) => state.filter({ sort: e.target.value })}
          className="h-8.5 max-w-[190px] cursor-pointer rounded-lg border border-slate-200 bg-white px-2.5 text-[13px] font-medium text-slate-700 outline-none transition-all duration-200 hover:border-slate-300 focus:border-brand-primary focus:ring-1 focus:ring-brand-primary shadow-2xs"
        >
          <option value="score">{t("recruiter.screening.ranking.filters.sortScore")}</option>
          {(["skills", "experience", "assessment", "interview"] as const)
            .filter((part) => {
              if (part === "assessment") return assessmentEnabled;
              if (part === "interview") return interviewEnabled;
              return true;
            })
            .map((part) => (
            <option key={part} value={part}>
              {t("recruiter.screening.ranking.filters.sortHighest", { label: getRankingLabel(part, t) })}
            </option>
          ))}
        </select>

        {isFiltered && (
          <button
            type="button"
            onClick={() => state.filter({ search: "", cohort: "ALL", status: "ALL", minimum: "", sort: "score" })}
            className="inline-flex h-8.5 cursor-pointer items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-semibold text-rose-600 transition-all duration-150 hover:border-rose-300 hover:bg-rose-50 active:scale-95 shadow-2xs"
          >
            <FilterX className="size-3.5" aria-hidden="true" />
            <span>{t("recruiter.screening.ranking.filters.clearFilters")}</span>
          </button>
        )}
      </div>
    </div>
  );
}

function CandidateCard({
  row,
  showRank,
  assessmentEnabled,
  interviewEnabled,
  onOpen,
  delayMs = 0,
}: {
  row: RankingRow;
  showRank: boolean;
  assessmentEnabled: boolean;
  interviewEnabled: boolean;
  onOpen: () => void;
  delayMs?: number;
}) {
  const t = useT();
  const locale = useLocale();
  const scoreTier = getScoreTier(row.result.score, t);
  return (
    <article
      style={{ animationDelay: `${delayMs}ms` }}
      className="group animate-ranking-in rounded-xl border border-slate-200/90 bg-white p-4 shadow-2xs transition-all duration-250 hover:-translate-y-0.5 hover:border-brand-primary/35 hover:shadow-md hover:shadow-slate-200/55"
    >
      <div className="flex items-start gap-3">
        <div className="shrink-0 pt-0.5">
          <RankBadge rank={showRank ? row.rank : null} status={row.status} />
        </div>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div className="min-w-0">
              <h3 className="truncate font-semibold text-slate-900 transition-colors group-hover:text-brand-primary">
                {row.candidateName}
              </h3>
              <p className="mt-0.5 text-xs text-slate-500">
                {t("recruiter.screening.ranking.card.applicationCode", { id: row.applicationId })} ·{" "}
                {row.experienceMonths === null
                  ? t("recruiter.screening.ranking.card.expUnclear")
                  : t("recruiter.screening.ranking.card.expYears", {
                      years: formatNumber(row.experienceMonths / 12, { minimumFractionDigits: 1, maximumFractionDigits: 1 }, locale),
                    })}
              </p>
            </div>
            <div className="flex items-center gap-1.5">
              <span className={cn("inline-flex whitespace-nowrap rounded-full px-2.5 py-0.5 text-xs font-semibold", statusTone(row.status))}>
                {applicationStatusLabel(row.status, t)}
              </span>
              {row.result.complete ? (
                <span className="inline-flex items-center rounded-full bg-emerald-50 border border-emerald-200/80 px-2 py-0.5 text-[10px] font-semibold text-emerald-700">
                  {t("recruiter.screening.ranking.badges.complete")}
                </span>
              ) : (
                <span className="inline-flex items-center rounded-full bg-amber-50 border border-amber-200/80 px-2 py-0.5 text-[10px] font-semibold text-amber-700">
                  {t("recruiter.screening.ranking.badges.provisional")}
                </span>
              )}
            </div>
          </div>

          {(() => {
            const tiles = [
              { key: "score", label: t("recruiter.screening.ranking.card.total"), value: row.result.score, text: scoreTier.text },
              { key: "skills", label: t("recruiter.screening.ranking.card.cvMatch"), value: componentScore(row, "skills"), text: getScoreTier(componentScore(row, "skills"), t).text },
              { key: "experience", label: t("recruiter.screening.ranking.card.experience"), value: componentScore(row, "experience"), text: getScoreTier(componentScore(row, "experience"), t).text },
              ...(assessmentEnabled
                ? [{ key: "assessment", label: t("recruiter.screening.ranking.card.assessment"), value: componentScore(row, "assessment"), text: getScoreTier(componentScore(row, "assessment"), t).text }]
                : []),
              ...(interviewEnabled
                ? [{ key: "interview", label: t("recruiter.screening.ranking.card.aiInterviewShort"), value: componentScore(row, "interview"), text: getScoreTier(componentScore(row, "interview"), t).text }]
                : []),
            ];
            const smCols = tiles.length === 3 ? "sm:grid-cols-3" : tiles.length === 4 ? "sm:grid-cols-4" : "sm:grid-cols-5";
            return (
              <div className={cn("mt-3 grid grid-cols-2 gap-2 text-center", smCols)}>
                {tiles.map((item, index) => (
                  <div
                    key={item.key}
                    className={cn(
                      "rounded-lg bg-slate-50 border border-slate-100 px-2 py-1.5 transition-colors duration-200 group-hover:border-slate-200",
                      index === 0 && "col-span-2 sm:col-span-1 bg-brand-primary/5 border-brand-primary/15 group-hover:border-brand-primary/30",
                    )}
                  >
                    <strong className={cn("block text-sm tabular-nums", item.text)}>
                      {scoreText(item.value, locale)}
                    </strong>
                    <span className="text-[10px] font-medium text-slate-500">{item.label}</span>
                  </div>
                ))}
              </div>
            );
          })()}

          <button
            type="button"
            className="mt-3 inline-flex w-full cursor-pointer items-center justify-center gap-1.5 rounded-lg bg-brand-primary/10 px-3 py-2 text-xs font-semibold text-brand-primary transition-all duration-200 hover:bg-brand-primary hover:text-white active:scale-[0.98]"
            onClick={onOpen}
          >
            <Eye className="size-3.5" aria-hidden="true" />
            {t("recruiter.screening.ranking.card.viewProfile")}
          </button>
        </div>
      </div>
    </article>
  );
}

export function RankingPage() {
  const t = useT();
  const locale = useLocale();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const askConfirm = useUiStore((s) => s.askConfirm);
  const state = useRankingStore();
  const { id } = useParams<{ id: string }>();
  const token = useAuthStore((store) => store.accessToken);
  const tenantKey = getTenantIdFromWindow() ?? "";
  const jobId = Number(id);
  const validJobId = Number.isInteger(jobId) && jobId > 0;
  const pageSize = state.pageSize;
  const deferredSearch = useDeferredValue(state.search);
  const isPreview = jobId === PREVIEW_JOB_ID;
  const previewRanking = useMemo(() => getRankingPreview(t), [t]);
  const rankingQuery = {
    page: state.page,
    size: pageSize,
    search: deferredSearch,
    status: state.status,
    cohort: state.cohort,
    minScore: state.minimum === "" ? undefined : Number(state.minimum),
    sort: state.sort,
  };
  const jobQuery = useQuery({
    queryKey: queryKeys.jobs.detail(jobId),
    queryFn: () => jobApi.get(jobId),
    enabled: validJobId && !isPreview && !!token,
    staleTime: 30_000,
  });
  const query = useQuery({
    queryKey: ["rankings", tenantKey, jobId, rankingQuery],
    queryFn: () => matchingApi.rankings(jobId, rankingQuery),
    enabled: validJobId && jobId !== PREVIEW_JOB_ID && !!token,
    placeholderData: keepPreviousForScope(jobId, 2),
    staleTime: 5_000,
    refetchInterval: 5_000,
    refetchOnWindowFocus: true,
  });
  const previewRows = previewRanking.rows.filter((row) => !terminal.has(row.status));
  const previewBoard: RankingPageType = {
    ...previewRanking,
    cohorts: [...new Set(previewRanking.rows.map((row) => row.result.cohort))],
    summary: {
      totalCandidates: previewRanking.rows.length,
      activeCandidates: previewRows.length,
      scoredCandidates: previewRanking.rows.length,
      averageScore: previewRanking.rows.reduce((sum, row) => sum + (row.result.score ?? 0), 0) / previewRanking.rows.length,
      topCandidateName: previewRanking.rows[0]?.candidateName ?? null,
      topScore: previewRanking.rows[0]?.result.score ?? null,
      completeCandidates: previewRanking.rows.filter((row) => row.result.complete).length,
    },
    page: { number: 0, size: pageSize, totalElements: previewRanking.rows.length, totalPages: 1 },
  };
  const board = isPreview ? previewBoard : query.data?.data;
  const isRefreshing = !isPreview && query.isFetching && !query.isPending;

  const jobData = jobQuery.data?.data;
  const jobStages = jobData?.stages;
  const hasStage = (code: string, fallback: boolean) =>
    jobStages && jobStages.length > 0
      ? jobStages.some((s) => s.stageCode === code && s.active)
      : fallback;
  const assessmentEnabled = isPreview ? true : hasStage("ASSESSMENT", (board?.config.weights.assessment ?? 0) > 0);
  const interviewEnabled = isPreview ? true : hasStage("INTERVIEW", (board?.config.weights.interview ?? 0) > 0);
  const humanInterviewEnabled = isPreview ? true : hasStage("HUMAN_INTERVIEW", true);
  const headcount = jobData?.headcount ?? 0;
  const isAutoMode = jobData?.screeningMode === "AUTO";
  const showAutoShortlistBar = !isPreview && isAutoMode && humanInterviewEnabled && headcount > 0;

  const shortlistMutation = useMutation({
    mutationFn: (limit?: number) => matchingApi.shortlistTop(jobId, limit),
    onSuccess: (res) => {
      const data = res.data;
      if (data.advancedCount > 0) {
        toast.success(`Đã chuyển Top ${data.advancedCount} ứng viên dẫn đầu sang vòng Phỏng vấn trực tiếp.`);
      } else {
        toast.info("Không có thêm ứng viên nào đủ điều kiện để chuyển sang Phỏng vấn trực tiếp.");
      }
      void queryClient.invalidateQueries({ queryKey: ["rankings", tenantKey, jobId] });
      void queryClient.invalidateQueries({ queryKey: ["applicants"] });
    },
    onError: (err) => toast.error(getApiErrorMessage(err, "Không thể chốt danh sách Top ứng viên.")),
  });

  const handleAutoShortlist = () => {
    askConfirm({
      title: `Chốt Top ${headcount} ứng viên vào Phỏng vấn trực tiếp?`,
      description: `Hệ thống sẽ lấy tối đa ${headcount} ứng viên có điểm xếp hạng cao nhất (đã hoàn tất các vòng trước) chuyển sang Phỏng vấn trực tiếp. Các ứng viên đạt ngưỡng còn lại vẫn được giữ ở danh sách dự phòng.`,
      confirmLabel: `Chốt Top ${headcount}`,
      onConfirm: async () => {
        await shortlistMutation.mutateAsync(headcount);
      },
    });
  };

  useEffect(() => {
    if (validJobId && state.jobId !== jobId) state.setJob(jobId);
  }, [jobId, state, validJobId]);

  useEffect(() => {
    if ((state.sort === "assessment" && !assessmentEnabled) || (state.sort === "interview" && !interviewEnabled)) {
      state.filter({ sort: "score" });
    }
  }, [assessmentEnabled, interviewEnabled, state]);

  const cohorts = board?.cohorts ?? [];
  const filtered = board?.rows ?? [];
  const page = board?.page.number ?? 0;
  const summary = board?.summary;
  const rowAnimEpoch = `${page}-${pageSize}-${state.sort}-${state.status}-${state.cohort}-${deferredSearch}`;

  return (
    <section className="mx-auto flex w-full max-w-[1440px] flex-col gap-3 text-[var(--color-on-surface)]">
      {!token && (
        <p role="status" className="rounded-xl border border-slate-200 bg-white p-5">
          {t("recruiter.screening.ranking.authRequired")}
        </p>
      )}
      {!validJobId && (
        <div className="rounded-xl border border-red-200 bg-red-50 p-5 text-sm text-red-700" role="alert">
          {t("recruiter.screening.ranking.invalidJob")}{" "}
          <Link className="font-semibold underline" to="/recruiter">
            {t("recruiter.screening.ranking.backToJobs")}
          </Link>
        </div>
      )}
      {jobId && !isPreview && token && query.isPending && <RankingLoadingState />}
      {jobId && !isPreview && query.isError && (
        <div className="rounded-xl border border-slate-200 bg-white p-6" role="alert">
          {getApiErrorMessage(query.error)}{" "}
          <button className={button} onClick={() => void query.refetch()}>
            {t("recruiter.screening.common.retry")}
          </button>
        </div>
      )}

      {board && (
        <>
          <RankingSummaryBar summary={summary} />

          <WeightDistributionWidget config={board.config} />

          {board.rows.some((row) => row.notices.includes("JOB_SKILLS_CHANGED")) && (
            <div role="alert" className="animate-ranking-in flex items-center gap-2 rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs font-medium text-amber-800">
              <AlertTriangle className="size-4 shrink-0 text-amber-600" />
              <span>{t("recruiter.screening.ranking.skillsChangedAlert")}</span>
            </div>
          )}

          {showAutoShortlistBar && (
            <div className="animate-ranking-in flex flex-wrap items-center justify-between gap-3 rounded-xl border border-emerald-200/80 bg-emerald-50/70 px-4 py-3 text-xs text-emerald-950">
              <div className="flex items-center gap-2.5">
                <Sparkles className="size-4 shrink-0 text-emerald-600" aria-hidden="true" />
                <span>
                  <strong>Chế độ Tự động · Chỉ tiêu tuyển {headcount} người:</strong> Chốt nhanh Top {headcount} ứng viên điểm cao nhất sang vòng <strong>Phỏng vấn trực tiếp</strong> (các ứng viên ngoài Top {headcount} được giữ làm danh sách dự phòng).
                </span>
              </div>
              <button
                type="button"
                disabled={shortlistMutation.isPending}
                onClick={handleAutoShortlist}
                className="inline-flex h-8.5 shrink-0 cursor-pointer items-center gap-1.5 rounded-lg bg-emerald-600 px-3.5 text-xs font-semibold text-white transition-colors hover:bg-emerald-700 disabled:opacity-60"
              >
                <Sparkles className="size-3.5" aria-hidden="true" />
                {shortlistMutation.isPending ? "Đang xử lý..." : `Chốt Top ${headcount} vào Phỏng vấn`}
              </button>
            </div>
          )}

          <RankingFilterToolbar
            cohorts={cohorts}
            assessmentEnabled={assessmentEnabled}
            interviewEnabled={interviewEnabled}
            humanInterviewEnabled={humanInterviewEnabled}
          />

          <div
            style={{ animationDelay: "180ms" }}
            className="animate-ranking-in relative overflow-hidden rounded-xl border border-slate-200/80 bg-white shadow-2xs transition-shadow duration-300 hover:shadow-md hover:shadow-slate-200/45"
          >
            <TableRefreshBar active={isRefreshing} />

            <div className={cn("grid gap-3 p-4 transition-opacity duration-200 md:hidden", isRefreshing && query.isPlaceholderData && "opacity-60")}>
              {filtered.map((row, index) => (
                <CandidateCard
                  key={`${rowAnimEpoch}:${row.applicationId}`}
                  row={row}
                  showRank
                  assessmentEnabled={assessmentEnabled}
                  interviewEnabled={interviewEnabled}
                  delayMs={Math.min(index * 35, 210)}
                  onOpen={() => {
                    navigate(`/recruiter/jobs/${board?.jobId ?? jobId}/rank/${row.applicationId}`, {
                      state: { row, jobTitle: board?.jobTitle },
                    });
                  }}
                />
              ))}
            </div>

            <div className="hidden overflow-x-auto md:block">
              <table className="w-full min-w-[1080px] border-collapse text-left text-sm">
                <thead className="bg-slate-50/80 text-xs font-semibold uppercase tracking-wider text-slate-700">
                  <tr>
                    <th scope="col" className="whitespace-nowrap border-b border-slate-200/80 py-3 pl-6 pr-3 w-28">
                      {t("recruiter.screening.ranking.table.rank")}
                    </th>
                    <th scope="col" className="whitespace-nowrap border-b border-slate-200/80 px-4 py-3 min-w-[220px]">
                      {t("recruiter.screening.ranking.table.candidate")}
                    </th>
                    <th scope="col" className="whitespace-nowrap border-b border-slate-200/80 px-4 py-3 min-w-[130px]">
                      {t("recruiter.screening.ranking.table.totalScore")}
                    </th>
                    <th scope="col" className="whitespace-nowrap border-b border-slate-200/80 px-4 py-3">
                      {t("recruiter.screening.ranking.table.cvMatch")}
                    </th>
                    <th scope="col" className="whitespace-nowrap border-b border-slate-200/80 px-4 py-3">
                      {t("recruiter.screening.ranking.table.experience")}
                    </th>
                    {assessmentEnabled && (
                      <th scope="col" className="whitespace-nowrap border-b border-slate-200/80 px-4 py-3">
                        {t("recruiter.screening.ranking.table.assessment")}
                      </th>
                    )}
                    {interviewEnabled && (
                      <th scope="col" className="whitespace-nowrap border-b border-slate-200/80 px-4 py-3">
                        {t("recruiter.screening.ranking.table.aiInterview")}
                      </th>
                    )}
                    <th scope="col" className="whitespace-nowrap border-b border-slate-200/80 px-4 py-3 min-w-[150px]">
                      {t("recruiter.screening.ranking.table.status")}
                    </th>
                    <th scope="col" className="whitespace-nowrap border-b border-slate-200/80 py-3 pr-6 text-right">
                      {t("recruiter.screening.ranking.table.actions")}
                    </th>
                  </tr>
                </thead>
                <tbody className={cn("divide-y divide-slate-100 transition-opacity duration-200", isRefreshing && query.isPlaceholderData && "opacity-60")}>
                  {filtered.map((row, index) => {
                    const isTop1 = row.rank === 1;
                    const skillsScore = componentScore(row, "skills");
                    const expScore = componentScore(row, "experience");
                    const testScore = componentScore(row, "assessment");
                    const aiScore = componentScore(row, "interview");
                    const delayMs = Math.min(index * 24, 240);

                    return (
                      <tr
                        key={`${rowAnimEpoch}:${row.applicationId}`}
                        style={{ animationDelay: `${delayMs}ms` }}
                        className={cn(
                          "group animate-ranking-in cursor-pointer transition-colors duration-200 hover:bg-brand-primary/[0.035]",
                          isTop1 && "bg-amber-50/20 hover:bg-amber-50/50",
                        )}
                        onClick={() => {
                          navigate(`/recruiter/jobs/${board?.jobId ?? jobId}/rank/${row.applicationId}`, {
                            state: { row, jobTitle: board?.jobTitle },
                          });
                        }}
                      >
                        <td className="py-3.5 pl-6 pr-3">
                          <div className="flex items-center gap-1.5">
                            <RankBadge rank={row.rank} status={row.status} />
                            {headcount > 0 && row.rank != null && row.rank <= headcount && (
                              <span className="rounded-full bg-emerald-50 border border-emerald-200 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-700">
                                Top {headcount}
                              </span>
                            )}
                          </div>
                        </td>

                        <td className="px-4 py-3.5">
                          <div className="flex items-center gap-3">
                            <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-brand-primary/10 text-xs font-bold text-brand-primary transition-all duration-200 group-hover:scale-105 group-hover:bg-brand-primary group-hover:text-white group-hover:shadow-xs">
                              {row.candidateName.split(" ").filter(Boolean).slice(-2).map((part) => part[0]).join("").toUpperCase() || "?"}
                            </span>
                            <div className="min-w-0">
                              <span className="block truncate font-semibold text-slate-900 leading-tight transition-colors duration-200 group-hover:text-brand-primary">
                                {row.candidateName}
                              </span>
                              <p className="mt-0.5 truncate text-xs text-slate-500">
                                {t("recruiter.screening.ranking.card.applicationCode", { id: row.applicationId })} ·{" "}
                                {row.experienceMonths === null
                                  ? t("recruiter.screening.ranking.card.expUnclear")
                                  : t("recruiter.screening.ranking.card.expYears", {
                                      years: formatNumber(row.experienceMonths / 12, { minimumFractionDigits: 1, maximumFractionDigits: 1 }, locale),
                                    })}
                              </p>
                            </div>
                          </div>
                        </td>

                        <td className="px-4 py-3.5">
                          <div className="flex flex-col gap-0.5 transition-transform duration-200 group-hover:translate-x-0.5">
                            <span className={cn("text-base font-bold tabular-nums", getScoreTier(row.result.score, t).text)}>
                              {row.result.score == null ? "—" : scoreText(row.result.score, locale)}
                              <span className="text-xs font-normal text-slate-400"> /100</span>
                            </span>
                            <span className="text-[11px] font-medium text-slate-500">
                              {t("recruiter.screening.ranking.table.weightPct", { weight: row.result.availableWeight })}
                            </span>
                          </div>
                        </td>

                        <td className="px-4 py-3.5">
                          <TableScoreCell score={skillsScore} showBar delayMs={delayMs + 100} />
                        </td>

                        <td className="px-4 py-3.5">
                          <TableScoreCell score={expScore} />
                        </td>

                        {assessmentEnabled && (
                          <td className="px-4 py-3.5">
                            <TableScoreCell score={testScore} />
                          </td>
                        )}

                        {interviewEnabled && (
                          <td className="px-4 py-3.5">
                            <TableScoreCell score={aiScore} />
                          </td>
                        )}

                        <td className="px-4 py-3.5">
                          <div className="flex flex-col gap-1 items-start">
                            <span className={cn("inline-flex whitespace-nowrap rounded-full px-2.5 py-0.5 text-[11px] font-semibold transition-transform duration-200 group-hover:scale-[1.02]", statusTone(row.status))}>
                              {applicationStatusLabel(row.status, t)}
                            </span>
                            {row.result.complete ? (
                              <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 border border-emerald-200/80 px-2 py-0.2 text-[10px] font-semibold text-emerald-700">
                                <span className="size-1.5 rounded-full bg-emerald-500" />
                                {t("recruiter.screening.ranking.badges.complete")}
                              </span>
                            ) : (
                              <span className="inline-flex items-center gap-1 rounded-full bg-amber-50 border border-amber-200/80 px-2 py-0.2 text-[10px] font-semibold text-amber-700">
                                <span className="size-1.5 rounded-full bg-amber-500" />
                                {t("recruiter.screening.ranking.badges.provisional")}
                              </span>
                            )}
                          </div>
                        </td>

                        <td className="py-3.5 pr-6 text-right">
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              navigate(`/recruiter/jobs/${board?.jobId ?? jobId}/rank/${row.applicationId}`, {
                                state: { row, jobTitle: board?.jobTitle },
                              });
                            }}
                            className="inline-flex h-8 cursor-pointer items-center gap-1 rounded-lg bg-brand-primary/10 px-3 text-xs font-semibold text-brand-primary transition-all duration-200 hover:bg-brand-primary hover:text-white group-hover:bg-brand-primary group-hover:text-white group-hover:shadow-xs active:scale-95"
                          >
                            {t("recruiter.screening.common.details")}
                            <ArrowRight className="size-3.5 transition-transform duration-200 group-hover:translate-x-0.5" aria-hidden="true" />
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {filtered.length === 0 && (
              <div className="animate-ranking-in px-6 py-14 text-center">
                <FilterX className="mx-auto size-8 text-slate-400" aria-hidden="true" />
                <p className="mt-3 text-sm font-semibold text-slate-800">
                  {board.rows.length === 0
                    ? t("recruiter.screening.ranking.empty.noApplicants")
                    : t("recruiter.screening.ranking.empty.noMatch")}
                </p>
                <p className="mt-1 text-xs text-slate-500">
                  {t("recruiter.screening.ranking.empty.hint")}
                </p>
              </div>
            )}

            <div className="flex flex-wrap items-center justify-between gap-4 border-t border-slate-200/80 bg-slate-50/60 px-5 py-3.5 text-xs text-slate-600">
              <div className="flex flex-wrap items-center gap-3">
                <span>
                  {renderHighlightedRange(
                    t("recruiter.screening.ranking.pagination.showing", { range: "__RANGE__", total: "__TOTAL__" }),
                    `${board.page.totalElements === 0 ? 0 : page * pageSize + 1}–${Math.min((page + 1) * pageSize, board.page.totalElements)}`,
                    formatNumber(board.page.totalElements, undefined, locale),
                  )}
                </span>
                <span aria-hidden="true" className="text-slate-300">•</span>
                <div className="flex items-center gap-1.5">
                  <span className="shrink-0 text-slate-600">{t("recruiter.screening.ranking.pagination.rowsLabel")}</span>
                  <select
                    aria-label={t("recruiter.screening.ranking.pagination.rowsAria")}
                    value={String(pageSize)}
                    onChange={(e) => state.setPageSize(Number(e.target.value))}
                    className="h-8 cursor-pointer rounded-lg border border-slate-200 bg-white px-2 text-xs font-medium text-slate-700 outline-none transition-all duration-200 hover:border-slate-300 focus:border-brand-primary focus:ring-1 focus:ring-brand-primary shadow-2xs"
                  >
                    {[20, 50, 100].map((size) => (
                      <option key={size} value={size}>
                        {size}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  className="inline-flex h-8 cursor-pointer items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-medium text-slate-700 transition-all duration-150 hover:border-slate-300 hover:bg-slate-100 active:scale-95 disabled:cursor-not-allowed disabled:opacity-40 shadow-2xs"
                  disabled={page === 0}
                  onClick={() => state.setPage(page - 1)}
                  aria-label={t("recruiter.screening.ranking.pagination.prevAria")}
                >
                  <ChevronLeft className="size-3.5" aria-hidden="true" />
                  <span>{t("recruiter.screening.ranking.pagination.prev")}</span>
                </button>
                <span className="flex h-8 min-w-8 items-center justify-center rounded-lg bg-brand-primary px-2 text-xs font-semibold text-white shadow-xs tabular-nums">
                  {page + 1}
                </span>
                <span className="text-xs text-slate-400 tabular-nums">/ {Math.max(1, board.page.totalPages)}</span>
                <button
                  type="button"
                  className="inline-flex h-8 cursor-pointer items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-medium text-slate-700 transition-all duration-150 hover:border-slate-300 hover:bg-slate-100 active:scale-95 disabled:cursor-not-allowed disabled:opacity-40 shadow-2xs"
                  disabled={page + 1 >= board.page.totalPages}
                  onClick={() => state.setPage(page + 1)}
                  aria-label={t("recruiter.screening.ranking.pagination.nextAria")}
                >
                  <span>{t("recruiter.screening.ranking.pagination.next")}</span>
                  <ChevronRight className="size-3.5" aria-hidden="true" />
                </button>
              </div>
            </div>
          </div>
        </>
      )}
    </section>
  );
}
