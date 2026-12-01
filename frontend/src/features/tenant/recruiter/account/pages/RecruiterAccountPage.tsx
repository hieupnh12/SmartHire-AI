import { Link } from "react-router-dom";
import { ArrowLeft, Building2, Mail, ShieldCheck, UserRound } from "lucide-react";
import { ChangePasswordCard } from "@/features/tenant/auth/components/ChangePasswordCard";
import { useAuthStore } from "@/features/tenant/auth/stores/authStore";
import { useT } from "@/i18n";
import { getTenantIdFromWindow } from "@/lib/tenant";
import { getTenantTheme } from "@/lib/tenantTheme";

export function RecruiterAccountPage() {
  const t = useT();
  const user = useAuthStore((s) => s.user);
  const tenantId = getTenantIdFromWindow() || "acme";
  const tenantTheme = getTenantTheme(tenantId);

  const displayName = user?.fullName?.trim() || user?.email || t("common.account");
  const initial = displayName.charAt(0).toLocaleUpperCase() || "R";
  const roleLabel =
    user?.role === "ADMIN" || user?.role === "TENANT_ADMIN"
      ? t("accountSecurity.roleAdmin")
      : t("accountSecurity.roleRecruiter");

  return (
    <div className="mx-auto max-w-5xl space-y-5 px-4 py-6 sm:px-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold tracking-tight text-slate-900 dark:text-white sm:text-2xl">
            {t("accountSecurity.pageTitle")}
          </h1>
          <p className="mt-0.5 text-sm text-slate-500 dark:text-slate-400">
            {t("accountSecurity.pageSubtitle")}
          </p>
        </div>
        <Link
          to="/recruiter"
          className="inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 shadow-2xs transition-colors hover:bg-slate-50 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300 dark:hover:bg-slate-800"
        >
          <ArrowLeft className="size-3.5" aria-hidden="true" />
          <span>{t("accountSecurity.backToWorkspace")}</span>
        </Link>
      </div>

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-[20rem_minmax(0,1fr)] lg:items-start">
        {/* Account summary */}
        <aside className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-2xs dark:border-slate-800 dark:bg-slate-900">
          <div className="flex items-center gap-3.5 border-b border-slate-100 pb-4 dark:border-slate-800">
            <span className="flex size-12 shrink-0 items-center justify-center rounded-full bg-[var(--color-primary-soft)] text-lg font-bold text-[var(--color-primary)] ring-1 ring-[var(--color-primary)]/20">
              {initial}
            </span>
            <div className="min-w-0">
              <p className="truncate text-sm font-bold text-slate-900 dark:text-white">{displayName}</p>
              <span className="mt-1 inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2 py-0.5 text-[11px] font-semibold text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300">
                <span className="size-1.5 rounded-full bg-emerald-500" aria-hidden="true" />
                {t("accountSecurity.activeStatus")}
              </span>
            </div>
          </div>

          <dl className="mt-4 space-y-3 text-xs">
            <div className="flex items-start gap-2.5">
              <Mail className="mt-0.5 size-4 shrink-0 text-slate-400" aria-hidden="true" />
              <div className="min-w-0">
                <dt className="font-medium text-slate-500 dark:text-slate-400">{t("accountSecurity.emailLabel")}</dt>
                <dd className="mt-0.5 break-all font-semibold text-slate-900 dark:text-white">
                  {user?.email || "—"}
                </dd>
              </div>
            </div>

            <div className="flex items-start gap-2.5">
              <ShieldCheck className="mt-0.5 size-4 shrink-0 text-slate-400" aria-hidden="true" />
              <div className="min-w-0">
                <dt className="font-medium text-slate-500 dark:text-slate-400">{t("accountSecurity.roleLabel")}</dt>
                <dd className="mt-0.5 font-semibold text-slate-900 dark:text-white">{roleLabel}</dd>
              </div>
            </div>

            <div className="flex items-start gap-2.5">
              <Building2 className="mt-0.5 size-4 shrink-0 text-slate-400" aria-hidden="true" />
              <div className="min-w-0">
                <dt className="font-medium text-slate-500 dark:text-slate-400">{t("accountSecurity.workspaceLabel")}</dt>
                <dd className="mt-0.5 font-semibold text-slate-900 dark:text-white">{tenantTheme.name}</dd>
              </div>
            </div>

            <div className="flex items-start gap-2.5">
              <UserRound className="mt-0.5 size-4 shrink-0 text-slate-400" aria-hidden="true" />
              <div className="min-w-0">
                <dt className="font-medium text-slate-500 dark:text-slate-400">{t("accountSecurity.statusLabel")}</dt>
                <dd className="mt-0.5 font-semibold text-emerald-700 dark:text-emerald-400">
                  {t("accountSecurity.activeStatus")}
                </dd>
              </div>
            </div>
          </dl>
        </aside>

        {/* Change password card */}
        <ChangePasswordCard />
      </div>
    </div>
  );
}
