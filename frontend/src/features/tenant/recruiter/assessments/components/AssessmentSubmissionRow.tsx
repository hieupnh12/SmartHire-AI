import { CheckCircle2, Clock3, Eye, Pencil, ShieldAlert, Video } from "lucide-react";
import type { SubmissionStatus, SubmissionSummary } from "@/api/types/assessment";
import {
  formatDate as fmtLocaleDate,
  formatDateTime as fmtLocaleDateTime,
  formatTime as fmtLocaleTime,
  useLocale,
  useT,
  type Locale,
  type TranslateFn,
} from "@/i18n";
import { isDemoAssessmentTitle } from "@/lib/assessmentTitle";
import { cn } from "@/lib/utils";

const FINISHED_SUBMISSION_STATUSES = new Set<SubmissionStatus>([
  "SUBMITTED",
  "PENDING",
  "GRADING",
  "COMPLETED",
  "GRADED",
  "FAILED",
  "EXPIRED",
]);

export function isProctorSessionFinished(row: SubmissionSummary) {
  return Boolean(row.submittedAt) || FINISHED_SUBMISSION_STATUSES.has(row.status) || Boolean(row.proctorTerminatedReason);
}

export function canWatchProctorCamera(row: SubmissionSummary) {
  return (
    !isProctorSessionFinished(row) &&
    (row.strictProctorEnabled || row.proctorCandidateReady || row.proctorApproved || row.status === "IN_PROGRESS")
  );
}

function formatTime(iso: string | null, locale: Locale, t: TranslateFn) {
  if (!iso) return t("recruiter.assessments.common.dash");
  return fmtLocaleTime(iso, { hour: "2-digit", minute: "2-digit" }, locale);
}

function formatDate(iso: string | null, locale: Locale) {
  if (!iso) return "";
  return fmtLocaleDate(iso, { day: "2-digit", month: "2-digit", year: "numeric" }, locale);
}

function isSameDay(iso1: string | null, iso2: string | null) {
  if (!iso1 || !iso2) return true;
  const d1 = new Date(iso1);
  const d2 = new Date(iso2);
  return d1.getFullYear() === d2.getFullYear() && d1.getMonth() === d2.getMonth() && d1.getDate() === d2.getDate();
}

function computeDuration(startedAt: string | null, submittedAt: string | null, t: TranslateFn): string | null {
  if (!startedAt || !submittedAt) return null;
  const diffMs = new Date(submittedAt).getTime() - new Date(startedAt).getTime();
  if (diffMs <= 0) return null;
  const totalMinutes = Math.round(diffMs / 60000);
  if (totalMinutes < 60) return `${Math.max(1, totalMinutes)} ${t("recruiter.assessments.common.minutesUnit")}`;
  const hours = Math.floor(totalMinutes / 60);
  const mins = totalMinutes % 60;
  return mins > 0
    ? t("recruiter.assessments.common.hoursMinutesShort", { hours, mins })
    : t("recruiter.assessments.submissions.durationHours", { hours });
}

function formatRemaining(seconds: number, t: TranslateFn) {
  const minutes = Math.floor(seconds / 60);
  return minutes > 0
    ? t("recruiter.assessments.submissions.remainingMinutes", { minutes })
    : t("recruiter.assessments.submissions.remainingSeconds", { seconds });
}

