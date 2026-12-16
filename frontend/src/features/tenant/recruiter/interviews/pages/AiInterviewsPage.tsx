import { useRecruitmentJob } from "../../jobs/components/JobRecruitmentWorkspace";
import { JobKnowledgeSection } from "../../jobs/components/JobKnowledgeSection";
import { useEffect, useMemo, useRef, useState } from "react";
import { Link, useLocation, useNavigate, useSearchParams } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  ArrowRight,
  Ban,
  Bot,
  Building2,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronsLeft,
  ChevronsRight,
  Clock,
  Copy,
  Download,
  Eye,
  Filter,
  History,
  Inbox,
  Kanban,
  LayoutList,
  ListFilter,
  MoreVertical,
  PlusCircle,
  Search,
  SlidersHorizontal,
  Sparkles,
  Type,
  Upload,
  Verified,
  Video,
  X,
} from "lucide-react";
import { aiInterviewApi } from "@/api/tenant/aiInterviewApi";
import { companyApi } from "@/api/tenant/companyApi";
import type { AiInterviewStatus } from "@/api/types/aiInterview";
import { AssessmentError } from "@/components/ux/assessmentUi";
import { TableSkeleton } from "@/components/ux/Skeleton";
import { formatDate, useLocale, useT, type Locale, type TranslateFn } from "@/i18n";
import { AiInterviewConfigPanel } from "../components/AiInterviewConfigPanel";
import { AiInterviewErrorBoundary } from "../components/AiInterviewErrorBoundary";
import { AiInterviewSubNav, type AiInterviewTab } from "../components/AiInterviewSubNav";
import { queryKeys } from "@/lib/query-keys";
import { cn } from "@/lib/utils";
import { toast } from "@/stores/toastStore";
import { useUiStore } from "@/stores/uiStore";
import {
  AI_INTERVIEW_STATUSES,
  AiStatusBadge,
  formatDateTime,
  getAiStatusLabel,
} from "../components/aiInterviewUi";
import { CreateAiInterviewDialog } from "../components/CreateAiInterviewDialog";
import { useJobAiInterviews, type AiInterviewRow } from "../hooks/useJobAiInterviews";

type QuickTab = "ALL" | "QUESTIONS_READY" | "IN_PROGRESS" | "SCORING" | "SCORED";
type TimeRange = "all" | "7" | "30" | "90";
type TrackingDayFilter = "today" | "yesterday";
type TrackingStatusFilter = "all" | "waiting" | "in_progress" | "completed";

const PAGE_SIZE_OPTIONS = [10, 20, 50, 100] as const;
const DAY_MS = 86_400_000;

function getLocalDayBounds(offsetDays = 0, now = new Date()) {
  const target = new Date(now.getFullYear(), now.getMonth(), now.getDate() + offsetDays);
  const start = new Date(target.getFullYear(), target.getMonth(), target.getDate(), 0, 0, 0, 0).getTime();
  const end = new Date(target.getFullYear(), target.getMonth(), target.getDate(), 23, 59, 59, 999).getTime();
  return { dayStartMs: start, dayEndMs: end };
}

function isWithinRange(iso: string | null | undefined, startMs: number, endMs: number): boolean {
  if (!iso) return false;
  const ms = Date.parse(iso);
  return !Number.isNaN(ms) && ms >= startMs && ms <= endMs;
}

function isTodayInterviewSession(row: AiInterviewRow, dayStartMs: number, dayEndMs: number): boolean {
  if (isWithinRange(row.startedAt, dayStartMs, dayEndMs) || isWithinRange(row.completedAt, dayStartMs, dayEndMs)) {
    return true;
  }
  if (row.status === "IN_PROGRESS" || row.status === "SCORING") {
    return true;
  }
  const isFinished =
    row.status === "SCORED" ||
    row.status === "PASSED" ||
    row.status === "FAILED" ||
    row.status === "ERROR" ||
    row.completedAt != null;
  if (isFinished) {
    return false;
  }

  const startMs = row.availableFrom ? Date.parse(row.availableFrom) : null;
  const endIso = row.availableUntil ?? row.expiresAt;
  const endMs = endIso ? Date.parse(endIso) : null;
  const hasStart = startMs != null && !Number.isNaN(startMs);
  const hasEnd = endMs != null && !Number.isNaN(endMs);

  if (hasStart && hasEnd) {
    return startMs <= dayEndMs && endMs >= dayStartMs;
  }
  if (hasStart) {
    return startMs <= dayEndMs;
  }
  if (hasEnd) {
    return endMs >= dayStartMs;
  }
  return isWithinRange(row.createdAt, dayStartMs, dayEndMs);
}

function isYesterdayInterviewSession(row: AiInterviewRow, dayStartMs: number, dayEndMs: number): boolean {
  return isWithinRange(row.startedAt, dayStartMs, dayEndMs) || isWithinRange(row.completedAt, dayStartMs, dayEndMs);
}

function getTrackingBucket(status: AiInterviewStatus): Exclude<TrackingStatusFilter, "all"> {
  if (status === "IN_PROGRESS" || status === "SCORING") return "in_progress";
  if (status === "SCORED" || status === "PASSED" || status === "FAILED" || status === "ERROR") return "completed";
  return "waiting";
}

function getTrackingPriority(row: AiInterviewRow): number {
  if (row.status === "IN_PROGRESS" || row.status === "SCORING") return 0;
  if (row.proctorCandidateReady && !row.proctorApproved) return 1;
  if (getTrackingBucket(row.status) === "waiting") return 2;
  return 3;
}

function formatTrackingTimeHint(row: AiInterviewRow, t: TranslateFn, locale: Locale): string {
  if (row.status === "IN_PROGRESS" && row.startedAt) {
    return t("recruiter.interviews.ai.sessions.trackingStartedAt", {
      time: formatDateTime(row.startedAt, locale),
    });
  }
  if (row.status === "SCORING") {
    return t("recruiter.interviews.ai.sessions.trackingScoringHint");
  }
  if (row.completedAt) {
    return t("recruiter.interviews.ai.sessions.completedAtLabel", {
      time: formatDateTime(row.completedAt, locale),
    });
  }
  const endIso = row.availableUntil ?? row.expiresAt;
  if (row.availableFrom && endIso) {
    return t("recruiter.interviews.ai.sessions.trackingWindowRange", {
      from: formatDateTime(row.availableFrom, locale),
      until: formatDateTime(endIso, locale),
    });
  }
  if (row.availableFrom) {
    return t("recruiter.interviews.ai.sessions.trackingWindowOpenFrom", {
      from: formatDateTime(row.availableFrom, locale),
    });
  }
  if (endIso) {
    return t("recruiter.interviews.ai.sessions.trackingWindowUntil", {
      until: formatDateTime(endIso, locale),
    });
  }
  return t("recruiter.interviews.ai.sessions.trackingAssignedAt", {
    time: formatDateTime(row.createdAt, locale),
  });
}

function getPaginationItems(current: number, total: number): (number | "ellipsis-start" | "ellipsis-end")[] {
  if (total <= 7) {
    return Array.from({ length: total }, (_, i) => i + 1);
  }

  const showStartEllipsis = current > 4;
  const showEndEllipsis = current < total - 3;

  if (!showStartEllipsis && showEndEllipsis) {
    return [1, 2, 3, 4, 5, "ellipsis-end", total];
  }

  if (showStartEllipsis && !showEndEllipsis) {
    return [1, "ellipsis-start", total - 4, total - 3, total - 2, total - 1, total];
  }

  return [1, "ellipsis-start", current - 1, current, current + 1, "ellipsis-end", total];
}

function initials(name?: string | null) {
  if (!name) return "UV";
  return (
    name
      .split(" ")
      .filter(Boolean)
      .slice(-2)
      .map((part) => part[0])
      .join("")
      .toUpperCase() || "UV"
  );
}

function candidateName(row: AiInterviewRow, t: TranslateFn) {
  return (
    row.application?.candidateName ??
    t("recruiter.interviews.ai.sessions.candidateFallback", { id: row.candidateId ?? "?" })
  );
}

function scheduleOf(row: AiInterviewRow, t: TranslateFn, locale: Locale) {
  if (row.completedAt) {
    return {
      label: formatDateTime(row.completedAt, locale),
      hint: t("recruiter.interviews.ai.sessions.completedHint"),
    };
  }
  if (row.startedAt) {
    return {
      label: formatDateTime(row.startedAt, locale),
      hint: t("recruiter.interviews.ai.sessions.startedHint"),
    };
  }
  return {
    label: formatDateTime(row.createdAt, locale),
    hint: t("recruiter.interviews.ai.sessions.createdHint"),
  };
}

