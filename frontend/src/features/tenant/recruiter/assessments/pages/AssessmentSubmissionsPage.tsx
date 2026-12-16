import { AssessmentJobReportPanel } from "../components/AssessmentJobReportPanel";
import { useEffect, useMemo, useRef, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  ChevronsLeft,
  ChevronsRight,
  Clock3,
  Eye,
  LayoutGrid,
  Loader2,
  Maximize2,
  Pencil,
  RefreshCw,
  Rows3,
  Search,
  Send,
  ShieldAlert,
  SlidersHorizontal,
  Users,
  Video,
  X,
} from "lucide-react";
import { assessmentApi } from "@/api/tenant/assessmentApi";
import type { SubmissionStatus, SubmissionSummary } from "@/api/types/assessment";
import { AssessmentError } from "@/components/ux/assessmentUi";
import { AssessmentSubNav } from "../components/AssessmentSubNav";
import { TableSkeleton } from "@/components/ux/Skeleton";
import { useProctorWebRtcViewer } from "@/features/tenant/shared/proctor/useProctorWebRtcViewer";
import { formatDate as fmtLocaleDate, formatDateTime as fmtLocaleDateTime, formatTime as fmtLocaleTime, useLocale, useT, type Locale, type TranslateFn } from "@/i18n";
import { getApiErrorMessage } from "@/lib/axios";
import { queryKeys } from "@/lib/query-keys";
import { cn } from "@/lib/utils";
import { toast } from "@/stores/toastStore";
import { isDemoAssessmentTitle } from "@/lib/assessmentTitle";
import { useRecruitmentJob } from "../../jobs/components/JobRecruitmentWorkspace";

type StatusTab = "ALL" | "IN_PROGRESS" | "DONE" | "EXPIRED" | "VIOLATED";

const PAGE_SIZE_OPTIONS = [10, 20, 50, 100] as const;
const REFRESH_MS = 5_000;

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

const tabs: { id: StatusTab; labelKey: string; match: (status: SubmissionStatus, violated: boolean) => boolean }[] = [
  { id: "ALL", labelKey: "recruiter.assessments.submissions.tabs.all", match: () => true },
  { id: "IN_PROGRESS", labelKey: "recruiter.assessments.submissions.tabs.inProgress", match: (status) => status === "IN_PROGRESS" || status === "NOT_STARTED" },
  { id: "DONE", labelKey: "recruiter.assessments.submissions.tabs.done", match: (status) => status === "SUBMITTED" || status === "GRADED" },
  { id: "EXPIRED", labelKey: "recruiter.assessments.submissions.tabs.expired", match: (status) => status === "EXPIRED" },
  { id: "VIOLATED", labelKey: "recruiter.assessments.submissions.tabs.violated", match: (_status, violated) => violated },
];

function formatTime(iso: string | null, locale: Locale, t: TranslateFn) {
  if (!iso) return t("recruiter.assessments.common.dash");
  return fmtLocaleTime(iso, { hour: "2-digit", minute: "2-digit" }, locale);
}

function formatDate(iso: string | null, locale: Locale) {
  if (!iso) return "";
  return fmtLocaleDate(iso, { day: "2-digit", month: "2-digit", year: "numeric" }, locale);
}

function isSameDay(iso1: string | null, iso2: string | null) {
  if (!iso1 || !iso2) return true;
  const d1 = new Date(iso1);
  const d2 = new Date(iso2);
  return d1.getFullYear() === d2.getFullYear() && d1.getMonth() === d2.getMonth() && d1.getDate() === d2.getDate();
}

function computeDuration(startedAt: string | null, submittedAt: string | null, t: TranslateFn): string | null {
  if (!startedAt || !submittedAt) return null;
  const diffMs = new Date(submittedAt).getTime() - new Date(startedAt).getTime();
  if (diffMs <= 0) return null;
  const totalMinutes = Math.round(diffMs / 60000);
  if (totalMinutes < 60) return `${Math.max(1, totalMinutes)} ${t("recruiter.assessments.common.minutesUnit")}`;
  const hours = Math.floor(totalMinutes / 60);
  const mins = totalMinutes % 60;
  return mins > 0
    ? t("recruiter.assessments.common.hoursMinutesShort", { hours, mins })
    : t("recruiter.assessments.submissions.durationHours", { hours });
}

function formatRemaining(seconds: number, t: TranslateFn) {
  const minutes = Math.floor(seconds / 60);
  return minutes > 0
    ? t("recruiter.assessments.submissions.remainingMinutes", { minutes })
    : t("recruiter.assessments.submissions.remainingSeconds", { seconds });
}

