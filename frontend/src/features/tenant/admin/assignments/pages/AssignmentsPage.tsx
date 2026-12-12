import { useEffect, useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useSearchParams } from "react-router-dom";
import { jobApi } from "@/api/tenant/jobApi";
import { jobAssignmentsApi, type JobAssignment } from "@/api/tenant/jobAssignmentsApi";
import { usersApi } from "@/api/tenant/usersApi";
import { tenantRolesApi } from "@/api/tenant/tenantRolesApi";
import { Button } from "@/components/ux/Button";
import { Card } from "@/components/ux/Card";
import { CustomSelect, type CustomSelectOption } from "@/components/ux/CustomSelect";
import { DetailDialog } from "@/components/ux/DetailDialog";
import { Skeleton } from "@/components/ux/Skeleton";
import { keepPreviousData, keepPreviousForScope, TableRefreshBar } from "@/components/ux/TableRefresh";
import { StatusPill } from "@/components/ux/StatusPill";
import { cn } from "@/lib/utils";
import { useT } from "@/i18n";
import { getApiErrorMessage } from "@/lib/axios";
import { queryKeys } from "@/lib/query-keys";
import { useUiStore } from "@/stores/uiStore";
import { toast } from "@/stores/toastStore";
import type { JobStatus } from "@/api/types/job";
import {
  ArrowRight,
  ArrowRightLeft,
  BriefcaseBusiness,
  Check,
  ChevronLeft,
  ChevronRight,
  Crown,
  Search,
  ShieldCheck,
  Trash2,
  UserCheck,
  UserPlus,
  Users,
  X,
} from "lucide-react";

const PAGE_SIZE = 10;

const inputClass =
  "min-h-10 w-full !rounded-[8px] border border-[var(--color-border-default)] bg-surface-card px-3 text-sm outline-none focus:border-brand-primary focus:ring-2 focus:ring-brand-primary/15";