function exportCsv(rows: AiInterviewRow[], jobTitle: string, t: TranslateFn, locale: Locale) {
  if (rows.length === 0) {
    toast.warning(t("recruiter.interviews.ai.sessions.exportEmptyWarning"));
    return;
  }
  const headers = [
    t("recruiter.interviews.ai.sessions.csvHeaderId"),
    t("recruiter.interviews.ai.sessions.csvHeaderCandidate"),
    t("recruiter.interviews.ai.sessions.csvHeaderEmail"),
    t("recruiter.interviews.ai.sessions.csvHeaderAppId"),
    t("recruiter.interviews.ai.sessions.csvHeaderStatus"),
    t("recruiter.interviews.ai.sessions.csvHeaderScore"),
    t("recruiter.interviews.ai.sessions.csvHeaderCreated"),
    t("recruiter.interviews.ai.sessions.csvHeaderStarted"),
    t("recruiter.interviews.ai.sessions.csvHeaderCompleted"),
  ];
  const escape = (v: unknown) => `"${String(v ?? "").replace(/"/g, '""')}"`;
  const lines = rows.map((r) => [
    `AI-${r.id}`,
    candidateName(r, t),
    r.application?.candidateEmail ?? "",
    r.applicationId,
    getAiStatusLabel(r.status, t),
    r.overallScore != null ? r.overallScore : "",
    r.createdAt ? formatDate(r.createdAt, undefined, locale) : "",
    r.startedAt ? formatDate(r.startedAt, undefined, locale) : "",
    r.completedAt ? formatDate(r.completedAt, undefined, locale) : "",
  ].map(escape).join(","));

  const csvContent = "\uFEFF" + [headers.join(","), ...lines].join("\n");
  const blob = new Blob([csvContent], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = `${t("recruiter.interviews.ai.sessions.exportFilenamePrefix")}_${jobTitle.replace(/\s+/g, "_")}_${new Date().toISOString().slice(0, 10)}.csv`;
  link.click();
  URL.revokeObjectURL(url);
  toast.success(
    t("recruiter.interviews.ai.sessions.exportSuccessTitle"),
    t("recruiter.interviews.ai.sessions.exportSuccessDesc", { count: rows.length }),
  );
}

function ScoreCell({ row }: { row: AiInterviewRow }) {
  const t = useT();
  if (row.status === "SCORING") {
    return (
      <span className="text-xs italic text-[var(--color-primary)]">
        {t("recruiter.interviews.ai.sessions.scoringInline")}
      </span>
    );
  }
  const scoreNum = Number(row.overallScore);
  const hasValidScore = row.overallScore != null && !isNaN(scoreNum);
  if (!hasValidScore) {
    return (
      <span className="text-xs italic text-slate-400 dark:text-slate-500">
        {t("recruiter.interviews.ai.sessions.noScoreInline")}
      </span>
    );
  }
  const pct = Math.min(Math.max(scoreNum, 0), 100);
  const isPassed = row.passingScore != null ? scoreNum >= Number(row.passingScore) : scoreNum >= 50;

  return (
    <div className="flex w-36 flex-col gap-1.5">
      <div className="flex items-baseline justify-between">
        <span className="text-sm font-bold text-slate-900 dark:text-slate-100">
          {scoreNum.toFixed(1)} <span className="text-[11px] font-normal text-slate-400 dark:text-slate-500">/100</span>
        </span>
        <span
          className={cn(
            "rounded-full px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wider",
            isPassed
              ? "bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300"
              : "bg-rose-50 text-rose-700 dark:bg-rose-950/60 dark:text-rose-300"
          )}
        >
          {isPassed
            ? t("recruiter.interviews.ai.sessions.passedBadge")
            : t("recruiter.interviews.ai.sessions.failedBadge")}
        </span>
      </div>
      <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
        <div
          className={cn(
            "h-full rounded-full transition-all duration-500",
            isPassed ? "bg-emerald-500" : "bg-rose-500"
          )}
          style={{ width: `${pct}%` }}
        />
      </div>
    </div>
  );
}

function ActionMenu({
  open,
  onClose,
  items,
}: {
  open: boolean;
  onClose: () => void;
  items: { label: string; icon: typeof Copy; danger?: boolean; disabled?: boolean; title?: string; onClick: () => void }[];
}) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const onDoc = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) onClose();
    };
    document.addEventListener("mousedown", onDoc);
    return () => document.removeEventListener("mousedown", onDoc);
  }, [open, onClose]);

  if (!open) return null;
  return (
    <div
      ref={ref}
      className="absolute right-0 top-10 z-40 flex w-52 flex-col rounded-2xl border border-slate-200 bg-white p-1.5 shadow-xl dark:border-slate-800 dark:bg-slate-900 animate-in fade-in-50 zoom-in-95"
    >
      {items.map((item) => {
        const Icon = item.icon;
        return (
          <button
            key={item.label}
            type="button"
            disabled={item.disabled}
            title={item.title}
            className={cn(
              "flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-xs font-medium text-left transition-colors cursor-pointer disabled:cursor-not-allowed disabled:opacity-50",
              item.danger
                ? "text-rose-600 hover:bg-rose-50 dark:text-rose-400 dark:hover:bg-rose-950/50"
                : "text-slate-700 hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-slate-800"
            )}
            onClick={() => {
              item.onClick();
              onClose();
            }}
          >
            <Icon className="size-4 shrink-0" aria-hidden="true" />
            <span>{item.label}</span>
          </button>
        );
      })}
    </div>
  );
}

