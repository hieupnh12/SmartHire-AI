import { useMemo } from "react";
import { useQueries, useQuery } from "@tanstack/react-query";
import { useNavigate, useSearchParams } from "react-router-dom";
import {
  ArrowRight,
  CheckCircle2,
  ClipboardCheck,
  Clock3,
  CalendarClock,
  FileSearch,
  FlaskConical,
  Play,
  RefreshCw,
  RotateCcw,
  ShieldCheck,
  Sparkles,
  Trophy,
} from "lucide-react";
import type { AvailableAssessment, SubmissionStatus } from "@/api/types/assessment";
import type { ApplicationSummary } from "@/api/types/applicant";
import { applicantApi } from "@/api/tenant/applicantApi";
import { assessmentApi } from "@/api/tenant/assessmentApi";
import { Button } from "@/components/ux/Button";
import { LoadingState, SkeletonCard } from "@/components/ux/Skeleton";
import { getAssessmentStatusLabel } from "@/components/ux/assessmentUi";
import { useT, type TranslateFn } from "@/i18n";
import { getApiErrorMessage } from "@/lib/axios";
import { queryKeys } from "@/lib/query-keys";
import { isDemoAssessmentTitle, shortAssessmentTitle } from "@/lib/assessmentTitle";

type Invitation = {
  application: ApplicationSummary;
  test: AvailableAssessment;
};

const STATUS_TONE: Record<string, string> = {
  NOT_STARTED: "bg-slate-100 text-slate-700",
  IN_PROGRESS: "bg-violet-50 text-violet-700",
  SUBMITTED: "bg-cyan-50 text-cyan-700",
  GRADED: "bg-emerald-50 text-emerald-700",
  EXPIRED: "bg-red-50 text-red-700",
};

