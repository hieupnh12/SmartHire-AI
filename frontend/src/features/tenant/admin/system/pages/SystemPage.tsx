import { useQuery } from "@tanstack/react-query";
import { authApi, jobApi, dashboardApi } from "@/api";
import { getApiErrorMessage } from "@/lib/axios";
import { CompanyEmailSettingsCard } from "@/features/tenant/admin/company/components/CompanyEmailSettingsCard";
import { Card } from "@/components/ux/Card";
import { Skeleton } from "@/components/ux/Skeleton";
import { useT } from "@/i18n";
import { cn } from "@/lib/utils";
import { Activity, RefreshCw } from "lucide-react";

export function SystemPage() {
  const t = useT();
  const health = useQuery({
    queryKey: ["admin", "system-health"],
    queryFn: async () => {
      const check = (name: string, fn: () => Promise<{ success: boolean; data: Record<string, string> }>) =>
        fn()
          .then((d) => ({ name, ok: d.success, detail: d.data }))
          .catch(() => ({ name, ok: false, detail: null }));

      return Promise.all([
        check("auth", authApi.health),
        check("jobs", jobApi.health),
        check("dashboard", dashboardApi.health),
      ]);
    },
    retry: false,
  });

  return (
    <section className="space-y-5">
      <div>
        <h1 className="font-display text-[22px] font-semibold tracking-tight text-[var(--color-text-primary)]">
          {t("tenantAdmin.system.title")}
        </h1>
        <p className="mt-0.5 text-xs text-[var(--color-text-secondary)]">
          {t("tenantAdmin.system.subtitle")}
        </p>
      </div>

      <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_22rem]">
        {/* Left: Gmail Configuration */}
        <CompanyEmailSettingsCard />

        {/* Right: System Health (sticky) */}
        <Card className="space-y-3.5 p-5 lg:sticky lg:top-20">
          <div className="flex items-center justify-between gap-2 border-b border-[var(--color-border-default)] pb-3">
            <div className="flex items-center gap-2">
              <span className="grid size-8 shrink-0 place-items-center rounded-lg border border-[var(--color-border-default)] bg-[var(--color-surface-container-low)] text-brand-primary">
                <Activity className="size-4" aria-hidden="true" />
              </span>
              <h2 className="text-sm font-semibold text-[var(--color-text-primary)]">
                {t("tenantAdmin.system.infraTitle")}
              </h2>
            </div>
            <button
              type="button"
              onClick={() => void health.refetch()}
              disabled={health.isFetching}
              aria-label={t("common.retry")}
              className="inline-flex size-7 items-center justify-center rounded-lg border border-[var(--color-border-default)] bg-white text-[var(--color-text-secondary)] transition-colors hover:bg-[var(--color-surface-alt)] hover:text-[var(--color-text-primary)] disabled:opacity-50"
            >
              <RefreshCw className={cn("size-3.5", health.isFetching && "animate-spin")} aria-hidden="true" />
            </button>
          </div>

          <p className="text-xs leading-relaxed text-[var(--color-text-secondary)]">
            {t("tenantAdmin.system.infraDesc")}
          </p>

          {health.isLoading && (
            <div className="space-y-2">
              {Array.from({ length: 3 }, (_, idx) => (
                <Skeleton key={idx} className="h-10 w-full rounded-lg" />
              ))}
            </div>
          )}

          {health.isError && (
            <p className="text-xs text-status-danger" role="alert">
              {getApiErrorMessage(health.error)}
            </p>
          )}

          {health.data && (
            <ul className="divide-y divide-[var(--color-border-default)] overflow-hidden rounded-xl border border-[var(--color-border-default)] bg-white text-xs">
              {health.data.map((row) => (
                <li key={row.name} className="flex items-center justify-between gap-2 px-3.5 py-2.5">
                  <span className="font-mono text-xs font-medium capitalize text-[var(--color-text-primary)]">
                    {row.name}
                  </span>
                  <span
                    className={cn(
                      "inline-flex items-center gap-1.5 rounded-full border px-2 py-0.5 text-[11px] font-medium",
                      row.ok
                        ? "border-emerald-200 bg-emerald-50 text-emerald-700"
                        : "border-rose-200 bg-rose-50 text-rose-700",
                    )}
                  >
                    <span
                      className={cn("size-1.5 rounded-full", row.ok ? "bg-emerald-500" : "bg-rose-500")}
                      aria-hidden="true"
                    />
                    {row.ok
                      ? t("tenantAdmin.system.statusHealthy").replace(/^●\s*/, "")
                      : t("tenantAdmin.system.statusError").replace(/^●\s*/, "")}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>
    </section>
  );
}