function initials(name: string | null | undefined) {
  const parts = (name ?? "").trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "—";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0] ?? ""}${parts[parts.length - 1][0] ?? ""}`.toUpperCase();
}

function statusMeta(status: SubmissionStatus, t: TranslateFn) {
  switch (status) {
    case "GRADED":
    case "COMPLETED":
      return {
        label: t("recruiter.assessments.submissions.status.GRADED"),
        badge: "bg-emerald-50 text-emerald-700 border border-emerald-200/70 dark:bg-emerald-950/40 dark:text-emerald-300 dark:border-emerald-800/40",
        dot: "bg-emerald-500",
      };
    case "SUBMITTED":
    case "PENDING":
    case "GRADING":
      return {
        label: t("recruiter.assessments.submissions.status.SUBMITTED"),
        badge: "bg-[var(--color-primary-soft)] text-[var(--color-primary-hover)] border border-[var(--color-primary)]/20",
        dot: "bg-[var(--color-primary)]",
      };
    case "IN_PROGRESS":
      return {
        label: t("recruiter.assessments.submissions.status.IN_PROGRESS"),
        badge: "bg-sky-50 text-sky-700 border border-sky-200/70 dark:bg-sky-950/40 dark:text-sky-300 dark:border-sky-800/40",
        dot: "bg-sky-500 animate-pulse",
      };
    case "NOT_STARTED":
      return {
        label: t("recruiter.assessments.submissions.status.NOT_STARTED"),
        badge: "bg-slate-100 text-slate-700 border border-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:border-slate-700",
        dot: "bg-slate-400",
      };
    case "EXPIRED":
    case "FAILED":
      return {
        label: t(
          status === "EXPIRED"
            ? "recruiter.assessments.submissions.status.EXPIRED"
            : "recruiter.assessments.submissions.status.CANCELLED",
        ),
        badge: "bg-rose-50 text-rose-700 border border-rose-200/70 dark:bg-rose-950/40 dark:text-rose-300 dark:border-rose-800/40",
        dot: "bg-rose-500",
      };
    default:
      return {
        label: t("recruiter.assessments.submissions.status.CANCELLED"),
        badge: "bg-slate-100 text-slate-600 border border-slate-200 dark:bg-slate-800 dark:text-slate-400 dark:border-slate-700",
        dot: "bg-slate-400",
      };
  }
}

function StatusBadge({ status }: { status: SubmissionStatus }) {
  const t = useT();
  const meta = statusMeta(status, t);
  return (
    <span className={cn("inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-semibold", meta.badge)}>
      <span className={cn("size-1.5 rounded-full", meta.dot)} />
      {meta.label}
    </span>
  );
}

export function AssessmentSubmissionRow({
  row,
  attemptInfo,
  violationsCount = 0,
  density,
  onPrefetch,
  onReview,
  onWatchCamera,
  onApproveProctor,
  onTerminateProctor,
}: {
  row: SubmissionSummary;
  attemptInfo?: { attempt: number; totalAttempts: number };
  violationsCount?: number;
  density: "compact" | "normal";
  onPrefetch?: () => void;
  onReview: () => void;
  onWatchCamera?: (id: number) => void;
  onApproveProctor?: (id: number) => void;
  onTerminateProctor?: (id: number) => void;
}) {
  const t = useT();
  const locale = useLocale();
  const inProgress = row.status === "IN_PROGRESS";
  const isNotStarted = row.status === "NOT_STARTED";
  const isProctorTerminated = Boolean(row.proctorTerminatedReason);
  const isPendingGrading =
    !isProctorTerminated && (row.status === "SUBMITTED" || (!inProgress && !isNotStarted && row.score == null));
  const canReview =
    ["SUBMITTED", "GRADED", "COMPLETED", "EXPIRED", "FAILED", "GRADING", "PENDING"].includes(row.status) ||
    isProctorTerminated ||
    row.submittedAt != null;
  const durationText = computeDuration(row.startedAt, row.submittedAt, t);
  const sameDay = isSameDay(row.startedAt, row.submittedAt);

  const padY = density === "compact" ? "py-1.5" : "py-3.5";

  return (
    <tr
      className="group transition-colors hover:bg-slate-50/70 dark:hover:bg-slate-800/30"
      onMouseEnter={onPrefetch}
    >
      {/* 1. Candidate Info */}
      <td className={cn("px-4", padY)}>
        <div className="flex items-center gap-2.5 min-w-0">
          <div
            className={cn(
              "grid shrink-0 place-items-center rounded-full bg-[var(--color-primary-subtle)] font-bold text-[var(--color-primary)]",
              density === "compact" ? "size-6.5 text-[10px]" : "size-8.5 text-xs",
            )}
          >
            {initials(row.candidateName)}
          </div>
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-1.5 flex-wrap">
              <span
                className={cn(
                  "font-semibold text-slate-900 dark:text-slate-100",
                  density === "compact" ? "text-xs" : "text-[13.5px]",
                )}
                title={row.candidateName}
              >
                {row.candidateName}
              </span>
              {(violationsCount > 0 || row.proctorTerminatedReason) && (
                <span
                  className="inline-flex shrink-0 items-center justify-center size-5 rounded-full bg-rose-100 text-rose-600 border border-rose-300 dark:bg-rose-950 dark:border-rose-900 dark:text-rose-400"
                  title={row.proctorTerminatedReason || `${violationsCount} cảnh báo gian lận (đổi tab / rời màn hình)`}
                  aria-label={row.proctorTerminatedReason ? "Đình chỉ gian lận" : `${violationsCount} cảnh báo gian lận`}
                >
                  <ShieldAlert className="size-3" />
                </span>
              )}
              {row.screenRecordingUrl && (
                <span
                  className="inline-flex items-center gap-1 rounded-full bg-blue-50 text-blue-700 border border-blue-200 px-1.5 py-0.2 text-[10px] font-semibold dark:bg-blue-950/40 dark:border-blue-800 dark:text-blue-300"
                  title="Có video quay màn hình bài làm"
                >
                  <Video className="size-2.5" />
                  Video
                </span>
              )}
            </div>
            <span
              className={cn(
                "block truncate text-slate-500 dark:text-slate-400",
                density === "compact" ? "text-[11px]" : "text-xs mt-0.5",
              )}
              title={row.candidateEmail}
            >
              {row.candidateEmail}
            </span>
          </div>
        </div>
      </td>

      {/* 2. Assessment Name & Attempt / Retry Badge */}
      <td className={cn("px-4", padY)}>
        <div className="flex flex-col min-w-0">
          <div className="flex items-center gap-1.5 min-w-0">
            <span
              className={cn(
                "truncate font-medium text-slate-900 dark:text-slate-100",
                density === "compact" ? "text-xs" : "text-sm",
              )}
              title={row.testTitle}
            >
              {row.testTitle}
            </span>
            {isDemoAssessmentTitle(row.testTitle) && (
              <span className="shrink-0 rounded bg-sky-100 px-1.5 py-0.5 text-[10px] font-bold text-sky-700">
                Thi thử
              </span>
            )}
          </div>
          <div className={cn("flex items-center gap-1.5", density === "compact" ? "text-[10px]" : "mt-0.5 text-[11px]")}>
            <span className="font-mono text-slate-400 dark:text-slate-500">ASM-{row.testId}</span>
            <span className="text-slate-300 dark:text-slate-600">•</span>
            {attemptInfo && attemptInfo.totalAttempts > 1 ? (
              <span className="inline-flex items-center rounded bg-amber-50 px-1.5 py-0.2 text-[10px] font-bold text-amber-700 border border-amber-200/60 dark:bg-amber-950/40 dark:text-amber-300">
                {t("recruiter.assessments.submissions.attemptRatio", { attempt: attemptInfo.attempt, total: attemptInfo.totalAttempts })}
              </span>
            ) : (
              <span className="text-slate-400 dark:text-slate-500">{t("recruiter.assessments.submissions.attemptFirst")}</span>
            )}
          </div>
        </div>
      </td>

      {/* 3. Status Badge */}
      <td className={cn("whitespace-nowrap px-4", padY)}>
        <div className="flex flex-col gap-1 items-start">
          <StatusBadge status={row.status} />
          {!isProctorSessionFinished(row) && row.proctorCandidateReady && !row.proctorApproved && (
            <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 text-amber-800 px-2 py-0.5 text-[10px] font-bold border border-amber-300 animate-pulse">
              Chờ duyệt camera
            </span>
          )}
          {row.proctorApproved && inProgress && (
            <span className="inline-flex items-center gap-1 rounded-full bg-indigo-100 text-indigo-800 px-2 py-0.5 text-[10px] font-bold border border-indigo-300">
              Đang giám sát camera
            </span>
          )}
          {row.proctorTerminatedReason && (
            <span
              className="inline-flex items-center gap-1 rounded-full bg-rose-100 text-rose-800 px-2 py-0.5 text-[10px] font-bold border border-rose-300"
              title={row.proctorTerminatedReason}
            >
              Đình chỉ gian lận
            </span>
          )}
        </div>
      </td>

      {/* 4. Combined Time Column */}
      <td className={cn("px-4 text-xs", padY)}>
        {inProgress ? (
          density === "compact" ? (
            <div className="truncate text-xs text-sky-600 dark:text-sky-400 font-medium inline-flex items-center gap-1">
              <Clock3 className="size-3 shrink-0" />
              <span>{formatTime(row.startedAt, locale, t)} · {formatRemaining(row.remainingSeconds, t)}</span>
            </div>
          ) : (
            <div className="flex flex-col min-w-0">
              <span className="truncate font-semibold text-slate-800 dark:text-slate-200 text-xs sm:text-[13px]">
                {formatTime(row.startedAt, locale, t)} ({formatDate(row.startedAt, locale)})
              </span>
              <span className="mt-0.5 inline-flex items-center gap-1 text-[11px] font-medium text-sky-600 dark:text-sky-400">
                <Clock3 className="size-3 shrink-0" aria-hidden="true" />
                {formatRemaining(row.remainingSeconds, t)}
              </span>
            </div>
          )
        ) : row.submittedAt ? (
          density === "compact" ? (
            <div
              className="truncate text-xs text-slate-700 dark:text-slate-300"
              title={t("recruiter.assessments.submissions.timeTooltip", {
                started: `${formatTime(row.startedAt, locale, t)} (${formatDate(row.startedAt, locale)})`,
                submitted: `${formatTime(row.submittedAt, locale, t)} (${formatDate(row.submittedAt, locale)})`,
                duration: durationText ?? t("recruiter.assessments.common.dash"),
              })}
            >
              <span>{formatTime(row.startedAt, locale, t)} ({formatDate(row.startedAt, locale)})</span>
              <span className="text-slate-400 mx-1">·</span>
              <strong className="font-semibold text-slate-900 dark:text-slate-100">{durationText ?? t("recruiter.assessments.common.dash")}</strong>
            </div>
          ) : (
            <div
              className="flex flex-col min-w-0"
              title={t("recruiter.assessments.submissions.timeRangeTooltip", {
                started: row.startedAt ? fmtLocaleDateTime(row.startedAt, undefined, locale) : t("recruiter.assessments.common.dash"),
                submitted: fmtLocaleDateTime(row.submittedAt, undefined, locale),
              })}
            >
              <span className="truncate font-semibold text-slate-800 dark:text-slate-200 text-xs sm:text-[13px]">
                {sameDay ? (
                  <>
                    {formatTime(row.startedAt, locale, t)} - {formatTime(row.submittedAt, locale, t)}{" "}
                    <span className="font-normal text-slate-500 dark:text-slate-400">({formatDate(row.submittedAt, locale)})</span>
                  </>
                ) : (
                  <>
                    {formatTime(row.startedAt, locale, t)} {formatDate(row.startedAt, locale)} - {formatTime(row.submittedAt, locale, t)} {formatDate(row.submittedAt, locale)}
                  </>
                )}
              </span>
              <span className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                {t("recruiter.assessments.submissions.durationLabel")}{" "}
                <strong className="font-medium text-slate-700 dark:text-slate-300">{durationText ?? t("recruiter.assessments.common.dash")}</strong>
              </span>
            </div>
          )
        ) : (
          <div className="flex flex-col min-w-0">
            <span className="truncate font-semibold text-slate-800 dark:text-slate-200 text-xs sm:text-[13px]">
              {formatTime(row.startedAt, locale, t)} ({formatDate(row.startedAt, locale)})
            </span>
            <span className="mt-0.5 text-[11px] text-slate-400 italic">{t("recruiter.assessments.submissions.notSubmittedYet")}</span>
          </div>
        )}
      </td>

      {/* 5. Score & Passed / Failed */}
      <td className={cn("whitespace-nowrap px-4", padY)}>
        {inProgress || row.status === "NOT_STARTED" ? (
          <span className="inline-flex items-center gap-1 text-xs text-sky-600 dark:text-sky-400 font-medium">
            <Clock3 className="size-3" /> {t("recruiter.assessments.submissions.takingTest")}
          </span>
        ) : row.status === "SUBMITTED" && row.score == null ? (
          <span className="inline-flex items-center gap-1 rounded-md bg-[var(--color-primary-soft)] px-2 py-0.5 text-xs font-semibold text-[var(--color-primary-hover)] border border-[var(--color-primary)]/20">
            {t("recruiter.assessments.submissions.pendingGrading")}
          </span>
        ) : row.status === "EXPIRED" && row.score == null ? (
          <span className="inline-flex items-center gap-1 rounded-md bg-rose-50 dark:bg-rose-950/40 px-2 py-0.5 text-xs font-semibold text-rose-700 dark:text-rose-300 border border-rose-200/60 dark:border-rose-800/40">
            {t("recruiter.assessments.submissions.expiredZero")}
          </span>
        ) : row.score != null ? (
          density === "compact" ? (
            <div className="flex items-center gap-1.5">
              <span className="font-bold text-slate-900 dark:text-slate-100 text-xs">
                {row.score}/{row.totalPoints ?? t("recruiter.assessments.common.dash")}{t("recruiter.assessments.common.pointsShort")}
              </span>
              {row.passed != null && (
                <span
                  className={cn(
                    "text-[10px] font-bold px-1.5 py-0.2 rounded",
                    row.passed
                      ? "bg-emerald-50 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300"
                      : "bg-rose-50 text-rose-700 dark:bg-rose-950/40 dark:text-rose-300",
                  )}
                >
                  {row.passed ? t("recruiter.assessments.submissions.passedShort") : t("recruiter.assessments.submissions.failedShort")}
                </span>
              )}
            </div>
          ) : (
            <div className="flex flex-col">
              <span className="font-bold text-slate-900 dark:text-slate-100 text-sm">
                {row.score}{" "}
                <span className="text-xs font-normal text-slate-500">
                  / {row.totalPoints ?? t("recruiter.assessments.common.dash")}{t("recruiter.assessments.common.pointsShort")}
                </span>
              </span>
              {row.passed != null && (
                <span
                  className={cn(
                    "text-[11px] font-semibold mt-0.5",
                    row.passed ? "text-emerald-600 dark:text-emerald-400" : "text-rose-600 dark:text-rose-400",
                  )}
                >
                  {row.passed ? t("recruiter.assessments.submissions.passedCheck") : t("recruiter.assessments.submissions.failedCross")}
                </span>
              )}
            </div>
          )
        ) : (
          <span className="text-xs text-slate-400 italic">{t("recruiter.assessments.submissions.noScoreYet")}</span>
        )}
      </td>

      {/* 6. Sticky Action Column */}
      <td
        className={cn(
          "sticky right-0 z-10 whitespace-nowrap px-4 text-right transition-colors",
          "bg-white/95 group-hover:bg-slate-50/95 dark:bg-slate-900/95 dark:group-hover:bg-slate-800/95 backdrop-blur-xs",
          "shadow-[-4px_0_8px_-2px_rgba(0,0,0,0.05)]",
          padY,
        )}
      >
        {canWatchProctorCamera(row) && (
          <button
            type="button"
            onClick={() => onWatchCamera?.(row.id)}
            className="inline-flex size-8 items-center justify-center rounded-lg bg-indigo-50 text-indigo-700 border border-indigo-200 hover:bg-indigo-100 active:scale-95 transition-all cursor-pointer mr-1.5 align-middle"
            title="Xem trực tiếp camera điện thoại góc 45° của ứng viên"
            aria-label="Xem Camera"
          >
            <Video className="size-4" />
          </button>
        )}
        {!isProctorSessionFinished(row) && row.proctorCandidateReady && !row.proctorApproved && (
          <button
            type="button"
            onClick={() => onApproveProctor?.(row.id)}
            className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-2.5 py-1.5 text-xs font-semibold text-white shadow-xs hover:bg-emerald-700 active:scale-95 transition-all cursor-pointer mr-1.5"
            title="Xác nhận góc máy đạt chuẩn và cho phép ứng viên bắt đầu"
          >
            <CheckCircle2 className="size-3.5" /> Duyệt góc máy
          </button>
        )}
        {inProgress && (
          <button
            type="button"
            onClick={() => onTerminateProctor?.(row.id)}
            className="inline-flex items-center gap-1 rounded-lg bg-rose-50 text-rose-700 border border-rose-200 px-2 py-1.5 text-xs font-medium hover:bg-rose-100 active:scale-95 transition-all cursor-pointer mr-1.5"
            title="Dừng bài thi khẩn cấp nếu phát hiện gian lận"
          >
            <ShieldAlert className="size-3.5 text-rose-600" /> Dừng thi
          </button>
        )}
        {isPendingGrading ? (
          density === "compact" ? (
            <button
              type="button"
              onClick={onReview}
              title={t("recruiter.assessments.submissions.reviewGradeTitle")}
              className="inline-flex size-7 items-center justify-center rounded-lg bg-[var(--color-primary)] text-white shadow-xs hover:bg-[var(--color-primary-hover)] active:scale-95 transition-all cursor-pointer"
            >
              <Pencil className="size-3.5" />
            </button>
          ) : (
            <button
              type="button"
              onClick={onReview}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--color-primary)] px-2.5 py-1.5 text-xs font-semibold text-white shadow-xs hover:bg-[var(--color-primary-hover)] active:scale-95 transition-all cursor-pointer"
            >
              <Pencil className="size-3.5" />
              {t("recruiter.assessments.submissions.gradeBtn")}
            </button>
          )
        ) : canReview ? (
          density === "compact" ? (
            <button
              type="button"
              onClick={onReview}
              title={t("recruiter.assessments.submissions.viewSubmissionTitle")}
              className="inline-flex size-7 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-700 shadow-2xs hover:border-[var(--color-primary)] hover:bg-[var(--color-primary-subtle)] hover:text-[var(--color-primary)] dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300 transition-all cursor-pointer"
            >
              <Eye className="size-3.5" />
            </button>
          ) : (
            <button
              type="button"
              onClick={onReview}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 shadow-2xs hover:border-[var(--color-primary)] hover:bg-[var(--color-primary-subtle)] hover:text-[var(--color-primary)] dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300 transition-all cursor-pointer"
              title={t("recruiter.assessments.submissions.viewSubmissionTitle")}
            >
              <Eye className="size-3.5" />
              {t("recruiter.assessments.submissions.viewSubmissionBtn")}
            </button>
          )
        ) : isNotStarted ? (
          <span className="text-xs text-slate-400 italic">{t("recruiter.assessments.submissions.status.NOT_STARTED")}</span>
        ) : (
          <span className="text-xs text-slate-400 italic">{t("recruiter.assessments.submissions.status.IN_PROGRESS")}</span>
        )}
      </td>
    </tr>
  );
}