export function AssessmentsPage() {
  const t = useT();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const filterAppId = Number(params.get("applicationId")) || 0;

  const applications = useQuery({
    queryKey: [...queryKeys.assessments.all(), "applications"],
    queryFn: applicantApi.mine,
    refetchInterval: 5_000,
  });
  const eligible = useMemo(
    () =>
      (applications.data?.data ?? []).filter(
        (a) =>
          !a.archived &&
          (!a.workflowSteps || a.workflowSteps.length === 0 || a.workflowSteps.some((s) => s.stageCode === "ASSESSMENT")) &&
          (a.status === "ASSESSMENT" || a.status === "INTERVIEW" || a.status === "HUMAN_INTERVIEW" || a.status === "OFFER" || a.status === "HIRED" || a.status === "REJECTED" || a.status === "FAILED"),
      ),
    [applications.data?.data],
  );

  const testQueries = useQueries({
    queries: eligible.map((app) => ({
      queryKey: queryKeys.assessments.available(app.id),
      queryFn: () => assessmentApi.available(app.id).catch(() => []),
      refetchInterval: 5_000,
    })),
  });

  const invitations = useMemo(() => {
    const rows: Invitation[] = [];
    eligible.forEach((application, index) => {
      for (const test of testQueries[index]?.data ?? []) {
        rows.push({ application, test });
      }
    });
    return filterAppId > 0 ? rows.filter((row) => row.application.id === filterAppId) : rows;
  }, [eligible, testQueries, filterAppId]);

  const officialInvitations = useMemo(
    () => invitations.filter((item) => !isDemoAssessmentTitle(item.test.title)),
    [invitations],
  );
  const practiceInvitations = useMemo(
    () => invitations.filter((item) => isDemoAssessmentTitle(item.test.title)),
    [invitations],
  );
  const practiceItem = practiceInvitations[0] ?? null;

  const testsLoading = eligible.length > 0 && testQueries.some((q) => q.isPending);
  const testsError = testQueries.find((q) => q.isError)?.error ?? null;

  const ready = officialInvitations.filter((item) => {
    const status = item.test.submissionStatus;
    return !status || status === "NOT_STARTED" || status === "IN_PROGRESS";
  }).length;
  const completed = officialInvitations.filter((item) =>
    ["SUBMITTED", "COMPLETED", "GRADED", "FAILED", "EXPIRED"].includes(item.test.submissionStatus ?? ""),
  ).length;

  const openInvitation = (invitation: Invitation) => {
    const { test, application } = invitation;
    navigate(`/assessments/${test.id}/invite?applicationId=${application.id}`);
  };

  const openAction = (invitation: Invitation) => {
    const { test } = invitation;
    const done =
      test.submissionStatus === "SUBMITTED" ||
      test.submissionStatus === "COMPLETED" ||
      test.submissionStatus === "GRADED" ||
      test.submissionStatus === "FAILED" ||
      test.submissionStatus === "EXPIRED";
    const demo = isDemoAssessmentTitle(test.title);
    // Result only: open take. Start / continue always goes through invite (rules + device check).
    if (done && !demo && test.submissionId) {
      navigate(`/assessments/${test.submissionId}/take`);
      return;
    }
    openInvitation(invitation);
  };

  return (
    <section className="space-y-5 text-[var(--color-on-surface)]" aria-labelledby="assessments-title">
      <header className="overflow-hidden rounded-2xl border border-[var(--color-border-default)] bg-[linear-gradient(135deg,var(--color-primary-subtle),white_62%)] px-5 py-4 shadow-[var(--shadow-card)] sm:px-6 sm:py-5">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
          <div className="min-w-0">
            <p className="text-xs font-semibold uppercase tracking-[0.14em] text-[var(--color-primary)]">
              {t("candidate.assess.assessmentsList.eyebrow")}
            </p>
            <h1 id="assessments-title" className="mt-1 text-2xl font-semibold tracking-tight sm:text-3xl">
              {t("candidate.assess.assessmentsList.title")}
            </h1>
          </div>
          <div className="grid grid-cols-3 gap-2 sm:gap-3">
            <Metric value={officialInvitations.length} label={t("candidate.assess.assessmentsList.metricInvitations")} />
            <Metric value={ready} label={t("candidate.assess.assessmentsList.metricReady")} />
            <Metric value={completed} label={t("candidate.assess.assessmentsList.metricCompleted")} />
          </div>
        </div>
      </header>

      <div className="inline-flex max-w-full items-start gap-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs sm:items-center">
        <ShieldCheck className="mt-0.5 size-4 shrink-0 text-red-600 sm:mt-0" aria-hidden="true" />
        <p className="leading-5 text-red-800">
          <strong className="font-semibold text-red-700">{t("candidate.assess.assessmentsList.beforeStartStrong")}</strong>{" "}
          {t("candidate.assess.assessmentsList.beforeStartBody")}
        </p>
      </div>

      {(applications.isError || testsError) && (
        <div
          role="alert"
          className="rounded-2xl border border-[var(--color-error-container)] bg-[var(--color-error-container)] p-5"
        >
          <p className="text-sm text-[var(--color-on-error-container)]">
            {getApiErrorMessage(applications.error ?? testsError)}
          </p>
          <Button
            className="mt-4"
            variant="secondary"
            onClick={() => {
              void applications.refetch();
              void Promise.all(testQueries.map((q) => q.refetch()));
            }}
          >
            <RefreshCw className="size-4" aria-hidden="true" />
            {t("candidate.assess.common.retry")}
          </Button>
        </div>
      )}

      {(applications.isPending || testsLoading) && (
        <LoadingState className="grid gap-4 lg:grid-cols-2" label={t("candidate.assess.assessmentsList.loadingLabel")}>
          {[0, 1, 2, 3].map((item) => (
            <SkeletonCard key={item} className="min-h-72" />
          ))}
        </LoadingState>
      )}

      {!applications.isPending && !testsLoading && (
        <div className="space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="flex items-center gap-2 text-lg font-bold tracking-tight sm:text-xl">
              <ClipboardCheck className="size-5 text-[var(--color-primary)]" aria-hidden="true" />
              {t("candidate.assess.assessmentsList.officialSectionTitle")}
              <span className="rounded-full bg-[var(--color-surface-container)] px-2.5 py-0.5 text-xs font-semibold text-[var(--color-on-surface-variant)]">
                {officialInvitations.length}
              </span>
            </h2>
          </div>

          <div
            className={
              practiceItem
                ? `grid gap-5 lg:grid-cols-[minmax(0,1fr)_320px] xl:grid-cols-[minmax(0,1fr)_340px] ${
                    officialInvitations.length <= 1 ? "items-stretch" : "items-start"
                  }`
                : ""
            }
          >
            <div className="min-w-0">
              {officialInvitations.length === 0 ? (
                <div className="flex h-full items-start gap-4 rounded-2xl border border-dashed border-[var(--color-border-default)] bg-white p-6 shadow-[var(--shadow-card)]">
                  <div className="grid size-12 shrink-0 place-items-center rounded-xl bg-[var(--color-surface-container-low)] text-[var(--color-on-surface-variant)]">
                    <ClipboardCheck className="size-6 text-[var(--color-primary)]" aria-hidden="true" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="font-semibold text-[var(--color-on-surface)]">
                      {t("candidate.assess.assessmentsList.officialEmptyTitle")}
                    </p>
                    <p className="mt-1 text-sm leading-relaxed text-[var(--color-on-surface-variant)]">
                      {t("candidate.assess.assessmentsList.officialEmptyDesc")}
                    </p>
                  </div>
                </div>
              ) : (
                <div
                  className={`grid gap-4 ${
                    officialInvitations.length === 1
                      ? "h-full grid-cols-1"
                      : practiceItem
                        ? "grid-cols-1 xl:grid-cols-2"
                        : "grid-cols-1 lg:grid-cols-2"
                  }`}
                >
                  {officialInvitations.map((invitation) => (
                    <AssessmentCard
                      key={`${invitation.application.id}-${invitation.test.id}`}
                      invitation={invitation}
                      onAction={() => openAction(invitation)}
                    />
                  ))}
                </div>
              )}
            </div>

            {practiceItem && (
              <aside
                className={`min-w-0 ${officialInvitations.length > 1 ? "lg:sticky lg:top-24" : "flex"}`}
                aria-labelledby="practice-assessment-title"
              >
                <section className="flex w-full flex-col justify-between overflow-hidden rounded-2xl border border-sky-200/90 bg-[linear-gradient(155deg,rgba(224,242,254,0.65),white_58%)] p-4 shadow-[var(--shadow-card)] transition-[box-shadow,border-color] hover:border-sky-300 sm:p-5">
                  <div>
                    <div className="flex items-start gap-3">
                      <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-sky-600 text-white shadow-xs">
                        <Sparkles className="size-5" aria-hidden="true" />
                      </span>
                      <div className="min-w-0 flex-1">
                        <span className="inline-flex items-center gap-1 rounded-full bg-sky-100 px-2.5 py-0.5 text-[11px] font-semibold text-sky-800">
                          <FlaskConical className="size-3" aria-hidden="true" />
                          {t("candidate.assess.assessmentsList.practiceBadge")}
                        </span>
                        <h2 id="practice-assessment-title" className="mt-1.5 text-base font-bold leading-snug text-slate-900">
                          {shortAssessmentTitle(practiceItem.application.jobTitle, practiceItem.test.title)}
                        </h2>
                      </div>
                    </div>

                    <p className="mt-2.5 text-xs leading-5 text-slate-600">
                      {t("candidate.assess.assessmentsList.practiceDesc")}
                    </p>

                    <div className="mt-3.5 space-y-1.5 rounded-xl border border-sky-100 bg-white/85 px-3 py-2.5 text-xs font-medium text-slate-600">
                      <div className="flex items-center gap-2">
                        <Clock3 className="size-3.5 shrink-0 text-sky-600" aria-hidden="true" />
                        <span>{t("candidate.assess.common.minutes", { count: practiceItem.test.durationMinutes })}</span>
                      </div>
                      <div className="flex items-center gap-2">
                        <CheckCircle2 className="size-3.5 shrink-0 text-emerald-600" aria-hidden="true" />
                        <span>{t("candidate.assess.assessmentsList.practiceSkills")}</span>
                      </div>
                      <div className="flex items-center gap-2">
                        <RotateCcw className="size-3.5 shrink-0 text-indigo-600" aria-hidden="true" />
                        <span>{t("candidate.assess.assessmentsList.practiceUnlimited")}</span>
                      </div>
                    </div>
                  </div>

                  <Button
                    size="sm"
                    className="mt-4 w-full bg-sky-600 text-white shadow-xs hover:bg-sky-700"
                    onClick={() => openAction(practiceItem)}
                  >
                    {practiceItem.test.submissionStatus === "IN_PROGRESS" ? (
                      <>
                        <ArrowRight className="size-3.5" aria-hidden="true" />
                        {t("candidate.assess.assessmentsList.actionContinue")}
                      </>
                    ) : practiceItem.test.submissionStatus &&
                      ["SUBMITTED", "COMPLETED", "GRADED", "FAILED", "EXPIRED"].includes(
                        practiceItem.test.submissionStatus,
                      ) ? (
                      <>
                        <RotateCcw className="size-3.5" aria-hidden="true" />
                        {t("candidate.assess.assessmentsList.actionRetake")}
                      </>
                    ) : (
                      <>
                        <Play className="size-3.5" aria-hidden="true" />
                        {t("candidate.assess.assessmentsList.practiceStart")}
                      </>
                    )}
                  </Button>
                </section>
              </aside>
            )}
          </div>
        </div>
      )}
    </section>
  );
}

