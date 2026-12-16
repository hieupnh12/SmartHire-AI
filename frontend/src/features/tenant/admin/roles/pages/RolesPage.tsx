import { useEffect, useMemo, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { tenantRolesApi, type TenantRole } from "@/api/tenant/tenantRolesApi";
import {
  Bell,
  Bot,
  BriefcaseBusiness,
  CalendarClock,
  CalendarDays,
  ChartNoAxesCombined,
  Check,
  CheckCheck,
  ChevronDown,
  FileSearch,
  GraduationCap,
  House,
  Plus,
  Shield,
  ShieldCheck,
  Sparkles,
  Trash2,
  Users,
  type LucideIcon,
} from "lucide-react";
import { Button } from "@/components/ux/Button";
import { Card } from "@/components/ux/Card";
import { Skeleton } from "@/components/ux/Skeleton";
import { useT } from "@/i18n";
import { getApiErrorMessage } from "@/lib/axios";
import { useUiStore } from "@/stores/uiStore";
import { toast } from "@/stores/toastStore";

const PROTECTED_ROLE_CODES = new Set(["TENANT_ADMIN", "ADMIN", "HR", "RECRUITER", "CANDIDATE"]);

type FeatureAction = "VIEW" | "CREATE" | "EDIT" | "DELETE";

const ACTION_CHIP_STYLES: Record<FeatureAction, { activeChip: string; activeBox: string }> = {
  VIEW: {
    activeChip: "border-sky-200 bg-sky-50 text-sky-700",
    activeBox: "bg-sky-600 text-white",
  },
  CREATE: {
    activeChip: "border-emerald-200 bg-emerald-50 text-emerald-700",
    activeBox: "bg-emerald-600 text-white",
  },
  EDIT: {
    activeChip: "border-amber-200 bg-amber-50 text-amber-800",
    activeBox: "bg-amber-500 text-white",
  },
  DELETE: {
    activeChip: "border-rose-200 bg-rose-50 text-rose-700",
    activeBox: "bg-rose-600 text-white",
  },
};

interface FeatureMatrixItem {
  code: string;
  labelKey: string;
  customLabelKey?: string;
  descriptionKey: string;
  icon: LucideIcon;
  actions: FeatureAction[];
}

interface FeatureGroup {
  id: "overview" | "recruitment" | "assessment";
  titleKey: string;
  defaultTitle: string;
  items: FeatureMatrixItem[];
}

const FEATURE_GROUPS: FeatureGroup[] = [
  {
    id: "overview",
    titleKey: "tenantAdmin.roles.groups.overview",
    defaultTitle: "Tổng quan & Báo cáo",
    items: [
      {
        code: "DASHBOARD",
        labelKey: "nav.dashboard",
        descriptionKey: "tenantAdmin.roles.matrix.descriptions.DASHBOARD",
        icon: House,
        actions: ["VIEW"],
      },
      {
        code: "ANALYTICS",
        labelKey: "nav.recruitmentAnalytics",
        descriptionKey: "tenantAdmin.roles.matrix.descriptions.ANALYTICS",
        icon: ChartNoAxesCombined,
        actions: ["VIEW"],
      },
    ],
  },
  {
    id: "recruitment",
    titleKey: "tenantAdmin.roles.groups.recruitment",
    defaultTitle: "Tuyển dụng & Hồ sơ",
    items: [
      {
        code: "JOBS",
        labelKey: "nav.publishedJobs",
        customLabelKey: "tenantAdmin.roles.matrix.jobsLabel",
        descriptionKey: "tenantAdmin.roles.matrix.descriptions.JOBS",
        icon: BriefcaseBusiness,
        actions: ["VIEW", "CREATE", "EDIT", "DELETE"],
      },
      {
        code: "APPLICANTS",
        labelKey: "nav.applicants",
        descriptionKey: "tenantAdmin.roles.matrix.descriptions.APPLICANTS",
        icon: Users,
        actions: ["VIEW", "EDIT", "DELETE"],
      },
      {
        code: "CV_SCREENING",
        labelKey: "nav.cvScreening",
        descriptionKey: "tenantAdmin.roles.matrix.descriptions.CV_SCREENING",
        icon: FileSearch,
        actions: ["VIEW", "EDIT", "DELETE"],
      },
      {
        code: "RANKING",
        labelKey: "nav.ranking",
        descriptionKey: "tenantAdmin.roles.matrix.descriptions.RANKING",
        icon: Sparkles,
        actions: ["VIEW", "EDIT"],
      },
    ],
  },
  {
    id: "assessment",
    titleKey: "tenantAdmin.roles.groups.assessment",
    defaultTitle: "Đánh giá & Giao tiếp",
    items: [
      {
        code: "ASSESSMENTS",
        labelKey: "nav.assessments",
        descriptionKey: "tenantAdmin.roles.matrix.descriptions.ASSESSMENTS",
        icon: GraduationCap,
        actions: ["VIEW", "EDIT", "DELETE"],
      },
      {
        code: "AI_INTERVIEWS",
        labelKey: "nav.aiInterview",
        descriptionKey: "tenantAdmin.roles.matrix.descriptions.AI_INTERVIEWS",
        icon: Bot,
        actions: ["VIEW", "EDIT", "DELETE"],
      },
      {
        code: "INTERVIEWS",
        labelKey: "nav.interviews",
        descriptionKey: "tenantAdmin.roles.matrix.descriptions.INTERVIEWS",
        icon: CalendarClock,
        actions: ["VIEW", "EDIT", "DELETE"],
      },
      {
        code: "SCHEDULES",
        labelKey: "nav.schedules",
        descriptionKey: "tenantAdmin.roles.matrix.descriptions.SCHEDULES",
        icon: CalendarDays,
        actions: ["VIEW", "EDIT", "DELETE"],
      },
      {
        code: "NOTIFICATIONS",
        labelKey: "nav.notifications",
        descriptionKey: "tenantAdmin.roles.matrix.descriptions.NOTIFICATIONS",
        icon: Bell,
        actions: ["VIEW", "EDIT", "DELETE"],
      },
    ],
  },
];

const FEATURE_MATRIX: FeatureMatrixItem[] = FEATURE_GROUPS.flatMap((group) => group.items);

function countRolePermissions(roleFeatures: string[]) {
  let count = 0;
  for (const item of FEATURE_MATRIX) {
    for (const act of item.actions) {
      if (roleFeatures.includes(item.code) || roleFeatures.includes(`${item.code}_${act}`)) {
        count++;
      }
    }
  }
  return count;
}

function canDeleteRole(role: TenantRole) {
  return !role.system && role.workspace === "RECRUITER" && !PROTECTED_ROLE_CODES.has(role.code);
}

function DeleteIconButton({
  label,
  disabled,
  onClick,
}: {
  label: string;
  disabled?: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      aria-label={label}
      disabled={disabled}
      onClick={onClick}
      className="inline-flex size-8 shrink-0 items-center justify-center rounded-lg text-[var(--color-status-danger)] hover:bg-[var(--color-status-danger)]/10 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--color-border-focus)] disabled:cursor-not-allowed disabled:opacity-50"
    >
      <Trash2 className="size-3.5" aria-hidden />
    </button>
  );
}

export function RolesPage() {
  const t = useT();
  const queryClient = useQueryClient();
  const askConfirm = useUiStore((s) => s.askConfirm);
  const [searchParams] = useSearchParams();
  const urlRoleCode = searchParams.get("role");
  const [selectedId, setSelectedId] = useState<number | "new" | null>(null);
  const [name, setName] = useState("");
  const [features, setFeatures] = useState<string[]>([]);
  const [collapsedGroups, setCollapsedGroups] = useState<Record<string, boolean>>({});

  const query = useQuery({
    queryKey: ["tenant-roles"],
    queryFn: tenantRolesApi.list,
  });

  const roles = query.data?.data?.roles ?? [];
  const recruiterRoles = useMemo(
    () => roles.filter((role) => role.workspace === "RECRUITER"),
    [roles],
  );
  const selected =
    selectedId === "new"
      ? null
      : recruiterRoles.find((role) => role.id === selectedId) ?? null;

  // Apply explicit deep-link ?role=... when present
  useEffect(() => {
    if (!urlRoleCode || recruiterRoles.length === 0) return;
    const matched = recruiterRoles.find(
      (role) => role.code.toLowerCase() === urlRoleCode.trim().toLowerCase(),
    );
    if (matched) {
      setSelectedId(matched.id);
    }
  }, [urlRoleCode, recruiterRoles]);

  // Auto-select first role immediately on page load (or after deletion) so panel is never empty
  useEffect(() => {
    if (recruiterRoles.length === 0) return;
    setSelectedId((current) => {
      if (current === "new") return current;
      if (current != null && recruiterRoles.some((role) => role.id === current)) {
        return current;
      }
      if (urlRoleCode) {
        const matched = recruiterRoles.find(
          (role) => role.code.toLowerCase() === urlRoleCode.trim().toLowerCase(),
        );
        if (matched) return matched.id;
      }
      return recruiterRoles[0].id;
    });
  }, [recruiterRoles, urlRoleCode]);

  useEffect(() => {
    if (selectedId === "new") {
      setName("");
      setFeatures([]);
      return;
    }
    if (selected) {
      setName(selected.name);
      setFeatures(selected.features);
    }
  }, [selected, selectedId]);

  const invalidate = () => {
    void queryClient.invalidateQueries({ queryKey: ["tenant-roles"] });
    void queryClient.invalidateQueries({ queryKey: ["tenant-auth-profile"] });
  };

  const createMutation = useMutation({
    mutationFn: () => tenantRolesApi.create({ name, features }),
    onSuccess: (res) => {
      if (!res.success || !res.data) throw new Error(res.message);
      toast.success(t("tenantAdmin.roles.toasts.createSuccess"));
      invalidate();
      setSelectedId(res.data.id);
    },
    onError: (err) => toast.danger(getApiErrorMessage(err, t("tenantAdmin.roles.toasts.createError"))),
  });

  const updateMutation = useMutation({
    mutationFn: (role: TenantRole) =>
      tenantRolesApi.update(role.id, role.system ? { features } : { name, features }),
    onSuccess: (res) => {
      if (!res.success || !res.data) throw new Error(res.message);
      toast.success(t("tenantAdmin.roles.toasts.updateSuccess"));
      invalidate();
    },
    onError: (err) => toast.danger(getApiErrorMessage(err, t("tenantAdmin.roles.toasts.updateError"))),
  });

  const deleteMutation = useMutation({
    mutationFn: (id: number) => tenantRolesApi.remove(id),
    onSuccess: (res) => {
      if (!res.success) throw new Error(res.message);
      toast.success(t("tenantAdmin.roles.toasts.deleteSuccess"));
      setSelectedId(null);
      invalidate();
    },
    onError: (err) => toast.danger(getApiErrorMessage(err, t("tenantAdmin.roles.toasts.deleteError"))),
  });

  const isActionChecked = (moduleCode: string, action: FeatureAction) => {
    return features.includes(moduleCode) || features.includes(`${moduleCode}_${action}`);
  };

  const isModuleAllChecked = (item: FeatureMatrixItem) => {
    return item.actions.every((act) => isActionChecked(item.code, act));
  };

  const toggleAction = (item: FeatureMatrixItem, action: FeatureAction) => {
    setFeatures((current) => {
      const checked = isActionChecked(item.code, action);
      let updated = [...current];

      if (checked) {
        if (updated.includes(item.code)) {
          updated = updated.filter((f) => f !== item.code);
          for (const act of item.actions) {
            if (act !== action && !updated.includes(`${item.code}_${act}`)) {
              updated.push(`${item.code}_${act}`);
            }
          }
        }
        updated = updated.filter((f) => f !== `${item.code}_${action}`);

        if (action === "VIEW") {
          updated = updated.filter(
            (f) => f !== item.code && !f.startsWith(`${item.code}_`),
          );
        }
      } else {
        if (!updated.includes(`${item.code}_${action}`)) {
          updated.push(`${item.code}_${action}`);
        }
        if (action === "CREATE" || action === "EDIT" || action === "DELETE") {
          if (!updated.includes(`${item.code}_VIEW`) && !updated.includes(item.code)) {
            updated.push(`${item.code}_VIEW`);
          }
        }
      }
      return updated;
    });
  };

  const toggleAllModule = (item: FeatureMatrixItem) => {
    setFeatures((current) => {
      const allChecked = isModuleAllChecked(item);
      const updated = current.filter(
        (f) => f !== item.code && !f.startsWith(`${item.code}_`),
      );
      if (!allChecked) {
        for (const act of item.actions) {
          updated.push(`${item.code}_${act}`);
        }
      }
      return updated;
    });
  };

  const toggleScope = (scopeCode: string) => {
    setFeatures((current) =>
      current.includes(scopeCode)
        ? current.filter((f) => f !== scopeCode)
        : [...current, scopeCode],
    );
  };

  const selectAllFeatures = () => {
    const all: string[] = [];
    for (const item of FEATURE_MATRIX) {
      for (const act of item.actions) {
        all.push(`${item.code}_${act}`);
      }
    }
    setFeatures(all);
  };

  const clearAllFeatures = () => {
    setFeatures([]);
  };

  const saving = createMutation.isPending || updateMutation.isPending;

  const askDelete = (role: TenantRole) => {
    if (!canDeleteRole(role)) {
      toast.danger(t("tenantAdmin.roles.toasts.cannotDeleteProtected"));
      return;
    }
    askConfirm({
      title: t("tenantAdmin.roles.deleteConfirm.title", { name: role.name }),
      description: t("tenantAdmin.roles.deleteConfirm.description"),
      confirmLabel: t("tenantAdmin.roles.deleteConfirm.confirmLabel"),
      danger: true,
      onConfirm: () => deleteMutation.mutate(role.id),
    });
  };

  const totalAssignedCount = useMemo(() => {
    let count = countRolePermissions(features);
    if (features.includes("JOBS_ALL")) count++;
    return count;
  }, [features]);

  const isDirty = useMemo(() => {
    if (selectedId === "new") return Boolean(name.trim() || features.length > 0);
    if (!selected) return false;
    const nameChanged = !selected.system && name.trim() !== selected.name.trim();
    const currentSet = [...new Set(features)].sort().join(",");
    const savedSet = [...new Set(selected.features)].sort().join(",");
    return nameChanged || currentSet !== savedSet;
  }, [selectedId, selected, name, features]);

  const toggleGroupCollapse = (groupId: string) => {
    setCollapsedGroups((prev) => ({ ...prev, [groupId]: !prev[groupId] }));
  };

  const getGroupCounts = (group: FeatureGroup) => {
    let active = 0;
    let total = 0;
    for (const item of group.items) {
      for (const act of item.actions) {
        total++;
        if (isActionChecked(item.code, act)) active++;
      }
    }
    return { active, total };
  };

  const toggleGroupAll = (group: FeatureGroup) => {
    const { active, total } = getGroupCounts(group);
    const allChecked = active === total;
    const groupCodes = new Set(group.items.map((item) => item.code));
    setFeatures((current) => {
      const updated = current.filter((f) => {
        for (const code of groupCodes) {
          if (f === code || f.startsWith(`${code}_`)) return false;
        }
        return true;
      });
      if (!allChecked) {
        for (const item of group.items) {
          for (const act of item.actions) {
            updated.push(`${item.code}_${act}`);
          }
        }
      }
      return updated;
    });
  };

  const actionLabels: Record<FeatureAction, string> = {
    VIEW: t("tenantAdmin.roles.columns.view"),
    CREATE: t("tenantAdmin.roles.columns.create"),
    EDIT: t("tenantAdmin.roles.columns.edit"),
    DELETE: t("tenantAdmin.roles.columns.delete"),
  };

  return (
    <section className="flex flex-col gap-5">
      <div className="flex shrink-0 items-center justify-between gap-3">
        <div>
          <h1 className="font-display text-[22px] font-semibold tracking-tight text-[var(--color-text-primary)]">
            {t("tenantAdmin.roles.title")}
          </h1>
          <p className="mt-0.5 text-xs text-[var(--color-text-secondary)]">
            {t("tenantAdmin.roles.subtitle")}
          </p>
        </div>
      </div>

      <div className="grid items-start gap-5 lg:grid-cols-[18rem_minmax(0,1fr)]">
        {/* Left Column: Role Directory */}
        <Card className="flex flex-col gap-3 p-4 lg:sticky lg:top-20">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-sm font-semibold text-[var(--color-text-primary)]">
              {t("tenantAdmin.roles.rolesCardTitle")}
            </h2>
            <Button type="button" size="sm" onClick={() => setSelectedId("new")} className="whitespace-nowrap">
              <Plus className="mr-1 size-3.5" />
              {t("tenantAdmin.roles.createShort")}
            </Button>
          </div>

          {query.isLoading && (
            <div className="space-y-2 py-1" role="status" aria-busy="true">
              {Array.from({ length: 4 }, (_, i) => (
                <Skeleton key={i} className="h-11 w-full rounded-lg" />
              ))}
              <span className="sr-only">{t("tenantAdmin.roles.loadingRolesSr")}</span>
            </div>
          )}

          {query.isError && (
            <p className="text-xs text-status-danger" role="alert">
              {getApiErrorMessage(query.error, t("tenantAdmin.roles.loadRolesError"))}
            </p>
          )}

          <ul className="space-y-1.5">
            {recruiterRoles.map((role) => {
              const isActive = selectedId === role.id;
              const permCount = countRolePermissions(role.features);
              const hasAllJobs = role.features.includes("JOBS_ALL");
              return (
                <li key={role.id} className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => setSelectedId(role.id)}
                    className={`flex min-w-0 flex-1 items-center justify-between gap-2 rounded-lg px-3 py-2 text-left transition-colors ${
                      isActive
                        ? "bg-[var(--color-primary-soft)] text-brand-primary ring-1 ring-brand-primary/20"
                        : "hover:bg-[var(--color-surface-alt)]"
                    }`}
                  >
                    <span className="min-w-0">
                      <span
                        className={`block truncate text-sm ${
                          isActive ? "font-semibold text-brand-primary" : "font-medium text-[var(--color-text-primary)]"
                        }`}
                      >
                        {role.name}
                      </span>
                      <span className="mt-0.5 block text-[11px] tabular-nums text-[var(--color-text-secondary)]">
                        {t("tenantAdmin.roles.assignedCountShort", { count: permCount })}
                        {hasAllJobs ? ` · ${t("tenantAdmin.roles.allJobsShortTag")}` : ""}
                      </span>
                    </span>
                    <span
                      className={`shrink-0 rounded px-1.5 py-0.5 text-[10px] font-medium ${
                        isActive
                          ? "bg-white/80 text-brand-primary"
                          : "bg-[var(--color-surface-container-low)] text-[var(--color-text-secondary)]"
                      }`}
                    >
                      {role.system ? t("tenantAdmin.roles.defaultRoleBadge") : role.code}
                    </span>
                  </button>
                  {canDeleteRole(role) && (
                    <DeleteIconButton
                      label={t("tenantAdmin.roles.deleteRoleAria", { name: role.name })}
                      disabled={deleteMutation.isPending}
                      onClick={() => askDelete(role)}
                    />
                  )}
                </li>
              );
            })}
          </ul>
        </Card>

        {/* Right Column: Hierarchical Role Editor */}
        <Card className="flex flex-col gap-4 p-5">
          {selectedId == null && !query.isLoading && (
            <div className="flex flex-col items-center justify-center py-14 text-center text-sm text-[var(--color-text-secondary)]">
              <Shield className="mb-2 size-9 stroke-1 text-slate-300" />
              {t("tenantAdmin.roles.emptySelectionShort")}
            </div>
          )}

          {selectedId != null && (
            <>
              {/* Sticky Top Role Header & Actions */}
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--color-border-default)] pb-3.5">
                <div className="flex min-w-0 flex-1 items-center gap-2.5">
                  {selected?.system ? (
                    <div className="flex flex-wrap items-center gap-2">
                      <h2 className="text-base font-semibold text-[var(--color-text-primary)]">{selected.name}</h2>
                      <span className="rounded-md bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-600">
                        {t("tenantAdmin.roles.defaultRoleBadge")}
                      </span>
                    </div>
                  ) : (
                    <>
                      <label className="sr-only" htmlFor="role-name">
                        {t("tenantAdmin.roles.roleNameLabel")}
                      </label>
                      <input
                        id="role-name"
                        value={name}
                        onChange={(event) => setName(event.target.value)}
                        placeholder={t("tenantAdmin.roles.roleNamePlaceholder")}
                        className="min-h-9 w-full max-w-xs !rounded-[8px] border border-[var(--color-border-default)] bg-white px-3 text-sm font-semibold outline-none focus:border-brand-primary focus:ring-2 focus:ring-brand-primary/15"
                      />
                    </>
                  )}

                  <span className="inline-flex items-center gap-1 rounded-full bg-[var(--color-primary-soft)] px-2.5 py-0.5 text-xs font-medium tabular-nums text-brand-primary">
                    <Check className="size-3.5" />
                    {t("tenantAdmin.roles.assignedCountShort", { count: totalAssignedCount })}
                  </span>

                  {isDirty && (
                    <span className="inline-flex items-center gap-1.5 rounded-full border border-amber-200 bg-amber-50 px-2.5 py-0.5 text-[11px] font-medium text-amber-800">
                      <span className="size-1.5 rounded-full bg-amber-500" />
                      {t("tenantAdmin.roles.unsavedChanges")}
                    </span>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={selectAllFeatures}
                    className="inline-flex h-8 items-center gap-1 rounded-lg border border-[var(--color-border-default)] bg-white px-2.5 text-xs font-medium transition-colors hover:bg-[var(--color-surface-alt)] hover:text-brand-primary"
                  >
                    <CheckCheck className="size-3.5" />
                    {t("tenantAdmin.roles.selectAllShort")}
                  </button>
                  <button
                    type="button"
                    onClick={clearAllFeatures}
                    className="inline-flex h-8 items-center gap-1 rounded-lg border border-[var(--color-border-default)] bg-white px-2.5 text-xs font-medium transition-colors hover:bg-[var(--color-surface-alt)] hover:text-status-danger"
                  >
                    {t("tenantAdmin.roles.clearAllShort")}
                  </button>
                  <span className="mx-0.5 hidden h-4 w-px bg-[var(--color-border-default)] sm:inline-block" />
                  <Button
                    type="button"
                    variant="secondary"
                    size="sm"
                    disabled={!isDirty && selectedId !== "new"}
                    onClick={() => {
                      if (selected) {
                        setName(selected.name);
                        setFeatures(selected.features);
                      } else {
                        setSelectedId(recruiterRoles[0]?.id ?? null);
                      }
                    }}
                  >
                    {t("tenantAdmin.roles.revert")}
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    disabled={saving || !name.trim() || (!isDirty && selectedId !== "new")}
                    onClick={() => {
                      if (selectedId === "new") createMutation.mutate();
                      else if (selected) updateMutation.mutate(selected);
                    }}
                  >
                    {saving
                      ? t("tenantAdmin.roles.saving")
                      : selectedId === "new"
                        ? t("tenantAdmin.roles.createRoleButton")
                        : t("tenantAdmin.roles.saveChanges")}
                  </Button>
                </div>
              </div>

              {/* Relocated Data Scope Switch Row */}
              <div className="flex items-center justify-between gap-4 rounded-xl border border-[var(--color-border-default)] bg-[var(--color-surface-container-low)]/60 px-4 py-3">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <ShieldCheck className="size-4 shrink-0 text-brand-primary" />
                    <span className="text-sm font-medium text-[var(--color-text-primary)]">
                      {t("tenantAdmin.roles.jobsAllShortTitle")}
                    </span>
                    <span className="rounded bg-[var(--color-primary-soft)] px-1.5 py-0.5 text-[10px] font-semibold text-brand-primary">
                      {t("tenantAdmin.roles.scopeBadge")}
                    </span>
                  </div>
                  <p className="mt-0.5 pl-6 text-xs text-[var(--color-text-secondary)]">
                    {t("tenantAdmin.roles.jobsAllShortDesc")}
                  </p>
                </div>

                <button
                  type="button"
                  role="switch"
                  aria-checked={features.includes("JOBS_ALL")}
                  aria-label={t("tenantAdmin.roles.jobsAllShortTitle")}
                  onClick={() => toggleScope("JOBS_ALL")}
                  className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer items-center rounded-full p-0.5 transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--color-border-focus)] ${
                    features.includes("JOBS_ALL") ? "bg-[var(--color-primary)]" : "bg-slate-300"
                  }`}
                >
                  <span
                    className={`size-5 rounded-full bg-white shadow-xs transition-transform ${
                      features.includes("JOBS_ALL") ? "translate-x-5" : "translate-x-0"
                    }`}
                  />
                </button>
              </div>

              {/* 3-Level Hierarchical Permission Groups */}
              <div className="space-y-3">
                {FEATURE_GROUPS.map((group) => {
                  const isCollapsed = Boolean(collapsedGroups[group.id]);
                  const { active, total } = getGroupCounts(group);
                  const allGroupChecked = active === total;

                  return (
                    <div
                      key={group.id}
                      className="overflow-hidden rounded-xl border border-[var(--color-border-default)] bg-white"
                    >
                      {/* Level 1: Group Header */}
                      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--color-border-default)] bg-[var(--color-surface-container-low)] px-4 py-2.5">
                        <button
                          type="button"
                          onClick={() => toggleGroupCollapse(group.id)}
                          aria-expanded={!isCollapsed}
                          className="flex min-w-0 items-center gap-2 text-left"
                        >
                          <ChevronDown
                            className={`size-4 shrink-0 text-[var(--color-text-secondary)] transition-transform ${
                              isCollapsed ? "-rotate-90" : ""
                            }`}
                          />
                          <span className="text-sm font-semibold text-[var(--color-text-primary)]">
                            {t(group.titleKey)}
                          </span>
                          <span className="rounded-full border border-[var(--color-border-default)] bg-white px-2 py-0.5 text-[11px] font-medium tabular-nums text-[var(--color-text-secondary)]">
                            {active} / {total}
                          </span>
                        </button>

                        <button
                          type="button"
                          onClick={() => toggleGroupAll(group)}
                          className="text-xs font-medium text-brand-primary hover:underline"
                        >
                          {allGroupChecked
                            ? t("tenantAdmin.roles.unselectGroup")
                            : t("tenantAdmin.roles.selectGroup")}
                        </button>
                      </div>

                      {/* Level 2 & 3: Modules + Action Chips */}
                      {!isCollapsed && (
                        <div className="divide-y divide-[var(--color-border-default)]/70">
                          {group.items.map((item) => {
                            const Icon = item.icon;
                            const featureLabel = item.customLabelKey ? t(item.customLabelKey) : t(item.labelKey);
                            const activeActions = item.actions.filter((act) => isActionChecked(item.code, act)).length;
                            const allModuleChecked = isModuleAllChecked(item);

                            return (
                              <div
                                key={item.code}
                                className="flex flex-col gap-3 px-4 py-3 transition-colors hover:bg-[var(--color-surface-alt)]/40 sm:flex-row sm:items-center sm:justify-between"
                              >
                                <div className="flex min-w-0 items-start gap-2.5 border-l-2 border-[var(--color-border-default)] pl-3">
                                  <span className="mt-0.5 flex size-7 shrink-0 items-center justify-center rounded-[7px] bg-[var(--color-primary-soft)] text-brand-primary">
                                    <Icon className="size-3.5" />
                                  </span>
                                  <div className="min-w-0">
                                    <div className="flex items-center gap-2">
                                      <button
                                        type="button"
                                        onClick={() => toggleAllModule(item)}
                                        title={t("tenantAdmin.roles.ariaAll", { name: featureLabel })}
                                        className="truncate text-left text-sm font-medium text-[var(--color-text-primary)] hover:text-brand-primary"
                                      >
                                        {featureLabel}
                                      </button>
                                      <span
                                        className={`text-[11px] tabular-nums ${
                                          allModuleChecked
                                            ? "font-semibold text-brand-primary"
                                            : "text-[var(--color-text-secondary)]"
                                        }`}
                                      >
                                        {activeActions}/{item.actions.length}
                                      </span>
                                    </div>
                                    <p className="mt-0.5 text-xs text-[var(--color-text-secondary)]">
                                      {t(item.descriptionKey)}
                                    </p>
                                  </div>
                                </div>

                                {/* Level 3: Action Chips */}
                                <div className="flex flex-wrap items-center gap-1.5 pl-5 sm:shrink-0 sm:pl-0">
                                  {item.actions.map((act) => {
                                    const checked = isActionChecked(item.code, act);
                                    const chipStyle = ACTION_CHIP_STYLES[act];
                                    return (
                                      <button
                                        key={act}
                                        type="button"
                                        role="checkbox"
                                        aria-checked={checked}
                                        aria-label={`${featureLabel} — ${actionLabels[act]}`}
                                        onClick={() => toggleAction(item, act)}
                                        className={`inline-flex items-center gap-1.5 rounded-[8px] border px-2.5 py-1 text-xs font-medium transition-colors ${
                                          checked
                                            ? chipStyle.activeChip
                                            : "border-[var(--color-border-default)] bg-white text-[var(--color-text-secondary)] hover:border-slate-300 hover:text-[var(--color-text-primary)]"
                                        }`}
                                      >
                                        <span
                                          className={`inline-flex size-3.5 items-center justify-center rounded-[4px] transition-colors ${
                                            checked ? chipStyle.activeBox : "border border-slate-300 bg-white"
                                          }`}
                                          aria-hidden="true"
                                        >
                                          {checked && <Check className="size-2.5 stroke-[3]" />}
                                        </span>
                                        <span>{actionLabels[act]}</span>
                                      </button>
                                    );
                                  })}
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>

              {/* Footer Delete Zone for custom roles */}
              {selected && canDeleteRole(selected) && (
                <div className="flex items-center justify-between border-t border-[var(--color-border-default)] pt-3">
                  <span className="text-xs text-[var(--color-text-secondary)]">
                    {t("tenantAdmin.roles.customRoleCodeLabel", { code: selected.code })}
                  </span>
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    className="text-status-danger hover:bg-status-danger/10"
                    disabled={deleteMutation.isPending}
                    onClick={() => askDelete(selected)}
                  >
                    <Trash2 className="mr-1.5 size-3.5" />
                    {t("tenantAdmin.roles.deleteRoleButton")}
                  </Button>
                </div>
              )}
            </>
          )}
        </Card>
      </div>
    </section>
  );
}
