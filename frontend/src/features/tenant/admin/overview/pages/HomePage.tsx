import { useMemo, type ComponentType } from "react";
import { useQuery } from "@tanstack/react-query";
import {
  ArrowRight,
  BriefcaseBusiness,
  Building2,
  CalendarClock,
  CheckCircle2,
  CreditCard,
  ExternalLink,
  FileEdit,
  Globe,
  Settings,
  ShieldAlert,
  ShieldCheck,
  UserPlus,
  UserRoundCog,
  Users,
  Users2,
  Zap,
} from "lucide-react";
import { Link } from "react-router-dom";
import { companyApi } from "@/api/tenant/companyApi";
import { dashboardApi } from "@/api/tenant/dashboardApi";
import { usersApi } from "@/api/tenant/usersApi";
import type { CompanyProfile } from "@/features/tenant/admin/company/types";
import { Card } from "@/components/ux/Card";
import { Skeleton } from "@/components/ux/Skeleton";
import { StatusPill } from "@/components/ux/StatusPill";
import { cn } from "@/lib/utils";
import { formatDate, formatNumber, useLocale, useT, type Locale, type TranslateFn } from "@/i18n";
import { getApiErrorMessage } from "@/lib/axios";
import {
  formatPlanDisplayName,
  formatSubscriptionStatusLabel,
} from "@/features/tenant/admin/billing/utils/billingLabels";

function countText(loading: boolean, failed: boolean, value: number | undefined, locale: Locale) {
  if (loading) return null;
  if (failed || value == null) return "—";
  return formatNumber(value, undefined, locale);
}

function formatStorageCompact(bytes: number): string {
  if (bytes <= 0) return "0 MB";
  const mb = bytes / (1024 * 1024);
  if (mb < 1024) return `${mb.toFixed(0)} MB`;
  return `${(mb / 1024).toFixed(1)} GB`;
}

function getCompanyInitials(name?: string): string {
  if (!name) return "SH";
  const words = name.trim().split(/\s+/);
  if (words.length === 1) return words[0].slice(0, 2).toUpperCase();
  return (words[0][0] + words[words.length - 1][0]).toUpperCase();
}

function MetricCard({
  label,
  value,
  subLabel,
  icon: Icon,
  loading,
}: {
  label: string;
  value: string | null;
  subLabel?: string;
  icon: ComponentType<{ className?: string }>;
  loading: boolean;
}) {
  return (
    <Card className="flex min-w-0 flex-col justify-between rounded-xl border border-[var(--color-border-default)] bg-white p-4">
      <div className="flex items-start justify-between gap-3">
        <span className="truncate text-xs font-medium text-[var(--color-text-secondary)]">{label}</span>
        <span className="grid size-8 shrink-0 place-items-center rounded-lg border border-[var(--color-border-default)] bg-[var(--color-surface-container-low)] text-[var(--color-text-secondary)]">
          <Icon className="size-4" aria-hidden="true" />
        </span>
      </div>
      <div className="mt-2.5">
        {loading ? (
          <Skeleton className="h-7 w-16" />
        ) : (
          <div className="flex items-baseline gap-2">
            <span className="font-display text-2xl font-semibold tabular-nums tracking-tight text-[var(--color-text-primary)]">
              {value}
            </span>
            {subLabel && (
              <span className="truncate text-xs text-[var(--color-text-secondary)]">
                {subLabel}
              </span>
            )}
          </div>
        )}
      </div>
    </Card>
  );
}

function QuotaMiniBar({
  label,
  usedText,
  maxText,
  pct,
  unlimited,
}: {
  label: string;
  usedText: string;
  maxText: string;
  pct: number;
  unlimited: boolean;
}) {
  const barColor =
    !unlimited && pct >= 100
      ? "bg-rose-600"
      : !unlimited && pct >= 85
        ? "bg-amber-500"
        : "bg-[var(--color-primary)]";
  return (
    <div className="space-y-1.5">
      <div className="flex items-center justify-between text-xs">
        <span className="font-medium text-[var(--color-text-secondary)]">{label}</span>
        <span className="font-semibold tabular-nums text-[var(--color-text-primary)]">
          {usedText} <span className="font-normal text-slate-400">/</span> {maxText}
        </span>
      </div>
      <div className="h-1.5 overflow-hidden rounded-full bg-slate-200/80">
        <div
          className={`h-full rounded-full transition-[width] duration-300 ${barColor}`}
          style={{ width: `${unlimited ? 20 : Math.min(100, Math.max(pct, 4))}%` }}
        />
      </div>
    </div>
  );
}

