import { useEffect, useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useSearchParams } from "react-router-dom";
import { BriefcaseBusiness, GitBranch, Search, Users } from "lucide-react";
import { applicantApi } from "@/api/tenant/applicantApi";
import { jobApi } from "@/api/tenant/jobApi";
import type { ApplicationStatus } from "@/api/types/applicant";
import { Button } from "@/components/ux/Button";
import { Card } from "@/components/ux/Card";
import { CustomSelect, type CustomSelectOption } from "@/components/ux/CustomSelect";
import { Skeleton, TableSkeleton } from "@/components/ux/Skeleton";
import { keepPreviousForScope, TableRefreshBar } from "@/components/ux/TableRefresh";
import { formatDate, formatNumber, useLocale, useT } from "@/i18n";
import { getApiErrorMessage } from "@/lib/axios";
import { cn } from "@/lib/utils";
import { TenantRecruitmentPolicyCard } from "../components/TenantRecruitmentPolicyCard";

const PAGE_SIZE = 20;

const STATUS_BADGE_STYLES: Record<ApplicationStatus, { pill: string; dot: string }> = {
  NEW: { pill: "border-sky-200 bg-sky-50 text-sky-700", dot: "bg-sky-500" },
  IN_REVIEW: { pill: "border-blue-200 bg-blue-50 text-blue-700", dot: "bg-blue-500" },
  ASSESSMENT: { pill: "border-indigo-200 bg-indigo-50 text-indigo-700", dot: "bg-indigo-500" },
  INTERVIEW: { pill: "border-amber-200 bg-amber-50 text-amber-800", dot: "bg-amber-500" },
  HUMAN_INTERVIEW: { pill: "border-amber-200 bg-amber-50 text-amber-800", dot: "bg-amber-500" },
  OFFER: { pill: "border-emerald-200 bg-emerald-50 text-emerald-700", dot: "bg-emerald-500" },
  HIRED: { pill: "border-emerald-200 bg-emerald-50 text-emerald-700", dot: "bg-emerald-600" },
  REJECTED: { pill: "border-rose-200 bg-rose-50 text-rose-700", dot: "bg-rose-500" },
  FAILED: { pill: "border-rose-200 bg-rose-50 text-rose-700", dot: "bg-rose-500" },
  WITHDRAWN: { pill: "border-slate-200 bg-slate-100 text-slate-600", dot: "bg-slate-400" },
};