function getInitials(name?: string | null): string {
  if (!name?.trim()) return "?";
  const parts = name.trim().split(/\s+/);
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

/** Transfer Ownership modal — only staff with JOBS_CREATE can become OWNER */
function TransferOwnerModal({
  jobId,
  staff,
  currentOwnerId,
  canStaffCreateJob,
  onClose,
  onSuccess,
}: {
  jobId: number;
  staff: { id: number; fullName: string; role: string }[];
  currentOwnerId: number | undefined;
  canStaffCreateJob: (roleCode: string) => boolean;
  onClose: () => void;
  onSuccess: () => void;
}) {
  const t = useT();
  const [newOwnerId, setNewOwnerId] = useState("");
  const mutation = useMutation({
    mutationFn: () => jobAssignmentsApi.transferOwner(jobId, Number(newOwnerId)),
    onSuccess: (res) => {
      if (!res.success) throw new Error(res.message);
      toast.success(t("tenantAdmin.assignments.transferModal.success"));
      onSuccess();
      onClose();
    },
    onError: (err) => toast.danger(getApiErrorMessage(err, t("tenantAdmin.assignments.transferModal.error"))),
  });

  const candidates = staff.filter((row) => row.id !== currentOwnerId && canStaffCreateJob(row.role));
  const candidateOptions: CustomSelectOption[] = candidates.map((row) => ({
    value: String(row.id),
    label: `${row.fullName} · ${row.role}`,
    dotClassName: "bg-emerald-500",
  }));

  return (
    <DetailDialog open title={t("tenantAdmin.assignments.transferModal.title")} onClose={onClose}>
      <div className="space-y-4">
        <p className="text-sm leading-relaxed text-[var(--color-text-secondary)]">
          {t("tenantAdmin.assignments.transferModal.descriptionPrefix")}
          <strong className="font-semibold text-[var(--color-text-primary)]">
            {t("tenantAdmin.assignments.transferModal.descriptionBold")}
          </strong>
          {t("tenantAdmin.assignments.transferModal.descriptionMiddle")}
          <strong className="font-semibold text-[var(--color-text-primary)]">
            {t("tenantAdmin.assignments.transferModal.descriptionRole")}
          </strong>
          {t("tenantAdmin.assignments.transferModal.descriptionSuffix")}
        </p>

        {candidates.length === 0 ? (
          <div className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs text-amber-800">
            {t("tenantAdmin.assignments.transferModal.noCandidates")}
          </div>
        ) : (
          <div className="space-y-1.5">
            <span className="block text-xs font-medium text-[var(--color-text-primary)]">
              {t("tenantAdmin.assignments.transferModal.selectLabel")}
            </span>
            <CustomSelect
              ariaLabel={t("tenantAdmin.assignments.transferModal.selectLabel")}
              value={newOwnerId}
              placeholder={t("tenantAdmin.assignments.transferModal.selectPlaceholder")}
              options={candidateOptions}
              onChange={setNewOwnerId}
              className="min-h-10 !rounded-[8px] border-[var(--color-border-default)] bg-surface-card text-sm font-medium text-[var(--color-text-primary)]"
              menuClassName="!rounded-[10px]"
            />
          </div>
        )}

        <div className="flex justify-end gap-2 pt-2">
          <Button variant="secondary" onClick={onClose}>
            {t("tenantAdmin.assignments.transferModal.cancel")}
          </Button>
          <Button disabled={!newOwnerId || mutation.isPending} onClick={() => mutation.mutate()}>
            {mutation.isPending
              ? t("tenantAdmin.assignments.transferModal.transferring")
              : t("tenantAdmin.assignments.transferModal.confirm")}
          </Button>
        </div>
      </div>
    </DetailDialog>
  );
}

/** Multi-select modal for adding collaborators to a job */
function AddCollaboratorsModal({
  jobId,
  availableStaff,
  onClose,
  onSuccess,
}: {
  jobId: number;
  availableStaff: { id: number; fullName: string; email: string; role: string }[];
  onClose: () => void;
  onSuccess: () => void;
}) {
  const t = useT();
  const [search, setSearch] = useState("");
  const [selectedIds, setSelectedIds] = useState<number[]>([]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return availableStaff;
    return availableStaff.filter((s) =>
      [s.fullName, s.email, s.role].some((v) => v?.toLowerCase().includes(q)),
    );
  }, [availableStaff, search]);

  const toggleId = (id: number) => {
    setSelectedIds((prev) => (prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]));
  };

  const batchAssignMutation = useMutation({
    mutationFn: async (ids: number[]) => {
      await Promise.all(
        ids.map((uid) =>
          jobAssignmentsApi.assign(jobId, {
            userId: uid,
            assignmentRole: "COLLABORATOR",
            canView: true,
            canEdit: true,
          }),
        ),
      );
      return ids.length;
    },
    onSuccess: (count) => {
      toast.success(t("tenantAdmin.assignments.addModal.batchSuccess", { count }));
      onSuccess();
      onClose();
    },
    onError: (err) => toast.danger(getApiErrorMessage(err, t("tenantAdmin.assignments.assignError"))),
  });

  return (
    <DetailDialog open title={t("tenantAdmin.assignments.addModal.title")} onClose={onClose}>
      <div className="space-y-4">
        <div className="relative">
          <Search className="pointer-events-none absolute left-3 top-1/2 size-3.5 -translate-y-1/2 text-[var(--color-text-secondary)]" />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={t("tenantAdmin.assignments.addModal.searchPlaceholder")}
            aria-label={t("tenantAdmin.assignments.addModal.searchPlaceholder")}
            className={cn(inputClass, "h-9 min-h-9 pl-8 text-xs")}
          />
        </div>

        <div className="max-h-72 overflow-y-auto rounded-xl border border-[var(--color-border-default)] divide-y divide-[var(--color-border-default)]">
          {availableStaff.length === 0 ? (
            <p className="p-6 text-center text-xs text-[var(--color-text-secondary)]">
              {t("tenantAdmin.assignments.addModal.noAvailable")}
            </p>
          ) : filtered.length === 0 ? (
            <p className="p-6 text-center text-xs text-[var(--color-text-secondary)]">
              {t("tenantAdmin.assignments.addModal.noMatches")}
            </p>
          ) : (
            filtered.map((member) => {
              const checked = selectedIds.includes(member.id);
              return (
                <button
                  key={member.id}
                  type="button"
                  role="checkbox"
                  aria-checked={checked}
                  onClick={() => toggleId(member.id)}
                  className={cn(
                    "flex w-full items-center justify-between gap-3 px-3.5 py-2.5 text-left transition-colors",
                    checked ? "bg-[var(--color-primary-soft)]/50" : "bg-white hover:bg-[var(--color-surface-container-low)]/60",
                  )}
                >
                  <div className="flex min-w-0 items-center gap-2.5">
                    <span className="grid size-8 shrink-0 place-items-center rounded-full bg-[var(--color-surface-container-low)] text-xs font-semibold text-[var(--color-text-primary)]">
                      {getInitials(member.fullName)}
                    </span>
                    <div className="min-w-0">
                      <p className="truncate text-sm font-medium text-[var(--color-text-primary)]">{member.fullName}</p>
                      <p className="truncate text-xs text-[var(--color-text-secondary)]">
                        {member.email} · {member.role}
                      </p>
                    </div>
                  </div>
                  <span
                    className={cn(
                      "inline-flex size-4 shrink-0 items-center justify-center rounded-[4px] transition-colors",
                      checked ? "bg-[var(--color-primary)] text-white" : "border border-slate-300 bg-white",
                    )}
                    aria-hidden="true"
                  >
                    {checked && <Check className="size-3 stroke-[3]" />}
                  </span>
                </button>
              );
            })
          )}
        </div>

        <div className="flex items-center justify-between gap-2 pt-1">
          <span className="text-xs font-medium tabular-nums text-[var(--color-text-secondary)]">
            {selectedIds.length > 0
              ? t("tenantAdmin.assignments.addModal.selectedCount", { count: selectedIds.length })
              : ""}
          </span>
          <div className="flex items-center gap-2">
            <Button type="button" variant="secondary" onClick={onClose}>
              {t("tenantAdmin.assignments.transferModal.cancel")}
            </Button>
            <Button
              type="button"
              disabled={selectedIds.length === 0 || batchAssignMutation.isPending}
              onClick={() => batchAssignMutation.mutate(selectedIds)}
            >
              <UserPlus className="mr-1.5 size-3.5" />
              {batchAssignMutation.isPending
                ? t("tenantAdmin.assignments.assigning")
                : t("tenantAdmin.assignments.addModal.confirmCount", { count: selectedIds.length })}
            </Button>
          </div>
        </div>
      </div>
    </DetailDialog>
  );
}

