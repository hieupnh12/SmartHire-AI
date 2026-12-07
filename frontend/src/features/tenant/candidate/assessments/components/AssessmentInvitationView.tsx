import { useState } from "react";
import { Link } from "react-router-dom";
import {
  AlertCircle,
  AlertTriangle,
  AppWindow,
  ArrowLeft,
  ArrowRight,
  Check,
  ChevronDown,
  ClipboardCheck,
  Clock3,
  Info,
  Lock,
  Monitor,
  Scale,
  ShieldAlert,
  Terminal,
  Trophy,
  type LucideIcon,
} from "lucide-react";
import type { AvailableAssessment } from "@/api/types/assessment";
import type { ApplicationSummary } from "@/api/types/applicant";
import type { UserProfile } from "@/features/tenant/auth/types";
import { Button } from "@/components/ux/Button";
import { getAssessmentStatusLabel } from "@/components/ux/assessmentUi";
import { useT } from "@/i18n";
import { cn } from "@/lib/utils";
import { AssessmentProctorGate, type ProctorSession } from "./AssessmentProctorGate";
import { getAssessmentGuidelines, getAssessmentRegulations } from "../constants/invitationContent";

const regulationIcons: Record<"tab" | "terminal" | "devices", LucideIcon> = {
  tab: AppWindow,
  terminal: Terminal,
  devices: Monitor,
};

type RuleVariant = "critical" | "warning" | "info";

type Props = {
  application: ApplicationSummary;
  test: AvailableAssessment;
  user: UserProfile | null;
  companyName: string;
  acceptRules: boolean;
  onAcceptRulesChange: (value: boolean) => void;
  starting: boolean;
  allowRetake?: boolean;
  onContinue: () => void;
  onProctorReady: (session: ProctorSession) => void | Promise<void>;
  onRefreshTest?: () => void;
};