function initials(name: string | null | undefined) {
  const parts = (name ?? "").trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "—";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0] ?? ""}${parts[parts.length - 1][0] ?? ""}`.toUpperCase();
}

function statusMeta(status: SubmissionStatus, t: TranslateFn) {
  switch (status) {
    case "GRADED":
      return {
        label: t("recruiter.assessments.submissions.status.GRADED"),
        badge: "bg-emerald-50 text-emerald-700 border border-emerald-200/70 dark:bg-emerald-950/40 dark:text-emerald-300 dark:border-emerald-800/40",
        dot: "bg-emerald-500",
      };
    case "SUBMITTED":
      return {
        label: t("recruiter.assessments.submissions.status.SUBMITTED"),
        badge: "bg-[var(--color-primary-soft)] text-[var(--color-primary-hover)] border border-[var(--color-primary)]/20",
        dot: "bg-[var(--color-primary)]",
      };
    case "IN_PROGRESS":
      return {
        label: t("recruiter.assessments.submissions.status.IN_PROGRESS"),
        badge: "bg-sky-50 text-sky-700 border border-sky-200/70 dark:bg-sky-950/40 dark:text-sky-300 dark:border-sky-800/40",
        dot: "bg-sky-500 animate-pulse",
      };
    case "NOT_STARTED":
      return {
        label: t("recruiter.assessments.submissions.status.NOT_STARTED"),
        badge: "bg-slate-100 text-slate-700 border border-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:border-slate-700",
        dot: "bg-slate-400",
      };
    case "EXPIRED":
      return {
        label: t("recruiter.assessments.submissions.status.EXPIRED"),
        badge: "bg-rose-50 text-rose-700 border border-rose-200/70 dark:bg-rose-950/40 dark:text-rose-300 dark:border-rose-800/40",
        dot: "bg-rose-500",
      };
    default:
      return {
        label: t("recruiter.assessments.submissions.status.CANCELLED"),
        badge: "bg-slate-100 text-slate-600 border border-slate-200 dark:bg-slate-800 dark:text-slate-400 dark:border-slate-700",
        dot: "bg-slate-400",
      };
  }
}

function StatusBadge({ status }: { status: SubmissionStatus }) {
  const t = useT();
  const meta = statusMeta(status, t);
  return (
    <span className={cn("inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-semibold", meta.badge)}>
      <span className={cn("size-1.5 rounded-full", meta.dot)} />
      {meta.label}
    </span>
  );
}

export function AssessmentSubmissionsPage() {
  const t = useT();
  const job = useRecruitmentJob();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [params, setParams] = useSearchParams();

  const requestedPage = Math.max(1, parseInt(params.get("page") || "1", 10) || 1);
  const rawSize = parseInt(params.get("limit") || params.get("size") || "10", 10);
  const requestedSize = (PAGE_SIZE_OPTIONS as readonly number[]).includes(rawSize) ? rawSize : 10;
  const requestedQ = params.get("q") ?? "";
  const requestedTab = (params.get("tab") as StatusTab) ?? "ALL";
  const initialTab: StatusTab = ["ALL", "IN_PROGRESS", "DONE", "EXPIRED", "VIOLATED"].includes(requestedTab) ? requestedTab : "ALL";

  const [tab, setTab] = useState<StatusTab>(initialTab);
  const [query, setQuery] = useState(requestedQ);
  const [density, setDensity] = useState<"compact" | "normal">("normal");
  const [page, setPage] = useState(requestedPage);
  const [pageSize, setPageSize] = useState(requestedSize);
  const [jumpVal, setJumpVal] = useState("");
  const [isTableTransitioning, setIsTableTransitioning] = useState(false);
  const [watchingSubmissionId, setWatchingSubmissionId] = useState<number | null>(null);
  const [showProctorGrid, setShowProctorGrid] = useState(false);

  useEffect(() => {
    const p = Math.max(1, parseInt(params.get("page") || "1", 10) || 1);
    const rs = parseInt(params.get("limit") || params.get("size") || "10", 10);
    const s = (PAGE_SIZE_OPTIONS as readonly number[]).includes(rs) ? rs : 10;
    const q = params.get("q") ?? "";
    const t = (params.get("tab") as StatusTab) ?? "ALL";
    const validTab: StatusTab = ["ALL", "IN_PROGRESS", "DONE", "EXPIRED", "VIOLATED"].includes(t) ? t : "ALL";

    if (p !== page) setPage(p);
    if (s !== pageSize) setPageSize(s);
    if (q !== query) setQuery(q);
    if (validTab !== tab) setTab(validTab);
  }, [params]);

  const submissions = useQuery({
    queryKey: queryKeys.assessments.jobSubmissions(job.id),
    queryFn: () => assessmentApi.jobSubmissions(job.id),
    refetchInterval: REFRESH_MS,
  });
  const items = submissions.data ?? [];
  const watchingRow = useMemo(
    () => (watchingSubmissionId != null ? items.find((item) => item.id === watchingSubmissionId) ?? null : null),
    [items, watchingSubmissionId],
  );
  const liveProctorRows = useMemo(
    () =>
      items.filter(
        (row) =>
          (row.strictProctorEnabled || row.proctorCandidateReady || row.proctorApproved) &&
          !row.submittedAt &&
          row.status !== "EXPIRED",
      ),
    [items],
  );

  const reportQuery = useQuery({
    queryKey: [...queryKeys.assessments.all(), "job-report", job.id],
    queryFn: () => assessmentApi.jobReport(job.id),
    refetchInterval: REFRESH_MS,
  });

  const proctorMap = useMemo(() => {
    const map = new Map<number, number>();
    for (const a of reportQuery.data?.attempts ?? []) {
      if ((a.proctorEventCount ?? 0) > 0) {
        map.set(a.submissionId, a.proctorEventCount);
      }
    }
    return map;
  }, [reportQuery.data?.attempts]);

  // Group attempts by candidateId + testId to accurately label "Lần 1", "Lần 2"
  const attemptMap = useMemo(() => {
    const map = new Map<string, number[]>();
    const sorted = [...items].sort((a, b) => {
      const timeA = a.startedAt ? new Date(a.startedAt).getTime() : a.id;
      const timeB = b.startedAt ? new Date(b.startedAt).getTime() : b.id;
      return timeA - timeB;
    });
    for (const item of sorted) {
      const key = `${item.candidateId}_${item.testId}`;
      const list = map.get(key) ?? [];
      list.push(item.id);
      map.set(key, list);
    }
    const result = new Map<number, { attempt: number; totalAttempts: number }>();
    for (const [, ids] of map.entries()) {
      ids.forEach((id, index) => {
        result.set(id, { attempt: index + 1, totalAttempts: ids.length });
      });
    }
    return result;
  }, [items]);

  const counts = useMemo(
    () =>
      Object.fromEntries(
        tabs.map((item) => [
          item.id,
          items.filter((row) => {
            const violated =
              Math.max(row.proctorViolationsCount ?? 0, proctorMap.get(row.id) ?? 0) > 0 ||
              Boolean(row.proctorTerminatedReason);
            return item.match(row.status, violated);
          }).length,
        ]),
      ) as Record<StatusTab, number>,
    [items, proctorMap],
  );

  const filtered = useMemo(() => {
    const matcher = tabs.find((item) => item.id === tab)!.match;
    const q = query.trim().toLowerCase();
    return items.filter((item) => {
      const violated =
        Math.max(item.proctorViolationsCount ?? 0, proctorMap.get(item.id) ?? 0) > 0 ||
        Boolean(item.proctorTerminatedReason);
      return (
        matcher(item.status, violated) &&
        (!q ||
          item.candidateName.toLowerCase().includes(q) ||
          item.candidateEmail.toLowerCase().includes(q) ||
          item.testTitle.toLowerCase().includes(q))
      );
    });
  }, [items, proctorMap, tab, query]);

  const totalItems = filtered.length;
  const pageCount = Math.max(1, Math.ceil(totalItems / pageSize));
  const safePage = Math.min(page, pageCount);
  const startIndex = (safePage - 1) * pageSize;
  const pageRows = useMemo(
    () => filtered.slice(startIndex, startIndex + pageSize),
    [filtered, startIndex, pageSize],
  );
  const pageItems = useMemo(() => getPaginationItems(safePage, pageCount), [safePage, pageCount]);

  const prefetchSubmission = (submissionId: number) => {
    queryClient.prefetchQuery({
      queryKey: [...queryKeys.assessments.all(), "grading-detail", submissionId],
      queryFn: () => assessmentApi.gradingDetail(submissionId),
      staleTime: 30_000,
    });
  };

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
      const nextParams = new URLSearchParams(params);
      nextParams.set("page", String(target));
      nextParams.set("limit", String(nextSize));
      nextParams.delete("size");
      setParams(nextParams, { replace: true });
    });
  };

  const handleQueryChange = (newQ: string) => {
    setQuery(newQ);
    const nextParams = new URLSearchParams(params);
    if (newQ.trim()) {
      nextParams.set("q", newQ.trim());
    } else {
      nextParams.delete("q");
    }
    nextParams.set("page", "1");
    setParams(nextParams, { replace: true });
    setPage(1);
  };

  const approveMutation = useMutation({
    mutationFn: (subId: number) => assessmentApi.approveProctor(subId),
    onSuccess: () => {
      toast.success("Đã phê duyệt góc máy cho ứng viên!");
      void queryClient.invalidateQueries({ queryKey: queryKeys.assessments.all() });
    },
    onError: (err) => {
      toast.error(getApiErrorMessage(err, "Không thể phê duyệt góc máy."));
    },
  });

  const terminateMutation = useMutation({
    mutationFn: ({ subId, reason }: { subId: number; reason: string }) =>
      assessmentApi.terminateByProctor(subId, reason),
    onSuccess: () => {
      toast.success("Đã dừng bài thi của ứng viên vi phạm.");
      void queryClient.invalidateQueries({ queryKey: queryKeys.assessments.all() });
    },
    onError: (err) => {
      toast.error(getApiErrorMessage(err, "Không thể dừng bài thi."));
    },
  });

  const handleApproveProctor = (id: number) => {
    approveMutation.mutate(id);
  };

  const handleTerminateProctor = (id: number) => {
    const reason = window.prompt("Nhập lý do dừng bài thi (VD: Ứng viên sử dụng tài liệu ngoài góc quay):");
    if (reason && reason.trim()) {
      terminateMutation.mutate({ subId: id, reason: reason.trim() });
    }
  };

  const handleTabChange = (newTab: StatusTab) => {
    setTab(newTab);
    const nextParams = new URLSearchParams(params);
    if (newTab !== "ALL") {
      nextParams.set("tab", newTab);
    } else {
      nextParams.delete("tab");
    }
    nextParams.set("page", "1");
    setParams(nextParams, { replace: true });
    setPage(1);
  };

  return (
    <section className="flex flex-col gap-4 text-[var(--color-on-surface)]">
      {/* 1. Sub-tabs Navigation */}
      <AssessmentSubNav jobId={job.id} activeTab="submissions" />

      <AssessmentError error={submissions.error} retry={() => void submissions.refetch()} />

      {/* 2. Visual Metric Cards with Enhanced Typography & Progress Trackers */}
      <AssessmentJobReportPanel jobId={job.id} />

      {/* 3. Single-line Responsive Toolbar (Left: Status Tabs, Right: Search & Actions) */}
      <div className="flex flex-col gap-2.5 rounded-2xl border border-slate-200/80 bg-white p-2.5 shadow-2xs dark:border-slate-800 dark:bg-slate-900 md:flex-row md:items-center md:justify-between">
        {/* Left: Segmented Status Tabs (Cuộn ngang êm ái trên mobile, không vỡ layout) */}
        <div className="flex items-center gap-1 overflow-x-auto scrollbar-none rounded-xl bg-slate-100/70 p-1 dark:bg-slate-800/60 shrink-0">
          {tabs.map((item) => {
            const active = tab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => handleTabChange(item.id)}
                className={cn(
                  "inline-flex shrink-0 items-center gap-1.5 rounded-lg px-3 py-1.5 text-[13px] font-medium transition-all cursor-pointer",
                  active
                    ? "bg-white font-semibold text-[var(--color-primary)] shadow-2xs dark:bg-slate-900"
                    : "text-[#475467] hover:text-[#101828] dark:text-slate-400 dark:hover:text-slate-200",
                )}
              >
                <span>{t(item.labelKey)}</span>
                <span
                  className={cn(
                    "rounded-full px-1.5 py-0.5 text-[10px] font-semibold",
                    active
                      ? "bg-[var(--color-primary-soft)] text-[var(--color-primary-hover)]"
                      : "bg-slate-200/60 text-[#667085] dark:bg-slate-700/60 dark:text-slate-400",
                  )}
                >
                  {counts[item.id]}
                </span>
              </button>
            );
          })}
        </div>

        {/* Right: Search & Action Icons (Làm mới & Mật độ hiển thị) */}
        <div className="flex flex-wrap items-center gap-2 flex-1 md:flex-initial justify-end min-w-0">
          {/* Search bar co giãn linh hoạt: Tiêu chuẩn (rộng 280-320px) vs Thu gọn (rộng 200-240px) */}
          <div
            className={cn(
              "relative flex-1 transition-all duration-200 min-w-[150px]",
              density === "compact" ? "md:w-52 max-w-xs" : "md:w-72 max-w-sm",
            )}
          >
            <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-[#667085]" />
            <input
              className="h-9 w-full rounded-xl border border-slate-200 bg-slate-50/50 pl-9 pr-8 text-[13px] text-[#101828] placeholder:text-[#667085] outline-none transition focus:border-[var(--color-primary)] focus:bg-white focus:ring-2 focus:ring-[var(--color-primary)]/20 dark:border-slate-800 dark:bg-slate-800/40 dark:text-white dark:focus:bg-slate-900"
              placeholder={t("recruiter.assessments.submissions.searchPlaceholder")}
              value={query}
              onChange={(e) => handleQueryChange(e.target.value)}
            />
            {query && (
              <button
                type="button"
                onClick={() => handleQueryChange("")}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded-md p-0.5 text-slate-400 hover:text-slate-600 transition-colors cursor-pointer dark:hover:text-slate-200"
                title={t("recruiter.assessments.common.actions.clearSearch")}
                aria-label={t("recruiter.assessments.common.actions.clearSearch")}
              >
                <X className="size-3.5" />
              </button>
            )}
          </div>

          {/* Nút Lưới giám sát nhiều ứng viên cùng lúc */}
          <button
            type="button"
            onClick={() => setShowProctorGrid((prev) => !prev)}
            className={cn(
              "inline-flex h-9 shrink-0 items-center gap-1.5 rounded-xl border px-3 text-xs font-semibold transition-all active:scale-95 cursor-pointer",
              showProctorGrid
                ? "border-indigo-600 bg-indigo-600 text-white shadow-xs"
                : liveProctorRows.length > 0
                  ? "border-indigo-200 bg-indigo-50 text-indigo-700 hover:bg-indigo-100"
                  : "border-slate-200 bg-slate-50/50 text-[#475467] hover:bg-slate-100 dark:border-slate-800 dark:bg-slate-800/40 dark:text-slate-300",
            )}
            title="Mở lưới xem camera 45° trực tiếp của nhiều ứng viên cùng lúc"
          >
            <LayoutGrid className="size-3.5" />
            <span>Lưới giám sát</span>
            <span
              className={cn(
                "rounded-full px-1.5 py-0.5 text-[10px] font-bold tabular-nums",
                showProctorGrid
                  ? "bg-white/20 text-white"
                  : liveProctorRows.length > 0
                    ? "bg-indigo-600 text-white"
                    : "bg-slate-200/80 text-slate-600 dark:bg-slate-700 dark:text-slate-300",
              )}
            >
              {liveProctorRows.length}
            </span>
          </button>

          {/* Nút Làm mới */}
          <button
            type="button"
            onClick={() => void submissions.refetch()}
            disabled={submissions.isFetching}
            className="inline-flex size-9 shrink-0 items-center justify-center rounded-xl border border-slate-200 bg-slate-50/50 text-[#475467] transition-all hover:bg-slate-100 hover:text-[#101828] active:scale-95 disabled:opacity-50 cursor-pointer dark:border-slate-800 dark:bg-slate-800/40 dark:text-slate-300 dark:hover:bg-slate-800"
            title={t("recruiter.assessments.common.actions.refresh")}
            aria-label={t("recruiter.assessments.common.actions.refresh")}
          >
            <RefreshCw className={cn("size-3.5", submissions.isFetching && "animate-spin text-[var(--color-primary)]")} aria-hidden="true" />
          </button>

          {/* Nút Chuyển chế độ: Tiêu chuẩn / Thu gọn (Segmented Control trực quan) */}
          <div className="inline-flex shrink-0 items-center rounded-xl border border-slate-200 bg-slate-100/70 p-0.5 dark:border-slate-800 dark:bg-slate-800/60">
            <button
              type="button"
              onClick={() => setDensity("normal")}
              className={cn(
                "inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs transition-all cursor-pointer",
                density === "normal"
                  ? "bg-white font-semibold text-slate-900 shadow-2xs border border-slate-200/60 dark:bg-slate-900 dark:text-white dark:border-slate-700"
                  : "font-medium text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200",
              )}
              title={t("recruiter.assessments.submissions.densityNormalTitle")}
            >
              <Rows3 className="size-3.5" />
              <span className="hidden sm:inline">{t("recruiter.assessments.submissions.densityNormal")}</span>
            </button>
            <button
              type="button"
              onClick={() => setDensity("compact")}
              className={cn(
                "inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs transition-all cursor-pointer",
                density === "compact"
                  ? "bg-white font-semibold text-slate-900 shadow-2xs border border-slate-200/60 dark:bg-slate-900 dark:text-white dark:border-slate-700"
                  : "font-medium text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200",
              )}
              title={t("recruiter.assessments.submissions.densityCompactTitle")}
            >
              <SlidersHorizontal className="size-3.5" />
              <span className="hidden sm:inline">{t("recruiter.assessments.submissions.densityCompact")}</span>
            </button>
          </div>
        </div>
      </div>

      {/* 3.5 Multi-Candidate Live Proctor Grid */}
      {showProctorGrid && (
        <div className="rounded-2xl border border-indigo-200/80 bg-white p-4 shadow-2xs dark:border-indigo-900/50 dark:bg-slate-900 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3 dark:border-slate-800">
            <div className="flex items-center gap-2">
              <div className="grid size-8 place-items-center rounded-xl bg-indigo-50 text-indigo-600 dark:bg-indigo-950/60 dark:text-indigo-400">
                <Video className="size-4" />
              </div>
              <div>
                <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                  Lưới giám sát trực tiếp ({liveProctorRows.length} ứng viên)
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Theo dõi đồng thời camera 45° của tất cả ứng viên đang chờ duyệt góc máy hoặc đang làm bài.
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setShowProctorGrid(false)}
              className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800 cursor-pointer"
            >
              <X className="size-3.5" /> Thu gọn lưới
            </button>
          </div>

          {liveProctorRows.length === 0 ? (
            <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-slate-200 bg-slate-50/60 py-10 text-center dark:border-slate-800 dark:bg-slate-800/30">
              <Video className="size-8 text-slate-400 mb-2" />
              <p className="text-sm font-semibold text-slate-700 dark:text-slate-200">
                Chưa có ứng viên nào đang trong phiên giám sát trực tiếp
              </p>
              <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                Khi ứng viên mở bài kiểm tra có bật Giám sát nâng cao, ô camera 45° của họ sẽ tự động xuất hiện tại đây.
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {liveProctorRows.map((row) => (
                <AssessmentProctorGridTile
                  key={row.id}
                  row={row}
                  violationsCount={Math.max(row.proctorViolationsCount ?? 0, proctorMap.get(row.id) ?? 0)}
                  onExpand={() => setWatchingSubmissionId(row.id)}
                  onApproveProctor={handleApproveProctor}
                  onTerminateProctor={handleTerminateProctor}
                />
              ))}
            </div>
          )}
        </div>
      )}

      {/* 4. Main Submissions Table */}
      <div className="overflow-hidden rounded-2xl border border-slate-200/80 bg-white shadow-2xs dark:border-slate-800 dark:bg-slate-900">
        {submissions.isPending && (
          <div className="p-4">
            <TableSkeleton columns={6} rows={6} />
          </div>
        )}

        {submissions.data && !pageRows.length && (
          <div className="flex items-center gap-3 p-8">
            <Users className="size-8 text-[var(--color-primary)]" aria-hidden="true" />
            <div>
              <p className="font-semibold text-slate-900 dark:text-slate-100">{t("recruiter.assessments.submissions.emptyTitle")}</p>
              <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                {items.length === 0
                  ? t("recruiter.assessments.submissions.emptyInitialDesc")
                  : t("recruiter.assessments.submissions.emptyFilteredDesc")}
              </p>
            </div>
          </div>
        )}

        {pageRows.length > 0 && (
          <>
            <div className="overflow-x-auto lg:overflow-x-hidden scrollbar-thin">
              <table className="w-full table-fixed border-collapse text-left text-sm">
                <colgroup>
                  <col className="w-[20%] min-w-[160px]" />
                  <col className="w-[22%] min-w-[170px]" />
                  <col className="w-[12%] min-w-[100px]" />
                  <col className="w-[20%] min-w-[160px]" />
                  <col className="w-[11%] min-w-[95px]" />
                  <col className="w-[15%] min-w-[130px]" />
                </colgroup>
                <thead>
                  <tr
                    className={cn(
                      "border-b border-slate-100 bg-slate-50/70 font-semibold uppercase tracking-wider text-slate-500 dark:border-slate-800 dark:bg-slate-800/30 dark:text-slate-400",
                      density === "compact" ? "text-[10px]" : "text-[11px]",
                    )}
                  >
                    <th className={cn("px-4", density === "compact" ? "py-2" : "py-3")}>{t("recruiter.assessments.submissions.colCandidate")}</th>
                    <th className={cn("px-4", density === "compact" ? "py-2" : "py-3")}>{t("recruiter.assessments.submissions.colAssessmentAttempt")}</th>
                    <th className={cn("px-4", density === "compact" ? "py-2" : "py-3")}>{t("recruiter.assessments.submissions.colStatus")}</th>
                    <th className={cn("px-4", density === "compact" ? "py-2" : "py-3")}>{t("recruiter.assessments.submissions.colTime")}</th>
                    <th className={cn("px-4", density === "compact" ? "py-2" : "py-3")}>{t("recruiter.assessments.submissions.colScorePass")}</th>
                    <th
                      className={cn(
                        "sticky right-0 z-10 bg-slate-50/95 px-4 text-right shadow-[-4px_0_8px_-2px_rgba(0,0,0,0.05)] backdrop-blur-xs dark:bg-slate-800/95",
                        density === "compact" ? "py-2" : "py-3",
                      )}
                    >
                      {t("recruiter.assessments.submissions.colActions")}
                    </th>
                  </tr>
                </thead>
                <tbody className={cn("divide-y divide-slate-100 dark:divide-slate-800/60 transition-opacity duration-150", isTableTransitioning && "opacity-50")}>
                  {pageRows.map((row) => (
                    <SubmissionRow
                      key={row.id}
                      row={row}
                      attemptInfo={attemptMap.get(row.id)}
                      violationsCount={Math.max(row.proctorViolationsCount ?? 0, proctorMap.get(row.id) ?? 0)}
                      density={density}
                      onPrefetch={() => prefetchSubmission(row.id)}
                      onReview={() => navigate(`/recruiter/jobs/${job.id}/assessments/submissions/${row.id}`)}
                      onWatchCamera={(id) => setWatchingSubmissionId(id)}
                      onApproveProctor={handleApproveProctor}
                      onTerminateProctor={handleTerminateProctor}
                    />
                  ))}
                </tbody>
              </table>
            </div>

            {/* Pagination footer (Chuẩn UX Enterprise 4 nhóm theo UX_PAGINATION_LOADING.md) */}
            <div
              className={cn(
                "flex flex-col gap-3 border-t border-slate-100 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-900/40 px-4 py-3 sm:px-6 lg:flex-row lg:items-center lg:justify-between transition-opacity",
                isTableTransitioning && "opacity-50 pointer-events-none"
              )}
            >
              {/* Nhóm 1: Thông tin Dữ liệu (Left) */}
              <div className="flex items-center gap-2 text-xs sm:text-[13px] text-slate-600 dark:text-slate-400">
                <p>
                  {t("recruiter.assessments.common.pagination.showing")}{" "}
                  <strong className="font-semibold text-slate-900 dark:text-slate-100">
                    {totalItems > 0 ? startIndex + 1 : 0}–{Math.min(startIndex + pageSize, totalItems)}
                  </strong>{" "}
                  {t("recruiter.assessments.common.pagination.of")} <strong className="font-semibold text-slate-900 dark:text-slate-100">{totalItems}</strong> {t("recruiter.assessments.submissions.attemptsCountUnit")}
                </p>
                <span className="text-slate-300 dark:text-slate-700">·</span>
                <span className="tabular-nums">{t("recruiter.assessments.common.pagination.pageOf", { current: safePage, total: pageCount })}</span>
                {submissions.isFetching && (
                  <span className="inline-flex items-center gap-1 text-[11px] font-medium text-brand-primary ml-1" role="status">
                    <Loader2 className="size-3.5 animate-spin" aria-hidden="true" />
                    <span className="hidden sm:inline">{t("recruiter.assessments.common.loadingEllipsis")}</span>
                  </span>
                )}
              </div>

              {/* Nhóm 2: Chọn số bản ghi / trang (Center) */}
              <div className="flex items-center justify-start lg:justify-center">
                <label className="flex items-center gap-1.5 text-xs sm:text-[13px] text-slate-600 dark:text-slate-400">
                  <span>{t("recruiter.assessments.common.pagination.showing")}</span>
                  <select
                    aria-label={t("recruiter.assessments.submissions.perPageAria")}
                    value={pageSize}
                    onChange={(e) => {
                      const nextSize = Number(e.target.value);
                      goToPage(1, nextSize);
                    }}
                    className="h-8 rounded-lg border border-slate-200 bg-white px-2 text-xs sm:text-[13px] font-semibold text-slate-800 shadow-2xs outline-none transition-colors hover:border-brand-primary focus:border-brand-primary focus:ring-2 focus:ring-brand-primary/20 cursor-pointer dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                  >
                    {PAGE_SIZE_OPTIONS.map((size) => (
                      <option key={size} value={size}>
                        {t("recruiter.assessments.common.pagination.perPage", { size })}
                      </option>
                    ))}
                  </select>
                </label>
              </div>

              {/* Nhóm 3 & 4: Điều hướng & Nhảy trang (Right) */}
              <div className="flex flex-wrap items-center gap-2 lg:justify-end">
                <nav className="flex items-center gap-1" aria-label={t("recruiter.assessments.submissions.paginationAria")}>
                  {/* First Page [|<] */}
                  <button
                    type="button"
                    aria-label={t("recruiter.assessments.common.pagination.firstPage")}
                    title={t("recruiter.assessments.common.pagination.firstPageTitle")}
                    disabled={safePage === 1}
                    onClick={() => goToPage(1)}
                    className="grid size-8 place-items-center rounded-lg border border-slate-200 bg-white text-slate-600 shadow-2xs transition-colors hover:border-brand-primary hover:bg-brand-primary/5 hover:text-brand-primary disabled:cursor-not-allowed disabled:opacity-40 cursor-pointer dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300"
                  >
                    <ChevronsLeft className="size-4" aria-hidden="true" />
                  </button>

                  {/* Previous [<] */}
                  <button
                    type="button"
                    aria-label={t("recruiter.assessments.common.pagination.prevPage")}
                    title={t("recruiter.assessments.common.pagination.prevPage")}
                    disabled={safePage === 1}
                    onClick={() => goToPage(safePage - 1)}
                    className="grid size-8 place-items-center rounded-lg border border-slate-200 bg-white text-slate-600 shadow-2xs transition-colors hover:border-brand-primary hover:bg-brand-primary/5 hover:text-brand-primary disabled:cursor-not-allowed disabled:opacity-40 cursor-pointer dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300"
                  >
                    <ChevronLeft className="size-4" aria-hidden="true" />
                  </button>

                  {/* Page Numbers with Ellipsis */}
                  {pageItems.map((item, idx) => {
                    if (typeof item === "string") {
                      return (
                        <span
                          key={`${item}-${idx}`}
                          className="grid size-8 place-items-center text-xs text-slate-400 select-none dark:text-slate-500"
                          aria-hidden="true"
                        >
                          …
                        </span>
                      );
                    }
                    const isActive = item === safePage;
                    return (
                      <button
                        key={item}
                        type="button"
                        aria-label={t("recruiter.assessments.common.pagination.pageNumberAria", { page: item })}
                        aria-current={isActive ? "page" : undefined}
                        onClick={() => goToPage(item)}
                        className={cn(
                          "grid size-8 place-items-center rounded-lg text-xs font-semibold transition-all cursor-pointer",
                          isActive
                            ? "bg-brand-primary text-white shadow-xs font-bold"
                            : "border border-slate-200 bg-white text-slate-700 hover:border-brand-primary hover:bg-brand-primary/5 hover:text-brand-primary dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300 dark:hover:border-brand-primary"
                        )}
                      >
                        {item}
                      </button>
                    );
                  })}

                  {/* Next [>] */}
                  <button
                    type="button"
                    aria-label={t("recruiter.assessments.common.pagination.nextPage")}
                    title={t("recruiter.assessments.common.pagination.nextPage")}
                    disabled={safePage >= pageCount}
                    onClick={() => goToPage(safePage + 1)}
                    className="grid size-8 place-items-center rounded-lg border border-slate-200 bg-white text-slate-600 shadow-2xs transition-colors hover:border-brand-primary hover:bg-brand-primary/5 hover:text-brand-primary disabled:cursor-not-allowed disabled:opacity-40 cursor-pointer dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300"
                  >
                    <ChevronRight className="size-4" aria-hidden="true" />
                  </button>

                  {/* Last Page [>|] */}
                  <button
                    type="button"
                    aria-label={t("recruiter.assessments.common.pagination.lastPage")}
                    title={t("recruiter.assessments.common.pagination.lastPageTitle", { total: pageCount })}
                    disabled={safePage >= pageCount}
                    onClick={() => goToPage(pageCount)}
                    className="grid size-8 place-items-center rounded-lg border border-slate-200 bg-white text-slate-600 shadow-2xs transition-colors hover:border-brand-primary hover:bg-brand-primary/5 hover:text-brand-primary disabled:cursor-not-allowed disabled:opacity-40 cursor-pointer dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300"
                  >
                    <ChevronsRight className="size-4" aria-hidden="true" />
                  </button>
                </nav>

                <div className="hidden h-4 w-px bg-slate-300 sm:block dark:bg-slate-700" />

                {/* Nhóm 4: Nhảy trang nhanh (Jump To Page) */}
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    const target = parseInt(jumpVal, 10);
                    if (!Number.isNaN(target)) {
                      goToPage(target);
                      setJumpVal("");
                    }
                  }}
                  className="flex items-center gap-1.5 text-xs sm:text-[13px] text-slate-600 dark:text-slate-400"
                >
                  <label htmlFor="submission-jump-page" className="whitespace-nowrap">
                    {t("recruiter.assessments.common.pagination.goTo")}
                  </label>
                  <input
                    id="submission-jump-page"
                    type="number"
                    min={1}
                    max={pageCount}
                    value={jumpVal}
                    onChange={(e) => setJumpVal(e.target.value)}
                    placeholder={String(safePage)}
                    aria-label={t("recruiter.assessments.common.pagination.jumpInputAria")}
                    className="h-8 w-14 rounded-lg border border-slate-200 bg-white px-2 text-center text-xs sm:text-[13px] font-semibold text-slate-800 shadow-2xs outline-none transition-colors hover:border-brand-primary focus:border-brand-primary focus:ring-2 focus:ring-brand-primary/20 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                  />
                  <span>{t("recruiter.assessments.common.pagination.pageWord")}</span>
                  <button
                    type="submit"
                    disabled={!jumpVal || Number(jumpVal) < 1 || Number(jumpVal) > pageCount}
                    className="h-8 rounded-lg border border-slate-200 bg-white px-2.5 text-xs sm:text-[13px] font-semibold text-slate-700 shadow-2xs transition-colors hover:border-brand-primary hover:bg-brand-primary/5 hover:text-brand-primary disabled:cursor-not-allowed disabled:opacity-40 cursor-pointer dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300"
                  >
                    {t("recruiter.assessments.common.pagination.goBtn")}
                  </button>
                </form>
              </div>
            </div>
          </>
        )}
      </div>

      {watchingRow && (
        <AssessmentProctorCameraModal
          row={watchingRow}
          onClose={() => setWatchingSubmissionId(null)}
          onApproveProctor={handleApproveProctor}
          onTerminateProctor={handleTerminateProctor}
        />
      )}
    </section>
  );
}

function SubmissionRow({
  row,
  attemptInfo,
  violationsCount = 0,
  density,
  onPrefetch,
  onReview,
  onWatchCamera,
  onApproveProctor,
  onTerminateProctor,
}: {
  row: SubmissionSummary;
  attemptInfo?: { attempt: number; totalAttempts: number };
  violationsCount?: number;
  density: "compact" | "normal";
  onPrefetch?: () => void;
  onReview: () => void;
  onWatchCamera?: (id: number) => void;
  onApproveProctor?: (id: number) => void;
  onTerminateProctor?: (id: number) => void;
}) {
  const t = useT();
  const locale = useLocale();
  const inProgress = row.status === "IN_PROGRESS";
  const isNotStarted = row.status === "NOT_STARTED";
  const isProctorTerminated = Boolean(row.proctorTerminatedReason);
  const isPendingGrading =
    !isProctorTerminated && (row.status === "SUBMITTED" || (!inProgress && !isNotStarted && row.score == null));
  const canReview = ["SUBMITTED", "GRADED", "EXPIRED"].includes(row.status) || isProctorTerminated;
  const durationText = computeDuration(row.startedAt, row.submittedAt, t);
  const sameDay = isSameDay(row.startedAt, row.submittedAt);

  const padY = density === "compact" ? "py-1.5" : "py-3.5";

  return (
    <tr
      className="group transition-colors hover:bg-slate-50/70 dark:hover:bg-slate-800/30"
      onMouseEnter={onPrefetch}
    >
      {/* 1. Candidate Info */}
      <td className={cn("px-4", padY)}>
        <div className="flex items-center gap-2.5 min-w-0">
          <div
            className={cn(
              "grid shrink-0 place-items-center rounded-full bg-[var(--color-primary-subtle)] font-bold text-[var(--color-primary)]",
              density === "compact" ? "size-6.5 text-[10px]" : "size-8.5 text-xs",
            )}
          >
            {initials(row.candidateName)}
          </div>
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-1.5 flex-wrap">
              <span
                className={cn(
                  "font-semibold text-slate-900 dark:text-slate-100",
                  density === "compact" ? "text-xs" : "text-[13.5px]",
                )}
                title={row.candidateName}
              >
                {row.candidateName}
              </span>
              {(violationsCount > 0 || row.proctorTerminatedReason) && (
                <span
                  className="inline-flex shrink-0 items-center justify-center size-5 rounded-full bg-rose-100 text-rose-600 border border-rose-300 dark:bg-rose-950 dark:border-rose-900 dark:text-rose-400"
                  title={row.proctorTerminatedReason || `${violationsCount} cảnh báo gian lận (đổi tab / rời màn hình)`}
                  aria-label={row.proctorTerminatedReason ? "Đình chỉ gian lận" : `${violationsCount} cảnh báo gian lận`}
                >
                  <ShieldAlert className="size-3" />
                </span>
              )}
              {row.screenRecordingUrl && (
                <span
                  className="inline-flex items-center gap-1 rounded-full bg-blue-50 text-blue-700 border border-blue-200 px-1.5 py-0.2 text-[10px] font-semibold dark:bg-blue-950/40 dark:border-blue-800 dark:text-blue-300"
                  title="Có video quay màn hình bài làm"
                >
                  <Video className="size-2.5" />
                  Video
                </span>
              )}
            </div>
            <span
              className={cn(
                "block truncate text-slate-500 dark:text-slate-400",
                density === "compact" ? "text-[11px]" : "text-xs mt-0.5",
              )}
              title={row.candidateEmail}
            >
              {row.candidateEmail}
            </span>
          </div>
        </div>
      </td>

      {/* 2. Assessment Name & Attempt / Retry Badge */}
      <td className={cn("px-4", padY)}>
        <div className="flex flex-col min-w-0">
          <div className="flex items-center gap-1.5 min-w-0">
            <span
              className={cn(
                "truncate font-medium text-slate-900 dark:text-slate-100",
                density === "compact" ? "text-xs" : "text-sm",
              )}
              title={row.testTitle}
            >
              {row.testTitle}
            </span>
            {isDemoAssessmentTitle(row.testTitle) && (
              <span className="shrink-0 rounded bg-sky-100 px-1.5 py-0.5 text-[10px] font-bold text-sky-700">
                Thi thử
              </span>
            )}
          </div>
          <div className={cn("flex items-center gap-1.5", density === "compact" ? "text-[10px]" : "mt-0.5 text-[11px]")}>
            <span className="font-mono text-slate-400 dark:text-slate-500">ASM-{row.testId}</span>
            <span className="text-slate-300 dark:text-slate-600">•</span>
            {attemptInfo && attemptInfo.totalAttempts > 1 ? (
              <span className="inline-flex items-center rounded bg-amber-50 px-1.5 py-0.2 text-[10px] font-bold text-amber-700 border border-amber-200/60 dark:bg-amber-950/40 dark:text-amber-300">
                {t("recruiter.assessments.submissions.attemptRatio", { attempt: attemptInfo.attempt, total: attemptInfo.totalAttempts })}
              </span>
            ) : (
              <span className="text-slate-400 dark:text-slate-500">{t("recruiter.assessments.submissions.attemptFirst")}</span>
            )}
          </div>
        </div>
      </td>

      {/* 3. Status Badge */}
      <td className={cn("whitespace-nowrap px-4", padY)}>
        <div className="flex flex-col gap-1 items-start">
          <StatusBadge status={row.status} />
          {row.proctorCandidateReady && !row.proctorApproved && (
            <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 text-amber-800 px-2 py-0.5 text-[10px] font-bold border border-amber-300 animate-pulse">
              Chờ duyệt Meet
            </span>
          )}
          {row.proctorApproved && inProgress && (
            <span className="inline-flex items-center gap-1 rounded-full bg-indigo-100 text-indigo-800 px-2 py-0.5 text-[10px] font-bold border border-indigo-300">
              Đang giám sát Meet
            </span>
          )}
          {row.proctorTerminatedReason && (
            <span
              className="inline-flex items-center gap-1 rounded-full bg-rose-100 text-rose-800 px-2 py-0.5 text-[10px] font-bold border border-rose-300"
              title={row.proctorTerminatedReason}
            >
              Đình chỉ gian lận
            </span>
          )}
        </div>
      </td>

      {/* 4. Combined Time Column (Bắt đầu - Nộp bài / Thời lượng) */}
      <td className={cn("px-4 text-xs", padY)}>
        {inProgress ? (
          density === "compact" ? (
            <div className="truncate text-xs text-sky-600 dark:text-sky-400 font-medium inline-flex items-center gap-1">
              <Clock3 className="size-3 shrink-0" />
              <span>{formatTime(row.startedAt, locale, t)} · {formatRemaining(row.remainingSeconds, t)}</span>
            </div>
          ) : (
            <div className="flex flex-col min-w-0">
              <span className="truncate font-semibold text-slate-800 dark:text-slate-200 text-xs sm:text-[13px]">
                {formatTime(row.startedAt, locale, t)} ({formatDate(row.startedAt, locale)})
              </span>
              <span className="mt-0.5 inline-flex items-center gap-1 text-[11px] font-medium text-sky-600 dark:text-sky-400">
                <Clock3 className="size-3 shrink-0" aria-hidden="true" />
                {formatRemaining(row.remainingSeconds, t)}
              </span>
            </div>
          )
        ) : row.submittedAt ? (
          density === "compact" ? (
            <div
              className="truncate text-xs text-slate-700 dark:text-slate-300"
              title={t("recruiter.assessments.submissions.timeTooltip", {
                started: `${formatTime(row.startedAt, locale, t)} (${formatDate(row.startedAt, locale)})`,
                submitted: `${formatTime(row.submittedAt, locale, t)} (${formatDate(row.submittedAt, locale)})`,
                duration: durationText ?? t("recruiter.assessments.common.dash"),
              })}
            >
              <span>{formatTime(row.startedAt, locale, t)} ({formatDate(row.startedAt, locale)})</span>
              <span className="text-slate-400 mx-1">·</span>
              <strong className="font-semibold text-slate-900 dark:text-slate-100">{durationText ?? t("recruiter.assessments.common.dash")}</strong>
            </div>
          ) : (
            <div
              className="flex flex-col min-w-0"
              title={t("recruiter.assessments.submissions.timeRangeTooltip", {
                started: row.startedAt ? fmtLocaleDateTime(row.startedAt, undefined, locale) : t("recruiter.assessments.common.dash"),
                submitted: fmtLocaleDateTime(row.submittedAt, undefined, locale),
              })}
            >
              <span className="truncate font-semibold text-slate-800 dark:text-slate-200 text-xs sm:text-[13px]">
                {sameDay ? (
                  <>
                    {formatTime(row.startedAt, locale, t)} - {formatTime(row.submittedAt, locale, t)}{" "}
                    <span className="font-normal text-slate-500 dark:text-slate-400">({formatDate(row.submittedAt, locale)})</span>
                  </>
                ) : (
                  <>
                    {formatTime(row.startedAt, locale, t)} {formatDate(row.startedAt, locale)} - {formatTime(row.submittedAt, locale, t)} {formatDate(row.submittedAt, locale)}
                  </>
                )}
              </span>
              <span className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                {t("recruiter.assessments.submissions.durationLabel")} <strong className="font-medium text-slate-700 dark:text-slate-300">{durationText ?? t("recruiter.assessments.common.dash")}</strong>
              </span>
            </div>
          )
        ) : (
          <div className="flex flex-col min-w-0">
            <span className="truncate font-semibold text-slate-800 dark:text-slate-200 text-xs sm:text-[13px]">
              {formatTime(row.startedAt, locale, t)} ({formatDate(row.startedAt, locale)})
            </span>
            <span className="mt-0.5 text-[11px] text-slate-400 italic">{t("recruiter.assessments.submissions.notSubmittedYet")}</span>
          </div>
        )}
      </td>

      {/* 5. Score & Passed / Failed */}
      <td className={cn("whitespace-nowrap px-4", padY)}>
        {inProgress || row.status === "NOT_STARTED" ? (
          <span className="inline-flex items-center gap-1 text-xs text-sky-600 dark:text-sky-400 font-medium">
            <Clock3 className="size-3" /> {t("recruiter.assessments.submissions.takingTest")}
          </span>
        ) : row.status === "SUBMITTED" && row.score == null ? (
          <span className="inline-flex items-center gap-1 rounded-md bg-[var(--color-primary-soft)] px-2 py-0.5 text-xs font-semibold text-[var(--color-primary-hover)] border border-[var(--color-primary)]/20">
            {t("recruiter.assessments.submissions.pendingGrading")}
          </span>
        ) : row.status === "EXPIRED" && row.score == null ? (
          <span className="inline-flex items-center gap-1 rounded-md bg-rose-50 dark:bg-rose-950/40 px-2 py-0.5 text-xs font-semibold text-rose-700 dark:text-rose-300 border border-rose-200/60 dark:border-rose-800/40">
            {t("recruiter.assessments.submissions.expiredZero")}
          </span>
        ) : row.score != null ? (
          density === "compact" ? (
            <div className="flex items-center gap-1.5">
              <span className="font-bold text-slate-900 dark:text-slate-100 text-xs">
                {row.score}/{row.totalPoints ?? t("recruiter.assessments.common.dash")}{t("recruiter.assessments.common.pointsShort")}
              </span>
              {row.passed != null && (
                <span
                  className={cn(
                    "text-[10px] font-bold px-1.5 py-0.2 rounded",
                    row.passed
                      ? "bg-emerald-50 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300"
                      : "bg-rose-50 text-rose-700 dark:bg-rose-950/40 dark:text-rose-300",
                  )}
                >
                  {row.passed ? t("recruiter.assessments.submissions.passedShort") : t("recruiter.assessments.submissions.failedShort")}
                </span>
              )}
            </div>
          ) : (
            <div className="flex flex-col">
              <span className="font-bold text-slate-900 dark:text-slate-100 text-sm">
                {row.score} <span className="text-xs font-normal text-slate-500">/ {row.totalPoints ?? t("recruiter.assessments.common.dash")}{t("recruiter.assessments.common.pointsShort")}</span>
              </span>
              {row.passed != null && (
                <span
                  className={cn(
                    "text-[11px] font-semibold mt-0.5",
                    row.passed ? "text-emerald-600 dark:text-emerald-400" : "text-rose-600 dark:text-rose-400",
                  )}
                >
                  {row.passed ? t("recruiter.assessments.submissions.passedCheck") : t("recruiter.assessments.submissions.failedCross")}
                </span>
              )}
            </div>
          )
        ) : (
          <span className="text-xs text-slate-400 italic">{t("recruiter.assessments.submissions.noScoreYet")}</span>
        )}
      </td>

      {/* 6. Sticky Action Column (Contextual: Primary for Pending Grading, Secondary for View) */}
      <td
        className={cn(
          "sticky right-0 z-10 whitespace-nowrap px-4 text-right transition-colors",
          "bg-white/95 group-hover:bg-slate-50/95 dark:bg-slate-900/95 dark:group-hover:bg-slate-800/95 backdrop-blur-xs",
          "shadow-[-4px_0_8px_-2px_rgba(0,0,0,0.05)]",
          padY,
        )}
      >
        {/* Quick Proctor Approval / Emergency Action Buttons */}
        {(row.strictProctorEnabled || row.proctorCandidateReady || row.proctorApproved) &&
          !row.submittedAt &&
          row.status !== "EXPIRED" && (
            <button
              type="button"
              onClick={() => onWatchCamera?.(row.id)}
              className="inline-flex items-center gap-1 rounded-lg bg-indigo-50 text-indigo-700 border border-indigo-200 px-2.5 py-1.5 text-xs font-semibold hover:bg-indigo-100 active:scale-95 transition-all cursor-pointer mr-1.5"
              title="Xem trực tiếp camera điện thoại góc 45° của ứng viên"
            >
              <Video className="size-3.5" /> Xem Camera
            </button>
          )}
        {row.proctorCandidateReady && !row.proctorApproved && (
          <button
            type="button"
            onClick={() => onApproveProctor?.(row.id)}
            className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-2.5 py-1.5 text-xs font-semibold text-white shadow-xs hover:bg-emerald-700 active:scale-95 transition-all cursor-pointer mr-1.5"
            title="Xác nhận góc máy đạt chuẩn và cho phép ứng viên bắt đầu"
          >
            <CheckCircle2 className="size-3.5" /> Duyệt góc máy
          </button>
        )}
        {inProgress && (
          <button
            type="button"
            onClick={() => onTerminateProctor?.(row.id)}
            className="inline-flex items-center gap-1 rounded-lg bg-rose-50 text-rose-700 border border-rose-200 px-2 py-1.5 text-xs font-medium hover:bg-rose-100 active:scale-95 transition-all cursor-pointer mr-1.5"
            title="Dừng bài thi khẩn cấp nếu phát hiện gian lận"
          >
            <ShieldAlert className="size-3.5 text-rose-600" /> Dừng thi
          </button>
        )}
        {isPendingGrading ? (
          density === "compact" ? (
            <button
              type="button"
              onClick={onReview}
              title={t("recruiter.assessments.submissions.reviewGradeTitle")}
              className="inline-flex size-7 items-center justify-center rounded-lg bg-[var(--color-primary)] text-white shadow-xs hover:bg-[var(--color-primary-hover)] active:scale-95 transition-all cursor-pointer"
            >
              <Pencil className="size-3.5" />
            </button>
          ) : (
            <button
              type="button"
              onClick={onReview}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--color-primary)] px-2.5 py-1.5 text-xs font-semibold text-white shadow-xs hover:bg-[var(--color-primary-hover)] active:scale-95 transition-all cursor-pointer"
            >
              <Pencil className="size-3.5" />
              {t("recruiter.assessments.submissions.gradeBtn")}
            </button>
          )
        ) : canReview ? (
          density === "compact" ? (
            <button
              type="button"
              onClick={onReview}
              title={t("recruiter.assessments.submissions.viewSubmissionTitle")}
              className="inline-flex size-7 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-700 shadow-2xs hover:border-[var(--color-primary)] hover:bg-[var(--color-primary-subtle)] hover:text-[var(--color-primary)] dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300 transition-all cursor-pointer"
            >
              <Eye className="size-3.5" />
            </button>
          ) : (
            <button
              type="button"
              onClick={onReview}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 shadow-2xs hover:border-[var(--color-primary)] hover:bg-[var(--color-primary-subtle)] hover:text-[var(--color-primary)] dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300 transition-all cursor-pointer"
              title={t("recruiter.assessments.submissions.viewSubmissionTitle")}
            >
              <Eye className="size-3.5" />
              {t("recruiter.assessments.submissions.viewSubmissionBtn")}
            </button>
          )
        ) : isNotStarted ? (
          <span className="text-xs text-slate-400 italic">{t("recruiter.assessments.submissions.status.NOT_STARTED")}</span>
        ) : (
          <span className="text-xs text-slate-400 italic">{t("recruiter.assessments.submissions.status.IN_PROGRESS")}</span>
        )}
      </td>
    </tr>
  );
}

function AssessmentProctorCameraModal({
  row,
  onClose,
  onApproveProctor,
  onTerminateProctor,
}: {
  row: SubmissionSummary;
  onClose: () => void;
  onApproveProctor: (id: number) => void;
  onTerminateProctor: (id: number) => void;
}) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const [noteText, setNoteText] = useState("");
  const { stream, status, error, sendNote } = useProctorWebRtcViewer(row.id, true, "assessment");

  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;
    if (stream) {
      video.srcObject = stream;
      void video.play().catch(() => undefined);
    } else {
      video.srcObject = null;
    }
  }, [stream]);

  const handleSendNote = (e: React.FormEvent) => {
    e.preventDefault();
    if (!noteText.trim()) return;
    if (sendNote(noteText)) {
      toast.success("Đã gửi nhắc nhở lên màn hình điện thoại ứng viên.");
      setNoteText("");
    } else {
      toast.warning("Chưa kết nối tới điện thoại ứng viên để gửi nhắc nhở.");
    }
  };

  const statusBadge =
    status === "connected"
      ? { label: "Đang phát trực tiếp", cls: "bg-emerald-500/20 text-emerald-300 border-emerald-500/40" }
      : status === "connecting"
        ? { label: "Đang kết nối...", cls: "bg-sky-500/20 text-sky-300 border-sky-500/40" }
        : status === "error"
          ? { label: "Lỗi kết nối", cls: "bg-rose-500/20 text-rose-300 border-rose-500/40" }
          : { label: "Đang chờ điện thoại ứng viên...", cls: "bg-amber-500/20 text-amber-300 border-amber-500/40" };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/70 backdrop-blur-xs p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Camera giám sát trực tiếp"
    >
      <div className="w-full max-w-3xl overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl dark:border-slate-800 dark:bg-slate-900">
        {/* Header */}
        <div className="flex items-center justify-between gap-3 border-b border-slate-200 px-5 py-3.5 dark:border-slate-800">
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <Video className="size-4 text-indigo-600 shrink-0" />
              <h3 className="truncate text-sm font-bold text-slate-900 dark:text-slate-100">
                Camera giám sát 45° — {row.candidateName || `Ứng viên #${row.candidateId}`}
              </h3>
            </div>
            <p className="mt-0.5 truncate text-xs text-slate-500 dark:text-slate-400">
              {row.testTitle} · Phiên #{row.id}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="grid size-8 place-items-center rounded-lg text-slate-500 hover:bg-slate-100 hover:text-slate-800 dark:hover:bg-slate-800 dark:hover:text-slate-200 cursor-pointer"
            aria-label="Đóng"
          >
            <X className="size-4" />
          </button>
        </div>

        {/* Video viewport */}
        <div className="relative aspect-video w-full overflow-hidden bg-slate-950 flex items-center justify-center">
          <video
            ref={videoRef}
            autoPlay
            playsInline
            className={cn("absolute inset-0 h-full w-full object-contain", !stream && "hidden")}
          />
          {!stream && (
            <div className="flex flex-col items-center gap-2 px-6 text-center text-slate-300">
              <Loader2 className={cn("size-7 text-indigo-400", status !== "error" && "animate-spin")} />
              <p className="text-sm font-medium">
                {error || "Đang chờ ứng viên quét mã QR và bật camera trên điện thoại..."}
              </p>
              <p className="text-xs text-slate-400">
                Hình ảnh sẽ tự động hiển thị ngay khi ứng viên mở trang camera trên điện thoại.
              </p>
            </div>
          )}

          {/* Status overlay pill */}
          <div className="absolute left-3 top-3 flex items-center gap-2">
            <span className={cn("inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-semibold backdrop-blur-md", statusBadge.cls)}>
              <span className={cn("size-2 rounded-full", status === "connected" ? "bg-emerald-400 animate-pulse" : "bg-current")} />
              {statusBadge.label}
            </span>
            {row.proctorApproved && (
              <span className="inline-flex items-center gap-1 rounded-full border border-emerald-500/40 bg-emerald-500/20 px-2.5 py-1 text-xs font-semibold text-emerald-200 backdrop-blur-md">
                <CheckCircle2 className="size-3.5" /> Đã duyệt góc máy
              </span>
            )}
          </div>
        </div>

        {/* Footer: Quick proctor note + actions */}
        <div className="flex flex-col gap-3 border-t border-slate-200 bg-slate-50/70 px-5 py-3.5 sm:flex-row sm:items-center sm:justify-between dark:border-slate-800 dark:bg-slate-900/60">
          <form onSubmit={handleSendNote} className="flex flex-1 items-center gap-2">
            <input
              type="text"
              value={noteText}
              onChange={(e) => setNoteText(e.target.value)}
              placeholder="Gửi nhắc nhở lên điện thoại ứng viên (vd: Điều chỉnh góc máy thấy rõ bàn phím)..."
              className="h-9 flex-1 rounded-lg border border-slate-200 bg-white px-3 text-xs text-slate-800 outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
            />
            <button
              type="submit"
              disabled={!noteText.trim()}
              className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-indigo-600 px-3 text-xs font-semibold text-white hover:bg-indigo-700 disabled:opacity-40 cursor-pointer"
            >
              <Send className="size-3.5" /> Gửi
            </button>
          </form>

          <div className="flex items-center justify-end gap-2 shrink-0">
            {row.proctorCandidateReady && !row.proctorApproved && (
              <button
                type="button"
                onClick={() => onApproveProctor(row.id)}
                className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-emerald-600 px-3 text-xs font-semibold text-white hover:bg-emerald-700 cursor-pointer"
              >
                <CheckCircle2 className="size-3.5" /> Duyệt góc máy
              </button>
            )}
            {row.status === "IN_PROGRESS" && (
              <button
                type="button"
                onClick={() => onTerminateProctor(row.id)}
                className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-rose-200 bg-rose-50 px-3 text-xs font-semibold text-rose-700 hover:bg-rose-100 cursor-pointer"
              >
                <ShieldAlert className="size-3.5" /> Dừng thi
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              className="inline-flex h-9 items-center rounded-lg border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 cursor-pointer"
            >
              Đóng
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

function AssessmentProctorGridTile({
  row,
  violationsCount,
  onExpand,
  onApproveProctor,
  onTerminateProctor,
}: {
  row: SubmissionSummary;
  violationsCount: number;
  onExpand: () => void;
  onApproveProctor: (id: number) => void;
  onTerminateProctor: (id: number) => void;
}) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const [noteText, setNoteText] = useState("");
  const { stream, status, error, sendNote } = useProctorWebRtcViewer(row.id, true, "assessment");

  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;
    if (stream) {
      video.srcObject = stream;
      void video.play().catch(() => undefined);
    } else {
      video.srcObject = null;
    }
  }, [stream]);

  const handleSendNote = (e: React.FormEvent) => {
    e.preventDefault();
    if (!noteText.trim()) return;
    if (sendNote(noteText)) {
      toast.success(`Đã gửi nhắc nhở tới ${row.candidateName || `Ứng viên #${row.candidateId}`}.`);
      setNoteText("");
    } else {
      toast.warning("Chưa kết nối tới điện thoại ứng viên.");
    }
  };

  const statusMeta =
    status === "connected"
      ? { label: "Trực tiếp", cls: "bg-emerald-500/20 text-emerald-200 border-emerald-500/40" }
      : status === "connecting"
        ? { label: "Đang nối...", cls: "bg-sky-500/20 text-sky-200 border-sky-500/40" }
        : status === "error"
          ? { label: "Lỗi kết nối", cls: "bg-rose-500/20 text-rose-200 border-rose-500/40" }
          : { label: "Chờ điện thoại", cls: "bg-amber-500/20 text-amber-200 border-amber-500/40" };

  return (
    <div className="flex flex-col overflow-hidden rounded-xl border border-slate-200 bg-white shadow-2xs dark:border-slate-800 dark:bg-slate-900">
      {/* Tile header */}
      <div className="flex items-center justify-between gap-2 border-b border-slate-100 px-3 py-2 dark:border-slate-800">
        <div className="min-w-0">
          <p className="truncate text-xs font-bold text-slate-900 dark:text-slate-100">
            {row.candidateName || `Ứng viên #${row.candidateId}`}
          </p>
          <p className="truncate text-[11px] text-slate-500 dark:text-slate-400">
            {row.testTitle} · #{row.id}
          </p>
        </div>
        <div className="flex items-center gap-1 shrink-0">
          {violationsCount > 0 && (
            <span className="inline-flex items-center gap-0.5 rounded-full bg-rose-50 px-1.5 py-0.5 text-[10px] font-bold text-rose-700 border border-rose-200">
              <ShieldAlert className="size-3" /> {violationsCount}
            </span>
          )}
          <button
            type="button"
            onClick={onExpand}
            className="grid size-7 place-items-center rounded-lg text-slate-500 hover:bg-slate-100 hover:text-indigo-600 dark:hover:bg-slate-800 cursor-pointer"
            title="Phóng to (có âm thanh)"
            aria-label="Phóng to"
          >
            <Maximize2 className="size-3.5" />
          </button>
        </div>
      </div>

      {/* Live Video (strictly locked to 16:9 landscape frame even for portrait phone streams) */}
      <div className="relative aspect-video w-full overflow-hidden bg-slate-950 flex items-center justify-center">
        <video
          ref={videoRef}
          autoPlay
          playsInline
          muted
          className={cn("absolute inset-0 h-full w-full object-contain", !stream && "hidden")}
        />
        {!stream && (
          <div className="flex flex-col items-center gap-1.5 px-4 text-center text-slate-300">
            <Loader2 className={cn("size-5 text-indigo-400", status !== "error" && "animate-spin")} />
            <p className="text-[11px] leading-snug text-slate-300">
              {error || "Đang chờ ứng viên mở camera điện thoại..."}
            </p>
          </div>
        )}
        <div className="absolute left-2 top-2 flex flex-wrap items-center gap-1">
          <span className={cn("inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-semibold backdrop-blur-md", statusMeta.cls)}>
            <span className={cn("size-1.5 rounded-full", status === "connected" ? "bg-emerald-400 animate-pulse" : "bg-current")} />
            {statusMeta.label}
          </span>
          {row.proctorApproved && (
            <span className="inline-flex items-center gap-0.5 rounded-full border border-emerald-500/40 bg-emerald-500/20 px-2 py-0.5 text-[10px] font-semibold text-emerald-200 backdrop-blur-md">
              <CheckCircle2 className="size-3" /> Đã duyệt
            </span>
          )}
        </div>
      </div>

      {/* Quick note + actions */}
      <div className="flex flex-col gap-2 bg-slate-50/70 p-2.5 dark:bg-slate-900/60">
        <form onSubmit={handleSendNote} className="flex items-center gap-1.5">
          <input
            type="text"
            value={noteText}
            onChange={(e) => setNoteText(e.target.value)}
            placeholder="Gửi nhắc nhở nhanh..."
            className="h-7 flex-1 min-w-0 rounded-lg border border-slate-200 bg-white px-2.5 text-[11px] text-slate-800 outline-none focus:border-indigo-500 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
          />
          <button
            type="submit"
            disabled={!noteText.trim()}
            className="inline-flex h-7 items-center gap-1 rounded-lg bg-indigo-600 px-2 text-[11px] font-semibold text-white hover:bg-indigo-700 disabled:opacity-40 cursor-pointer shrink-0"
          >
            <Send className="size-3" />
          </button>
        </form>

        <div className="flex items-center justify-end gap-1.5">
          {row.proctorCandidateReady && !row.proctorApproved && (
            <button
              type="button"
              onClick={() => onApproveProctor(row.id)}
              className="inline-flex h-7 items-center gap-1 rounded-lg bg-emerald-600 px-2.5 text-[11px] font-semibold text-white hover:bg-emerald-700 cursor-pointer"
            >
              <CheckCircle2 className="size-3" /> Duyệt góc máy
            </button>
          )}
          {row.status === "IN_PROGRESS" && (
            <button
              type="button"
              onClick={() => onTerminateProctor(row.id)}
              className="inline-flex h-7 items-center gap-1 rounded-lg border border-rose-200 bg-rose-50 px-2 text-[11px] font-semibold text-rose-700 hover:bg-rose-100 cursor-pointer"
            >
              <ShieldAlert className="size-3" /> Dừng thi
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