export function AssignmentsPage() {
  const t = useT();
  const queryClient = useQueryClient();
  const askConfirm = useUiStore((s) => s.askConfirm);
  const [searchParams, setSearchParams] = useSearchParams();
  const urlQuery = searchParams.get("q") ?? "";
  const urlJobIdRaw = searchParams.get("jobId");
  const urlJobId = urlJobIdRaw ? Number(urlJobIdRaw) : NaN;
  const viewMode: "by-job" | "by-staff" = searchParams.get("view") === "staff" ? "by-staff" : "by-job";

  const [query, setQuery] = useState(urlQuery);
  const [debouncedQuery, setDebouncedQuery] = useState(urlQuery);
  const [statusFilter, setStatusFilter] = useState<JobStatus | "">("");
  const [page, setPage] = useState(0);

  const [selectedJobId, setSelectedJobId] = useState<number | null>(() =>
    Number.isFinite(urlJobId) && urlJobId > 0 ? urlJobId : null,
  );
  const [staffSearch, setStaffSearch] = useState("");
  const [selectedStaffId, setSelectedStaffId] = useState<number | null>(null);
  const [showAddModal, setShowAddModal] = useState(false);
  const [showTransfer, setShowTransfer] = useState(false);

  const switchView = (mode: "by-job" | "by-staff", targetJobId?: number) => {
    const next = new URLSearchParams(searchParams);
    if (mode === "by-staff") next.set("view", "staff");
    else next.delete("view");
    if (targetJobId != null) {
      setSelectedJobId(targetJobId);
      next.set("jobId", String(targetJobId));
    }
    setSearchParams(next, { replace: true });
  };

  useEffect(() => {
    if (urlQuery) {
      setQuery(urlQuery);
      setDebouncedQuery(urlQuery);
    }
    if (Number.isFinite(urlJobId) && urlJobId > 0) {
      setSelectedJobId(urlJobId);
    }
  }, [urlQuery, urlJobId]);

  useEffect(() => {
    const timer = setTimeout(() => setDebouncedQuery(query), 250);
    return () => clearTimeout(timer);
  }, [query]);

  const jobsQuery = useQuery({
    queryKey: queryKeys.jobs.list({ q: debouncedQuery, status: statusFilter, size: PAGE_SIZE, page, scope: "all" }),
    queryFn: () =>
      jobApi.search({
        q: debouncedQuery.trim() || undefined,
        status: statusFilter || undefined,
        page,
        size: PAGE_SIZE,
        scope: "all",
      }),
    placeholderData: keepPreviousData,
  });

  const isJobsRefreshing = jobsQuery.isFetching && jobsQuery.isPlaceholderData;
  const isJobsLoading = jobsQuery.isPending && !jobsQuery.data;
  const jobsData = jobsQuery.data?.data;
  const jobs = jobsData?.items ?? [];
  const totalJobs = jobsData?.total ?? 0;
  const totalPages = Math.max(1, Math.ceil(totalJobs / PAGE_SIZE));

  useEffect(() => {
    if (jobs.length > 0) {
      const existsOnPage = jobs.some((job) => job.id === selectedJobId);
      if (!existsOnPage) setSelectedJobId(jobs[0].id);
    } else {
      setSelectedJobId(null);
    }
  }, [jobs, selectedJobId]);

  const selectedJob = jobs.find((job) => job.id === selectedJobId) ?? null;

  const membersQuery = useQuery({
    queryKey: ["tenant-users"],
    queryFn: () => usersApi.list(),
  });
  const staff = useMemo(
    () => (membersQuery.data?.data ?? []).filter((row) => row.workspace === "RECRUITER"),
    [membersQuery.data],
  );

  const filteredStaff = useMemo(() => {
    const q = staffSearch.trim().toLowerCase();
    if (!q) return staff;
    return staff.filter((row) =>
      [row.fullName, row.email, row.role].some((val) => val?.toLowerCase().includes(q)),
    );
  }, [staff, staffSearch]);

  useEffect(() => {
    if (staff.length > 0 && (selectedStaffId == null || !staff.some((s) => s.id === selectedStaffId))) {
      setSelectedStaffId(staff[0].id);
    }
  }, [staff, selectedStaffId]);

  const selectedStaff = staff.find((s) => s.id === selectedStaffId) ?? null;

  const staffAssignmentsQuery = useQuery({
    queryKey: ["tenant-staff-assignments", selectedStaffId],
    queryFn: () => usersApi.assignments(selectedStaffId as number),
    enabled: viewMode === "by-staff" && selectedStaffId != null,
  });
  const staffJobs = staffAssignmentsQuery.data?.data ?? [];

  const rolesQuery = useQuery({
    queryKey: ["tenant-roles"],
    queryFn: tenantRolesApi.list,
  });
  const tenantRoles = rolesQuery.data?.data?.roles ?? [];

  const canStaffCreateJob = (roleCode: string) => {
    if (roleCode === "TENANT_ADMIN" || roleCode === "ADMIN" || roleCode === "SUPER_ADMIN") return true;
    const r = tenantRoles.find((role) => role.code === roleCode);
    if (!r) return false;
    return r.features.includes("JOBS_CREATE") || r.features.includes("JOBS");
  };

  const assignmentsQuery = useQuery({
    queryKey: queryKeys.jobs.assignments(selectedJobId ?? 0),
    queryFn: () => jobAssignmentsApi.list(selectedJobId as number),
    placeholderData: keepPreviousForScope(selectedJobId, 2),
    enabled: viewMode === "by-job" && selectedJobId != null,
  });
  const assigned = assignmentsQuery.data?.data ?? [];
  const assignedIds = new Set(assigned.map((row) => row.userId));
  const availableStaff = staff.filter((row) => !assignedIds.has(row.id));
  const currentOwner = assigned.find((row) => row.assignmentRole === "OWNER");
  const collaboratorCount = assigned.filter((row) => row.assignmentRole !== "OWNER").length;

  const invalidateJob = (targetJobId?: number) => {
    const idToInvalidate = targetJobId ?? selectedJobId;
    if (idToInvalidate != null) {
      void queryClient.invalidateQueries({ queryKey: queryKeys.jobs.assignments(idToInvalidate) });
    }
    if (selectedStaffId != null) {
      void queryClient.invalidateQueries({ queryKey: ["tenant-staff-assignments", selectedStaffId] });
    }
  };

  const removeMutation = useMutation({
    mutationFn: ({ targetJobId, userId }: { targetJobId: number; userId: number }) =>
      jobAssignmentsApi.remove(targetJobId, userId),
    onSuccess: (res, vars) => {
      if (!res.success) throw new Error(res.message);
      toast.success(t("tenantAdmin.assignments.removeSuccess"));
      invalidateJob(vars.targetJobId);
    },
    onError: (err) => toast.danger(getApiErrorMessage(err, t("tenantAdmin.assignments.removeError"))),
  });

  const askRemove = (row: JobAssignment) => {
    if (selectedJobId == null) return;
    askConfirm({
      title: t("tenantAdmin.assignments.removeConfirmTitle", { name: row.fullName }),
      description: t("tenantAdmin.assignments.removeConfirmDesc"),
      confirmLabel: t("tenantAdmin.assignments.removeConfirmLabel"),
      danger: true,
      onConfirm: () => removeMutation.mutate({ targetJobId: selectedJobId, userId: row.userId }),
    });
  };

  const statusFilterOptions: CustomSelectOption[] = useMemo(
    () => [
      { value: "", label: t("tenantAdmin.assignments.filterAllStatus") },
      { value: "PUBLISHED", label: t("tenantAdmin.assignments.filterPublished"), dotClassName: "bg-emerald-500" },
      { value: "DRAFT", label: t("tenantAdmin.assignments.filterDraft"), dotClassName: "bg-slate-400" },
      { value: "PAUSED", label: t("tenantAdmin.assignments.filterPaused"), dotClassName: "bg-amber-500" },
      { value: "CLOSED", label: t("tenantAdmin.assignments.filterClosed"), dotClassName: "bg-rose-500" },
    ],
    [t],
  );

  return (
    <section className="flex h-full min-h-0 flex-col gap-3.5">
      {showTransfer && selectedJobId != null && (
        <TransferOwnerModal
          jobId={selectedJobId}
          staff={staff}
          currentOwnerId={currentOwner?.userId}
          canStaffCreateJob={canStaffCreateJob}
          onClose={() => setShowTransfer(false)}
          onSuccess={() => invalidateJob()}
        />
      )}

      {showAddModal && selectedJobId != null && (
        <AddCollaboratorsModal
          jobId={selectedJobId}
          availableStaff={availableStaff}
          onClose={() => setShowAddModal(false)}
          onSuccess={() => invalidateJob()}
        />
      )}

      {/* Header + View Mode Switcher */}
      <div className="flex shrink-0 flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="font-display text-[22px] font-semibold tracking-tight text-[var(--color-text-primary)]">
            {t("tenantAdmin.assignments.title")}
          </h1>
        </div>

        <div
          role="tablist"
          aria-label={t("tenantAdmin.assignments.title")}
          className="inline-flex shrink-0 self-start !rounded-[10px] border border-[var(--color-border-default)] bg-[var(--color-surface-container-low)] p-1 sm:self-auto"
        >
          <button
            type="button"
            role="tab"
            aria-selected={viewMode === "by-job"}
            onClick={() => switchView("by-job")}
            className={cn(
              "inline-flex h-8 items-center gap-1.5 whitespace-nowrap !rounded-[7px] px-3 text-xs transition-colors",
              viewMode === "by-job"
                ? "bg-white font-semibold text-[var(--color-text-primary)] shadow-xs ring-1 ring-black/5"
                : "font-medium text-[var(--color-text-secondary)] hover:text-[var(--color-text-primary)]",
            )}
          >
            <BriefcaseBusiness
              className={cn("size-3.5", viewMode === "by-job" ? "text-brand-primary" : "text-[var(--color-text-secondary)]")}
              aria-hidden="true"
            />
            {t("tenantAdmin.assignments.viewByJob")}
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={viewMode === "by-staff"}
            onClick={() => switchView("by-staff")}
            className={cn(
              "inline-flex h-8 items-center gap-1.5 whitespace-nowrap !rounded-[7px] px-3 text-xs transition-colors",
              viewMode === "by-staff"
                ? "bg-white font-semibold text-[var(--color-text-primary)] shadow-xs ring-1 ring-black/5"
                : "font-medium text-[var(--color-text-secondary)] hover:text-[var(--color-text-primary)]",
            )}
          >
            <Users
              className={cn("size-3.5", viewMode === "by-staff" ? "text-brand-primary" : "text-[var(--color-text-secondary)]")}
              aria-hidden="true"
            />
            {t("tenantAdmin.assignments.viewByStaff")}
          </button>
        </div>
      </div>

      {viewMode === "by-job" ? (
        /* ── VIEW 1: BY JOB ── */
        <div className="grid flex-1 min-h-0 gap-4 lg:grid-cols-[20rem_1fr] xl:grid-cols-[21.5rem_1fr] overflow-hidden">
          {/* Left Column: Job Selector */}
          <Card className="relative flex flex-col h-full min-h-0 overflow-hidden p-3.5 gap-2.5">
            <TableRefreshBar active={isJobsRefreshing} />

            <div className="flex shrink-0 items-center justify-between">
              <h2 className="flex items-center gap-2 text-sm font-semibold text-[var(--color-text-primary)]">
                {t("tenantAdmin.assignments.jobsTitle")}
                <span className="rounded-full border border-[var(--color-border-default)] bg-[var(--color-surface-container-low)] px-2 py-0.5 text-[11px] font-medium tabular-nums text-[var(--color-text-secondary)]">
                  {totalJobs}
                </span>
              </h2>
            </div>

            <div className="shrink-0 space-y-2">
              <div className="relative">
                <Search className="pointer-events-none absolute left-2.5 top-1/2 size-3.5 -translate-y-1/2 text-[var(--color-text-secondary)]" />
                <input
                  className={cn(inputClass, "h-9 min-h-9 pl-8 pr-7 text-xs")}
                  value={query}
                  onChange={(event) => {
                    setQuery(event.target.value);
                    setPage(0);
                  }}
                  placeholder={t("tenantAdmin.assignments.searchPlaceholder")}
                />
                {query && (
                  <button
                    type="button"
                    onClick={() => {
                      setQuery("");
                      setPage(0);
                    }}
                    className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
                    aria-label={t("common.clear")}
                  >
                    <X className="size-3.5" />
                  </button>
                )}
              </div>

              <CustomSelect
                ariaLabel={t("tenantAdmin.assignments.filterAllStatus")}
                value={statusFilter}
                options={statusFilterOptions}
                onChange={(next) => {
                  setStatusFilter(next as JobStatus | "");
                  setPage(0);
                }}
                className="min-h-9 h-9 !rounded-[8px] border-[var(--color-border-default)] bg-surface-card text-xs font-medium text-[var(--color-text-primary)]"
                menuClassName="!rounded-[10px]"
              />
            </div>

            {isJobsLoading && (
              <div className="flex-1 space-y-2 py-1" role="status" aria-busy="true">
                {Array.from({ length: 6 }, (_, i) => (
                  <Skeleton key={i} className="h-14 w-full rounded-lg" />
                ))}
                <span className="sr-only">{t("tenantAdmin.assignments.loadingJobsSr")}</span>
              </div>
            )}

            {jobsQuery.isError && (
              <p className="text-xs text-status-danger py-2" role="alert">
                {getApiErrorMessage(jobsQuery.error, t("tenantAdmin.assignments.loadJobsError"))}
              </p>
            )}

            {jobs.length === 0 && !isJobsLoading && (
              <div className="flex flex-1 flex-col items-center justify-center py-6 text-center text-xs text-[var(--color-text-secondary)]">
                <p>{t("tenantAdmin.assignments.emptyJobs")}</p>
              </div>
            )}

            {jobs.length > 0 && !isJobsLoading && (
              <ul
                className={cn(
                  "flex-1 min-h-0 overflow-y-auto space-y-1 pr-1 transition-opacity duration-200",
                  isJobsRefreshing && "opacity-60",
                )}
              >
                {jobs.map((job) => {
                  const isSelected = selectedJobId === job.id;
                  return (
                    <li key={job.id}>
                      <button
                        type="button"
                        onClick={() => setSelectedJobId(job.id)}
                        className={cn(
                          "group flex w-full flex-col gap-1 rounded-lg p-2.5 text-left text-xs transition-colors",
                          isSelected
                            ? "bg-[var(--color-primary-soft)] ring-1 ring-brand-primary/20"
                            : "bg-white hover:bg-[var(--color-surface-alt)]/70",
                        )}
                      >
                        <div className="flex items-start justify-between gap-1.5">
                          <span
                            className={cn(
                              "font-semibold line-clamp-1 text-[var(--color-text-primary)]",
                              isSelected && "text-brand-primary",
                            )}
                          >
                            {job.title}
                          </span>
                          <StatusPill status={job.status} label={job.status} />
                        </div>
                        <div className="flex items-center gap-2 text-[11px] text-[var(--color-text-secondary)]">
                          {job.department && <span className="truncate max-w-[120px]">{job.department}</span>}
                          {job.department && job.location && <span>·</span>}
                          {job.location && <span className="truncate max-w-[100px]">{job.location}</span>}
                        </div>
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}

            <div className="flex shrink-0 items-center justify-between border-t border-[var(--color-border-default)] pt-2 text-xs text-[var(--color-text-secondary)]">
              <span className="font-medium tabular-nums">
                {totalJobs > 0
                  ? `${page * PAGE_SIZE + 1}–${Math.min((page + 1) * PAGE_SIZE, totalJobs)} / ${totalJobs}`
                  : "0"}
              </span>
              <div className="flex items-center gap-1">
                <Button
                  variant="ghost"
                  size="sm"
                  disabled={page === 0 || isJobsLoading}
                  onClick={() => setPage((p) => Math.max(0, p - 1))}
                  className="h-7 w-7 p-0"
                  aria-label={t("tenantAdmin.assignments.prevPage")}
                >
                  <ChevronLeft className="size-3.5" />
                </Button>
                <span className="px-1 text-xs font-semibold tabular-nums text-[var(--color-text-primary)]">
                  {totalPages > 0 ? `${page + 1} / ${totalPages}` : "1 / 1"}
                </span>
                <Button
                  variant="ghost"
                  size="sm"
                  disabled={page >= totalPages - 1 || isJobsLoading}
                  onClick={() => setPage((p) => p + 1)}
                  className="h-7 w-7 p-0"
                  aria-label={t("tenantAdmin.assignments.nextPage")}
                >
                  <ChevronRight className="size-3.5" />
                </Button>
              </div>
            </div>
          </Card>

          {/* Right Column: Team Management (Hero List) */}
          <Card className="flex flex-col h-full min-h-0 overflow-hidden p-5">
            {selectedJob == null && (
              <div className="flex flex-1 flex-col items-center justify-center py-12 text-center text-sm text-[var(--color-text-secondary)]">
                <div className="mb-3 grid size-14 place-items-center rounded-2xl bg-[var(--color-surface-alt)] text-slate-400">
                  <ShieldCheck className="size-7 stroke-1" />
                </div>
                <p className="font-medium text-[var(--color-text-primary)]">{t("tenantAdmin.assignments.emptySelection")}</p>
              </div>
            )}

            {selectedJob != null && (
              <>
                <div className="flex shrink-0 flex-wrap items-center justify-between gap-3 border-b border-[var(--color-border-default)] pb-3.5">
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2">
                      <h2 className="truncate text-base font-semibold text-[var(--color-text-primary)]">
                        {selectedJob.title}
                      </h2>
                      <StatusPill status={selectedJob.status} label={selectedJob.status} />
                    </div>
                    <p className="mt-0.5 text-xs text-[var(--color-text-secondary)]">
                      {assigned.length === 0
                        ? t("tenantAdmin.assignments.noAssignees")
                        : t("tenantAdmin.assignments.assigneesCount", { count: assigned.length })}
                      {selectedJob.department && ` · ${selectedJob.department}`}
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setShowTransfer(true)}
                      className="inline-flex h-8 shrink-0 items-center gap-1.5 whitespace-nowrap !rounded-[8px] border border-amber-200 bg-amber-50 px-3 text-xs font-medium text-amber-800 transition-colors hover:bg-amber-100"
                    >
                      <ArrowRightLeft className="size-3.5" aria-hidden="true" />
                      {t("tenantAdmin.assignments.transferOwnerButton")}
                    </button>
                    <Button
                      type="button"
                      size="sm"
                      onClick={() => setShowAddModal(true)}
                      className="h-8 whitespace-nowrap !rounded-[8px]"
                    >
                      <UserPlus className="mr-1.5 size-3.5" aria-hidden="true" />
                      {t("tenantAdmin.assignments.addCollaboratorsButton")}
                    </Button>
                  </div>
                </div>

                {/* Role Breakdown Strip */}
                {assigned.length > 0 && (
                  <div className="mt-3 flex shrink-0 flex-wrap items-center gap-2 text-xs text-[var(--color-text-secondary)]">
                    <span className="inline-flex items-center gap-1.5 rounded-md border border-[var(--color-border-default)] bg-[var(--color-surface-container-low)] px-2.5 py-1 font-medium tabular-nums">
                      <Crown className="size-3 text-amber-600" />
                      {t("tenantAdmin.assignments.ownerBadge")}: {currentOwner ? 1 : 0}
                    </span>
                    <span className="inline-flex items-center gap-1.5 rounded-md border border-[var(--color-border-default)] bg-[var(--color-surface-container-low)] px-2.5 py-1 font-medium tabular-nums">
                      <UserCheck className="size-3 text-sky-600" />
                      {t("tenantAdmin.assignments.collaboratorBadge")}: {collaboratorCount}
                    </span>
                  </div>
                )}

                <div className="flex-1 min-h-0 overflow-y-auto py-3 pr-1">
                  {assignmentsQuery.isLoading && (
                    <div className="space-y-2 py-2" role="status" aria-busy="true">
                      {Array.from({ length: 4 }, (_, i) => (
                        <Skeleton key={i} className="h-14 w-full rounded-xl" />
                      ))}
                      <span className="sr-only">{t("tenantAdmin.assignments.loadingAssignmentsSr")}</span>
                    </div>
                  )}
                  {assignmentsQuery.isError && (
                    <p className="text-xs text-status-danger" role="alert">
                      {getApiErrorMessage(assignmentsQuery.error, t("tenantAdmin.assignments.loadAssignmentsError"))}
                    </p>
                  )}

                  {!assignmentsQuery.isLoading && assigned.length > 0 && (
                    <ul className="divide-y divide-[var(--color-border-default)] overflow-hidden rounded-xl border border-[var(--color-border-default)] bg-white">
                      {assigned.map((row) => {
                        const isOwner = row.assignmentRole === "OWNER";
                        return (
                          <li
                            key={row.id}
                            className="flex flex-col justify-between gap-3 px-4 py-3 transition-colors hover:bg-[var(--color-surface-container-low)]/50 sm:flex-row sm:items-center"
                          >
                            <div className="flex min-w-0 flex-1 items-center gap-3">
                              <span className="grid size-8 shrink-0 place-items-center rounded-full bg-[var(--color-surface-container-low)] text-xs font-semibold text-[var(--color-text-primary)]">
                                {getInitials(row.fullName)}
                              </span>
                              <div className="min-w-0 flex-1">
                                <div className="flex items-center gap-2">
                                  <p className="truncate text-sm font-medium text-[var(--color-text-primary)]">
                                    {row.fullName}
                                  </p>
                                  {row.isCreator && (
                                    <span className="rounded border border-[var(--color-border-default)] bg-[var(--color-surface-container-low)] px-1.5 py-0.5 text-[10px] font-medium text-[var(--color-text-secondary)]">
                                      {t("tenantAdmin.assignments.jobCreatorBadge")}
                                    </span>
                                  )}
                                </div>
                                <p className="truncate text-xs text-[var(--color-text-secondary)]">
                                  {row.email} · {t("tenantAdmin.assignments.accountRoleLabel")}{" "}
                                  <span className="font-medium text-[var(--color-text-primary)]">{row.role}</span>
                                </p>
                              </div>
                            </div>

                            <div className="flex flex-wrap items-center gap-2 sm:self-center">
                              {isOwner ? (
                                <span className="inline-flex items-center gap-1.5 rounded-full border border-amber-200 bg-amber-50 px-2.5 py-0.5 text-xs font-medium text-amber-800">
                                  <Crown className="size-3 text-amber-600" />
                                  {t("tenantAdmin.assignments.ownerBadge")}
                                </span>
                              ) : (
                                <span className="inline-flex items-center gap-1.5 rounded-full border border-sky-200 bg-sky-50 px-2.5 py-0.5 text-xs font-medium text-sky-700">
                                  <UserCheck className="size-3 text-sky-600" />
                                  {t("tenantAdmin.assignments.collaboratorBadge")}
                                </span>
                              )}

                              {!isOwner && !row.isCreator && (
                                <button
                                  type="button"
                                  aria-label={t("tenantAdmin.assignments.removeAria", { name: row.fullName })}
                                  disabled={removeMutation.isPending}
                                  onClick={() => askRemove(row)}
                                  className="inline-flex size-7 shrink-0 items-center justify-center !rounded-[8px] text-[var(--color-status-danger)] transition-colors hover:bg-[var(--color-status-danger)]/10"
                                  title={t("tenantAdmin.assignments.removeTitle")}
                                >
                                  <Trash2 className="size-3.5" />
                                </button>
                              )}
                            </div>
                          </li>
                        );
                      })}
                    </ul>
                  )}
                </div>
              </>
            )}
          </Card>
        </div>
      ) : (
        /* ── VIEW 2: BY STAFF (Workload & assigned jobs per recruiter) ── */
        <div className="grid flex-1 min-h-0 gap-4 lg:grid-cols-[20rem_1fr] xl:grid-cols-[21.5rem_1fr] overflow-hidden">
          {/* Left Column: Recruiting Staff List */}
          <Card className="flex flex-col h-full min-h-0 overflow-hidden p-3.5 gap-2.5">
            <div className="flex shrink-0 items-center justify-between">
              <h2 className="flex items-center gap-2 text-sm font-semibold text-[var(--color-text-primary)]">
                {t("tenantAdmin.assignments.staffTitle")}
                <span className="rounded-full border border-[var(--color-border-default)] bg-[var(--color-surface-container-low)] px-2 py-0.5 text-[11px] font-medium tabular-nums text-[var(--color-text-secondary)]">
                  {staff.length}
                </span>
              </h2>
            </div>

            <div className="relative shrink-0">
              <Search className="pointer-events-none absolute left-2.5 top-1/2 size-3.5 -translate-y-1/2 text-[var(--color-text-secondary)]" />
              <input
                type="search"
                className={cn(inputClass, "h-9 min-h-9 pl-8 pr-3 text-xs")}
                value={staffSearch}
                onChange={(e) => setStaffSearch(e.target.value)}
                placeholder={t("tenantAdmin.assignments.staffSearchPlaceholder")}
                aria-label={t("tenantAdmin.assignments.staffSearchPlaceholder")}
              />
            </div>

            {membersQuery.isLoading && (
              <div className="flex-1 space-y-2 py-1">
                {Array.from({ length: 5 }, (_, i) => (
                  <Skeleton key={i} className="h-14 w-full rounded-lg" />
                ))}
              </div>
            )}

            {!membersQuery.isLoading && filteredStaff.length === 0 && (
              <div className="flex flex-1 items-center justify-center py-8 text-center text-xs text-[var(--color-text-secondary)]">
                {t("tenantAdmin.assignments.emptyStaff")}
              </div>
            )}

            {!membersQuery.isLoading && filteredStaff.length > 0 && (
              <ul className="flex-1 min-h-0 overflow-y-auto space-y-1 pr-1">
                {filteredStaff.map((member) => {
                  const isSelected = selectedStaffId === member.id;
                  return (
                    <li key={member.id}>
                      <button
                        type="button"
                        onClick={() => setSelectedStaffId(member.id)}
                        className={cn(
                          "flex w-full items-center gap-2.5 rounded-lg p-2.5 text-left transition-colors",
                          isSelected
                            ? "bg-[var(--color-primary-soft)] ring-1 ring-brand-primary/20"
                            : "bg-white hover:bg-[var(--color-surface-alt)]/70",
                        )}
                      >
                        <span className="grid size-8 shrink-0 place-items-center rounded-full bg-[var(--color-surface-container-low)] text-xs font-semibold text-[var(--color-text-primary)]">
                          {getInitials(member.fullName)}
                        </span>
                        <div className="min-w-0 flex-1">
                          <p
                            className={cn(
                              "truncate text-xs font-semibold",
                              isSelected ? "text-brand-primary" : "text-[var(--color-text-primary)]",
                            )}
                          >
                            {member.fullName}
                          </p>
                          <p className="truncate text-[11px] text-[var(--color-text-secondary)]">
                            {member.role} · {member.email}
                          </p>
                        </div>
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
          </Card>

          {/* Right Column: Assigned Jobs for Selected Staff */}
          <Card className="flex flex-col h-full min-h-0 overflow-hidden p-5">
            {selectedStaff == null ? (
              <div className="flex flex-1 flex-col items-center justify-center py-12 text-center text-sm text-[var(--color-text-secondary)]">
                <Users className="mb-2 size-9 stroke-1 text-slate-300" />
                <p>{t("tenantAdmin.assignments.emptyStaffSelection")}</p>
              </div>
            ) : (
              <>
                <div className="flex shrink-0 items-center justify-between gap-3 border-b border-[var(--color-border-default)] pb-3.5">
                  <div className="flex min-w-0 items-center gap-3">
                    <span className="grid size-10 shrink-0 place-items-center rounded-full bg-[var(--color-surface-container-low)] text-sm font-semibold text-[var(--color-text-primary)]">
                      {getInitials(selectedStaff.fullName)}
                    </span>
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <h2 className="truncate text-base font-semibold text-[var(--color-text-primary)]">
                          {selectedStaff.fullName}
                        </h2>
                        <span className="rounded border border-[var(--color-border-default)] bg-[var(--color-surface-container-low)] px-2 py-0.5 text-[11px] font-medium text-[var(--color-text-secondary)]">
                          {selectedStaff.role}
                        </span>
                      </div>
                      <p className="mt-0.5 text-xs text-[var(--color-text-secondary)]">
                        {t("tenantAdmin.assignments.staffJobsCount", { count: staffJobs.length })}
                      </p>
                    </div>
                  </div>
                </div>

                <div className="flex-1 min-h-0 overflow-y-auto py-3 pr-1">
                  {staffAssignmentsQuery.isLoading && (
                    <div className="space-y-2 py-2">
                      {Array.from({ length: 3 }, (_, i) => (
                        <Skeleton key={i} className="h-14 w-full rounded-xl" />
                      ))}
                    </div>
                  )}

                  {!staffAssignmentsQuery.isLoading && staffJobs.length === 0 && (
                    <div className="flex flex-col items-center justify-center py-12 text-center text-sm text-[var(--color-text-secondary)]">
                      <p>{t("tenantAdmin.assignments.noStaffJobs")}</p>
                    </div>
                  )}

                  {!staffAssignmentsQuery.isLoading && staffJobs.length > 0 && (
                    <ul className="divide-y divide-[var(--color-border-default)] overflow-hidden rounded-xl border border-[var(--color-border-default)] bg-white">
                      {staffJobs.map((job) => {
                        const isOwner = job.assignmentRole === "OWNER";
                        return (
                          <li
                            key={`${job.jobId}-${job.assignmentRole}`}
                            className="flex flex-col justify-between gap-3 px-4 py-3 transition-colors hover:bg-[var(--color-surface-container-low)]/50 sm:flex-row sm:items-center"
                          >
                            <div className="min-w-0 flex-1">
                              <div className="flex items-center gap-2">
                                <p className="truncate text-sm font-medium text-[var(--color-text-primary)]">
                                  {job.title}
                                </p>
                                <StatusPill status={job.status} label={job.status} />
                              </div>
                            </div>

                            <div className="flex flex-wrap items-center gap-2">
                              {isOwner ? (
                                <span className="inline-flex items-center gap-1.5 rounded-full border border-amber-200 bg-amber-50 px-2.5 py-0.5 text-xs font-medium text-amber-800">
                                  <Crown className="size-3 text-amber-600" />
                                  {t("tenantAdmin.assignments.ownerBadge")}
                                </span>
                              ) : (
                                <span className="inline-flex items-center gap-1.5 rounded-full border border-sky-200 bg-sky-50 px-2.5 py-0.5 text-xs font-medium text-sky-700">
                                  <UserCheck className="size-3 text-sky-600" />
                                  {t("tenantAdmin.assignments.collaboratorBadge")}
                                </span>
                              )}

                              <button
                                type="button"
                                onClick={() => switchView("by-job", job.jobId)}
                                className="inline-flex h-7 items-center gap-1 whitespace-nowrap !rounded-[8px] border border-[var(--color-border-default)] bg-white px-2.5 text-xs font-medium text-brand-primary transition-colors hover:bg-[var(--color-primary-soft)]"
                              >
                                {t("tenantAdmin.assignments.openJobAction")}
                                <ArrowRight className="size-3" aria-hidden="true" />
                              </button>
                            </div>
                          </li>
                        );
                      })}
                    </ul>
                  )}
                </div>
              </>
            )}
          </Card>
        </div>
      )}
    </section>
  );
}