function getInitials(name?: string | null): string {
  if (!name?.trim()) return "?";
  const parts = name.trim().split(/\s+/);
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

export function RecruitmentPage() {
  const t = useT();
  const locale = useLocale();
  const [searchParams, setSearchParams] = useSearchParams();
  const urlJobIdRaw = searchParams.get("jobId");
  const urlJobId = urlJobIdRaw ? Number(urlJobIdRaw) : NaN;
  const [jobId, setJobId] = useState<number | null>(() =>
    Number.isFinite(urlJobId) && urlJobId > 0 ? urlJobId : null,
  );
  const [page, setPage] = useState(0);
  const [jobSearch, setJobSearch] = useState("");
  const [applicantSearch, setApplicantSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<string>("ALL");

  const activeTab: "jobs" | "policy" = searchParams.get("tab") === "policy" ? "policy" : "jobs";

  const switchTab = (tab: "jobs" | "policy") => {
    const next = new URLSearchParams(searchParams);
    if (tab === "policy") next.set("tab", "policy");
    else next.delete("tab");
    setSearchParams(next, { replace: true });
  };

  const getStatusLabel = (status: ApplicationStatus) => {
    const map: Record<ApplicationStatus, string> = {
      NEW: t("tenantAdmin.recruitment.statuses.NEW"),
      IN_REVIEW: t("tenantAdmin.recruitment.statuses.IN_REVIEW"),
      ASSESSMENT: t("tenantAdmin.recruitment.statuses.ASSESSMENT"),
      INTERVIEW: t("tenantAdmin.recruitment.statuses.INTERVIEW"),
      HUMAN_INTERVIEW: t("tenantAdmin.recruitment.statuses.HUMAN_INTERVIEW"),
      OFFER: t("tenantAdmin.recruitment.statuses.OFFER"),
      HIRED: t("tenantAdmin.recruitment.statuses.HIRED"),
      REJECTED: t("tenantAdmin.recruitment.statuses.REJECTED"),
      FAILED: t("tenantAdmin.recruitment.statuses.FAILED"),
      WITHDRAWN: t("tenantAdmin.recruitment.statuses.WITHDRAWN"),
    };
    return map[status] ?? status;
  };

  const jobs = useQuery({
    queryKey: ["admin", "published-jobs"],
    queryFn: () => jobApi.search({ status: "PUBLISHED", page: 0, size: 50, scope: "all" }),
  });
  const jobItems = jobs.data?.data?.items ?? [];
  const jobTotal = jobs.data?.data?.total ?? jobItems.length;

  const filteredJobs = useMemo(() => {
    const q = jobSearch.trim().toLowerCase();
    if (!q) return jobItems;
    return jobItems.filter((job) =>
      [job.title, job.department, job.location].some((val) => val?.toLowerCase().includes(q)),
    );
  }, [jobItems, jobSearch]);

  const firstJobId = jobItems[0]?.id;

  useEffect(() => {
    if (Number.isFinite(urlJobId) && urlJobId > 0) {
      setJobId(urlJobId);
      setPage(0);
    }
  }, [urlJobId]);

  useEffect(() => {
    if (jobId == null && firstJobId != null) {
      setJobId(firstJobId);
    }
  }, [jobId, firstJobId]);

  const applicants = useQuery({
    queryKey: ["admin", "job-applicants", jobId, page],
    queryFn: () => applicantApi.listByJob(jobId!, { archived: false, page, size: PAGE_SIZE }),
    placeholderData: keepPreviousForScope(jobId, 2),
    enabled: jobId != null,
  });
  const isApplicantsRefreshing = applicants.isFetching && applicants.isPlaceholderData;

  const selected = jobItems.find((job) => job.id === jobId) ?? null;
  const rows = applicants.data?.data?.items ?? [];
  const total = applicants.data?.data?.total ?? 0;

  const filteredRows = useMemo(() => {
    const q = applicantSearch.trim().toLowerCase();
    return rows.filter((row) => {
      if (statusFilter !== "ALL" && row.status !== statusFilter) return false;
      if (q) {
        const match =
          row.candidateName?.toLowerCase().includes(q) ||
          row.candidateEmail?.toLowerCase().includes(q);
        if (!match) return false;
      }
      return true;
    });
  }, [rows, applicantSearch, statusFilter]);

  const statusFilterOptions: CustomSelectOption[] = useMemo(
    () => [
      { value: "ALL", label: t("tenantAdmin.recruitment.allStatusesOption") },
      ...(Object.keys(STATUS_BADGE_STYLES) as ApplicationStatus[]).map((status) => ({
        value: status,
        label: getStatusLabel(status),
        dotClassName: STATUS_BADGE_STYLES[status].dot,
      })),
    ],
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [t],
  );

  return (
    <section className="space-y-5">
      <header className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="min-w-0">
          <h1 className="font-display text-[22px] font-semibold tracking-tight text-[var(--color-text-primary)]">
            {t("tenantAdmin.recruitment.title")}
          </h1>
          <p className="mt-0.5 text-xs text-[var(--color-text-secondary)]">
            {t("tenantAdmin.recruitment.subtitle")}
          </p>
        </div>

        <div
          role="tablist"
          aria-label={t("tenantAdmin.recruitment.eyebrow")}
          className="inline-flex shrink-0 self-start !rounded-[10px] border border-[var(--color-border-default)] bg-[var(--color-surface-container-low)] p-1 sm:self-auto"
        >
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === "jobs"}
            onClick={() => switchTab("jobs")}
            className={cn(
              "inline-flex h-8 items-center gap-1.5 whitespace-nowrap !rounded-[7px] px-3 text-xs transition-colors",
              activeTab === "jobs"
                ? "bg-white font-semibold text-[var(--color-text-primary)] shadow-xs ring-1 ring-black/5"
                : "font-medium text-[var(--color-text-secondary)] hover:text-[var(--color-text-primary)]",
            )}
          >
            <BriefcaseBusiness
              className={cn("size-3.5", activeTab === "jobs" ? "text-brand-primary" : "text-[var(--color-text-secondary)]")}
              aria-hidden="true"
            />
            {t("tenantAdmin.recruitment.tabs.jobs")}
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === "policy"}
            onClick={() => switchTab("policy")}
            className={cn(
              "inline-flex h-8 items-center gap-1.5 whitespace-nowrap !rounded-[7px] px-3 text-xs transition-colors",
              activeTab === "policy"
                ? "bg-white font-semibold text-[var(--color-text-primary)] shadow-xs ring-1 ring-black/5"
                : "font-medium text-[var(--color-text-secondary)] hover:text-[var(--color-text-primary)]",
            )}
          >
            <GitBranch
              className={cn("size-3.5", activeTab === "policy" ? "text-brand-primary" : "text-[var(--color-text-secondary)]")}
              aria-hidden="true"
            />
            {t("tenantAdmin.recruitment.tabs.policy")}
          </button>
        </div>
      </header>

      {activeTab === "policy" ? (
        <TenantRecruitmentPolicyCard />
      ) : (
        <div className="grid items-start gap-5 xl:grid-cols-[21rem_minmax(0,1fr)]">
          {/* Left Column: Published Jobs Directory */}
          <Card className="overflow-hidden p-0 xl:sticky xl:top-20">
            <div className="flex items-center justify-between gap-2 border-b border-[var(--color-border-default)] px-4 py-3.5">
              <div className="flex items-center gap-2">
                <BriefcaseBusiness className="size-4 text-brand-primary" aria-hidden="true" />
                <h2 className="font-display text-sm font-semibold text-[var(--color-text-primary)]">
                  {t("tenantAdmin.recruitment.jobsCardTitle")}
                </h2>
              </div>
              <span className="rounded-full border border-[var(--color-border-default)] bg-[var(--color-surface-container-low)] px-2 py-0.5 text-[11px] font-medium tabular-nums text-[var(--color-text-secondary)]">
                {formatNumber(jobTotal, undefined, locale)}
              </span>
            </div>

            <div className="border-b border-[var(--color-border-default)] p-3">
              <div className="relative">
                <Search className="pointer-events-none absolute left-3 top-1/2 size-3.5 -translate-y-1/2 text-[var(--color-text-secondary)]" />
                <input
                  type="search"
                  value={jobSearch}
                  onChange={(e) => setJobSearch(e.target.value)}
                  placeholder={t("tenantAdmin.recruitment.searchJobsPlaceholder")}
                  aria-label={t("tenantAdmin.recruitment.searchJobsPlaceholder")}
                  className="h-9 w-full rounded-lg border border-[var(--color-border-default)] bg-surface-card pl-8 pr-3 text-xs text-[var(--color-text-primary)] outline-none transition-colors focus:border-brand-primary focus:ring-2 focus:ring-brand-primary/15"
                />
              </div>
            </div>

            <div className="max-h-[calc(100dvh-18rem)] overflow-y-auto p-2.5">
              {jobs.isLoading && (
                <div className="space-y-2 p-1">
                  {Array.from({ length: 4 }, (_, idx) => (
                    <Skeleton key={idx} className="h-14 w-full rounded-lg" />
                  ))}
                </div>
              )}
              {jobs.isError && (
                <p className="px-2 py-3 text-xs text-status-danger">{getApiErrorMessage(jobs.error)}</p>
              )}
              {jobs.isSuccess && jobItems.length === 0 && (
                <p className="px-2 py-6 text-center text-xs text-[var(--color-text-secondary)]">
                  {t("tenantAdmin.recruitment.noJobs")}
                </p>
              )}
              {jobs.isSuccess && jobItems.length > 0 && filteredJobs.length === 0 && (
                <p className="px-2 py-6 text-center text-xs text-[var(--color-text-secondary)]">
                  {t("tenantAdmin.recruitment.noMatchingJobs")}
                </p>
              )}
              {jobTotal > jobItems.length && (
                <p className="px-2 pb-2 text-[11px] text-[var(--color-text-secondary)]">
                  {t("tenantAdmin.recruitment.latest50Hint")}
                </p>
              )}
              <ul className="space-y-1">
                {filteredJobs.map((job) => {
                  const active = job.id === jobId;
                  return (
                    <li key={job.id}>
                      <button
                        type="button"
                        onClick={() => {
                          setJobId(job.id);
                          setPage(0);
                          setApplicantSearch("");
                          setStatusFilter("ALL");
                        }}
                        className={cn(
                          "w-full rounded-lg px-3 py-2.5 text-left transition-colors",
                          active
                            ? "bg-[var(--color-primary-soft)] ring-1 ring-brand-primary/20"
                            : "hover:bg-[var(--color-surface-alt)]",
                        )}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <span
                            className={cn(
                              "line-clamp-1 text-sm",
                              active
                                ? "font-semibold text-brand-primary"
                                : "font-medium text-[var(--color-text-primary)]",
                            )}
                          >
                            {job.title}
                          </span>
                          <span
                            className={cn(
                              "shrink-0 rounded-full px-2 py-0.5 text-[11px] font-medium tabular-nums",
                              active
                                ? "bg-white/80 text-brand-primary"
                                : "bg-[var(--color-surface-container-low)] text-[var(--color-text-secondary)]",
                            )}
                          >
                            {formatNumber(job.applicationCount ?? 0, undefined, locale)}
                          </span>
                        </div>
                        <span className="mt-1 block truncate text-xs text-[var(--color-text-secondary)]">
                          {[job.department, job.location].filter(Boolean).join(" · ") ||
                            t("tenantAdmin.recruitment.noLocation")}
                        </span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            </div>
          </Card>

          {/* Right Column: Applicants for Selected Job */}
          <Card className="relative overflow-hidden p-0">
            <TableRefreshBar active={isApplicantsRefreshing} />
            <div className="flex flex-col gap-3 border-b border-[var(--color-border-default)] px-5 py-4 sm:flex-row sm:items-center sm:justify-between">
              <div className="flex min-w-0 items-center gap-2.5">
                <span className="grid size-8 shrink-0 place-items-center rounded-lg border border-[var(--color-border-default)] bg-[var(--color-surface-container-low)] text-brand-primary">
                  <Users className="size-4" aria-hidden="true" />
                </span>
                <div className="min-w-0">
                  <h2 className="truncate font-display text-base font-semibold text-[var(--color-text-primary)]">
                    {selected ? selected.title : t("tenantAdmin.recruitment.applicantsFallbackTitle")}
                  </h2>
                  <p className="mt-0.5 text-xs text-[var(--color-text-secondary)]">
                    {selected
                      ? t("tenantAdmin.recruitment.totalApplied", {
                          count: formatNumber(total, undefined, locale),
                        })
                      : t("tenantAdmin.recruitment.selectJobHint")}
                  </p>
                </div>
              </div>

              {rows.length > 0 && (
                <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
                  <div className="relative">
                    <Search className="pointer-events-none absolute left-3 top-1/2 size-3.5 -translate-y-1/2 text-[var(--color-text-secondary)]" />
                    <input
                      type="search"
                      value={applicantSearch}
                      onChange={(e) => setApplicantSearch(e.target.value)}
                      placeholder={t("tenantAdmin.recruitment.searchApplicantsPlaceholder")}
                      aria-label={t("tenantAdmin.recruitment.searchApplicantsPlaceholder")}
                      className="h-9 w-full rounded-lg border border-[var(--color-border-default)] bg-surface-card pl-8 pr-3 text-xs text-[var(--color-text-primary)] outline-none transition-colors focus:border-brand-primary focus:ring-2 focus:ring-brand-primary/15 sm:w-56"
                    />
                  </div>
                  <div className="sm:w-44">
                    <CustomSelect
                      ariaLabel={t("tenantAdmin.recruitment.columns.status")}
                      value={statusFilter}
                      options={statusFilterOptions}
                      onChange={setStatusFilter}
                      className="min-h-9 h-9 !rounded-[8px] border-[var(--color-border-default)] bg-surface-card text-xs font-medium text-[var(--color-text-primary)]"
                      menuClassName="!rounded-[10px]"
                    />
                  </div>
                </div>
              )}
            </div>

            <div>
              {jobId == null && !jobs.isLoading && (
                <p className="p-6 text-center text-sm text-[var(--color-text-secondary)]">
                  {t("tenantAdmin.recruitment.selectJobFromLeft")}
                </p>
              )}
              {applicants.isPending && !applicants.data && (
                <div className="p-5">
                  <TableSkeleton columns={4} rows={5} />
                </div>
              )}
              {applicants.isError && (
                <p className="p-5 text-sm text-status-danger">{getApiErrorMessage(applicants.error)}</p>
              )}
              {applicants.isSuccess && rows.length === 0 && (
                <p className="p-10 text-center text-sm text-[var(--color-text-secondary)]">
                  {t("tenantAdmin.recruitment.noApplicantsForJob")}
                </p>
              )}
              {rows.length > 0 && filteredRows.length === 0 && (
                <p className="p-10 text-center text-sm text-[var(--color-text-secondary)]">
                  {t("tenantAdmin.recruitment.noFilteredApplicants")}
                </p>
              )}
              {filteredRows.length > 0 && (
                <div
                  className={cn(
                    "overflow-x-auto transition-opacity duration-200",
                    isApplicantsRefreshing && "opacity-60",
                  )}
                >
                  <table className="w-full min-w-[660px] text-left text-sm">
                    <thead className="border-b border-[var(--color-border-default)] bg-[var(--color-surface-container-low)] text-xs font-medium text-[var(--color-text-secondary)]">
                      <tr>
                        <th className="min-w-[240px] px-5 py-3">{t("tenantAdmin.recruitment.columns.candidate")}</th>
                        <th className="w-[170px] px-4 py-3 whitespace-nowrap">
                          {t("tenantAdmin.recruitment.columns.status")}
                        </th>
                        <th className="w-[130px] px-4 py-3 whitespace-nowrap">
                          {t("tenantAdmin.recruitment.columns.source")}
                        </th>
                        <th className="w-[140px] px-5 py-3 text-right whitespace-nowrap">
                          {t("tenantAdmin.recruitment.columns.appliedAt")}
                        </th>
                      </tr>
                    </thead>
                    <tbody>
                      {filteredRows.map((row) => {
                        const badgeStyle = STATUS_BADGE_STYLES[row.status] ?? {
                          pill: "border-slate-200 bg-slate-100 text-slate-700",
                          dot: "bg-slate-400",
                        };
                        return (
                          <tr
                            key={row.id}
                            className="border-t border-[var(--color-border-default)] transition-colors hover:bg-[var(--color-surface-container-low)]/50"
                          >
                            <td className="px-5 py-3">
                              <div className="flex items-center gap-3">
                                <span className="grid size-8 shrink-0 place-items-center rounded-full bg-[var(--color-surface-container-low)] text-xs font-semibold text-[var(--color-text-primary)]">
                                  {getInitials(row.candidateName)}
                                </span>
                                <div className="min-w-0">
                                  <p className="truncate font-medium text-[var(--color-text-primary)]">
                                    {row.candidateName}
                                  </p>
                                  <p className="truncate text-xs text-[var(--color-text-secondary)]">
                                    {row.candidateEmail}
                                  </p>
                                </div>
                              </div>
                            </td>
                            <td className="px-4 py-3 whitespace-nowrap">
                              <span
                                className={cn(
                                  "inline-flex items-center gap-1.5 whitespace-nowrap rounded-full border px-2.5 py-0.5 text-xs font-medium",
                                  badgeStyle.pill,
                                )}
                              >
                                <span className={cn("size-1.5 rounded-full", badgeStyle.dot)} aria-hidden="true" />
                                {getStatusLabel(row.status)}
                              </span>
                            </td>
                            <td className="px-4 py-3 text-xs text-[var(--color-text-secondary)] whitespace-nowrap">
                              {row.source?.trim() || "—"}
                            </td>
                            <td className="px-5 py-3 text-right text-xs tabular-nums text-[var(--color-text-secondary)] whitespace-nowrap">
                              {formatDate(row.createdAt, undefined, locale)}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}

              {total > PAGE_SIZE && (
                <div className="flex items-center justify-between border-t border-[var(--color-border-default)] px-5 py-3 text-xs text-[var(--color-text-secondary)]">
                  <span className="tabular-nums">
                    {t("tenantAdmin.recruitment.pagination.summary", {
                      from: page * PAGE_SIZE + 1,
                      to: Math.min((page + 1) * PAGE_SIZE, total),
                      total,
                    })}
                  </span>
                  <div className="flex items-center gap-2">
                    <Button
                      type="button"
                      variant="secondary"
                      size="sm"
                      disabled={page === 0}
                      onClick={() => setPage((current) => current - 1)}
                    >
                      {t("tenantAdmin.recruitment.pagination.prev")}
                    </Button>
                    <Button
                      type="button"
                      variant="secondary"
                      size="sm"
                      disabled={(page + 1) * PAGE_SIZE >= total}
                      onClick={() => setPage((current) => current + 1)}
                    >
                      {t("tenantAdmin.recruitment.pagination.next")}
                    </Button>
                  </div>
                </div>
              )}
            </div>
          </Card>
        </div>
      )}
    </section>
  );
}