function AssessmentCard({
  invitation,
  onAction,
}: {
  invitation: Invitation;
  onAction: () => void;
}) {
  const t = useT();
  const { application, test } = invitation;
  const status = (test.submissionStatus ?? "NOT_STARTED") as SubmissionStatus | "NOT_STARTED";
  const statusLabel = getAssessmentStatusLabel(status, t);
  const demo = isDemoAssessmentTitle(test.title);
  const action = actionLabel(status, demo, t);

  return (
    <article className="flex min-w-0 flex-col overflow-hidden rounded-2xl border border-[var(--color-border-default)] bg-white shadow-[var(--shadow-card)] transition-[border-color,box-shadow] hover:border-[var(--color-primary)]/30 hover:shadow-[var(--shadow-ambient)]">
      <div className="flex-1 p-5 sm:p-6">
        <div className="flex items-start gap-4">
          <span className="grid size-12 shrink-0 place-items-center rounded-xl bg-[var(--color-primary-subtle)] text-[var(--color-primary)]">
            <ClipboardCheck className="size-6" aria-hidden="true" />
          </span>
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div className="min-w-0">
                <p className="text-xs font-semibold uppercase tracking-wide text-[var(--color-primary)]">
                  {t("candidate.assess.assessmentsList.cardEyebrow")}
                </p>
                <h2 className="mt-1 break-words text-lg font-semibold leading-6">
                  {shortAssessmentTitle(application.jobTitle, test.title)}
                </h2>
                <p className="mt-1 truncate text-xs text-[var(--color-on-surface-variant)]">
                  {application.jobTitle}
                </p>
              </div>
              <span
                className={`whitespace-nowrap rounded-full px-2.5 py-1 text-xs font-semibold ${STATUS_TONE[status] ?? STATUS_TONE.NOT_STARTED}`}
              >
                {statusLabel}
              </span>
            </div>
          </div>
        </div>

        <div className="mt-5 grid gap-3 rounded-xl bg-[var(--color-surface-alt)] p-4 text-sm sm:grid-cols-2">
          <Fact
            icon={Clock3}
            label={t("candidate.assess.assessmentsList.durationLabel")}
            value={t("candidate.assess.common.minutes", { count: test.durationMinutes })}
          />
          <Fact
            icon={Trophy}
            label={t("candidate.assess.assessmentsList.passingScoreLabel")}
            value={test.passingScore != null ? String(test.passingScore) : t("candidate.assess.assessmentsList.passingScoreByTest")}
          />
          <Fact icon={FileSearch} label={t("candidate.assess.assessmentsList.applicationLabel")} value={`#${application.id}`} />
          <Fact
            icon={ClipboardCheck}
            label={t("candidate.assess.assessmentsList.statusLabel")}
            value={statusLabel}
          />
          {test.displayTimeNote ? (
            <div className="sm:col-span-2">
              <Fact
                icon={CalendarClock}
                label="Thời gian / Hạn tham gia"
                value={test.displayTimeNote}
              />
            </div>
          ) : null}
        </div>

        {test.description ? (
          <p className="mt-4 line-clamp-3 text-xs leading-5 text-[var(--color-on-surface-variant)]">
            {test.description}
          </p>
        ) : null}
      </div>

      <div className="flex flex-col gap-3 border-t border-[var(--color-border-default)] bg-[var(--color-surface-alt)] px-5 py-3 sm:flex-row sm:items-center sm:justify-between sm:px-6">
        <span className="text-xs text-[var(--color-on-surface-variant)]">
          {status === "NOT_STARTED" || !test.submissionStatus
            ? t("candidate.assess.assessmentsList.footerNotStarted")
            : status === "IN_PROGRESS"
              ? t("candidate.assess.assessmentsList.footerInProgress")
              : t("candidate.assess.assessmentsList.footerDone")}
        </span>
        <button
          type="button"
          onClick={onAction}
          className="inline-flex min-h-10 cursor-pointer items-center justify-center gap-2 rounded-xl bg-[var(--color-primary)] px-4 text-sm font-semibold text-white hover:bg-[var(--color-primary-hover)]"
        >
          {action}
          <ArrowRight className="size-4" aria-hidden="true" />
        </button>
      </div>
    </article>
  );
}

