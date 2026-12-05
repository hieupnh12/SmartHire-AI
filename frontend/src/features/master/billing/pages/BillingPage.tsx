import { useMemo, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { masterAdminApi, type SubscriptionPlan } from "@/api/master/masterAdminApi";
import { BillingWorkspace, type BillingView } from "../components/BillingWorkspace";
import {
  useTenants,
  useSubscriptions,
  useTenantSubscriptionInstances,
  masterQueryKeys,
} from "@/api/master/queries";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "@/stores/toastStore";
import { useUiStore } from "@/stores/uiStore";
import { formatNumber, useLocale, useT } from "@/i18n";
import { X, Copy, GitBranch, AlertTriangle } from "lucide-react";

function sanitizeMoneyInput(raw: string): string {
  const digits = raw.replace(/\D/g, "");
  if (!digits) return "";
  return digits.replace(/^0+(?=\d)/, "");
}

function sanitizeQuotaInput(raw: string): string {
  const trimmed = raw.trim();
  if (trimmed === "" || trimmed === "-") return trimmed;
  const isNeg = trimmed.startsWith("-");
  const digits = trimmed.replace(/\D/g, "");
  if (!digits) return isNeg ? "-" : "";
  const normalized = digits.replace(/^0+(?=\d)/, "");
  if (isNeg) {
    return normalized === "1" ? "-1" : `-${normalized}`;
  }
  return normalized;
}

function currentView(pathname: string): BillingView {
  const value = pathname.split("/")[3];
  return value === "allocations" ? "allocations" : "plans";
}

export function BillingPage() {
  const t = useT();
  const locale = useLocale();
  const location = useLocation();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { data: tenants = [] } = useTenants();
  const { data: plans = [] } = useSubscriptions();
  const { data: tenantSubscriptions = [] } = useTenantSubscriptionInstances();
  const setPlans = (updater: any) => queryClient.setQueryData(masterQueryKeys.subscriptions(), updater);

  const [editingPlan, setEditingPlan] = useState<SubscriptionPlan | null>(null);
  const [mode, setMode] = useState<"VERSION_UPDATE" | "CLONE_CUSTOM">("VERSION_UPDATE");
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [priceYearlyInput, setPriceYearlyInput] = useState("0");
  const [maxJobsInput, setMaxJobsInput] = useState("5");
  const [maxCvParsesInput, setMaxCvParsesInput] = useState("200");
  const [maxAiInterviewHoursInput, setMaxAiInterviewHoursInput] = useState("");
  const [maxStorageGbInput, setMaxStorageGbInput] = useState("");
  const [maxProctoringHoursInput, setMaxProctoringHoursInput] = useState("");
  const [videoRetentionDaysInput, setVideoRetentionDaysInput] = useState("");
  const [targetTenantId, setTargetTenantId] = useState<number | "">("");
  const [activateImmediately, setActivateImmediately] = useState(false);
  const [saving, setSaving] = useState(false);
  const [togglingPlanId, setTogglingPlanId] = useState<number | null>(null);
  const askConfirm = useUiStore((s) => s.askConfirm);

  const formattedPriceYearly = priceYearlyInput === "" ? "" : formatNumber(Number(priceYearlyInput), undefined, locale);
  const monthlyPricePreview = priceYearlyInput === "" ? 0 : Math.round(Number(priceYearlyInput) / 12);

  const activeTenants = useMemo(() => tenants.filter((tenant) => !tenant.deleted), [tenants]);

  const selectedTenantActiveSub = useMemo(() => {
    if (!targetTenantId) return null;
    const sub = tenantSubscriptions.find((item) => item.tenantId === Number(targetTenantId));
    if (!sub) return null;
    const isOperational = sub.status === "ACTIVE" || sub.status === "TRIAL" || sub.status === "PAST_DUE";
    return isOperational ? sub : null;
  }, [targetTenantId, tenantSubscriptions]);

  const isEditingSuperseded = Boolean(editingPlan?.superseded);
  const isEditingArchived = Boolean(editingPlan && (editingPlan.archived || editingPlan.status === "ARCHIVED"));
  const isVersionUpdateLocked = isEditingSuperseded || isEditingArchived;

  const togglePlan = (plan: SubscriptionPlan) => {
    if (!plan.id || togglingPlanId !== null) return;
    if (plan.superseded) {
      toast.warning(t("master.commerce.billingPage.supersededReactivateBlocked"));
      return;
    }
    const isCurrentlyArchived = Boolean(plan.archived || plan.status === "ARCHIVED");
    const nextStatus = isCurrentlyArchived ? "ACTIVE" : "ARCHIVED";

    askConfirm({
      title: isCurrentlyArchived
        ? t("master.commerce.billingPage.confirmReactivateTitle", { name: plan.name })
        : t("master.commerce.billingPage.confirmArchiveTitle", { name: plan.name }),
      description: isCurrentlyArchived
        ? t("master.commerce.billingPage.confirmReactivateDesc")
        : t("master.commerce.billingPage.confirmArchiveDesc"),
      confirmLabel: isCurrentlyArchived
        ? t("master.commerce.billingWorkspace.planCard.reactivateBtn")
        : t("master.commerce.billingWorkspace.planCard.archiveBtn"),
      danger: !isCurrentlyArchived,
      onConfirm: async () => {
        if (!plan.id) return;
        setTogglingPlanId(plan.id);
        try {
          const updated = await masterAdminApi.updateSubscriptionStatus(plan.id, nextStatus);
          setPlans((items: SubscriptionPlan[] = []) => items.map((item) => (item.id === updated.id ? updated : item)));
          toast.success(
            nextStatus === "ARCHIVED"
              ? t("master.commerce.billingPage.archivedToast", { name: plan.name })
              : t("master.commerce.billingPage.reactivatedToast", { name: plan.name }),
          );
        } catch (error: any) {
          const apiMessage = error?.response?.data?.message;
          toast.error(apiMessage || t("master.commerce.billingPage.statusUpdateError"));
          throw error;
        } finally {
          setTogglingPlanId(null);
        }
      },
    });
  };

  const formatOptionalQuotaInput = (val?: number | null): string => {
    if (val == null || val < 0) return "";
    return String(val);
  };

  const parseOptionalQuotaInput = (raw: string): number | null | "INVALID" => {
    const trimmed = raw.trim();
    if (trimmed === "") return null;
    const parsed = Number(trimmed);
    if (!Number.isInteger(parsed) || parsed < -1 || parsed > 2147483647) return "INVALID";
    return parsed < 0 ? null : parsed;
  };

  const handleCreateOrEditPlan = (plan?: SubscriptionPlan) => {
    if (plan && plan.id) {
      const isLocked = Boolean(plan.superseded || plan.archived || plan.status === "ARCHIVED");
      setEditingPlan(plan);
      setMode(isLocked ? "CLONE_CUSTOM" : "VERSION_UPDATE");
      setName(plan.name);
      setDescription(plan.description || "");
      setPriceYearlyInput(String(Math.round(plan.priceYearly ?? 0)));
      setMaxJobsInput(String(plan.maxJobs ?? 5));
      setMaxCvParsesInput(String(plan.maxCvParses ?? 200));
      setMaxAiInterviewHoursInput(formatOptionalQuotaInput(plan.maxAiInterviewHours));
      setMaxStorageGbInput(formatOptionalQuotaInput(plan.maxStorageGb));
      setMaxProctoringHoursInput(formatOptionalQuotaInput(plan.maxProctoringHours));
      setVideoRetentionDaysInput(formatOptionalQuotaInput(plan.videoRetentionDays));
      setTargetTenantId("");
      setActivateImmediately(false);
    } else {
      navigate("/admin/subscriptions/create");
    }
  };

  const handleSaveModal = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingPlan?.id) return;
    if (mode === "VERSION_UPDATE" && isVersionUpdateLocked) {
      toast.warning(t("master.commerce.billingPage.versionUpdateLockedHint"));
      return;
    }

    const trimmedName = name.trim();
    if (!trimmedName) {
      toast.warning(t("master.commerce.billingPage.nameRequiredWarning"));
      return;
    }

    const parsedPrice = Number(priceYearlyInput);
    const parsedMaxJobs = Number(maxJobsInput);
    const parsedMaxCvParses = Number(maxCvParsesInput);
    const parsedAi = parseOptionalQuotaInput(maxAiInterviewHoursInput);
    const parsedStorage = parseOptionalQuotaInput(maxStorageGbInput);
    const parsedProctoring = parseOptionalQuotaInput(maxProctoringHoursInput);
    const parsedVideo = parseOptionalQuotaInput(videoRetentionDaysInput);

    if (
      priceYearlyInput.trim() === "" ||
      !Number.isFinite(parsedPrice) ||
      parsedPrice < 0 ||
      maxJobsInput.trim() === "" ||
      !Number.isInteger(parsedMaxJobs) ||
      parsedMaxJobs < -1 ||
      parsedMaxJobs > 2147483647 ||
      maxCvParsesInput.trim() === "" ||
      !Number.isInteger(parsedMaxCvParses) ||
      parsedMaxCvParses < -1 ||
      parsedMaxCvParses > 2147483647 ||
      parsedAi === "INVALID" ||
      parsedStorage === "INVALID" ||
      parsedProctoring === "INVALID" ||
      parsedVideo === "INVALID"
    ) {
      toast.warning(t("master.commerce.billingPage.invalidQuotaWarning"));
      return;
    }

    setSaving(true);
    try {
      if (mode === "VERSION_UPDATE") {
        await masterAdminApi.updateSubscription(editingPlan.id, {
          name: trimmedName,
          description: description.trim(),
          priceYearly: Math.round(parsedPrice),
          maxJobs: parsedMaxJobs,
          maxCvParses: parsedMaxCvParses,
          maxAiInterviewHours: parsedAi,
          maxStorageGb: parsedStorage,
          maxProctoringHours: parsedProctoring,
          videoRetentionDays: parsedVideo,
        });
        await queryClient.invalidateQueries({ queryKey: masterQueryKeys.subscriptions() });
        toast.success(
          (editingPlan.subscriberCount ?? 0) > 0
            ? t("master.commerce.billingPage.versionCreatedToast", {
                oldVersion: editingPlan.version ?? 1,
                newVersion: (editingPlan.version ?? 1) + 1,
              })
            : t("master.commerce.billingPage.planUpdatedToast", { name: trimmedName }),
        );
      } else {
        if (!targetTenantId) {
          toast.warning(t("master.commerce.billingPage.selectTenantWarning"));
          setSaving(false);
          return;
        }
        await masterAdminApi.cloneCustomPlan(editingPlan.id, {
          targetTenantId: Number(targetTenantId),
          name: trimmedName,
          description: description.trim(),
          priceYearly: Math.round(parsedPrice),
          maxJobs: parsedMaxJobs,
          maxCvParses: parsedMaxCvParses,
          maxAiInterviewHours: parsedAi === null ? -1 : parsedAi,
          maxStorageGb: parsedStorage === null ? -1 : parsedStorage,
          maxProctoringHours: parsedProctoring === null ? -1 : parsedProctoring,
          videoRetentionDays: parsedVideo === null ? -1 : parsedVideo,
          activateImmediately,
        });
        await queryClient.invalidateQueries({ queryKey: masterQueryKeys.subscriptions() });
        await queryClient.invalidateQueries({ queryKey: masterQueryKeys.tenantSubscriptionInstances() });
        toast.success(
          activateImmediately
            ? t("master.commerce.billingPage.clonedToast")
            : t("master.commerce.billingPage.clonedDraftToast"),
        );
      }
      setEditingPlan(null);
    } catch (error: any) {
      const apiMessage = error?.response?.data?.message;
      toast.error(apiMessage || t("master.commerce.billingPage.saveError"));
    } finally {
      setSaving(false);
    }
  };

  return (
    <>
      <BillingWorkspace
        plans={plans}
        tenants={tenants}
        tenantSubscriptions={tenantSubscriptions}
        view={currentView(location.pathname)}
        onViewChange={(view) => navigate(`/admin/subscriptions/${view}`)}
        onCreatePlan={() => handleCreateOrEditPlan()}
        onEditPlan={(plan) => handleCreateOrEditPlan(plan)}
        onTogglePlanStatus={togglePlan}
        togglingPlanId={togglingPlanId}
        onSubscriptionAssigned={async () => {
          await queryClient.invalidateQueries({ queryKey: masterQueryKeys.tenantSubscriptionInstances() });
          await queryClient.invalidateQueries({ queryKey: masterQueryKeys.subscriptions() });
          await queryClient.invalidateQueries({ queryKey: masterQueryKeys.all });
        }}
      />

      {editingPlan && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-xs"
          onClick={() => !saving && setEditingPlan(null)}
        >
          <div
            className="flex max-h-[90vh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Header */}
            <div className="flex items-start justify-between gap-4 border-b border-slate-100 px-6 py-4">
              <div>
                <h2 className="text-base font-bold text-slate-900 sm:text-lg">
                  {t("master.commerce.billingPage.modalTitle", {
                    name: editingPlan.name,
                    version: editingPlan.version ?? 1,
                  })}
                </h2>
                <p className="mt-0.5 text-xs text-slate-500">
                  {t("master.commerce.billingPage.modalSubtitle")}
                </p>
              </div>
              <button
                type="button"
                disabled={saving}
                onClick={() => setEditingPlan(null)}
                aria-label={t("master.commerce.common.close")}
                className="rounded-lg p-1.5 text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-600 disabled:opacity-50"
              >
                <X className="size-5" />
              </button>
            </div>

            {/* Scrollable Body */}
            <form id="editPlanModalForm" onSubmit={handleSaveModal} className="flex-1 space-y-4 overflow-y-auto px-6 py-5">
              <div className="grid grid-cols-2 gap-1.5 rounded-xl bg-slate-100 p-1">
                <button
                  type="button"
                  disabled={isVersionUpdateLocked}
                  title={isVersionUpdateLocked ? t("master.commerce.billingPage.versionUpdateLockedHint") : undefined}
                  onClick={() => setMode("VERSION_UPDATE")}
                  className={`flex items-center justify-center gap-2 rounded-lg py-2 text-xs font-bold transition-colors ${
                    mode === "VERSION_UPDATE"
                      ? "bg-white text-blue-700 shadow-xs"
                      : isVersionUpdateLocked
                      ? "cursor-not-allowed text-slate-400 opacity-60"
                      : "text-slate-600 hover:text-slate-900"
                  }`}
                >
                  <GitBranch className="size-3.5" />
                  <span>{t("master.commerce.billingPage.modeVersionUpdate")}</span>
                </button>
                <button
                  type="button"
                  onClick={() => setMode("CLONE_CUSTOM")}
                  className={`flex items-center justify-center gap-2 rounded-lg py-2 text-xs font-bold transition-colors ${
                    mode === "CLONE_CUSTOM"
                      ? "bg-white text-purple-700 shadow-xs"
                      : "text-slate-600 hover:text-slate-900"
                  }`}
                >
                  <Copy className="size-3.5" />
                  <span>{t("master.commerce.billingPage.modeCloneCustom")}</span>
                </button>
              </div>

              {isVersionUpdateLocked && (
                <div className="rounded-xl border border-slate-200 bg-slate-50 p-3 text-xs text-slate-600">
                  {t("master.commerce.billingPage.versionUpdateLockedHint")}
                </div>
              )}

              {mode === "VERSION_UPDATE" && (editingPlan.subscriberCount ?? 0) > 0 && (
                <div className="rounded-xl border border-amber-200 bg-amber-50/90 p-3.5 text-xs leading-relaxed text-amber-900">
                  <strong>{t("master.commerce.billingPage.grandfatherTitle")}</strong>{" "}
                  {t("master.commerce.billingPage.grandfatherPart1")}{" "}
                  <strong>{editingPlan.subscriberCount}</strong>{" "}
                  {t("master.commerce.billingPage.grandfatherPart2")}{" "}
                  <strong>{t("master.commerce.billingPage.grandfatherOldTag", { version: editingPlan.version ?? 1 })}</strong>{" "}
                  {t("master.commerce.billingPage.grandfatherPart3")}{" "}
                  <strong>{t("master.commerce.billingPage.grandfatherNewTag", { version: (editingPlan.version ?? 1) + 1 })}</strong>{" "}
                  {t("master.commerce.billingPage.grandfatherPart4")}
                </div>
              )}

              {mode === "CLONE_CUSTOM" && (
                <div className="space-y-3 rounded-xl border border-purple-200/80 bg-purple-50/40 p-4">
                  <div>
                    <label className="mb-1.5 block text-xs font-semibold text-slate-700">
                      {t("master.commerce.billingPage.targetTenantLabel")}
                    </label>
                    <select
                      required
                      value={targetTenantId}
                      onChange={(e) => setTargetTenantId(e.target.value ? Number(e.target.value) : "")}
                      className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 focus:border-purple-500 focus:outline-none focus:ring-2 focus:ring-purple-500/20"
                    >
                      <option value="">{t("master.commerce.billingPage.targetTenantPlaceholder")}</option>
                      {activeTenants.map((tenant) => (
                        <option key={tenant.id} value={tenant.id}>
                          {tenant.name} ({tenant.code})
                        </option>
                      ))}
                    </select>
                  </div>

                  <label className="flex cursor-pointer select-none items-start gap-2.5 rounded-xl border border-slate-200/90 bg-white p-3 text-xs text-slate-700">
                    <input
                      type="checkbox"
                      checked={activateImmediately}
                      onChange={(e) => setActivateImmediately(e.target.checked)}
                      className="mt-0.5 size-4 rounded border-slate-300 text-blue-600 focus:ring-blue-500/20"
                    />
                    <span>
                      <strong className="block font-semibold text-slate-800">
                        {t("master.commerce.billingPage.activateImmediatelyLabel")}
                      </strong>
                      <span className="text-slate-500">
                        {t("master.commerce.billingPage.activateImmediatelyHint")}
                      </span>
                    </span>
                  </label>

                  {activateImmediately && selectedTenantActiveSub && (
                    <div className="flex items-start gap-2.5 rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-800">
                      <AlertTriangle className="mt-0.5 size-4 shrink-0 text-amber-600" />
                      <div>
                        <strong>{t("master.commerce.billingPage.overwriteWarningTitle")}</strong>{" "}
                        {t("master.commerce.billingPage.overwriteWarningBody", {
                          plan: selectedTenantActiveSub.planNameSnapshot || selectedTenantActiveSub.planCodeSnapshot || `#${selectedTenantActiveSub.planId}`,
                        })}
                      </div>
                    </div>
                  )}
                </div>
              )}

              {/* Section 1: Basic Info & Price */}
              <div className="space-y-3.5 rounded-xl border border-slate-200/80 bg-slate-50/50 p-4">
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <div>
                    <label className="mb-1.5 block text-xs font-semibold text-slate-700">
                      {t("master.commerce.billingPage.planNameLabel")}
                    </label>
                    <input
                      type="text"
                      required
                      maxLength={128}
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                      className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/20"
                    />
                  </div>
                  <div>
                    <label className="mb-1.5 block text-xs font-semibold text-slate-700">
                      {t("master.commerce.billingPage.priceYearlyLabel")}
                    </label>
                    <div className="relative">
                      <input
                        type="text"
                        inputMode="numeric"
                        required
                        value={formattedPriceYearly}
                        onChange={(e) => setPriceYearlyInput(sanitizeMoneyInput(e.target.value))}
                        placeholder="0"
                        className="w-full rounded-xl border border-slate-300 bg-white py-2.5 pl-3.5 pr-16 font-mono text-sm font-semibold text-emerald-700 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/20"
                      />
                      <span className="pointer-events-none absolute inset-y-0 right-3 flex items-center text-[11px] font-semibold text-slate-400">
                        ₫/{t("master.commerce.common.yearUnit")}
                      </span>
                    </div>
                    <p className="mt-1 text-right text-[11px] font-medium text-emerald-600">
                      ≈ {formatNumber(monthlyPricePreview, undefined, locale)}&nbsp;₫{t("master.commerce.common.monthlySuffix")}
                    </p>
                  </div>
                </div>

                <div>
                  <label className="mb-1.5 block text-xs font-semibold text-slate-700">
                    {t("master.commerce.billingPage.descriptionLabel")}
                  </label>
                  <textarea
                    rows={2}
                    maxLength={500}
                    value={description}
                    onChange={(e) => setDescription(e.target.value)}
                    placeholder={t("master.commerce.billingPage.descriptionPlaceholder")}
                    className="w-full resize-none rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-sm text-slate-900 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/20"
                  />
                </div>
              </div>

              {/* Section 2: Quotas */}
              <div className="space-y-3 rounded-xl border border-slate-200/80 bg-slate-50/50 p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-bold uppercase tracking-wide text-slate-600">
                    {t("master.commerce.billingPage.quotasSectionTitle")}
                  </span>
                  <span className="rounded-md bg-slate-200/70 px-2 py-0.5 text-[11px] font-medium text-slate-600">
                    {t("master.commerce.billingPage.quotasLegendHint")}
                  </span>
                </div>

                <div className="grid grid-cols-2 gap-3.5 sm:grid-cols-3">
                  <div>
                    <label className="mb-1.5 block text-xs font-semibold text-slate-700">
                      {t("master.commerce.billingPage.maxJobsLabel")}
                    </label>
                    <input
                      type="text"
                      inputMode="numeric"
                      required
                      value={maxJobsInput}
                      onChange={(e) => setMaxJobsInput(sanitizeQuotaInput(e.target.value))}
                      placeholder="-1"
                      className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2 font-mono text-sm text-slate-900 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/20"
                    />
                  </div>
                  <div>
                    <label className="mb-1.5 block text-xs font-semibold text-slate-700">
                      {t("master.commerce.billingPage.maxCvLabel")}
                    </label>
                    <input
                      type="text"
                      inputMode="numeric"
                      required
                      value={maxCvParsesInput}
                      onChange={(e) => setMaxCvParsesInput(sanitizeQuotaInput(e.target.value))}
                      placeholder="-1"
                      className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2 font-mono text-sm text-slate-900 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/20"
                    />
                  </div>
                  <div>
                    <label className="mb-1.5 block text-xs font-semibold text-slate-700">
                      {t("master.commerce.billingPage.maxAiLabel")}
                    </label>
                    <input
                      type="text"
                      inputMode="numeric"
                      value={maxAiInterviewHoursInput}
                      onChange={(e) => setMaxAiInterviewHoursInput(sanitizeQuotaInput(e.target.value))}
                      placeholder={t("master.commerce.common.unlimited")}
                      className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2 font-mono text-sm text-slate-900 placeholder:font-sans placeholder:text-xs placeholder:text-slate-400 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/20"
                    />
                  </div>
                  <div>
                    <label className="mb-1.5 block text-xs font-semibold text-slate-700">
                      {t("master.commerce.billingPage.maxStorageLabel")}
                    </label>
                    <input
                      type="text"
                      inputMode="numeric"
                      value={maxStorageGbInput}
                      onChange={(e) => setMaxStorageGbInput(sanitizeQuotaInput(e.target.value))}
                      placeholder={t("master.commerce.common.unlimited")}
                      className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2 font-mono text-sm text-slate-900 placeholder:font-sans placeholder:text-xs placeholder:text-slate-400 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/20"
                    />
                  </div>
                  <div>
                    <label className="mb-1.5 block text-xs font-semibold text-slate-700">
                      {t("master.commerce.billingPage.maxProctoringLabel")}
                    </label>
                    <input
                      type="text"
                      inputMode="numeric"
                      value={maxProctoringHoursInput}
                      onChange={(e) => setMaxProctoringHoursInput(sanitizeQuotaInput(e.target.value))}
                      placeholder={t("master.commerce.common.unlimited")}
                      className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2 font-mono text-sm text-slate-900 placeholder:font-sans placeholder:text-xs placeholder:text-slate-400 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/20"
                    />
                  </div>
                  <div>
                    <label className="mb-1.5 block text-xs font-semibold text-slate-700">
                      {t("master.commerce.billingPage.videoRetentionLabel")}
                    </label>
                    <input
                      type="text"
                      inputMode="numeric"
                      value={videoRetentionDaysInput}
                      onChange={(e) => setVideoRetentionDaysInput(sanitizeQuotaInput(e.target.value))}
                      placeholder={t("master.commerce.common.unlimited")}
                      className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2 font-mono text-sm text-slate-900 placeholder:font-sans placeholder:text-xs placeholder:text-slate-400 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/20"
                    />
                  </div>
                </div>
              </div>
            </form>

            {/* Sticky Footer */}
            <div className="flex items-center justify-end gap-2.5 border-t border-slate-100 bg-slate-50/70 px-6 py-4">
              <button
                type="button"
                disabled={saving}
                onClick={() => setEditingPlan(null)}
                className="rounded-xl border border-slate-200 bg-white px-4 py-2 text-xs font-semibold text-slate-600 transition-colors hover:bg-slate-50 disabled:opacity-50"
              >
                {t("master.commerce.common.cancel")}
              </button>
              <button
                type="submit"
                form="editPlanModalForm"
                disabled={saving}
                className="rounded-xl bg-blue-600 px-5 py-2 text-xs font-bold text-white shadow-xs transition-colors hover:bg-blue-700 disabled:opacity-50"
              >
                {saving
                  ? t("master.commerce.common.processing")
                  : mode === "VERSION_UPDATE"
                  ? (editingPlan.subscriberCount ?? 0) > 0
                    ? t("master.commerce.billingPage.publishVersionBtn", { version: (editingPlan.version ?? 1) + 1 })
                    : t("master.commerce.billingPage.saveUpdateBtn")
                  : activateImmediately
                  ? t("master.commerce.billingPage.createCustomBtn")
                  : t("master.commerce.billingPage.createCustomDraftBtn")}
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