function profileGaps(profile: CompanyProfile, t: TranslateFn): Array<{ title: string; to: string; type: "alert" | "setup" }> {
  const gaps: Array<{ title: string; to: string; type: "alert" | "setup" }> = [];
  if (!profile.description?.trim()) {
    gaps.push({ title: t("tenantAdmin.overview.gapsCard.noDescriptionTitle"), to: "/internal/admin/company", type: "setup" });
  }
  if (!profile.logoUrl?.trim()) {
    gaps.push({ title: t("tenantAdmin.overview.gapsCard.noLogoTitle"), to: "/internal/admin/company", type: "setup" });
  }
  if (!profile.website?.trim()) {
    gaps.push({ title: t("tenantAdmin.overview.gapsCard.noWebsiteTitle"), to: "/internal/admin/company", type: "setup" });
  }
  return gaps;
}

export function HomePage() {
  const t = useT();
  const locale = useLocale();

  const shortcuts = useMemo(
    () => [
      {
        to: "/internal/admin/users",
        label: t("tenantAdmin.overview.shortcuts.users"),
        sub: t("tenantAdmin.overview.shortcuts.usersDesc"),
        icon: Users,
      },
      {
        to: "/internal/admin/roles",
        label: t("tenantAdmin.overview.shortcuts.roles"),
        sub: t("tenantAdmin.overview.shortcuts.rolesDesc"),
        icon: ShieldCheck,
      },
      {
        to: "/internal/admin/recruiter-assignments",
        label: t("tenantAdmin.overview.shortcuts.assignments"),
        sub: t("tenantAdmin.overview.shortcuts.assignmentsDesc"),
        icon: UserRoundCog,
      },
      {
        to: "/internal/admin/billing",
        label: t("tenantAdmin.overview.shortcuts.billing"),
        sub: t("tenantAdmin.overview.shortcuts.billingDesc"),
        icon: CreditCard,
      },
      {
        to: "/internal/admin/system",
        label: t("tenantAdmin.overview.shortcuts.system"),
        sub: t("tenantAdmin.overview.shortcuts.systemDesc"),
        icon: Settings,
      },
    ],
    [t],
  );

  const summary = useQuery({
    queryKey: ["dashboard", "summary"],
    queryFn: () => dashboardApi.summary(),
  });
  const members = useQuery({
    queryKey: ["tenant-users"],
    queryFn: () => usersApi.list(),
  });
  const company = useQuery({
    queryKey: ["tenant", "company", "profile"],
    queryFn: () => companyApi.getProfile(),
  });
  const subscription = useQuery({
    queryKey: ["tenant-subscription-quota"],
    queryFn: () => companyApi.getSubscription(),
  });

  const summaryData = summary.data?.data;
  const memberCount = (members.data?.data ?? []).filter(
    (row) => row.role !== "CANDIDATE" && row.workspace !== "CANDIDATE",
  ).length;
  const profile = company.data?.data;
  const sub = subscription.data?.data;
  const pendingInvoiceCount = (sub?.invoices ?? []).filter((inv) => inv.status === "PENDING").length;

  const gaps = profile ? profileGaps(profile, t) : [];
  if (pendingInvoiceCount > 0) {
    gaps.unshift({
      title: t("tenantAdmin.overview.gapsCard.pendingInvoicesTitle", { count: pendingInvoiceCount }),
      to: "/internal/admin/billing",
      type: "alert",
    });
  }

  const summaryError = summary.isError ? getApiErrorMessage(summary.error) : null;
  const membersError = members.isError ? getApiErrorMessage(members.error) : null;

  return (
    <section className="flex flex-col gap-4">
      {/* Header Bar */}
      <header className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="min-w-0">
          <h1 className="truncate font-display text-[22px] font-semibold tracking-tight text-[var(--color-text-primary)]">
            {profile?.companyName || t("tenantAdmin.overview.title")}
          </h1>
          <p className="mt-0.5 text-xs text-[var(--color-text-secondary)]">
            {profile?.subdomain ? `${profile.subdomain}.smarthire.top · ` : ""}
            {t("tenantAdmin.overview.eyebrow")}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Link
            to="/internal/admin/billing"
            className="inline-flex h-9 items-center justify-center gap-1.5 rounded-lg border border-[var(--color-border-default)] bg-white px-3.5 text-xs font-medium text-[var(--color-text-primary)] transition-colors hover:bg-[var(--color-surface-alt)]"
          >
            <CreditCard className="size-3.5 text-[var(--color-text-secondary)]" />
            <span>{t("tenantAdmin.overview.shortcuts.billing")}</span>
          </Link>
          <Link
            to="/internal/admin/analytics"
            className="inline-flex h-9 items-center justify-center gap-1.5 rounded-lg bg-brand-primary px-3.5 text-xs font-medium text-white transition-colors hover:bg-brand-primary-hover"
          >
            <span>{t("tenantAdmin.overview.viewAnalytics")}</span>
            <ArrowRight className="size-3.5" aria-hidden="true" />
          </Link>
        </div>
      </header>

      {/* 4 Primary KPI Metric Cards */}
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <MetricCard
          label={t("tenantAdmin.overview.metrics.membersLabel")}
          loading={members.isLoading}
          value={countText(members.isLoading, members.isError, members.isSuccess ? memberCount : undefined, locale)}
          subLabel={t("tenantAdmin.overview.metrics.membersHelper")}
          icon={Users}
        />
        <MetricCard
          label={t("tenantAdmin.overview.metrics.openJobsLabel")}
          loading={summary.isLoading}
          value={countText(summary.isLoading, summary.isError, summaryData?.openJobs, locale)}
          subLabel={t("tenantAdmin.overview.metrics.openJobsHelper")}
          icon={BriefcaseBusiness}
        />
        <MetricCard
          label={t("tenantAdmin.overview.metrics.newApplicantsLabel")}
          loading={summary.isLoading}
          value={countText(summary.isLoading, summary.isError, summaryData?.newApplicants, locale)}
          subLabel={t("tenantAdmin.overview.metrics.newApplicantsHelper")}
          icon={UserPlus}
        />
        <MetricCard
          label={t("tenantAdmin.overview.metrics.interviewsLabel")}
          loading={summary.isLoading}
          value={countText(summary.isLoading, summary.isError, summaryData?.interviewsScheduled, locale)}
          subLabel={t("tenantAdmin.overview.metrics.interviewsHelper")}
          icon={CalendarClock}
        />
      </div>

      {(summaryError || membersError) && (
        <p className="text-xs text-status-danger">{summaryError ?? membersError}</p>
      )}

      {/* ROW 1: Company Profile (Col 7) + Action Center (Col 5) */}
      <div className="grid items-stretch gap-4 lg:grid-cols-12">
        {/* Company Identity Card */}
        <Card className="flex flex-col justify-between rounded-xl border border-[var(--color-border-default)] bg-white p-4 sm:p-5 lg:col-span-7">
          <div>
            <div className="flex items-center justify-between gap-3 border-b border-[var(--color-border-default)] pb-2.5">
              <div className="flex items-center gap-2">
                <Building2 className="size-4 text-[var(--color-text-secondary)]" />
                <h2 className="font-display text-sm font-semibold text-[var(--color-text-primary)]">
                  {t("tenantAdmin.overview.companyCard.title")}
                </h2>
              </div>
              <Link
                to="/internal/admin/company"
                className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs font-medium text-brand-primary transition-colors hover:bg-[var(--color-primary-soft)]"
              >
                {t("tenantAdmin.overview.companyCard.updateShort")}
                <ArrowRight className="size-3" aria-hidden="true" />
              </Link>
            </div>

            <div className="pt-3.5">
              {company.isLoading && <Skeleton className="h-20 w-full rounded-xl" />}
              {company.isError && (
                <p className="text-xs text-status-danger">{getApiErrorMessage(company.error)}</p>
              )}
              {profile && (
                <div className="space-y-3">
                  <div className="flex items-center gap-3">
                    {profile.logoUrl?.trim() ? (
                      <img
                        src={profile.logoUrl}
                        alt={profile.companyName}
                        className="size-11 shrink-0 rounded-lg border border-[var(--color-border-default)] object-contain p-1"
                      />
                    ) : (
                      <div className="grid size-11 shrink-0 place-items-center rounded-lg bg-[var(--color-primary)] text-sm font-semibold text-white">
                        {getCompanyInitials(profile.companyName)}
                      </div>
                    )}
                    <div className="min-w-0 flex-1">
                      <h3 className="truncate font-display text-base font-semibold text-[var(--color-text-primary)]">
                        {profile.companyName}
                      </h3>
                      <p className="mt-0.5 flex items-center gap-1.5 text-xs text-[var(--color-text-secondary)]">
                        <span className="font-medium text-[var(--color-text-primary)]">{profile.subdomain}</span>
                        <span>·</span>
                        <a
                          href={`https://${profile.subdomain}.smarthire.top`}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-1 text-brand-primary hover:underline"
                        >
                          https://{profile.subdomain}.smarthire.top
                          <ExternalLink className="size-3" />
                        </a>
                      </p>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 gap-3 rounded-lg border border-[var(--color-border-default)] bg-[var(--color-surface-container-low)]/60 p-3 text-xs sm:grid-cols-3">
                    <div className="min-w-0">
                      <span className="flex items-center gap-1 text-[11px] font-medium text-[var(--color-text-secondary)]">
                        <Building2 className="size-3 text-[var(--color-text-secondary)]" />
                        {t("tenantAdmin.overview.companyCard.industry")}
                      </span>
                      <span className="mt-1 block truncate text-xs font-semibold text-[var(--color-text-primary)]">
                        {profile.industry?.trim() || "—"}
                      </span>
                    </div>
                    <div className="min-w-0">
                      <span className="flex items-center gap-1 text-[11px] font-medium text-[var(--color-text-secondary)]">
                        <Users2 className="size-3 text-[var(--color-text-secondary)]" />
                        {t("tenantAdmin.overview.companyCard.companySize")}
                      </span>
                      <span className="mt-1 block truncate text-xs font-semibold text-[var(--color-text-primary)]">
                        {profile.companySize?.trim() || "—"}
                      </span>
                    </div>
                    <div className="min-w-0">
                      <span className="flex items-center gap-1 text-[11px] font-medium text-[var(--color-text-secondary)]">
                        <Globe className="size-3 text-[var(--color-text-secondary)]" />
                        {t("tenantAdmin.overview.companyCard.website")}
                      </span>
                      <span className="mt-1 block truncate text-xs font-semibold text-[var(--color-text-primary)]">
                        {profile.website?.trim() || "—"}
                      </span>
                    </div>
                  </div>
                </div>
              )}
            </div>
          </div>
        </Card>

        {/* Action Center ("Cần xử lý") */}
        <Card className="flex flex-col justify-between rounded-xl border border-[var(--color-border-default)] bg-white p-4 sm:p-5 lg:col-span-5">
          <div>
            <div className="flex items-center justify-between gap-2 border-b border-[var(--color-border-default)] pb-2.5">
              <h2 className="font-display text-sm font-semibold text-[var(--color-text-primary)]">
                {t("tenantAdmin.overview.gapsCard.title")}
              </h2>
              {profile && (
                <span
                  className={cn(
                    "rounded-full px-2 py-0.5 text-[11px] font-medium tabular-nums",
                    gaps.length > 0 ? "bg-amber-50 text-amber-800 border border-amber-200" : "bg-emerald-50 text-emerald-700 border border-emerald-200",
                  )}
                >
                  {gaps.length > 0
                    ? t("tenantAdmin.overview.gapsCard.countBadge", { count: gaps.length })
                    : t("tenantAdmin.overview.gapsCard.doneBadge")}
                </span>
              )}
            </div>

            <div className="pt-3">
              {company.isLoading && <Skeleton className="h-20 w-full rounded-xl" />}
              {profile && gaps.length === 0 && (
                <div className="flex flex-col items-center justify-center py-5 text-center text-xs text-[var(--color-text-secondary)]">
                  <div className="mb-1.5 grid size-8 place-items-center rounded-full bg-emerald-50 text-emerald-600">
                    <CheckCircle2 className="size-4" />
                  </div>
                  <p className="text-xs font-semibold text-[var(--color-text-primary)]">
                    {t("tenantAdmin.overview.gapsCard.emptyProfileDone")}
                  </p>
                  <p className="mt-0.5 text-[11px] text-[var(--color-text-secondary)]">
                    {t("tenantAdmin.overview.gapsCard.empty")}
                  </p>
                </div>
              )}
              {profile && gaps.length > 0 && (
                <ul className="max-h-[136px] space-y-2 overflow-y-auto pr-1 [scrollbar-width:thin]">
                  {gaps.map((item) => (
                    <li key={item.title}>
                      <Link
                        to={item.to}
                        className={cn(
                          "group flex items-center justify-between gap-2 rounded-lg border px-3 py-2 text-xs font-medium transition-colors",
                          item.type === "alert"
                            ? "border-amber-200 bg-amber-50/50 text-amber-900 hover:bg-amber-50"
                            : "border-[var(--color-border-default)] bg-white text-[var(--color-text-primary)] hover:border-brand-primary/30 hover:bg-[var(--color-primary-soft)]",
                        )}
                      >
                        <div className="flex min-w-0 items-center gap-2">
                          {item.type === "alert" ? (
                            <ShieldAlert className="size-3.5 shrink-0 text-amber-600" />
                          ) : (
                            <FileEdit className="size-3.5 shrink-0 text-[var(--color-text-secondary)] group-hover:text-brand-primary" />
                          )}
                          <span className="truncate text-xs font-medium">{item.title}</span>
                        </div>
                        <ArrowRight
                          className="size-3.5 shrink-0 text-[var(--color-text-secondary)] group-hover:text-brand-primary"
                          aria-hidden="true"
                        />
                      </Link>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>
        </Card>
      </div>

      {/* ROW 2: Quick Shortcuts (Col 7, 2-col compact list) + Subscription & Quotas (Col 5) */}
      <div className="grid items-stretch gap-4 lg:grid-cols-12">
        {/* Quick Shortcuts */}
        <Card className="flex flex-col justify-between rounded-xl border border-[var(--color-border-default)] bg-white p-4 sm:p-5 lg:col-span-7">
          <div>
            <div className="mb-3 flex items-center justify-between border-b border-[var(--color-border-default)] pb-2.5">
              <h2 className="font-display text-sm font-semibold text-[var(--color-text-primary)]">
                {t("tenantAdmin.overview.shortcuts.sectionTitle")}
              </h2>
            </div>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              {shortcuts.map((item) => {
                const Icon = item.icon;
                return (
                  <Link
                    key={item.to}
                    to={item.to}
                    className="group flex items-center gap-3 rounded-lg border border-[var(--color-border-default)] bg-white px-3 py-2.5 transition-colors hover:border-brand-primary/40 hover:bg-[var(--color-surface-container-low)]/60"
                  >
                    <span className="grid size-8 shrink-0 place-items-center rounded-lg border border-[var(--color-border-default)] bg-[var(--color-surface-container-low)] text-[var(--color-text-secondary)] group-hover:text-brand-primary">
                      <Icon className="size-4" aria-hidden="true" />
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-xs font-semibold text-[var(--color-text-primary)] group-hover:text-brand-primary">
                        {item.label}
                      </p>
                      <p className="truncate text-[11px] text-[var(--color-text-secondary)]">
                        {item.sub}
                      </p>
                    </div>
                    <ArrowRight className="size-3.5 shrink-0 text-slate-300 transition-colors group-hover:text-brand-primary" aria-hidden="true" />
                  </Link>
                );
              })}
            </div>
          </div>
        </Card>

        {/* Subscription & Resource Quota Card (Col 5) */}
        <Card className="flex flex-col justify-between rounded-xl border border-[var(--color-border-default)] bg-white p-4 sm:p-5 lg:col-span-5">
          <div className="flex h-full flex-col justify-between">
            <div>
              {/* Card Header */}
              <div className="flex items-start justify-between gap-2 border-b border-[var(--color-border-default)] pb-2.5">
                <div className="flex min-w-0 items-center gap-2.5">
                  <span className="grid size-8 shrink-0 place-items-center rounded-lg border border-[var(--color-border-default)] bg-[var(--color-surface-container-low)] text-brand-primary">
                    <Zap className="size-4" aria-hidden="true" />
                  </span>
                  {subscription.isLoading ? (
                    <div className="space-y-1">
                      <Skeleton className="h-4 w-28" />
                      <Skeleton className="h-3 w-36" />
                    </div>
                  ) : sub ? (
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <h2 className="truncate font-display text-sm font-semibold text-[var(--color-text-primary)]">
                          {formatPlanDisplayName(sub.planName, t)}
                        </h2>
                        <StatusPill
                          status={sub.subscriptionStatus}
                          label={formatSubscriptionStatusLabel(sub.subscriptionStatus, t)}
                        />
                      </div>
                      <p className="mt-0.5 truncate text-[11px] text-[var(--color-text-secondary)]">
                        {sub.hasExplicitSubscription && sub.endsAt
                          ? t("tenantAdmin.overview.subscriptionCard.explicitShortSummary", {
                              days: sub.daysRemaining,
                              date: formatDate(sub.endsAt, undefined, locale),
                            })
                          : t("tenantAdmin.overview.subscriptionCard.defaultShortSummary", {
                              price: formatNumber(Number(sub.priceYearly || 0), undefined, locale),
                            })}
                      </p>
                    </div>
                  ) : (
                    <p className="text-xs text-[var(--color-text-secondary)]">
                      {t("tenantAdmin.overview.subscriptionCard.fallbackTitle")}
                    </p>
                  )}
                </div>

                <Link
                  to="/internal/admin/billing"
                  className="inline-flex h-7 shrink-0 items-center gap-1 rounded-lg border border-[var(--color-border-default)] bg-white px-2.5 text-[11px] font-medium text-brand-primary transition-colors hover:border-brand-primary/30 hover:bg-[var(--color-primary-soft)]"
                >
                  {t("tenantAdmin.overview.subscriptionCard.manageShort")}
                  <ArrowRight className="size-3" aria-hidden="true" />
                </Link>
              </div>

              {/* Pending Invoice Warning Banner */}
              {pendingInvoiceCount > 0 && (
                <div className="mt-3 flex items-center justify-between gap-2 rounded-lg border border-amber-200 bg-amber-50/80 px-3 py-1.5 text-xs text-amber-900">
                  <div className="flex min-w-0 items-center gap-1.5">
                    <CreditCard className="size-3.5 shrink-0 text-amber-600" />
                    <span className="truncate text-[11px] font-medium">
                      {t("tenantAdmin.overview.subscriptionCard.pendingInvoicesBadge", {
                        count: pendingInvoiceCount,
                      })}
                    </span>
                  </div>
                  <Link
                    to="/internal/admin/billing"
                    className="shrink-0 rounded-md bg-amber-600 px-2 py-0.5 text-[11px] font-medium text-white transition-colors hover:bg-amber-700"
                  >
                    {t("tenantAdmin.overview.subscriptionCard.payNow")}
                  </Link>
                </div>
              )}
            </div>

            {/* 3 Quota Bars */}
            {sub && (
              <div className="mt-3 space-y-2.5 rounded-lg border border-[var(--color-border-default)] bg-[var(--color-surface-container-low)]/60 p-3">
                <QuotaMiniBar
                  label={t("tenantAdmin.overview.subscriptionCard.quotaJobsLabel")}
                  usedText={formatNumber(sub.usedJobs, undefined, locale)}
                  maxText={sub.maxJobs < 0 ? "∞" : formatNumber(sub.maxJobs, undefined, locale)}
                  pct={sub.jobsUsagePercent}
                  unlimited={sub.maxJobs < 0}
                />
                <QuotaMiniBar
                  label={t("tenantAdmin.overview.subscriptionCard.quotaCvParseLabel")}
                  usedText={formatNumber(sub.usedCvParses, undefined, locale)}
                  maxText={sub.maxCvParses < 0 ? "∞" : formatNumber(sub.maxCvParses, undefined, locale)}
                  pct={sub.cvParsesUsagePercent}
                  unlimited={sub.maxCvParses < 0}
                />
                <QuotaMiniBar
                  label={t("tenantAdmin.overview.subscriptionCard.quotaStorageLabel")}
                  usedText={formatStorageCompact(sub.usedStorageBytes)}
                  maxText={sub.maxStorageGb < 0 ? "∞" : `${sub.maxStorageGb} GB`}
                  pct={sub.storageUsagePercent}
                  unlimited={sub.maxStorageGb < 0}
                />
              </div>
            )}
          </div>
        </Card>
      </div>
    </section>
  );
}