function Metric({ value, label }: { value: number; label: string }) {
  return (
    <div className="min-w-20 rounded-2xl border border-[var(--color-primary)]/15 bg-white/80 px-3 py-3 text-center">
      <strong className="block text-xl text-[var(--color-primary)]">{value}</strong>
      <span className="mt-0.5 block text-[10px] font-medium text-[var(--color-on-surface-variant)] sm:text-xs">
        {label}
      </span>
    </div>
  );
}

function Fact({
  icon: Icon,
  label,
  value,
}: {
  icon: typeof Clock3;
  label: string;
  value: string;
}) {
  return (
    <div className="flex gap-2">
      <Icon className="mt-0.5 size-4 shrink-0 text-[var(--color-primary)]" aria-hidden="true" />
      <div>
        <p className="text-xs text-[var(--color-on-surface-variant)]">{label}</p>
        <p className="mt-0.5 font-medium">{value}</p>
      </div>
    </div>
  );
}

function actionLabel(status: SubmissionStatus | "NOT_STARTED", demo: boolean, t: TranslateFn) {
  if (status === "IN_PROGRESS") return t("candidate.assess.assessmentsList.actionContinue");
  if (
    status === "SUBMITTED" ||
    status === "COMPLETED" ||
    status === "GRADED" ||
    status === "FAILED" ||
    status === "EXPIRED"
  ) {
    return demo
      ? t("candidate.assess.assessmentsList.actionRetake")
      : t("candidate.assess.assessmentsList.actionViewResult");
  }
  return t("candidate.assess.assessmentsList.actionViewInvitation");
}