export function AssessmentInvitationView({
  application,
  test,
  user,
  companyName,
  acceptRules,
  onAcceptRulesChange,
  starting,
  allowRetake = false,
  onContinue,
  onProctorReady,
  onRefreshTest,
}: Props) {
  const t = useT();
  const [consentError, setConsentError] = useState(false);
  const [showGuidelinesMobile, setShowGuidelinesMobile] = useState(false);

  const done =
    test.submissionStatus === "GRADED" ||
    test.submissionStatus === "COMPLETED" ||
    test.submissionStatus === "EXPIRED" ||
    test.submissionStatus === "SUBMITTED" ||
    test.submissionStatus === "FAILED";
  const inProgress = test.submissionStatus === "IN_PROGRESS";
  const needsGate = !done || (done && allowRetake);
  const candidateName = user?.fullName ?? application.candidateName;
  const gateLabel = inProgress
    ? t("candidate.assess.invitation.gateButtonContinue")
    : allowRetake && done
      ? t("candidate.assess.invitation.gateButtonRetake")
      : t("candidate.assess.invitation.gateButtonStart");
  const regulations = getAssessmentRegulations(t);
  const guidelines = getAssessmentGuidelines(t, test.durationMinutes);
  const statusLabel = getAssessmentStatusLabel(test.submissionStatus ?? "NOT_STARTED", t);

  const handleToggleConsent = (checked: boolean) => {
    setConsentError(false);
    onAcceptRulesChange(checked);
  };

  return (
    <div className="flex w-full flex-col gap-6">
      <AssessmentBriefHeader
        companyName={companyName}
        test={test}
        application={application}
        candidateName={candidateName}
        allowRetake={allowRetake}
        statusLabel={statusLabel}
      />

      <article className="grid w-full items-start gap-6 lg:grid-cols-[minmax(0,62%)_minmax(0,38%)]">
        {/* Left Column (~62%): Proctoring Rules & Technical Info */}
        <section className="flex flex-col overflow-hidden rounded-2xl border border-slate-200/80 bg-white shadow-2xs dark:border-slate-800 dark:bg-slate-900">
          <div className="flex flex-col gap-5 p-5 sm:p-6">
            {test.description ? (
              <p className="text-sm leading-relaxed text-slate-600 dark:text-slate-300">
                {test.description}
              </p>
            ) : null}

            <ProctoringRuleList
              regulations={regulations}
              guidelines={guidelines}
              highlighted={consentError}
              showGuidelinesMobile={showGuidelinesMobile}
              onToggleGuidelinesMobile={() => setShowGuidelinesMobile((v) => !v)}
            />
          </div>
        </section>

        {/* Right Column (~38%, Sticky): ReadinessGateCard */}
        <aside className="flex flex-col gap-4 rounded-2xl border border-slate-200/80 bg-white p-5 shadow-2xs dark:border-slate-800 dark:bg-slate-900 lg:sticky lg:top-6">
          {needsGate ? (
            <div className="flex flex-col gap-4">
              <div className="shrink-0">
                <p className="text-xs font-semibold uppercase tracking-[0.12em] text-[var(--color-primary)]">
                  {t("candidate.assess.invitation.nextStepEyebrow")}
                </p>
                <div className="mt-1 flex items-center justify-between gap-2">
                  <h2 className="text-lg font-semibold">
                    {inProgress
                      ? t("candidate.assess.invitation.continueExamHeading")
                      : allowRetake && done
                        ? t("candidate.assess.invitation.retakeDemoHeading")
                        : t("candidate.assess.invitation.enterExamHeading")}
                  </h2>
                  <HintIcon text={t("candidate.assess.invitation.nextStepDesc")} />
                </div>
              </div>

              {/* Step 1 — ConsentToggle */}
              <div className="space-y-1.5">
                <label
                  htmlFor="accept-rules"
                  className={cn(
                    "flex shrink-0 cursor-pointer items-center justify-between gap-3 rounded-xl border-2 p-3.5 transition-colors",
                    acceptRules
                      ? "border-[var(--color-primary)] bg-[var(--color-primary-subtle)]"
                      : consentError
                        ? "border-rose-400 bg-rose-50/70"
                        : "border-[var(--color-primary)]/45 bg-white shadow-[0_0_0_4px_color-mix(in_srgb,var(--color-primary)_10%,transparent)] hover:border-[var(--color-primary)]",
                  )}
                >
                  <span className="flex min-w-0 items-center gap-3">
                    <span
                      className={cn(
                        "grid size-6 shrink-0 place-items-center rounded-md border-2",
                        acceptRules
                          ? "border-[var(--color-primary)] bg-[var(--color-primary)] text-white"
                          : consentError
                            ? "border-rose-500 bg-white"
                            : "border-[var(--color-primary)] bg-white",
                      )}
                      aria-hidden="true"
                    >
                      {acceptRules ? <Check className="size-4" strokeWidth={3} /> : null}
                    </span>
                    <input
                      id="accept-rules"
                      className="sr-only"
                      type="checkbox"
                      checked={acceptRules}
                      disabled={starting}
                      onChange={(event) => handleToggleConsent(event.target.checked)}
                    />
                    <span className="min-w-0 text-sm font-semibold">
                      {t("candidate.assess.invitation.acceptRulesTitle")}
                    </span>
                  </span>
                  <HintIcon text={t("candidate.assess.invitation.acceptRulesDesc")} />
                </label>
                {consentError && !acceptRules && (
                  <p role="alert" className="text-xs font-medium text-rose-600">
                    {t("candidate.assess.invitation.acceptRulesHint")}
                  </p>
                )}
              </div>

              {/* Step 2 — DeviceCheckPanel & Primary CTA */}
              {acceptRules ? (
                <AssessmentProctorGate
                  busy={starting}
                  label={gateLabel}
                  test={test}
                  applicationId={application.id}
                  onReady={onProctorReady}
                  onRefreshTest={onRefreshTest}
                />
              ) : (
                <button
                  type="button"
                  onClick={() => setConsentError(true)}
                  className="flex min-h-36 w-full flex-col items-center justify-center gap-2 rounded-xl border border-dashed border-slate-300 bg-slate-50/70 px-4 py-6 text-center text-xs text-slate-500 transition-colors hover:border-[var(--color-primary)]/50 hover:text-slate-700 focus-visible:outline focus-visible:outline-2 focus-visible:outline-[var(--color-primary)]"
                >
                  <Lock className="size-5 text-slate-400" aria-hidden="true" />
                  <span className="max-w-xs leading-relaxed">
                    {t("candidate.assess.invitation.gateLockedPlaceholder")}
                  </span>
                </button>
              )}

              {/* Secondary CTA */}
              {done && allowRetake && test.submissionId && (
                <Button variant="secondary" className="w-full shrink-0" disabled={starting} onClick={onContinue}>
                  {t("candidate.assess.invitation.viewPreviousResult")}
                </Button>
              )}
            </div>
          ) : (
            <div className="flex h-full flex-col justify-between gap-4">
              <div>
                <p className="text-xs font-semibold uppercase tracking-[0.12em] text-[var(--color-primary)]">
                  {t("candidate.assess.invitation.nextStepEyebrow")}
                </p>
                <h2 className="mt-1 text-lg font-semibold">{t("candidate.assess.invitation.viewResultHeading")}</h2>
                <p className="mt-2 text-sm text-[var(--color-on-surface-variant)]">
                  {t("candidate.assess.invitation.viewResultDesc")}
                </p>
              </div>
              <Button size="lg" className="w-full" disabled={starting} onClick={onContinue}>
                <ArrowRight className="size-4" aria-hidden="true" />
                {t("candidate.assess.invitation.viewResultButton")}
              </Button>
            </div>
          )}
        </aside>
      </article>
    </div>
  );
}