export function AiInterviewsPage() {
  const t = useT();
  const locale = useLocale();
  const job = useRecruitmentJob();
  const navigate = useNavigate();
  const location = useLocation();
  const client = useQueryClient();
  const askConfirm = useUiStore((s) => s.askConfirm);
  const [params, setParams] = useSearchParams();
  const { interviews, applicants, rows } = useJobAiInterviews(job.id);

  const activeSubNavTab = (params.get("tab") as AiInterviewTab) || "sessions";
  const [subNavDir, setSubNavDir] = useState<"left" | "right">("right");

  const [tab, setTab] = useState<QuickTab>("ALL");
  const [query, setQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState<AiInterviewStatus | "all">("all");
  const [timeRange, setTimeRange] = useState<TimeRange>("all");
  const [viewMode, setViewMode] = useState<"table" | "kanban">("table");
  const [menuId, setMenuId] = useState<number | null>(null);
  const [pageSize, setPageSize] = useState<number>(20);
  const [page, setPage] = useState<number>(1);
  const [jumpVal, setJumpVal] = useState("");
  const [isTableTransitioning, setIsTableTransitioning] = useState(false);
  const [creating, setCreating] = useState(false);
  const [selected, setSelected] = useState<number[]>([]);
  const [activeDropdown, setActiveDropdown] = useState<"status" | "time" | "export" | null>(null);
  const [trackingSearch, setTrackingSearch] = useState("");
  const [trackingDayFilter, setTrackingDayFilter] = useState<TrackingDayFilter>("today");
  const [trackingStatusFilter, setTrackingStatusFilter] = useState<TrackingStatusFilter>("all");
  const [expandedCandidates, setExpandedCandidates] = useState<Record<string, boolean>>({});

  const toggleExpandCandidate = (key: string) => {
    setExpandedCandidates((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  const openSessionDetail = (interviewId: number, target?: "questions" | "transcript" | "overview" | "auto") => {
    let sectionParam = "";
    if (target === "questions") {
      sectionParam = "?section=questions&from=sessions";
    } else if (target === "transcript") {
      sectionParam = "?section=transcript&from=sessions";
    } else if (target === "overview") {
      sectionParam = `?section=overview&from=${activeSubNavTab}`;
    } else if (target === "auto") {
      const match = rows.find((r) => r.id === interviewId);
      if (match && ["CREATED", "QUESTIONS_READY", "GENERATING"].includes(match.status)) {
        sectionParam = "?section=questions&from=sessions";
      } else if (match && match.status === "IN_PROGRESS") {
        sectionParam = "?section=transcript&from=sessions";
      } else {
        sectionParam = `?section=overview&from=${activeSubNavTab}`;
      }
    } else {
      sectionParam = `?from=${activeSubNavTab}`;
    }

    navigate(`/recruiter/jobs/${job.id}/ai-interviews/${interviewId}${sectionParam}`, {
      state: { backSearch: location.search },
    });
  };

  const subQuery = useQuery({
    queryKey: ["tenant-subscription-quota"],
    queryFn: companyApi.getSubscription,
  });
  const sub = subQuery.data?.data;

  // Redirect direct URL parameters (e.g. from RankingDetail) to the dedicated detail page
  useEffect(() => {
    const appId = params.get("applicationId");
    const intId = params.get("interviewId");
    if (intId && /^\d+$/.test(intId)) {
      navigate(`/recruiter/jobs/${job.id}/ai-interviews/${intId}`, { replace: true });
      return;
    }
    if (appId && rows.length > 0) {
      const match = rows.find((r) => String(r.applicationId) === appId);
      if (match) {
        navigate(`/recruiter/jobs/${job.id}/ai-interviews/${match.id}`, { replace: true });
      }
    }
  }, [params, rows, job.id, navigate]);

  // Click outside listener for dropdowns
  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      const target = e.target as HTMLElement;
      if (!target.closest("[data-dropdown-root]")) {
        setActiveDropdown(null);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setActiveDropdown(null);
      }
    };
    document.addEventListener("mousedown", handleClickOutside);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("mousedown", handleClickOutside);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, []);

  const counts = useMemo(() => {
    const by = (s: AiInterviewStatus) => rows.filter((r) => r.status === s).length;
    return {
      all: rows.length,
      ready: by("QUESTIONS_READY"),
      live: by("IN_PROGRESS"),
      scoring: by("SCORING"),
      scored: by("SCORED") + by("PASSED") + by("FAILED"),
    };
  }, [rows]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    const since = timeRange === "all" ? 0 : Date.now() - Number(timeRange) * DAY_MS;
    return rows.filter((row) => {
      if (tab !== "ALL" && (tab === "SCORED" ? !["SCORED", "PASSED", "FAILED"].includes(row.status) : row.status !== tab)) return false;
      if (statusFilter !== "all" && row.status !== statusFilter) return false;
      if (since && new Date(row.createdAt).getTime() < since) return false;
      if (!q) return true;
      return (
        candidateName(row, t).toLowerCase().includes(q) ||
        (row.application?.candidateEmail ?? "").toLowerCase().includes(q) ||
        `ai-${row.id}`.includes(q.replace("#", "")) ||
        String(row.applicationId) === q
      );
    });
  }, [rows, tab, statusFilter, timeRange, query, t]);

  const totalItems = filtered.length;
  const totalPages = Math.max(1, Math.ceil(totalItems / pageSize));
  const currentPage = Math.min(page, totalPages);
  const startIndex = (currentPage - 1) * pageSize;
  const pageRows = useMemo(
    () => filtered.slice(startIndex, startIndex + pageSize),
    [filtered, startIndex, pageSize],
  );
  const pageItems = useMemo(() => getPaginationItems(currentPage, totalPages), [currentPage, totalPages]);

  const todayCandidateGroups = useMemo(() => {
    const isYesterday = trackingDayFilter === "yesterday";
    const { dayStartMs, dayEndMs } = getLocalDayBounds(isYesterday ? -1 : 0);
    const matchedRows = rows.filter((r) =>
      isYesterday
        ? isYesterdayInterviewSession(r, dayStartMs, dayEndMs)
        : isTodayInterviewSession(r, dayStartMs, dayEndMs)
    );

    const map = new Map<string, AiInterviewRow[]>();
    for (const row of matchedRows) {
      const key = String(row.applicationId || (row.candidateId ? `c-${row.candidateId}` : `int-${row.id}`));
      const list = map.get(key) || [];
      list.push(row);
      map.set(key, list);
    }

    const groups: {
      key: string;
      applicationId: number;
      candidateId: number | null;
      candidateName: string;
      candidateEmail: string;
      attempts: AiInterviewRow[];
      latestAttempt: AiInterviewRow;
    }[] = [];

    for (const [key, groupRows] of map.entries()) {
      groupRows.sort((a, b) => {
        const prioDiff = getTrackingPriority(a) - getTrackingPriority(b);
        if (prioDiff !== 0) return prioDiff;
        const timeA = a.startedAt ?? a.completedAt ?? a.availableFrom ?? a.createdAt;
        const timeB = b.startedAt ?? b.completedAt ?? b.availableFrom ?? b.createdAt;
        const msA = timeA ? Date.parse(timeA) : a.id;
        const msB = timeB ? Date.parse(timeB) : b.id;
        return msB - msA;
      });

      const latest = groupRows[0];
      groups.push({
        key,
        applicationId: latest.applicationId,
        candidateId: latest.candidateId ?? null,
        candidateName: candidateName(latest, t),
        candidateEmail: latest.application?.candidateEmail ?? "—",
        attempts: groupRows,
        latestAttempt: latest,
      });
    }

    groups.sort((a, b) => {
      const prioDiff = getTrackingPriority(a.latestAttempt) - getTrackingPriority(b.latestAttempt);
      if (prioDiff !== 0) return prioDiff;
      const timeA = a.latestAttempt.startedAt ?? a.latestAttempt.availableFrom ?? a.latestAttempt.completedAt ?? a.latestAttempt.createdAt;
      const timeB = b.latestAttempt.startedAt ?? b.latestAttempt.availableFrom ?? b.latestAttempt.completedAt ?? b.latestAttempt.createdAt;
      const msA = timeA ? Date.parse(timeA) : a.latestAttempt.id;
      const msB = timeB ? Date.parse(timeB) : b.latestAttempt.id;
      return getTrackingBucket(a.latestAttempt.status) === "waiting" ? msA - msB : msB - msA;
    });

    return groups;
  }, [rows, t, trackingDayFilter]);

  const trackingCounts = useMemo(() => {
    let waiting = 0;
    let inProgress = 0;
    let completed = 0;
    for (const g of todayCandidateGroups) {
      const bucket = getTrackingBucket(g.latestAttempt.status);
      if (bucket === "waiting") waiting += 1;
      else if (bucket === "in_progress") inProgress += 1;
      else completed += 1;
    }
    return {
      all: todayCandidateGroups.length,
      waiting,
      inProgress,
      completed,
    };
  }, [todayCandidateGroups]);

  const filteredTrackingGroups = useMemo(() => {
    const q = trackingSearch.toLowerCase().trim();
    return todayCandidateGroups.filter((g) => {
      if (trackingStatusFilter !== "all" && getTrackingBucket(g.latestAttempt.status) !== trackingStatusFilter) {
        return false;
      }
      if (!q) return true;
      return (
        g.candidateName.toLowerCase().includes(q) ||
        g.candidateEmail.toLowerCase().includes(q) ||
        String(g.applicationId).includes(q) ||
        `ai-${g.latestAttempt.id}`.includes(q.replace("#", ""))
      );
    });
  }, [todayCandidateGroups, trackingStatusFilter, trackingSearch]);
  const triggerTableTransition = (action: () => void) => {
    setIsTableTransitioning(true);
    action();
    setTimeout(() => {
      setIsTableTransitioning(false);
    }, 200);
  };

  const goToPage = (nextPage: number, nextSize: number = pageSize) => {
    const calcTotalPages = Math.max(1, Math.ceil(totalItems / nextSize));
    const target = Math.max(1, Math.min(nextPage, calcTotalPages));
    triggerTableTransition(() => {
      setPage(target);
      if (nextSize !== pageSize) {
        setPageSize(nextSize);
      }
    });
  };

  const resetFilters = () => {
    setTab("ALL");
    setQuery("");
    setStatusFilter("all");
    setTimeRange("all");
    setPage(1);
  };

  const pageIds = pageRows.map((row) => row.id);
  const allPageSelected = pageIds.length > 0 && pageIds.every((id) => selected.includes(id));
  const toggleAllPage = () => {
    setSelected((prev) => (allPageSelected ? prev.filter((id) => !pageIds.includes(id)) : [...new Set([...prev, ...pageIds])]));
  };
  const toggleOne = (id: number) => {
    setSelected((prev) => (prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]));
  };

  const confirmDelete = (row: AiInterviewRow) =>
    askConfirm({
      title: t("recruiter.interviews.ai.sessions.deleteTitle", { id: row.id }),
      description: t("recruiter.interviews.ai.sessions.deleteDesc"),
      confirmLabel: t("recruiter.interviews.ai.sessions.deleteConfirm"),
      danger: true,
      onConfirm: async () => {
        await aiInterviewApi.remove(row.id);
        await client.invalidateQueries({ queryKey: queryKeys.aiInterviews.byJob(job.id) });
        toast.success(t("recruiter.interviews.ai.sessions.deleteToast"));
      },
    });

  const tabsConfig: { id: QuickTab; label: string; count: number; live?: boolean }[] = [
    { id: "ALL", label: t("recruiter.interviews.ai.sessions.tabAll"), count: counts.all },
    { id: "QUESTIONS_READY", label: t("recruiter.interviews.ai.sessions.tabReady"), count: counts.ready },
    { id: "IN_PROGRESS", label: t("recruiter.interviews.ai.sessions.tabLive"), count: counts.live, live: true },
    { id: "SCORING", label: t("recruiter.interviews.ai.sessions.tabScoring"), count: counts.scoring },
    { id: "SCORED", label: t("recruiter.interviews.ai.sessions.tabScored"), count: counts.scored },
  ];

  const handleSubNavChange = (nextTab: AiInterviewTab) => {
    const nextParams = new URLSearchParams(params);
    if (nextTab === "sessions") {
      nextParams.delete("tab");
    } else {
      nextParams.set("tab", nextTab);
    }
    setParams(nextParams);
  };

  return (
    <section className="flex flex-col gap-3.5 text-[var(--color-on-surface)]">
      {/* 1. Assessment-Style Sub Navigation Bar */}
      <AiInterviewSubNav
        jobId={job.id}
        activeTab={activeSubNavTab}
        onTabChange={handleSubNavChange}
        onDirectionChange={setSubNavDir}
      />

      {/* Subscription Alert Warning */}
      {sub && !sub.aiInterviewAllowed && (
        <div role="alert" className="flex items-center gap-3 rounded-2xl border border-amber-200/90 bg-amber-50/80 p-4 text-amber-900 shadow-2xs dark:border-amber-900/50 dark:bg-amber-950/30 dark:text-amber-200">
          <Ban className="size-5 shrink-0 text-amber-600 dark:text-amber-400" aria-hidden="true" />
          <p className="text-xs sm:text-sm">
            {!sub.aiInterviewEnabled ? (
              <>
                {t("recruiter.interviews.ai.sessions.subDisabledLead")}
                <strong>{sub.planName}</strong>
                {t("recruiter.interviews.ai.sessions.subDisabledMid")}
                <strong>{t("recruiter.interviews.ai.sessions.subDisabledFeature")}</strong>
                {t("recruiter.interviews.ai.sessions.subDisabledMid2")}
                <strong>Professional</strong>
                {t("recruiter.interviews.ai.sessions.subDisabledOr")}
                <strong>Enterprise</strong>
                {t("recruiter.interviews.ai.sessions.subDisabledEnd")}
              </>
            ) : (
              <>
                {t("recruiter.interviews.ai.sessions.subQuotaLead")}
                <strong>
                  {t("recruiter.interviews.ai.sessions.subQuotaHours", {
                    used: sub.usedAiInterviewSeconds <= 0
                      ? "0"
                      : sub.usedAiInterviewSeconds < 360
                        ? Math.max(0.01, sub.usedAiInterviewSeconds / 3600).toFixed(2)
                        : (sub.usedAiInterviewSeconds / 3600).toFixed(1),
                    max: sub.maxAiInterviewHours,
                  })}
                </strong>
                {t("recruiter.interviews.ai.sessions.subQuotaEnd")}
              </>
            )}
          </p>
        </div>
      )}

      <AssessmentError error={interviews.error} retry={() => void interviews.refetch()} />
      <AssessmentError error={applicants.error} retry={() => void applicants.refetch()} />

      {/* TAB CONTENT: CẤU HÌNH (CONFIG) */}
      {activeSubNavTab === "config" && (
        <div key="config" className={subNavDir === "left" ? "animate-nav-panel-left" : "animate-nav-panel-right"}>
          <AiInterviewErrorBoundary fallbackTitle="Không thể hiển thị cấu hình phỏng vấn AI">
            <AiInterviewConfigPanel jobId={job.id} onOpenDetail={openSessionDetail} />
          </AiInterviewErrorBoundary>
        </div>
      )}

      {/* TAB CONTENT: TÀI LIỆU RAG & TRI THỨC NỘI BỘ (KNOWLEDGE) */}
      {activeSubNavTab === "knowledge" && (
        <div key="knowledge" className={subNavDir === "left" ? "animate-nav-panel-left" : "animate-nav-panel-right"}>
          <AiInterviewErrorBoundary fallbackTitle="Không thể hiển thị kho tri thức RAG">
            <JobKnowledgeSection jobId={job.id} canEdit={true} />
          </AiInterviewErrorBoundary>
        </div>
      )}

      {/* TAB CONTENT: THEO DÕI LÀM BÀI HÔM NAY (TRACKING) */}
      {activeSubNavTab === "tracking" && (
        <div key="tracking" className={cn("flex flex-col gap-4", subNavDir === "left" ? "animate-nav-panel-left" : "animate-nav-panel-right")}>
          {/* Subscription Usage Card if available */}
          {sub && (
            <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 rounded-2xl border border-slate-200/80 bg-white p-4 shadow-2xs dark:border-slate-800 dark:bg-slate-900">
              <div className="flex items-center gap-3">
                <div className="grid size-10 place-items-center rounded-xl bg-[var(--color-primary-subtle)] text-[var(--color-primary)]">
                  <Bot className="size-5" />
                </div>
                <div>
                  <h4 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                    {t("recruiter.interviews.ai.sessions.quotaTitle", { plan: sub.planName })}
                  </h4>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    {!sub.aiInterviewEnabled
                      ? t("recruiter.interviews.ai.sessions.quotaNotIncluded")
                      : sub.maxAiInterviewHours < 0
                        ? t("recruiter.interviews.ai.sessions.quotaUnlimited")
                        : t("recruiter.interviews.ai.sessions.quotaUsed", {
                            used: sub.usedAiInterviewSeconds <= 0
                              ? "0"
                              : sub.usedAiInterviewSeconds < 360
                                ? Math.max(0.01, sub.usedAiInterviewSeconds / 3600).toFixed(2)
                                : (sub.usedAiInterviewSeconds / 3600).toFixed(1),
                            max: sub.maxAiInterviewHours,
                          })}
                  </p>
                </div>
              </div>
              {sub.aiInterviewEnabled && sub.maxAiInterviewHours > 0 && (
                <div className="w-full sm:w-60">
                  <div className="flex justify-between text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">
                    <span>{t("recruiter.interviews.ai.sessions.quotaProgressLabel")}</span>
                    <span>
                      {sub.usedAiInterviewSeconds > 0 && Math.round(((sub.usedAiInterviewSeconds / 3600) / sub.maxAiInterviewHours) * 100) === 0
                        ? "<1%"
                        : `${Math.min(100, Math.round(((sub.usedAiInterviewSeconds / 3600) / sub.maxAiInterviewHours) * 100))}%`}
                    </span>
                  </div>
                  <div className="h-2 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
                    <div
                      className="h-full rounded-full bg-[var(--color-primary)] transition-all"
                      style={{
                        width: `${sub.usedAiInterviewSeconds > 0
                          ? Math.max(1, Math.min(100, Math.round(((sub.usedAiInterviewSeconds / 3600) / sub.maxAiInterviewHours) * 100)))
                          : 0}%`,
                      }}
                    />
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Today's AI Interview Tracking + Proctor Hub Side Card */}
          <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_320px]">
          <div className="min-w-0 overflow-hidden rounded-2xl border border-slate-200/80 bg-white shadow-2xs dark:border-slate-800 dark:bg-slate-900">
            <div className="flex flex-col gap-3 border-b border-slate-100 dark:border-slate-800/80 p-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <span className="w-fit rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-bold text-slate-600 dark:bg-slate-800 dark:text-slate-400">
                  {t("recruiter.interviews.ai.sessions.trackingCandidatesCount", { count: todayCandidateGroups.length })}
                </span>
                <div className="flex flex-wrap items-center gap-2.5">
                  {todayCandidateGroups.length > 0 && (
                    <div className="relative">
                      <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 size-3.5 text-slate-400" />
                      <input
                        type="text"
                        value={trackingSearch}
                        onChange={(e) => setTrackingSearch(e.target.value)}
                        placeholder={t("recruiter.interviews.ai.sessions.trackingSearchPlaceholder")}
                        className="h-8 w-44 sm:w-52 rounded-xl border border-slate-200 bg-slate-50 pl-8 pr-3 text-xs text-slate-800 placeholder:text-slate-400 focus:border-[var(--color-primary)] focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                      />
                      {trackingSearch && (
                        <button
                          type="button"
                          aria-label={t("recruiter.interviews.ai.sessions.clearSearchAria")}
                          onClick={() => setTrackingSearch("")}
                          className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200"
                        >
                          <X className="size-3" />
                        </button>
                      )}
                    </div>
                  )}
                  <div className="inline-flex items-center rounded-xl bg-slate-100 p-1 dark:bg-slate-800" role="group">
                    {(
                      [
                        { key: "today", label: t("recruiter.interviews.ai.sessions.trackingDayToday") },
                        { key: "yesterday", label: t("recruiter.interviews.ai.sessions.trackingDayYesterday") },
                      ] as const
                    ).map((option) => (
                      <button
                        key={option.key}
                        type="button"
                        onClick={() => {
                          setTrackingDayFilter(option.key);
                          setTrackingStatusFilter("all");
                        }}
                        className={cn(
                          "rounded-lg px-2.5 py-1 text-xs font-semibold transition-all cursor-pointer whitespace-nowrap",
                          trackingDayFilter === option.key
                            ? "bg-white text-[var(--color-primary-hover)] shadow-2xs dark:bg-slate-900 dark:text-[var(--color-primary)]"
                            : "text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white"
                        )}
                      >
                        {option.label}
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              {todayCandidateGroups.length > 0 && (
                <div className="flex flex-wrap items-center gap-1.5">
                  {(
                    [
                      { key: "all", label: t("recruiter.interviews.ai.sessions.trackingFilterAll", { count: trackingCounts.all }) },
                      { key: "waiting", label: t("recruiter.interviews.ai.sessions.trackingFilterWaiting", { count: trackingCounts.waiting }) },
                      { key: "in_progress", label: t("recruiter.interviews.ai.sessions.trackingFilterInProgress", { count: trackingCounts.inProgress }) },
                      { key: "completed", label: t("recruiter.interviews.ai.sessions.trackingFilterCompleted", { count: trackingCounts.completed }) },
                    ] as const
                  ).map((pill) => (
                    <button
                      key={pill.key}
                      type="button"
                      onClick={() => setTrackingStatusFilter(pill.key)}
                      className={cn(
                        "inline-flex items-center rounded-full px-3 py-1 text-xs font-semibold transition-colors cursor-pointer",
                        trackingStatusFilter === pill.key
                          ? "bg-[var(--color-primary-soft)] text-[var(--color-primary-hover)] border border-[var(--color-primary)]/30"
                          : "bg-slate-100 text-slate-600 hover:bg-slate-200/70 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700"
                      )}
                    >
                      {pill.label}
                    </button>
                  ))}
                </div>
              )}
            </div>

            <div className="divide-y divide-slate-100 dark:divide-slate-800/80">
              {todayCandidateGroups.length === 0 ? (
                <div className="p-8 text-center text-xs text-slate-500 dark:text-slate-400">
                  {trackingDayFilter === "yesterday"
                    ? t("recruiter.interviews.ai.sessions.trackingEmptyYesterday")
                    : t("recruiter.interviews.ai.sessions.trackingEmpty")}
                </div>
              ) : filteredTrackingGroups.length === 0 ? (
                <div className="p-8 text-center text-xs text-slate-500 dark:text-slate-400">
                  {trackingSearch.trim()
                    ? t("recruiter.interviews.ai.sessions.trackingSearchEmpty", { query: trackingSearch })
                    : t("recruiter.interviews.ai.sessions.trackingFilterEmpty")}
                </div>
              ) : (
                filteredTrackingGroups.map((group) => {
                  const hasMultipleAttempts = group.attempts.length > 1;
                  const isExpanded = !!expandedCandidates[group.key];
                  const latest = group.latestAttempt;
                  const bucket = getTrackingBucket(latest.status);
                  const isLive = latest.status === "IN_PROGRESS";
                  const isFinished = bucket === "completed" || latest.status === "SCORING";

                  return (
                    <div key={group.key} className="flex flex-col transition-colors">
                      <div className="flex flex-wrap items-center justify-between gap-3 p-3.5 hover:bg-slate-50/60 dark:hover:bg-slate-800/40 transition-colors">
                        {/* Candidate Info */}
                        <div className="flex items-center gap-3 min-w-0">
                          <div className="relative flex size-9 shrink-0 items-center justify-center rounded-full bg-[var(--color-primary-soft)] text-xs font-bold text-[var(--color-primary-hover)] border border-[var(--color-primary)]/25">
                            {initials(group.candidateName)}
                            {isLive && (
                              <span
                                className="absolute -right-0.5 -bottom-0.5 size-2.5 rounded-full bg-emerald-500 ring-2 ring-white dark:ring-slate-900 animate-pulse"
                                aria-hidden="true"
                              />
                            )}
                          </div>
                          <div className="min-w-0">
                            <div className="flex items-center gap-2 flex-wrap">
                              <p className="text-xs font-semibold text-slate-900 dark:text-slate-100 truncate">
                                {group.candidateName}
                              </p>
                              <span className="font-mono text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                                #AI-{latest.id}
                              </span>
                              {hasMultipleAttempts && (
                                <button
                                  type="button"
                                  onClick={() => toggleExpandCandidate(group.key)}
                                  className="inline-flex items-center gap-1 rounded-full bg-[var(--color-primary-soft)] border border-[var(--color-primary)]/25 px-2 py-0.5 text-[10px] font-bold text-[var(--color-primary-hover)] hover:bg-[var(--color-primary-subtle)] transition-colors cursor-pointer"
                                  title={t("recruiter.interviews.ai.sessions.expandAttemptsTitle")}
                                >
                                  <span>{t("recruiter.interviews.ai.sessions.attemptsBadge", { count: group.attempts.length })}</span>
                                  <ChevronDown className={cn("size-3 transition-transform duration-200", isExpanded && "rotate-180")} />
                                </button>
                              )}
                            </div>
                            <p className="text-[11px] text-slate-400 dark:text-slate-500 truncate">
                              {group.candidateEmail} • {t("recruiter.interviews.ai.sessions.applicationTag", { id: group.applicationId })}
                            </p>
                            <p className="mt-0.5 inline-flex items-center gap-1 text-[11px] text-slate-500 dark:text-slate-400">
                              <Clock className="size-3 shrink-0 text-slate-400" aria-hidden="true" />
                              <span>{formatTrackingTimeHint(latest, t, locale)}</span>
                            </p>
                          </div>
                        </div>

                        {/* Status, Progress/Score & Actions */}
                        <div className="flex flex-wrap items-center gap-3 sm:gap-4">
                          <div className="flex flex-col items-end gap-1">
                            <div className="flex flex-wrap items-center justify-end gap-1.5">
                              <AiStatusBadge status={latest.status} />
                              {!latest.startedAt && !latest.completedAt && latest.proctorCandidateReady && !latest.proctorApproved && (
                                <span className="inline-flex items-center rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-bold text-amber-800 border border-amber-300 animate-pulse">
                                  {t("recruiter.interviews.ai.sessions.trackingProctorWaiting")}
                                </span>
                              )}
                              {!latest.startedAt && !latest.completedAt && latest.proctorApproved && (
                                <span className="inline-flex items-center rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] font-bold text-emerald-800 border border-emerald-300">
                                  {t("recruiter.interviews.ai.sessions.trackingProctorApproved")}
                                </span>
                              )}
                              {latest.proctorTerminated && (
                                <span
                                  className="inline-flex items-center rounded-full bg-rose-100 px-2 py-0.5 text-[10px] font-bold text-rose-800 border border-rose-300"
                                  title={latest.proctorTerminationReason ?? undefined}
                                >
                                  {t("recruiter.interviews.ai.sessions.trackingProctorTerminated")}
                                </span>
                              )}
                            </div>

                            {isFinished ? (
                              <ScoreCell row={latest} />
                            ) : (
                              <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                                {t("recruiter.interviews.ai.sessions.trackingMetaQuestionsDuration", {
                                  questions: latest.questionCount,
                                  minutes: latest.durationMinutes ?? 30,
                                })}
                              </span>
                            )}
                          </div>

                          <div className="flex items-center gap-2">
                            {hasMultipleAttempts && (
                              <button
                                type="button"
                                onClick={() => toggleExpandCandidate(group.key)}
                                className={cn(
                                  "inline-flex h-8 items-center gap-1 rounded-xl border px-2.5 text-xs font-semibold transition-all cursor-pointer",
                                  isExpanded
                                    ? "border-[var(--color-primary)]/40 bg-[var(--color-primary-soft)] text-[var(--color-primary-hover)]"
                                    : "border-[var(--color-primary)]/25 bg-[var(--color-primary-subtle)] text-[var(--color-primary)] hover:bg-[var(--color-primary-soft)]"
                                )}
                              >
                                <History className="size-3.5" />
                                <span className="hidden sm:inline">{t("recruiter.interviews.ai.sessions.attemptsBtn")}</span>
                                <span>({group.attempts.length})</span>
                                <ChevronDown className={cn("size-3.5 transition-transform duration-200", isExpanded && "rotate-180")} />
                              </button>
                            )}

                            <button
                              type="button"
                              onClick={() => openSessionDetail(latest.id, "overview")}
                              className="inline-flex h-8 items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-700 hover:border-[var(--color-primary)]/40 hover:bg-[var(--color-primary-subtle)] transition-all cursor-pointer dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                            >
                              <Eye className="size-3.5 text-[var(--color-primary)]" />
                              <span>
                                {isFinished
                                  ? t("recruiter.interviews.ai.sessions.viewReportBtn")
                                  : t("recruiter.interviews.ai.sessions.trackingOpenSessionBtn")}
                              </span>
                            </button>
                          </div>
                        </div>
                      </div>

                      {/* Expanded Attempts History Accordion */}
                      {hasMultipleAttempts && isExpanded && (
                        <div className="border-t border-slate-100 bg-slate-50/60 p-3.5 dark:border-slate-800/80 dark:bg-slate-900/40 animate-in fade-in-50 duration-150">
                          <div className="mb-2.5 flex items-center justify-between">
                            <div className="flex items-center gap-2">
                              <History className="size-3.5 text-[var(--color-primary)]" />
                              <span className="text-xs font-bold text-slate-700 dark:text-slate-300">
                                {t("recruiter.interviews.ai.sessions.historyTitle", { name: group.candidateName })}
                              </span>
                              <span className="rounded-full bg-slate-200/70 dark:bg-slate-700 px-2 py-0.2 text-[10px] font-bold text-slate-600 dark:text-slate-300">
                                {t("recruiter.interviews.ai.sessions.historySessionsCount", { count: group.attempts.length })}
                              </span>
                            </div>
                            <span className="text-[11px] text-slate-400 hidden sm:inline">
                              {t("recruiter.interviews.ai.sessions.historyOrderHint")}
                            </span>
                          </div>

                          <div className="divide-y divide-slate-100 rounded-xl border border-slate-200/80 bg-white dark:divide-slate-800/80 dark:border-slate-800 dark:bg-slate-900 overflow-hidden shadow-2xs">
                            {group.attempts.map((attempt, index) => {
                              const isLatest = index === 0;
                              const attemptFinished = getTrackingBucket(attempt.status) === "completed" || attempt.status === "SCORING";
                              return (
                                <div
                                  key={attempt.id}
                                  className="flex flex-wrap items-center justify-between gap-3 p-3 hover:bg-slate-50/70 dark:hover:bg-slate-800/40 transition-colors"
                                >
                                  <div className="flex items-center gap-3">
                                    <span className="flex size-6 items-center justify-center rounded-full bg-slate-100 text-[11px] font-bold text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                                      #{group.attempts.length - index}
                                    </span>
                                    <div>
                                      <div className="flex items-center gap-2">
                                        <span className="text-xs font-bold text-slate-900 dark:text-slate-100">
                                          Lần {group.attempts.length - index}
                                        </span>
                                        {isLatest && (
                                          <span className="rounded-full bg-[var(--color-primary-soft)] border border-[var(--color-primary)]/25 px-2 py-0.2 text-[10px] font-bold text-[var(--color-primary-hover)]">
                                            {t("recruiter.interviews.ai.sessions.latestAttemptBadge")}
                                          </span>
                                        )}
                                        <AiStatusBadge status={attempt.status} />
                                      </div>
                                      <p className="text-[11px] text-slate-400 dark:text-slate-500 mt-0.5">
                                        {formatTrackingTimeHint(attempt, t, locale)}
                                      </p>
                                    </div>
                                  </div>

                                  <div className="flex items-center gap-4">
                                    {attemptFinished ? (
                                      <ScoreCell row={attempt} />
                                    ) : (
                                      <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                                        {t("recruiter.interviews.ai.sessions.trackingMetaQuestionsDuration", {
                                          questions: attempt.questionCount,
                                          minutes: attempt.durationMinutes ?? 30,
                                        })}
                                      </span>
                                    )}
                                    <button
                                      type="button"
                                      onClick={() => openSessionDetail(attempt.id, "overview")}
                                      className="inline-flex h-7 items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-semibold text-slate-700 hover:border-[var(--color-primary)]/40 hover:bg-[var(--color-primary-subtle)] transition-all cursor-pointer dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                                    >
                                      <Eye className="size-3 text-[var(--color-primary)]" />
                                      <span>
                                        {attemptFinished
                                          ? t("recruiter.interviews.ai.sessions.viewReportBtn")
                                          : t("recruiter.interviews.ai.sessions.trackingOpenSessionBtn")}
                                      </span>
                                    </button>
                                  </div>
                                </div>
                              );
                            })}
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })
              )}
            </div>
          </div>

          {(() => {
            const proctorActive = rows.filter(
              (r) => !r.completedAt && !r.proctorTerminated && ["QUESTIONS_READY", "IN_PROGRESS"].includes(r.status),
            );
            const proctorPending = proctorActive.filter((r) => !r.proctorApproved && !r.startedAt).length;
            const proctorLive = proctorActive.filter((r) => r.status === "IN_PROGRESS").length;
            return (
              <aside className="rounded-2xl border border-sky-200/90 bg-gradient-to-b from-sky-50/80 via-white to-white p-5 shadow-2xs lg:sticky lg:top-4 dark:border-sky-900/50 dark:from-sky-950/30 dark:via-slate-900 dark:to-slate-900">
                <div className="flex items-start gap-3">
                  <span className="grid size-11 shrink-0 place-items-center rounded-xl bg-sky-600 text-white shadow-xs">
                    <Video className="size-5" aria-hidden="true" />
                  </span>
                  <div className="min-w-0">
                    <span className="inline-flex items-center gap-1 rounded-full bg-sky-100 px-2.5 py-0.5 text-[11px] font-semibold text-sky-700 dark:bg-sky-950/60 dark:text-sky-300">
                      Giám sát trực tiếp · WebRTC
                    </span>
                    <h4 className="mt-1.5 text-base font-bold text-slate-900 dark:text-slate-100">
                      Phòng giám sát tập trung
                    </h4>
                  </div>
                </div>

                <p className="mt-3 text-xs leading-5 text-slate-600 dark:text-slate-400">
                  Theo dõi camera ứng viên theo thời gian thực như Google Meet, duyệt góc quay trước khi thi và xử lý vi phạm ngay lập tức.
                </p>

                <div className="mt-4 space-y-2 rounded-xl border border-sky-100 bg-white/90 p-3 text-xs dark:border-slate-800 dark:bg-slate-900/70">
                  <div className="flex items-center justify-between">
                    <span className="text-slate-500 dark:text-slate-400">Phiên đang mở</span>
                    <span className="font-bold tabular-nums text-slate-900 dark:text-slate-100">{proctorActive.length}</span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-slate-500 dark:text-slate-400">Chờ duyệt góc quay</span>
                    <span className={`font-bold tabular-nums ${proctorPending > 0 ? "text-amber-600" : "text-slate-700 dark:text-slate-300"}`}>
                      {proctorPending}
                    </span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-slate-500 dark:text-slate-400">Đang phỏng vấn</span>
                    <span className={`font-bold tabular-nums ${proctorLive > 0 ? "text-emerald-600" : "text-slate-700 dark:text-slate-300"}`}>
                      {proctorLive}
                    </span>
                  </div>
                </div>

                <Link
                  to={`/recruiter/jobs/${job.id}/ai-interviews/proctor-hub`}
                  className="mt-4 inline-flex h-10 w-full items-center justify-center gap-2 rounded-xl bg-sky-600 px-4 text-sm font-semibold text-white shadow-xs transition-colors hover:bg-sky-700"
                >
                  <Video className="size-4" aria-hidden="true" />
                  <span>Vào phòng giám sát</span>
                </Link>
              </aside>
            );
          })()}
          </div>
        </div>
      )}

      {/* TAB CONTENT: PHIÊN PHỎNG VẤN (SESSIONS) */}
      {activeSubNavTab === "sessions" && (
        <div key="sessions" className={cn("flex flex-col gap-3.5", subNavDir === "left" ? "animate-nav-panel-left" : "animate-nav-panel-right")}>
          {/* Multi-Select Floating / Top Batch Action Bar */}
          {selected.length > 0 && (
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-slate-900 px-4 py-2.5 text-white shadow-xl animate-in fade-in slide-in-from-top-2">
              <div className="flex flex-wrap items-center gap-3 text-sm">
                <span className="grid size-6 place-items-center rounded-full bg-[var(--color-primary)] text-xs font-bold">
                  {selected.length}
                </span>
                <span className="font-medium">
                  {t("recruiter.interviews.ai.sessions.selectedBannerCount", { count: selected.length })}
                </span>
                <button
                  type="button"
                  className="text-xs text-[var(--color-primary)] hover:underline cursor-pointer"
                  onClick={() => setSelected(pageRows.map((row) => row.id))}
                >
                  {t("recruiter.interviews.ai.sessions.selectAllOnPage", { count: pageRows.length })}
                </button>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    const selectedRows = filtered.filter((r) => selected.includes(r.id));
                    exportCsv(selectedRows, job.title, t, locale);
                  }}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-white/10 px-3 py-1.5 text-xs font-medium hover:bg-white/20 transition-colors cursor-pointer"
                >
                  <Download className="size-3.5" />{" "}
                  {t("recruiter.interviews.ai.sessions.exportSelectedCsvBtn", { count: selected.length })}
                </button>
                <button
                  type="button"
                  onClick={() => setSelected([])}
                  className="inline-flex items-center gap-1 rounded-xl bg-white/5 px-2.5 py-1.5 text-xs text-slate-300 hover:bg-white/10 transition-colors cursor-pointer"
                >
                  <X className="size-3.5" /> {t("recruiter.interviews.ai.sessions.clearSelection")}
                </button>
              </div>
            </div>
          )}

          {/* Main Data Card with Toolbar, Tabs, Table & Pagination */}
          <div className="overflow-hidden rounded-2xl border border-slate-200/80 bg-white shadow-2xs dark:border-slate-800 dark:bg-slate-900">
            {/* Sub-status Quick Tabs (Segmented Control matching Assessment) */}
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 dark:border-slate-800/80 p-3 bg-white dark:bg-slate-900">
              <div className="flex items-center gap-1 overflow-x-auto scrollbar-none rounded-xl bg-slate-100/70 p-1 dark:bg-slate-800/60 shrink-0">
                {tabsConfig.map((item) => {
                  const active = tab === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => {
                        setTab(item.id);
                        setPage(1);
                      }}
                      className={cn(
                        "flex items-center gap-1.5 whitespace-nowrap rounded-lg px-3 py-1.5 text-xs font-medium transition-all cursor-pointer",
                        active
                          ? "bg-white font-semibold text-[var(--color-primary-hover)] shadow-xs dark:bg-slate-900 dark:text-[var(--color-primary)]"
                          : "text-slate-600 hover:bg-slate-200/60 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200"
                      )}
                    >
                      {item.live && (
                        <span className="size-1.5 rounded-full bg-sky-500 animate-pulse" />
                      )}
                      <span>{item.label}</span>
                      <span
                        className={cn(
                          "rounded-full px-1.5 py-0.2 text-[10px] font-mono",
                          active
                            ? "bg-[var(--color-primary-soft)] text-[var(--color-primary-hover)]"
                            : "bg-slate-200/70 text-slate-500 dark:bg-slate-700/60 dark:text-slate-400"
                        )}
                      >
                        {item.count}
                      </span>
                    </button>
                  );
                })}
              </div>

              <div className="flex items-center gap-1.5">
                {/* View Mode Toggle */}
                <div className="flex items-center rounded-xl bg-slate-100/70 p-0.5 dark:bg-slate-800/60">
                  <button
                    type="button"
                    onClick={() => setViewMode("table")}
                    className={cn(
                      "inline-flex h-8 items-center gap-1 rounded-lg px-2.5 text-xs font-medium transition-colors cursor-pointer",
                      viewMode === "table"
                        ? "bg-white text-slate-900 shadow-2xs dark:bg-slate-900 dark:text-slate-100"
                        : "text-slate-500 hover:text-slate-800 dark:text-slate-400"
                    )}
                    aria-label={t("recruiter.interviews.ai.sessions.tableAria")}
                  >
                    <LayoutList className="size-3.5 text-[var(--color-primary)]" aria-hidden="true" />
                    <span>{t("recruiter.interviews.ai.sessions.tableLabel")}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setViewMode("kanban")}
                    className={cn(
                      "inline-flex h-8 items-center gap-1 rounded-lg px-2.5 text-xs font-medium transition-colors cursor-pointer",
                      viewMode === "kanban"
                        ? "bg-white text-slate-900 shadow-2xs dark:bg-slate-900 dark:text-slate-100"
                        : "text-slate-500 hover:text-slate-800 dark:text-slate-400"
                    )}
                    aria-label={t("recruiter.interviews.ai.sessions.kanbanAria")}
                  >
                    <Kanban className="size-3.5 text-slate-500" aria-hidden="true" />
                    <span>{t("recruiter.interviews.ai.sessions.kanbanLabel")}</span>
                  </button>
                </div>
              </div>
            </div>

            {/* Toolbar: Search, Filters & Primary Create Action */}
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 dark:border-slate-800/80 p-3 bg-white dark:bg-slate-900">
              <div className="flex min-w-[280px] flex-1 flex-wrap items-center gap-2">
                {/* Search Input */}
                <div className="relative min-w-[220px] max-w-sm flex-1">
                  <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-slate-400" aria-hidden="true" />
                  <input
                    className="h-9 w-full rounded-xl border border-slate-200 bg-slate-50/60 pl-9 pr-8 text-xs outline-none transition-[box-shadow,border-color] placeholder:text-slate-400 focus:border-[var(--color-primary)] focus:bg-white focus:ring-2 focus:ring-[var(--color-primary)]/20 dark:border-slate-700 dark:bg-slate-800/60 dark:focus:bg-slate-900"
                    placeholder={t("recruiter.interviews.ai.sessions.searchPlaceholder")}
                    value={query}
                    onChange={(e) => {
                      setQuery(e.target.value);
                      setPage(1);
                    }}
                  />
                  {query && (
                    <button
                      type="button"
                      aria-label={t("recruiter.interviews.ai.sessions.clearSearchAria")}
                      onClick={() => {
                        setQuery("");
                        setPage(1);
                      }}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 cursor-pointer"
                    >
                      <X className="size-3.5" />
                    </button>
                  )}
                </div>

                {/* Dropdown Panel: Trạng thái chi tiết */}
                <div className="relative" data-dropdown-root>
                  <button
                    type="button"
                    onClick={() => setActiveDropdown(activeDropdown === "status" ? null : "status")}
                    className={cn(
                      "inline-flex h-9 items-center gap-1.5 rounded-xl border px-3 text-xs font-medium transition-all cursor-pointer whitespace-nowrap",
                      statusFilter !== "all"
                        ? "border-[var(--color-primary)]/30 bg-[var(--color-primary-soft)] text-[var(--color-primary-hover)] font-semibold shadow-2xs"
                        : "border-slate-200 bg-slate-50/60 text-slate-700 hover:bg-slate-100 hover:border-slate-300 dark:border-slate-700 dark:bg-slate-800/60 dark:text-slate-200"
                    )}
                    aria-expanded={activeDropdown === "status"}
                  >
                    <Filter className="size-3.5 text-slate-400" />
                    <span>
                      {statusFilter === "all"
                        ? t("recruiter.interviews.ai.sessions.allStatuses")
                        : getAiStatusLabel(statusFilter, t)}
                    </span>
                    <ChevronDown className={cn("size-3.5 text-slate-400 transition-transform", activeDropdown === "status" && "rotate-180")} />
                  </button>

                  {activeDropdown === "status" && (
                    <div className="absolute left-0 top-full mt-1.5 z-40 w-56 rounded-2xl border border-slate-200 bg-white p-1.5 shadow-xl dark:border-slate-800 dark:bg-slate-900 animate-in fade-in-50 zoom-in-95">
                      <p className="px-2.5 py-1 text-[10px] font-bold uppercase tracking-wider text-slate-400 dark:text-slate-500">
                        {t("recruiter.interviews.ai.sessions.filterByStatusTitle")}
                      </p>
                      <button
                        type="button"
                        onClick={() => {
                          setStatusFilter("all");
                          setPage(1);
                          setActiveDropdown(null);
                        }}
                        className={cn(
                          "flex w-full items-center justify-between rounded-lg px-2.5 py-1.5 text-xs text-left transition-colors cursor-pointer",
                          statusFilter === "all"
                            ? "bg-[var(--color-primary-soft)] font-semibold text-[var(--color-primary-hover)]"
                            : "text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
                        )}
                      >
                        <span>{t("recruiter.interviews.ai.sessions.allStatuses")}</span>
                        <span className="rounded-full bg-slate-100 dark:bg-slate-800 px-1.5 py-0.5 text-[10px] font-mono text-slate-500">
                          {counts.all}
                        </span>
                      </button>
                      {AI_INTERVIEW_STATUSES.map((s) => {
                        const rowCount = rows.filter((r) => r.status === s).length;
                        return (
                          <button
                            key={s}
                            type="button"
                            onClick={() => {
                              setStatusFilter(s);
                              setPage(1);
                              setActiveDropdown(null);
                            }}
                            className={cn(
                              "flex w-full items-center justify-between rounded-lg px-2.5 py-1.5 text-xs text-left transition-colors cursor-pointer",
                              statusFilter === s
                                ? "bg-[var(--color-primary-soft)] font-semibold text-[var(--color-primary-hover)]"
                                : "text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
                            )}
                          >
                            <div className="flex items-center gap-2">
                              <span className={cn("size-2 rounded-full", s === "SCORED" || s === "PASSED" ? "bg-emerald-500" : s === "IN_PROGRESS" ? "bg-sky-500" : s === "QUESTIONS_READY" ? "bg-amber-500" : s === "FAILED" || s === "ERROR" ? "bg-rose-500" : "bg-slate-400")} />
                              <span>{getAiStatusLabel(s, t)}</span>
                            </div>
                            <div className="flex items-center gap-1.5">
                              <span className="rounded-full bg-slate-100 dark:bg-slate-800 px-1.5 py-0.5 text-[10px] font-mono text-slate-500">
                                {rowCount}
                              </span>
                              {statusFilter === s && <Check className="size-3.5 text-[var(--color-primary)]" />}
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>

                {/* Dropdown Panel: Khung thời gian */}
                <div className="relative" data-dropdown-root>
                  <button
                    type="button"
                    onClick={() => setActiveDropdown(activeDropdown === "time" ? null : "time")}
                    className={cn(
                      "inline-flex h-9 items-center gap-1.5 rounded-xl border px-3 text-xs font-medium transition-all cursor-pointer whitespace-nowrap",
                      timeRange !== "all"
                        ? "border-[var(--color-primary)]/30 bg-[var(--color-primary-soft)] text-[var(--color-primary-hover)] font-semibold shadow-2xs"
                        : "border-slate-200 bg-slate-50/60 text-slate-700 hover:bg-slate-100 hover:border-slate-300 dark:border-slate-700 dark:bg-slate-800/60 dark:text-slate-200"
                    )}
                    aria-expanded={activeDropdown === "time"}
                  >
                    <span>
                      {timeRange === "all"
                        ? t("recruiter.interviews.ai.sessions.timeAll")
                        : timeRange === "7"
                          ? t("recruiter.interviews.ai.sessions.time7")
                          : timeRange === "30"
                            ? t("recruiter.interviews.ai.sessions.time30")
                            : t("recruiter.interviews.ai.sessions.time90")}
                    </span>
                    <ChevronDown className={cn("size-3.5 text-slate-400 transition-transform", activeDropdown === "time" && "rotate-180")} />
                  </button>

                  {activeDropdown === "time" && (
                    <div className="absolute left-0 top-full mt-1.5 z-40 w-48 rounded-2xl border border-slate-200 bg-white p-1.5 shadow-xl dark:border-slate-800 dark:bg-slate-900 animate-in fade-in-50 zoom-in-95">
                      <p className="px-2.5 py-1 text-[10px] font-bold uppercase tracking-wider text-slate-400 dark:text-slate-500">
                        {t("recruiter.interviews.ai.sessions.timeCreatedTitle")}
                      </p>
                      {[
                        { value: "all", label: t("recruiter.interviews.ai.sessions.timeAll") },
                        { value: "7", label: t("recruiter.interviews.ai.sessions.time7") },
                        { value: "30", label: t("recruiter.interviews.ai.sessions.time30") },
                        { value: "90", label: t("recruiter.interviews.ai.sessions.time90") },
                      ].map((item) => (
                        <button
                          key={item.value}
                          type="button"
                          onClick={() => {
                            setTimeRange(item.value as TimeRange);
                            setPage(1);
                            setActiveDropdown(null);
                          }}
                          className={cn(
                            "flex w-full items-center justify-between rounded-lg px-2.5 py-1.5 text-xs text-left transition-colors cursor-pointer",
                            timeRange === item.value
                              ? "bg-[var(--color-primary-soft)] font-semibold text-[var(--color-primary-hover)]"
                              : "text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
                          )}
                        >
                          <span>{item.label}</span>
                          {timeRange === item.value && <Check className="size-3.5 text-[var(--color-primary)]" />}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              </div>

              <div className="flex shrink-0 items-center gap-2">
                {/* Dropdown Panel: Xuất file */}
                <div className="relative" data-dropdown-root>
                  <button
                    type="button"
                    onClick={() => setActiveDropdown(activeDropdown === "export" ? null : "export")}
                    className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50/60 px-3 text-xs font-medium text-slate-700 hover:bg-slate-100 hover:border-slate-300 transition-all cursor-pointer dark:border-slate-700 dark:bg-slate-800/60 dark:text-slate-200"
                    aria-expanded={activeDropdown === "export"}
                  >
                    <Download className="size-3.5 text-slate-500" />
                    <span>{t("recruiter.interviews.ai.sessions.exportBtn")}</span>
                    <ChevronDown className={cn("size-3.5 text-slate-400 transition-transform", activeDropdown === "export" && "rotate-180")} />
                  </button>

                  {activeDropdown === "export" && (
                    <div className="absolute right-0 top-full mt-1.5 z-40 w-52 rounded-2xl border border-slate-200 bg-white p-1.5 shadow-xl dark:border-slate-800 dark:bg-slate-900 animate-in fade-in-50 zoom-in-95">
                      <button
                        type="button"
                        onClick={() => {
                          exportCsv(filtered, job.title, t, locale);
                          setActiveDropdown(null);
                        }}
                        className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-xs text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
                      >
                        <Download className="size-4 text-emerald-600" />
                        <div className="text-left">
                          <p className="font-semibold">{t("recruiter.interviews.ai.sessions.exportAllFiltered")}</p>
                          <p className="text-[10px] text-slate-400">
                            {t("recruiter.interviews.ai.sessions.sessionsCount", { count: filtered.length })}
                          </p>
                        </div>
                      </button>
                      {selected.length > 0 && (
                        <button
                          type="button"
                          onClick={() => {
                            const selectedRows = filtered.filter((r) => selected.includes(r.id));
                            exportCsv(selectedRows, job.title, t, locale);
                            setActiveDropdown(null);
                          }}
                          className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-xs text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer border-t border-slate-100 dark:border-slate-800"
                        >
                          <Download className="size-4 text-[var(--color-primary)]" />
                          <div className="text-left">
                            <p className="font-semibold">{t("recruiter.interviews.ai.sessions.exportSelected")}</p>
                            <p className="text-[10px] text-slate-400">
                              {t("recruiter.interviews.ai.sessions.selectedSessionsCount", { count: selected.length })}
                            </p>
                          </div>
                        </button>
                      )}
                    </div>
                  )}
                </div>

                {/* Primary Action Button: Tạo phỏng vấn mới (matching Assessment) */}
                <button
                  type="button"
                  disabled={Boolean(sub && !sub.aiInterviewAllowed)}
                  title={
                    sub && !sub.aiInterviewEnabled
                      ? t("recruiter.interviews.ai.sessions.tooltipPlanDisabled", { plan: sub.planName })
                      : sub && !sub.aiInterviewAllowed
                      ? t("recruiter.interviews.ai.sessions.tooltipQuotaExceeded")
                      : undefined
                  }
                  onClick={() => setCreating(true)}
                  className={cn(
                    "inline-flex h-9 shrink-0 items-center justify-center gap-1.5 rounded-xl px-3 text-xs font-semibold shadow-xs transition-colors cursor-pointer",
                    sub && !sub.aiInterviewAllowed
                      ? "cursor-not-allowed bg-slate-200 text-slate-500 shadow-none dark:bg-slate-800 dark:text-slate-400"
                      : "bg-[var(--color-primary)] text-white hover:bg-[var(--color-primary-hover)]"
                  )}
                >
                  {sub && !sub.aiInterviewAllowed ? (
                    <>
                      <Ban className="size-3.5" aria-hidden="true" />
                      <span>
                        {!sub.aiInterviewEnabled
                          ? t("recruiter.interviews.ai.sessions.lockedByPlan")
                          : t("recruiter.interviews.ai.sessions.quotaExceeded")}
                      </span>
                    </>
                  ) : (
                    <>
                      <PlusCircle className="size-3.5" aria-hidden="true" />
                      <span>{t("recruiter.interviews.ai.sessions.createNewBtn")}</span>
                    </>
                  )}
                </button>
              </div>
            </div>

            {/* Active Filter Chips Bar */}
            {(query || statusFilter !== "all" || timeRange !== "all" || tab !== "ALL") && (
              <div className="flex flex-wrap items-center gap-2 border-t border-slate-100 dark:border-slate-800 px-4 py-2 text-xs bg-slate-50/40 dark:bg-slate-800/20">
                <span className="font-medium text-slate-400">{t("recruiter.interviews.ai.sessions.activeFiltersLabel")}</span>
                {query && (
                  <span className="inline-flex items-center gap-1 rounded-full bg-[var(--color-primary-soft)] text-[var(--color-primary-hover)] px-2.5 py-0.5 text-xs font-medium">
                    {t("recruiter.interviews.ai.sessions.chipKeyword", { query })}
                    <button
                      type="button"
                      onClick={() => setQuery("")}
                      className="rounded-full p-0.5 hover:bg-[var(--color-primary)]/15 cursor-pointer"
                      aria-label={t("recruiter.interviews.ai.sessions.chipClearKeywordAria")}
                    >
                      <X className="size-3" />
                    </button>
                  </span>
                )}
                {statusFilter !== "all" && (
                  <span className="inline-flex items-center gap-1 rounded-full bg-[var(--color-primary-soft)] text-[var(--color-primary-hover)] px-2.5 py-0.5 text-xs font-medium">
                    {t("recruiter.interviews.ai.sessions.chipStatus", { status: getAiStatusLabel(statusFilter, t) })}
                    <button
                      type="button"
                      onClick={() => setStatusFilter("all")}
                      className="rounded-full p-0.5 hover:bg-[var(--color-primary)]/15 cursor-pointer"
                      aria-label={t("recruiter.interviews.ai.sessions.chipClearStatusAria")}
                    >
                      <X className="size-3" />
                    </button>
                  </span>
                )}
                {timeRange !== "all" && (
                  <span className="inline-flex items-center gap-1 rounded-full bg-[var(--color-primary-soft)] text-[var(--color-primary-hover)] px-2.5 py-0.5 text-xs font-medium">
                    {t("recruiter.interviews.ai.sessions.chipTime", { days: timeRange })}
                    <button
                      type="button"
                      onClick={() => setTimeRange("all")}
                      className="rounded-full p-0.5 hover:bg-[var(--color-primary)]/15 cursor-pointer"
                      aria-label={t("recruiter.interviews.ai.sessions.chipClearTimeAria")}
                    >
                      <X className="size-3" />
                    </button>
                  </span>
                )}
                {tab !== "ALL" && (
                  <span className="inline-flex items-center gap-1 rounded-full bg-[var(--color-primary-soft)] text-[var(--color-primary-hover)] px-2.5 py-0.5 text-xs font-medium">
                    {t("recruiter.interviews.ai.sessions.chipTab", {
                      tab: tabsConfig.find((item) => item.id === tab)?.label ?? "",
                    })}
                    <button
                      type="button"
                      onClick={() => setTab("ALL")}
                      className="rounded-full p-0.5 hover:bg-[var(--color-primary)]/15 cursor-pointer"
                      aria-label={t("recruiter.interviews.ai.sessions.chipClearTabAria")}
                    >
                      <X className="size-3" />
                    </button>
                  </span>
                )}
                <button
                  type="button"
                  onClick={resetFilters}
                  className="ml-auto text-xs font-semibold text-[var(--color-primary)] hover:underline cursor-pointer"
                >
                  {t("recruiter.interviews.ai.sessions.clearAllFilters")}
                </button>
              </div>
            )}

            {/* Loading skeleton */}
            {interviews.isPending && (
              <div className="p-4">
                <TableSkeleton columns={9} rows={5} className="min-w-0 w-full border-0" />
              </div>
            )}

            {/* Empty state */}
            {interviews.isSuccess && !pageRows.length && (
              <div className="flex flex-col items-center justify-center gap-3 p-12 text-center">
                <div className="grid size-12 place-items-center rounded-2xl bg-[var(--color-primary-subtle)] text-[var(--color-primary)] shadow-2xs">
                  <Bot className="size-6" aria-hidden="true" />
                </div>
                <div>
                  <p className="font-semibold text-slate-900 dark:text-slate-100">
                    {rows.length === 0
                      ? t("recruiter.interviews.ai.sessions.emptyNoSessionsTitle")
                      : t("recruiter.interviews.ai.sessions.emptyNoMatchTitle")}
                  </p>
                  <p className="mt-1 text-xs text-slate-500 dark:text-slate-400 max-w-sm">
                    {rows.length === 0
                      ? t("recruiter.interviews.ai.sessions.emptyNoSessionsDesc")
                      : t("recruiter.interviews.ai.sessions.emptyNoMatchDesc")}
                  </p>
                </div>
                {rows.length === 0 && (
                  <button
                    type="button"
                    onClick={() => setCreating(true)}
                    className="mt-2 inline-flex h-9 items-center gap-1.5 rounded-xl bg-[var(--color-primary)] px-4 text-xs font-semibold text-white shadow-xs hover:bg-[var(--color-primary-hover)] transition-colors cursor-pointer"
                  >
                    <PlusCircle className="size-4" aria-hidden="true" />
                    {t("recruiter.interviews.ai.sessions.createNewBtn")}
                  </button>
                )}
              </div>
            )}

            {/* Data View */}
            {viewMode === "table" ? (
              pageRows.length > 0 && (
                <>
                  <div
                    className={cn(
                      "overflow-x-auto transition-opacity duration-200",
                      isTableTransitioning && "opacity-50 pointer-events-none"
                    )}
                  >
                    <table className="w-full min-w-[1050px] border-collapse text-left text-sm">
                      <thead>
                        <tr className="h-11 bg-slate-50/80 dark:bg-slate-800/50 text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400 border-b border-slate-200/70 dark:border-slate-800">
                          <th className="w-10 px-3 py-2 text-center">
                            <input
                              type="checkbox"
                              className="size-4 cursor-pointer accent-[var(--color-primary)] rounded"
                              checked={allPageSelected}
                              onChange={toggleAllPage}
                              aria-label={t("recruiter.interviews.ai.sessions.selectAllPageAria")}
                            />
                          </th>
                          <th className="px-4 py-2">{t("recruiter.interviews.ai.sessions.colSession")}</th>
                          <th className="px-4 py-2">{t("recruiter.interviews.ai.sessions.colCandidate")}</th>
                          <th className="px-4 py-2">{t("recruiter.interviews.ai.sessions.colPosition")}</th>
                          <th className="px-4 py-2">{t("recruiter.interviews.ai.sessions.colFormat")}</th>
                          <th className="px-4 py-2">{t("recruiter.interviews.ai.sessions.colTime")}</th>
                          <th className="px-4 py-2">{t("recruiter.interviews.ai.sessions.colStatus")}</th>
                          <th className="px-4 py-2">{t("recruiter.interviews.ai.sessions.colScore")}</th>
                          <th className="px-4 py-2 text-right">{t("recruiter.interviews.ai.sessions.colActions")}</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
                        {pageRows.map((row) => {
                          const schedule = scheduleOf(row, t, locale);
                          const name = candidateName(row, t);
                          const isRowSelected = selected.includes(row.id);

                          return (
                            <tr
                              key={row.id}
                              className={cn(
                                "group transition-colors",
                                isRowSelected
                                  ? "bg-[var(--color-primary-subtle)]/50"
                                  : "hover:bg-slate-50/70 dark:hover:bg-slate-800/40"
                              )}
                            >
                              <td className="w-10 px-3 py-2 text-center">
                                <input
                                  type="checkbox"
                                  className="size-3.5 cursor-pointer accent-[var(--color-primary)] rounded"
                                  checked={isRowSelected}
                                  onChange={() => toggleOne(row.id)}
                                  aria-label={t("recruiter.interviews.ai.sessions.selectSessionAria", { id: row.id })}
                                />
                              </td>
                              <td className="px-4 py-2">
                                <div className="flex flex-col">
                                  <button
                                    type="button"
                                    onClick={() => openSessionDetail(row.id, "auto")}
                                    className="text-left text-xs font-semibold tracking-tight text-slate-900 hover:text-[var(--color-primary)] dark:text-slate-100 transition-colors cursor-pointer"
                                  >
                                    {t("recruiter.interviews.ai.sessions.sessionTitle", { jobTitle: job.title })}
                                  </button>
                                  <div className="flex items-center gap-1.5 text-[11px] text-slate-400 dark:text-slate-500 mt-0.5">
                                    <span>
                                      {t("recruiter.interviews.ai.sessions.passingThresholdMeta", {
                                        score: row.passingScore ?? "—",
                                      })}
                                    </span>
                                  </div>
                                </div>
                              </td>
                              <td className="px-4 py-2">
                                <div className="flex items-center gap-2">
                                  <div className="flex size-7 shrink-0 items-center justify-center rounded-full bg-[var(--color-primary-soft)] text-[10px] font-bold text-[var(--color-primary-hover)] border border-[var(--color-primary)]/25 shadow-2xs">
                                    {initials(name)}
                                  </div>
                                  <div className="flex flex-col min-w-0">
                                    <span className="font-semibold text-slate-900 dark:text-slate-100 truncate text-xs">
                                      {name}
                                    </span>
                                    <span className="text-[11px] text-slate-400 dark:text-slate-500 truncate">
                                      {row.application?.candidateEmail ?? "—"}
                                    </span>
                                  </div>
                                </div>
                              </td>
                              <td className="px-4 py-2">
                                <div className="flex flex-col">
                                  <span className="font-medium text-xs text-slate-800 dark:text-slate-200">
                                    {row.application?.jobTitle ?? job.title}
                                  </span>
                                  <span className="inline-flex items-center gap-1 text-[11px] text-slate-400 dark:text-slate-500">
                                    <Building2 className="size-3" aria-hidden="true" />
                                    {[row.application?.jobDepartment, row.application?.jobLocation].filter(Boolean).join(" · ") || "—"}
                                  </span>
                                </div>
                              </td>
                              <td className="px-4 py-2">
                                <span className="inline-flex items-center gap-1 rounded-full bg-slate-100 dark:bg-slate-800 px-2 py-0.5 text-[10px] font-semibold text-slate-600 dark:text-slate-300">
                                  <Type className="size-2.5 text-slate-400" aria-hidden="true" />
                                  {t("recruiter.interviews.ai.sessions.formatText")}
                                </span>
                              </td>
                              <td className="px-4 py-2">
                                <div className="flex flex-col">
                                  <span className="text-xs font-medium text-slate-800 dark:text-slate-200">{schedule.label}</span>
                                  <span className="text-[10px] text-slate-400 dark:text-slate-500">{schedule.hint}</span>
                                </div>
                              </td>
                              <td className="px-4 py-2">
                                <AiStatusBadge status={row.status} />
                              </td>
                              <td className="px-4 py-2">
                                <ScoreCell row={row} />
                              </td>
                              <td className="px-4 py-2 text-right">
                                <div className="relative flex items-center justify-end gap-1.5">
                                  <button
                                    type="button"
                                    onClick={() => openSessionDetail(row.id, "auto")}
                                    className="inline-flex h-7 items-center gap-1 rounded-lg bg-[var(--color-primary-soft)] px-2.5 text-xs font-semibold text-[var(--color-primary-hover)] hover:bg-[var(--color-primary-subtle)] transition-colors cursor-pointer"
                                  >
                                    <span>
                                      {row.status === "SCORED" || row.status === "PASSED" || row.status === "FAILED"
                                        ? t("recruiter.interviews.ai.sessions.viewFeedback")
                                        : t("recruiter.interviews.ai.sessions.viewDetails")}
                                    </span>
                                    <ArrowRight className="size-3" aria-hidden="true" />
                                  </button>
                                  <button
                                    type="button"
                                    className="flex size-7 items-center justify-center rounded-lg text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-slate-200 transition-colors cursor-pointer"
                                    aria-label={t("recruiter.interviews.ai.sessions.moreActionsAria")}
                                    onClick={() => setMenuId(menuId === row.id ? null : row.id)}
                                  >
                                    <MoreVertical className="size-3.5" aria-hidden="true" />
                                  </button>
                                  <ActionMenu
                                    open={menuId === row.id}
                                    onClose={() => setMenuId(null)}
                                    items={[
                                      {
                                        label: t("recruiter.interviews.ai.sessions.copySessionCode"),
                                        icon: Copy,
                                        onClick: () => {
                                          void navigator.clipboard.writeText(String(row.id));
                                          toast.success(t("recruiter.interviews.ai.sessions.copiedSessionCodeToast"));
                                        },
                                      },
                                      {
                                        label: t("recruiter.interviews.ai.sessions.deleteSessionMenu"),
                                        icon: Ban,
                                        danger: true,
                                        disabled: !!row.startedAt || !["CREATED", "QUESTIONS_READY", "ERROR"].includes(row.status),
                                        title: t("recruiter.interviews.ai.sessions.deleteDisabledTitle"),
                                        onClick: () => confirmDelete(row),
                                      },
                                    ]}
                                  />
                                </div>
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>

                  {/* Pagination matching AssessmentsPage */}
                  <div className="flex flex-col gap-3 border-t border-slate-100 dark:border-slate-800 px-4 py-3 sm:flex-row sm:items-center sm:justify-between text-xs text-slate-600 dark:text-slate-400">
                    <div className="flex flex-wrap items-center gap-2">
                      <span>
                        {t("recruiter.interviews.ai.sessions.showingRangeLead")}
                        <strong className="text-slate-900 dark:text-slate-100 font-semibold">
                          {totalItems === 0 ? 0 : startIndex + 1} - {Math.min(startIndex + pageSize, totalItems)}
                        </strong>
                        {t("recruiter.interviews.ai.sessions.showingRangeMid")}
                        <strong className="text-slate-900 dark:text-slate-100 font-semibold">{totalItems}</strong>
                        {t("recruiter.interviews.ai.sessions.showingRangeEnd")}
                      </span>
                      <span className="text-slate-300 dark:text-slate-700">•</span>
                      <div className="flex items-center gap-1.5">
                        <span>{t("recruiter.interviews.ai.sessions.rowsPerPage")}</span>
                        <select
                          className="h-8 rounded-lg border border-slate-200 bg-slate-50/60 px-2 text-xs font-medium text-slate-700 outline-none hover:border-slate-300 focus:border-[var(--color-primary)] dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 cursor-pointer"
                          value={pageSize}
                          onChange={(e) => {
                            const newSize = Number(e.target.value);
                            goToPage(1, newSize);
                          }}
                        >
                          {PAGE_SIZE_OPTIONS.map((size) => (
                            <option key={size} value={size}>
                              {size}
                            </option>
                          ))}
                        </select>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5 self-end sm:self-auto">
                      <button
                        type="button"
                        aria-label={t("recruiter.interviews.ai.sessions.firstPageAria")}
                        onClick={() => goToPage(1)}
                        disabled={currentPage <= 1}
                        className="flex size-8 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-600 hover:bg-slate-50 hover:text-slate-900 disabled:opacity-40 disabled:cursor-not-allowed dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700 transition-colors cursor-pointer"
                      >
                        <ChevronsLeft className="size-4" />
                      </button>
                      <button
                        type="button"
                        aria-label={t("recruiter.interviews.ai.sessions.prevPageAria")}
                        onClick={() => goToPage(currentPage - 1)}
                        disabled={currentPage <= 1}
                        className="flex size-8 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-600 hover:bg-slate-50 hover:text-slate-900 disabled:opacity-40 disabled:cursor-not-allowed dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700 transition-colors cursor-pointer"
                      >
                        <ChevronLeft className="size-4" />
                      </button>

                      <div className="flex items-center gap-1">
                        {pageItems.map((item, index) => {
                          if (item === "ellipsis-start" || item === "ellipsis-end") {
                            return (
                              <span key={`${item}-${index}`} className="px-1 text-slate-400">
                                …
                              </span>
                            );
                          }
                          const isCurrent = item === currentPage;
                          return (
                            <button
                              key={item}
                              type="button"
                              onClick={() => goToPage(item)}
                              className={cn(
                                "flex size-8 items-center justify-center rounded-lg text-xs font-semibold transition-colors cursor-pointer",
                                isCurrent
                                  ? "bg-[var(--color-primary)] text-white shadow-2xs"
                                  : "border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 hover:border-slate-300 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700"
                              )}
                            >
                              {item}
                            </button>
                          );
                        })}
                      </div>

                      <button
                        type="button"
                        aria-label={t("recruiter.interviews.ai.sessions.nextPageAria")}
                        onClick={() => goToPage(currentPage + 1)}
                        disabled={currentPage >= totalPages}
                        className="flex size-8 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-600 hover:bg-slate-50 hover:text-slate-900 disabled:opacity-40 disabled:cursor-not-allowed dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700 transition-colors cursor-pointer"
                      >
                        <ChevronRight className="size-4" />
                      </button>
                      <button
                        type="button"
                        aria-label={t("recruiter.interviews.ai.sessions.lastPageAria")}
                        onClick={() => goToPage(totalPages)}
                        disabled={currentPage >= totalPages}
                        className="flex size-8 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-600 hover:bg-slate-50 hover:text-slate-900 disabled:opacity-40 disabled:cursor-not-allowed dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700 transition-colors cursor-pointer"
                      >
                        <ChevronsRight className="size-4" />
                      </button>

                      <div className="ml-2 flex items-center gap-1.5 pl-2 border-l border-slate-200 dark:border-slate-700">
                        <span className="text-[11px] text-slate-400">{t("recruiter.interviews.ai.sessions.jumpTo")}</span>
                        <input
                          type="number"
                          min={1}
                          max={totalPages}
                          value={jumpVal}
                          onChange={(e) => setJumpVal(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === "Enter") {
                              const p = parseInt(jumpVal, 10);
                              if (!isNaN(p)) {
                                goToPage(p);
                                setJumpVal("");
                              }
                            }
                          }}
                          placeholder={String(currentPage)}
                          className="h-8 w-12 rounded-lg border border-slate-200 bg-slate-50/60 px-1.5 text-center text-xs outline-none focus:border-[var(--color-primary)] dark:border-slate-700 dark:bg-slate-800"
                        />
                      </div>
                    </div>
                  </div>
                </>
              )
            ) : (
              <div className="p-12 text-center">
                <ListFilter className="mx-auto size-8 text-slate-300 dark:text-slate-600" aria-hidden="true" />
                <p className="mt-3 text-sm font-semibold text-slate-700 dark:text-slate-300">
                  {t("recruiter.interviews.ai.sessions.kanbanTitle")}
                </p>
                <p className="mt-1 text-xs text-slate-400 dark:text-slate-500">
                  {t("recruiter.interviews.ai.sessions.kanbanDesc")}
                </p>
              </div>
            )}
          </div>

          {/* Workflow Explanation Box */}
          <div className="rounded-2xl border border-slate-200/80 bg-slate-50/60 p-5 shadow-2xs dark:border-slate-800 dark:bg-slate-900/40">
            <div className="flex flex-col items-start justify-between gap-5 lg:flex-row lg:items-center">
              <div className="flex max-w-md flex-col gap-1">
                <div className="flex items-center gap-2">
                  <div className="flex size-7 items-center justify-center rounded-lg bg-[var(--color-primary-soft)] text-[var(--color-primary)]">
                    <Sparkles className="size-4" aria-hidden="true" />
                  </div>
                  <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                    {t("recruiter.interviews.ai.sessions.workflowTitle")}
                  </h3>
                </div>
                <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
                  {t("recruiter.interviews.ai.sessions.workflowDesc")}
                </p>
              </div>

              <div className="grid w-full flex-1 grid-cols-2 gap-2.5 sm:grid-cols-4 lg:w-auto">
                {[
                  {
                    n: 1,
                    icon: Upload,
                    title: t("recruiter.interviews.ai.sessions.step1Title"),
                    desc: job.title,
                  },
                  {
                    n: 2,
                    icon: SlidersHorizontal,
                    title: t("recruiter.interviews.ai.sessions.step2Title"),
                    desc: t("recruiter.interviews.ai.sessions.step2Desc"),
                  },
                  {
                    n: 3,
                    icon: Inbox,
                    title: t("recruiter.interviews.ai.sessions.step3Title"),
                    desc: t("recruiter.interviews.ai.sessions.step3Desc"),
                  },
                  {
                    n: 4,
                    icon: Verified,
                    title: t("recruiter.interviews.ai.sessions.step4Title"),
                    desc: t("recruiter.interviews.ai.sessions.step4Desc"),
                  },
                ].map((step) => {
                  const StepIcon = step.icon;
                  return (
                    <div
                      key={step.n}
                      className="flex flex-col gap-1 rounded-xl border border-slate-200/70 bg-white p-3 shadow-2xs dark:border-slate-800 dark:bg-slate-900"
                    >
                      <div className="flex items-center justify-between">
                        <span className="flex size-5 items-center justify-center rounded-full bg-[var(--color-primary-soft)] text-[11px] font-bold text-[var(--color-primary-hover)] border border-[var(--color-primary)]/25">
                          {step.n}
                        </span>
                        <StepIcon className="size-3.5 text-[var(--color-primary)]" aria-hidden="true" />
                      </div>
                      <span className="mt-1 text-xs font-semibold text-slate-900 dark:text-slate-100 truncate">
                        {step.title}
                      </span>
                      <span className="text-[11px] text-slate-400 dark:text-slate-500 truncate leading-tight">
                        {step.desc}
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Dialogs */}
      {creating && (
        <CreateAiInterviewDialog
          jobId={job.id}
          applicants={applicants.data ?? []}
          existingApplicationIds={new Set(rows.map((r) => r.applicationId))}
          onClose={() => setCreating(false)}
          onCreated={(created) => {
            setCreating(false);
            openSessionDetail(created.id);
          }}
        />
      )}
    </section>
  );
}
