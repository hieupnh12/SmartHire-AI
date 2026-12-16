import { useEffect, useMemo, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { LayoutGrid, RefreshCw, Rows3, Search, SlidersHorizontal, Users, X } from "lucide-react";
import { assessmentApi } from "@/api/tenant/assessmentApi";
import type { SubmissionStatus, SubmissionSummary } from "@/api/types/assessment";
import { AssessmentError } from "@/components/ux/assessmentUi";
import { TableSkeleton } from "@/components/ux/Skeleton";
import { useT } from "@/i18n";
import { getApiErrorMessage } from "@/lib/axios";
import { queryKeys } from "@/lib/query-keys";
import { cn } from "@/lib/utils";
import { toast } from "@/stores/toastStore";
import { useUiStore } from "@/stores/uiStore";
import { useRecruitmentJob } from "../../jobs/components/JobRecruitmentWorkspace";
import { AssessmentJobReportPanel } from "../components/AssessmentJobReportPanel";
import { AssessmentProctorCameraModal } from "../components/AssessmentProctorCameraModal";
import { AssessmentSubNav } from "../components/AssessmentSubNav";
import {
  AssessmentSubmissionRow,
  canWatchProctorCamera,
} from "../components/AssessmentSubmissionRow";
import {
  AssessmentSubmissionsPagination,
  SUBMISSIONS_PAGE_SIZE_OPTIONS,
} from "../components/AssessmentSubmissionsPagination";

type StatusTab = "ALL" | "IN_PROGRESS" | "DONE" | "EXPIRED" | "VIOLATED";

const REFRESH_MS = 5_000;

const tabs: { id: StatusTab; labelKey: string; match: (status: SubmissionStatus, violated: boolean) => boolean }[] = [
  { id: "ALL", labelKey: "recruiter.assessments.submissions.tabs.all", match: () => true },
  {
    id: "IN_PROGRESS",
    labelKey: "recruiter.assessments.submissions.tabs.inProgress",
    match: (status) => status === "IN_PROGRESS" || status === "NOT_STARTED",
  },
  {
    id: "DONE",
    labelKey: "recruiter.assessments.submissions.tabs.done",
    match: (status) =>
      status === "SUBMITTED" ||
      status === "GRADED" ||
      status === "COMPLETED" ||
      status === "GRADING" ||
      status === "PENDING",
  },
  { id: "EXPIRED", labelKey: "recruiter.assessments.submissions.tabs.expired", match: (status) => status === "EXPIRED" },
  { id: "VIOLATED", labelKey: "recruiter.assessments.submissions.tabs.violated", match: (_status, violated) => violated },
];

function getViolationsCount(row: SubmissionSummary, proctorMap: Map<number, number>) {
  return Math.max(row.proctorViolationsCount ?? 0, proctorMap.get(row.id) ?? 0);
}

function parseTab(raw: string | null): StatusTab {
  return raw && ["ALL", "IN_PROGRESS", "DONE", "EXPIRED", "VIOLATED"].includes(raw) ? (raw as StatusTab) : "ALL";
}

function parsePageSize(raw: string | null): number {
  const num = parseInt(raw || "10", 10);
  return (SUBMISSIONS_PAGE_SIZE_OPTIONS as readonly number[]).includes(num) ? num : 10;
}

export function AssessmentSubmissionsPage() {
  const t = useT();
  const job = useRecruitmentJob();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const askConfirm = useUiStore((s) => s.askConfirm);
  const [params, setParams] = useSearchParams();

  const [tab, setTab] = useState<StatusTab>(() => parseTab(params.get("tab")));
  const [query, setQuery] = useState(() => params.get("q") ?? "");
  const [density, setDensity] = useState<"compact" | "normal">("normal");
  const [page, setPage] = useState(() => Math.max(1, parseInt(params.get("page") || "1", 10) || 1));
  const [pageSize, setPageSize] = useState(() => parsePageSize(params.get("limit") || params.get("size")));
  const [isTableTransitioning, setIsTableTransitioning] = useState(false);
  const [watchingSubmissionId, setWatchingSubmissionId] = useState<number | null>(null);

  useEffect(() => {
    const p = Math.max(1, parseInt(params.get("page") || "1", 10) || 1);
    const s = parsePageSize(params.get("limit") || params.get("size"));
    const q = params.get("q") ?? "";
    const validTab = parseTab(params.get("tab"));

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
  const liveProctorRows = useMemo(() => items.filter(canWatchProctorCamera), [items]);

  // Shares cache key with AssessmentJobReportPanel (TanStack Query deduplicates requests).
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

  // Group attempts by candidateId + testId to label "Lần 1", "Lần 2"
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
            const violated = getViolationsCount(row, proctorMap) > 0 || Boolean(row.proctorTerminatedReason);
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
      const violated = getViolationsCount(item, proctorMap) > 0 || Boolean(item.proctorTerminatedReason);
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

  const prefetchSubmission = (submissionId: number) => {
    queryClient.prefetchQuery({
      queryKey: [...queryKeys.assessments.all(), "grading-detail", submissionId],
      queryFn: () => assessmentApi.gradingDetail(submissionId),
      staleTime: 30_000,
    });
  };

  const goToPage = (nextPage: number, nextSize: number = pageSize) => {
    const calcTotalPages = Math.max(1, Math.ceil(totalItems / nextSize));
    const target = Math.max(1, Math.min(nextPage, calcTotalPages));
    setIsTableTransitioning(true);
    setPage(target);
    if (nextSize !== pageSize) setPageSize(nextSize);
    const nextParams = new URLSearchParams(params);
    nextParams.set("page", String(target));
    nextParams.set("limit", String(nextSize));
    nextParams.delete("size");
    setParams(nextParams, { replace: true });
    setTimeout(() => setIsTableTransitioning(false), 200);
  };

  const handleQueryChange = (newQ: string) => {
    setQuery(newQ);
    const nextParams = new URLSearchParams(params);
    if (newQ.trim()) nextParams.set("q", newQ.trim());
    else nextParams.delete("q");
    nextParams.set("page", "1");
    setParams(nextParams, { replace: true });
    setPage(1);
  };

  const handleTabChange = (newTab: StatusTab) => {
    setTab(newTab);
    const nextParams = new URLSearchParams(params);
    if (newTab !== "ALL") nextParams.set("tab", newTab);
    else nextParams.delete("tab");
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

  const handleTerminateProctor = (id: number) => {
    askConfirm({
      title: "Dừng bài thi khẩn cấp?",
      description:
        "Bài thi của ứng viên sẽ bị đình chỉ ngay lập tức do vi phạm quy chế phòng thi và không thể tiếp tục làm bài.",
      confirmLabel: "Xác nhận dừng thi",
      danger: true,
      onConfirm: () =>
        terminateMutation.mutate({
          subId: id,
          reason: "Giám sát viên dừng bài thi do phát hiện vi phạm quy chế phòng thi.",
        }),
    });
  };

  return (
    <section className="flex flex-col gap-4 text-[var(--color-on-surface)]">
      <AssessmentSubNav jobId={job.id} activeTab="submissions" />

      <AssessmentError error={submissions.error} retry={() => void submissions.refetch()} />

      <AssessmentJobReportPanel jobId={job.id} />

      {/* Toolbar: Status Tabs + Search & Actions */}
      <div className="flex flex-col gap-2.5 rounded-2xl border border-slate-200/80 bg-white p-2.5 shadow-2xs dark:border-slate-800 dark:bg-slate-900 md:flex-row md:items-center md:justify-between">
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

        <div className="flex flex-wrap items-center gap-2 flex-1 md:flex-initial justify-end min-w-0">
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

          <button
            type="button"
            onClick={() => navigate(`/recruiter/jobs/${job.id}/assessments/proctor-hub`)}
            className={cn(
              "inline-flex h-9 shrink-0 items-center gap-1.5 rounded-xl border px-3 text-xs font-semibold transition-all active:scale-95 cursor-pointer",
              liveProctorRows.length > 0
                ? "border-indigo-200 bg-indigo-50 text-indigo-700 hover:bg-indigo-100"
                : "border-slate-200 bg-slate-50/50 text-[#475467] hover:bg-slate-100 dark:border-slate-800 dark:bg-slate-800/40 dark:text-slate-300",
            )}
            title="Mở phòng giám sát tập trung (lưới camera 45° trực tiếp)"
          >
            <LayoutGrid className="size-3.5" />
            <span>Lưới giám sát</span>
            <span
              className={cn(
                "rounded-full px-1.5 py-0.5 text-[10px] font-bold tabular-nums",
                liveProctorRows.length > 0
                  ? "bg-indigo-600 text-white"
                  : "bg-slate-200/80 text-slate-600 dark:bg-slate-700 dark:text-slate-300",
              )}
            >
              {liveProctorRows.length}
            </span>
          </button>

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

      {/* Main Submissions Table */}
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
                    <AssessmentSubmissionRow
                      key={row.id}
                      row={row}
                      attemptInfo={attemptMap.get(row.id)}
                      violationsCount={getViolationsCount(row, proctorMap)}
                      density={density}
                      onPrefetch={() => prefetchSubmission(row.id)}
                      onReview={() => navigate(`/recruiter/jobs/${job.id}/assessments/submissions/${row.id}`)}
                      onWatchCamera={(id) => setWatchingSubmissionId(id)}
                      onApproveProctor={(id) => approveMutation.mutate(id)}
                      onTerminateProctor={handleTerminateProctor}
                    />
                  ))}
                </tbody>
              </table>
            </div>

            <AssessmentSubmissionsPagination
              totalItems={totalItems}
              startIndex={startIndex}
              pageSize={pageSize}
              safePage={safePage}
              pageCount={pageCount}
              isFetching={submissions.isFetching}
              isTransitioning={isTableTransitioning}
              onGoToPage={goToPage}
            />
          </>
        )}
      </div>

      {watchingRow && (
        <AssessmentProctorCameraModal
          row={watchingRow}
          onClose={() => setWatchingSubmissionId(null)}
          onApproveProctor={(id) => approveMutation.mutate(id)}
          onTerminateProctor={handleTerminateProctor}
        />
      )}
    </section>
  );
}