function AssessmentBriefHeader({
  companyName,
  test,
  application,
  candidateName,
  allowRetake,
  statusLabel,
}: {
  companyName: string;
  test: AvailableAssessment;
  application: ApplicationSummary;
  candidateName: string;
  allowRetake: boolean;
  statusLabel: string;
}) {
  const t = useT();
  const statusTone =
    test.submissionStatus === "GRADED" || test.submissionStatus === "COMPLETED"
      ? "bg-emerald-50 text-emerald-700 border-emerald-200"
      : test.submissionStatus === "IN_PROGRESS"
        ? "bg-blue-50 text-blue-700 border-blue-200"
        : test.submissionStatus === "EXPIRED" || test.submissionStatus === "FAILED"
          ? "bg-rose-50 text-rose-700 border-rose-200"
          : "bg-slate-100 text-slate-700 border-slate-200";

  return (
    <header className="overflow-hidden rounded-3xl border border-[var(--color-border-default)] bg-[linear-gradient(135deg,var(--color-primary-subtle),white_62%)] px-5 py-6 shadow-[var(--shadow-card)] sm:px-7">
      <div className="flex flex-col gap-5 lg:flex-row lg:items-end lg:justify-between">
        <div className="min-w-0 max-w-2xl">
          <div className="flex flex-wrap items-center gap-2.5">
            <Link
              to={`/assessments?applicationId=${application.id}`}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200/80 bg-white/90 px-2.5 py-1 text-xs font-semibold text-slate-700 shadow-2xs transition-colors hover:bg-white hover:text-[var(--color-primary)]"
            >
              <ArrowLeft className="size-3.5" aria-hidden="true" />
              <span>{t("candidate.assess.invitation.backToAssessments")}</span>
            </Link>
            <p className="text-xs font-semibold uppercase tracking-[0.14em] text-[var(--color-primary)]">
              {t("candidate.assess.invitation.eyebrow", { companyName })}
            </p>
            {allowRetake && (
              <span className="inline-flex items-center rounded-full border border-amber-200 bg-amber-50 px-2.5 py-0.5 text-xs font-semibold text-amber-800">
                Thi thử · Không tính điểm tuyển dụng
              </span>
            )}
          </div>
          <h1 className="mt-2 text-2xl font-semibold tracking-tight text-slate-900 sm:text-3xl">{test.title}</h1>
          <p className="mt-2 text-sm text-slate-600">
            {application.jobTitle} · <span className="font-semibold text-slate-900">{candidateName}</span>
          </p>
        </div>

        <dl className="grid grid-cols-3 gap-2 sm:gap-3 lg:shrink-0">
          <Fact
            icon={Clock3}
            label={t("candidate.assess.invitation.durationLabel")}
            value={t("candidate.assess.common.minutes", { count: test.durationMinutes })}
          />
          <Fact
            icon={Trophy}
            label={t("candidate.assess.invitation.passingScoreLabel")}
            value={test.passingScore != null ? String(test.passingScore) : t("candidate.assess.invitation.passingScoreByTest")}
          />
          <div className="flex min-w-0 gap-2.5 rounded-2xl border border-slate-200/70 bg-white/90 px-3.5 py-3 shadow-2xs">
            <ClipboardCheck className="mt-0.5 size-4 shrink-0 text-brand-primary" aria-hidden="true" />
            <div className="min-w-0">
              <dt className="text-[11px] font-medium uppercase tracking-wider text-slate-500">
                {t("candidate.assess.invitation.statusLabel")}
              </dt>
              <dd className="mt-1">
                <span className={cn("inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-semibold", statusTone)}>
                  {statusLabel}
                </span>
              </dd>
            </div>
          </div>
        </dl>
      </div>
    </header>
  );
}

