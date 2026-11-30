import { Link } from "react-router-dom";
import {
  AppWindow,
  ArrowRight,
  Check,
  ClipboardCheck,
  Clock3,
  ExternalLink,
  Info,
  Monitor,
  Scale,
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
import { AssessmentProctorGate, type ProctorSession } from "./AssessmentProctorGate";
import { getAssessmentGuidelines, getAssessmentRegulations } from "../constants/invitationContent";

const regulationIcons: Record<"tab" | "terminal" | "devices", LucideIcon> = {
  tab: AppWindow,
  terminal: Terminal,
  devices: Monitor,
};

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
  onSelectApplication?: (applicationId: number) => void;
  applications?: ApplicationSummary[];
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
  applications,
  onSelectApplication,
  onRefreshTest,
}: Props) {
  const t = useT();
  const done =
    test.submissionStatus === "GRADED" ||
    test.submissionStatus === "COMPLETED" ||
    test.submissionStatus === "EXPIRED" ||
    test.submissionStatus === "SUBMITTED" ||
    test.submissionStatus === "FAILED";
  const inProgress = test.submissionStatus === "IN_PROGRESS";
  /** Rules + device check always happen here (start, continue, demo retake) — never again on /take. */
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

  return (
    <div className="flex w-full flex-col gap-4">
      {!!applications?.length && applications.length > 1 && onSelectApplication && (
        <label className="flex shrink-0 flex-wrap items-center gap-2 text-sm">
          <span className="font-medium text-slate-700 dark:text-slate-300">{t("candidate.assess.invitation.applicationSelectLabel")}</span>
          <select
            className="min-h-10 min-w-64 flex-1 rounded-xl border border-slate-200 bg-white px-3 text-xs font-medium focus-visible:outline focus-visible:outline-2 focus-visible:outline-brand-primary dark:border-slate-700 dark:bg-slate-800"
            value={application.id}
            disabled={starting}
            onChange={(event) => onSelectApplication(Number(event.target.value))}
          >
            {applications.map((item) => (
              <option key={item.id} value={item.id}>
                {t("candidate.assess.invitation.applicationOption", { jobTitle: item.jobTitle, id: item.id })}
              </option>
            ))}
          </select>
        </label>
      )}

      <article className="grid w-full gap-6 lg:grid-cols-[minmax(0,1.2fr)_minmax(0,0.8fr)] items-start">
        <section className="flex flex-col rounded-2xl border border-slate-200/80 bg-white shadow-2xs dark:border-slate-800 dark:bg-slate-900 overflow-hidden">
          <header className="border-b border-slate-200/80 bg-gradient-to-br from-indigo-50/60 via-white to-white p-5 sm:p-6 dark:border-slate-800 dark:from-slate-800/50 dark:to-slate-900">
            <div className="flex items-start gap-3.5">
              <span className="grid size-11 shrink-0 place-items-center rounded-xl bg-brand-primary text-white shadow-sm">
                <ClipboardCheck className="size-5" aria-hidden="true" />
              </span>
              <div className="min-w-0 flex-1">
                <p className="text-[11px] font-bold uppercase tracking-wider text-brand-primary">
                  {t("candidate.assess.invitation.eyebrow", { companyName })}
                </p>
                <h1 className="mt-1 text-lg font-bold text-slate-900 dark:text-white sm:text-xl">{test.title}</h1>
                <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                  {application.jobTitle} · <span className="font-semibold text-slate-700 dark:text-slate-200">{candidateName}</span>
                </p>
              </div>
            </div>
            <dl className="mt-4 grid grid-cols-3 gap-2.5">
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
              <Fact icon={ClipboardCheck} label={t("candidate.assess.invitation.statusLabel")} value={statusLabel} />
            </dl>
          </header>

          <div className="flex flex-col gap-5 p-5 sm:p-6">
            <div className="flex flex-col gap-5">
              {test.description ? (
                <p className="text-xs leading-relaxed text-slate-600 dark:text-slate-300">
                  {test.description}
                </p>
              ) : null}

              <div className="flex flex-col gap-2.5">
                <div className="flex items-center gap-2">
                  <Scale className="size-4 text-brand-primary" aria-hidden="true" />
                  <h2 className="text-xs font-bold uppercase tracking-wider text-slate-800 dark:text-slate-200">{t("candidate.assess.invitation.rulesHeading")}</h2>
                </div>
                <ul className="flex flex-col gap-2.5">
                  {regulations.map((rule) => {
                    const Icon = regulationIcons[rule.icon];
                    return (
                      <li
                        key={rule.title}
                        className="flex items-start gap-3 rounded-xl border border-slate-200/70 bg-slate-50/70 p-3 text-xs transition-colors dark:border-slate-800 dark:bg-slate-800/40"
                      >
                        <div className="mt-0.5 grid size-7 shrink-0 place-items-center rounded-lg bg-brand-primary/10 text-brand-primary dark:bg-brand-primary/20">
                          <Icon className="size-3.5" aria-hidden="true" />
                        </div>
                        <div className="min-w-0 flex-1">
                          <p className="font-bold text-slate-900 dark:text-slate-100">{rule.title}</p>
                          <p className="mt-0.5 text-xs leading-relaxed text-slate-600 dark:text-slate-400">{rule.body}</p>
                        </div>
                      </li>
                    );
                  })}
                </ul>
              </div>

              <div className="rounded-xl border border-slate-200/70 bg-indigo-50/40 p-4 shadow-2xs dark:border-slate-800 dark:bg-slate-800/30">
                <div className="mb-2 flex items-center gap-2 text-xs font-bold text-brand-primary">
                  <Info className="size-4" aria-hidden="true" />
                  <span>{t("candidate.assess.invitation.guidelinesHeading")}</span>
                </div>
                <ul className="space-y-2 text-xs text-slate-600 dark:text-slate-400">
                  {guidelines.map((item) => (
                    <li key={item.id} className="flex items-start gap-2 leading-relaxed">
                      <span className="mt-1.5 size-1.5 shrink-0 rounded-full bg-brand-primary" />
                      <div>
                        <strong className="font-bold text-slate-900 dark:text-slate-200">{item.title}:</strong>{" "}
                        {item.body}
                      </div>
                    </li>
                  ))}
                </ul>
              </div>
            </div>

            <footer className="flex shrink-0 items-center justify-between gap-3 border-t border-slate-100 dark:border-slate-800 pt-3.5 text-xs text-slate-500">
              <span className="font-medium text-slate-600 dark:text-slate-400">{application.jobTitle}</span>
              <Link
                className="inline-flex items-center gap-1 font-semibold text-brand-primary hover:underline"
                to={`/applications/${application.id}`}
              >
                {t("candidate.assess.invitation.applicationDetailLink")}
                <ExternalLink className="size-3.5" aria-hidden="true" />
              </Link>
            </footer>
          </div>
        </section>

        <aside className="sticky top-6 flex flex-col gap-4 rounded-2xl border border-slate-200/80 bg-white p-5 shadow-2xs dark:border-slate-800 dark:bg-slate-900">
          {needsGate ? (
            <div className="flex flex-col gap-4">
              <div className="shrink-0">
                <p className="text-xs font-semibold uppercase tracking-[0.12em] text-[var(--color-primary)]">
                  {t("candidate.assess.invitation.nextStepEyebrow")}
                </p>
                <h2 className="mt-1 text-lg font-semibold">
                  {inProgress
                    ? t("candidate.assess.invitation.continueExamHeading")
                    : allowRetake && done
                      ? t("candidate.assess.invitation.retakeDemoHeading")
                      : t("candidate.assess.invitation.enterExamHeading")}
                </h2>
                <p className="mt-1 text-sm text-[var(--color-on-surface-variant)]">
                  {t("candidate.assess.invitation.nextStepDesc")}
                </p>
              </div>

              <label
                htmlFor="accept-rules"
                className={`flex shrink-0 cursor-pointer items-start gap-3 rounded-2xl border-2 p-3.5 sm:p-4 transition-colors ${acceptRules
                  ? "border-[var(--color-primary)] bg-[var(--color-primary-subtle)]"
                  : "border-[var(--color-primary)]/45 bg-white shadow-[0_0_0_4px_color-mix(in_srgb,var(--color-primary)_12%,transparent)] hover:border-[var(--color-primary)]"
                  }`}
              >
                <span
                  className={`mt-0.5 grid size-6 shrink-0 place-items-center rounded-md border-2 ${acceptRules
                    ? "border-[var(--color-primary)] bg-[var(--color-primary)] text-white"
                    : "border-[var(--color-primary)] bg-white"
                    }`}
                  aria-hidden="true"
                >
                  {acceptRules ? <Check className="size-4" strokeWidth={3} /> : null}
                </span>
                <input
                  id="accept-rules"
                  className="sr-only"
                  type="checkbox"
                  checked={acceptRules}
                  onChange={(event) => onAcceptRulesChange(event.target.checked)}
                />
                <span className="min-w-0">
                  <span className="block font-semibold">{t("candidate.assess.invitation.acceptRulesTitle")}</span>
                  <span className="mt-1 block text-sm text-[var(--color-on-surface-variant)]">
                    {t("candidate.assess.invitation.acceptRulesDesc")}
                  </span>
                  {!acceptRules && (
                    <span className="mt-1.5 block text-sm font-semibold text-[var(--color-primary)]">
                      {t("candidate.assess.invitation.acceptRulesHint")}
                    </span>
                  )}
                </span>
              </label>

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
                <div className="flex min-h-40 items-center justify-center rounded-xl border border-dashed border-[var(--color-border-default)] bg-white/70 px-4 py-8 text-center text-sm text-[var(--color-on-surface-variant)]">
                  {t("candidate.assess.invitation.gateLockedPlaceholder")}
                </div>
              )}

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
    <div className="flex min-w-0 gap-2.5 rounded-xl border border-slate-200/60 bg-white p-2.5 shadow-2xs dark:border-slate-700 dark:bg-slate-800/80">
      <Icon className="mt-0.5 size-4 shrink-0 text-brand-primary" aria-hidden="true" />
      <div className="min-w-0">
        <dt className="text-[10px] font-medium text-slate-400 dark:text-slate-500 uppercase tracking-wider">{label}</dt>
        <dd className="truncate text-xs font-bold text-slate-900 dark:text-white mt-0.5">{value}</dd>
      </div>
    </div>
  );
}