function ProctoringRuleList({
  regulations,
  guidelines,
  highlighted,
  showGuidelinesMobile,
  onToggleGuidelinesMobile,
}: {
  regulations: ReturnType<typeof getAssessmentRegulations>;
  guidelines: ReturnType<typeof getAssessmentGuidelines>;
  highlighted: boolean;
  showGuidelinesMobile: boolean;
  onToggleGuidelinesMobile: () => void;
}) {
  const t = useT();
  const variants: RuleVariant[] = ["critical", "warning", "info"];

  return (
    <div className={cn("flex flex-col gap-4 rounded-xl transition-all", highlighted && "ring-2 ring-rose-300 p-2 -m-2")}>
      <div className="flex flex-col gap-2.5">
        <div className="flex items-center gap-2">
          <Scale className="size-4 text-brand-primary" aria-hidden="true" />
          <h2 className="text-xs font-bold uppercase tracking-wider text-slate-800 dark:text-slate-200">
            {t("candidate.assess.invitation.rulesHeading")}
          </h2>
        </div>
        <ul className="flex flex-col gap-2.5">
          {regulations.map((rule, index) => (
            <ProctoringRuleItem
              key={rule.title}
              icon={regulationIcons[rule.icon]}
              variant={variants[index] ?? "info"}
              title={rule.title}
              body={rule.body}
            />
          ))}
        </ul>
      </div>

      <div className="rounded-xl border border-slate-200/70 bg-indigo-50/40 p-3.5 shadow-2xs dark:border-slate-800 dark:bg-slate-800/30">
        <button
          type="button"
          onClick={onToggleGuidelinesMobile}
          aria-expanded={showGuidelinesMobile}
          className="flex w-full items-center justify-between gap-2 text-sm font-bold text-brand-primary lg:cursor-default"
        >
          <span className="flex items-center gap-2">
            <Info className="size-4" aria-hidden="true" />
            <span>{t("candidate.assess.invitation.guidelinesHeading")}</span>
          </span>
          <ChevronDown
            className={cn("size-4 transition-transform lg:hidden", showGuidelinesMobile && "rotate-180")}
            aria-hidden="true"
          />
        </button>
        <ul className={cn("mt-3 space-y-2.5 text-sm text-slate-600 dark:text-slate-400", !showGuidelinesMobile && "hidden lg:block")}>
          {guidelines.map((item) => (
            <li key={item.id} className="flex items-start gap-2.5 leading-relaxed">
              <span className="mt-2 size-1.5 shrink-0 rounded-full bg-brand-primary" />
              <div>
                <strong className="font-semibold text-slate-900 dark:text-slate-200">{item.title}:</strong>{" "}
                <span>{item.body}</span>
              </div>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}

function ProctoringRuleItem({
  icon: Icon,
  variant,
  title,
  body,
}: {
  icon: LucideIcon;
  variant: RuleVariant;
  title: string;
  body: string;
}) {
  const styles =
    variant === "critical"
      ? "border-rose-200/80 bg-rose-50/50 dark:border-rose-900/50 dark:bg-rose-950/20"
      : variant === "warning"
        ? "border-amber-200/80 bg-amber-50/50 dark:border-amber-900/50 dark:bg-amber-950/20"
        : "border-slate-200/70 bg-slate-50/70 dark:border-slate-800 dark:bg-slate-800/40";
  const iconTone =
    variant === "critical"
      ? "bg-rose-100 text-rose-600"
      : variant === "warning"
        ? "bg-amber-100 text-amber-700"
        : "bg-brand-primary/10 text-brand-primary";
  const BadgeIcon = variant === "critical" ? ShieldAlert : variant === "warning" ? AlertTriangle : Icon;

  return (
    <li className={cn("flex items-start gap-3 rounded-xl border p-3.5 text-sm transition-colors", styles)}>
      <div className={cn("mt-0.5 grid size-8 shrink-0 place-items-center rounded-lg", iconTone)}>
        <BadgeIcon className="size-4" aria-hidden="true" />
      </div>
      <div className="min-w-0 flex-1">
        <p className="font-bold text-slate-900 dark:text-slate-100">{title}</p>
        <p className="mt-1 text-sm leading-relaxed text-slate-600 dark:text-slate-400">{body}</p>
      </div>
    </li>
  );
}

function HintIcon({ text }: { text: string }) {
  return (
    <span
      className="inline-flex shrink-0 cursor-help items-center justify-center text-slate-400 hover:text-[var(--color-primary)]"
      title={text}
      aria-label={text}
    >
      <AlertCircle className="size-4" aria-hidden="true" />
    </span>
  );
}

function Fact({
  icon: Icon,
  label,
  value,
}: {
  icon: LucideIcon;
  label: string;
  value: string;
}) {
  return (
    <div className="flex min-w-0 gap-2.5 rounded-2xl border border-slate-200/70 bg-white/90 px-3.5 py-3 shadow-2xs">
      <Icon className="mt-0.5 size-4 shrink-0 text-brand-primary" aria-hidden="true" />
      <div className="min-w-0">
        <dt className="text-[11px] font-medium uppercase tracking-wider text-slate-500">{label}</dt>
        <dd className="mt-1 truncate text-sm font-bold tabular-nums text-slate-900">{value}</dd>
      </div>
    </div>
  );
}
