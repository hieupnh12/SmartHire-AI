import { Link } from "react-router-dom";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import {
  Bot,
  Calendar,
  ChevronRight,
  ClipboardList,
  FileSearch,
  Gavel,
  Loader2,
  Play,
  Trophy,
  Users,
} from "lucide-react";
import type { ApplicationDetail } from "@/api/types/applicant";
import type { RecruitmentStageCode } from "@/api/types/job";
import { applicantApi } from "@/api/tenant/applicantApi";
import { toast } from "@/stores/toastStore";
import { getApiErrorMessage } from "@/lib/axios";
import { button, primary } from "@/features/tenant/recruiter/matching/components/rankingUi";
import { formatDateTime, formatNumber, useLocale, useT } from "@/i18n";
import { CvScreeningDecision } from "@/features/tenant/recruiter/cv-screening/components/CvScreeningDecision";
import { SendAssessmentPanel } from "@/features/tenant/recruiter/applicants/components/SendAssessmentPanel";
import { HiringDecisionPanel } from "@/features/tenant/recruiter/applicants/components/HiringDecisionPanel";
import { cn } from "@/lib/utils";

const chip = "inline-flex items-center gap-1.5 shrink-0 rounded-full px-2.5 py-1 text-xs font-semibold";
const passChip = `${chip} bg-emerald-50 text-emerald-700 border border-emerald-200/80`;
const waitChip = `${chip} bg-slate-100 text-slate-700 border border-slate-200`;
const failChip = `${chip} bg-rose-50 text-rose-700 border border-rose-200/80`;

type MiddleRoundCode = "SCREENING" | "ASSESSMENT" | "INTERVIEW" | "HUMAN_INTERVIEW";
const DEFAULT_MIDDLE_ORDER: MiddleRoundCode[] = ["SCREENING", "ASSESSMENT", "INTERVIEW", "HUMAN_INTERVIEW"];
const MIDDLE_SET = new Set<string>(DEFAULT_MIDDLE_ORDER);

interface ApplicantRoundsProps {
  detail: ApplicationDetail;
  onActionComplete?: () => void;
}

export function ApplicantRounds({ detail, onActionComplete }: ApplicantRoundsProps) {
  const t = useT();
  const locale = useLocale();
  const queryClient = useQueryClient();

  const rounds = detail.rounds;
  const gate = detail.gateScore;
  const applicationId = detail.id;
  const jobId = detail.jobId;
  const status = detail.status;
  const steps = detail.workflowSteps ?? [];

  const activeMiddleOrder: MiddleRoundCode[] = steps.length > 0
    ? steps
        .filter((s) => MIDDLE_SET.has(s.stageCode))
        .sort((a, b) => a.sortOrder - b.sortOrder)
        .map((s) => s.stageCode as MiddleRoundCode)
    : DEFAULT_MIDDLE_ORDER;

  const hasStage = (code: RecruitmentStageCode) =>
    steps.length === 0 ? true : steps.some((s) => s.stageCode === code);

  const stageRank = (code: RecruitmentStageCode) => {
    const idx = steps.findIndex((s) => s.stageCode === code);
    return idx >= 0 ? idx : DEFAULT_MIDDLE_ORDER.indexOf(code as MiddleRoundCode) + 1;
  };

  const inviteAi = useMutation({
    mutationFn: () => {
      if (!applicationId) throw new Error("Missing applicationId");
      return applicantApi.inviteAiInterview(applicationId);
    },
    onSuccess: () => {
      toast.success("Đã gửi lời mời phỏng vấn AI và chuyển ứng viên sang vòng Phỏng vấn AI!");
      void queryClient.invalidateQueries({ queryKey: ["applicants"] });
      onActionComplete?.();
    },
    onError: (err) => {
      toast.error(getApiErrorMessage(err));
    },
  });

  const startWorkflow = useMutation({
    mutationFn: () => applicantApi.startWorkflow(applicationId),
    onSuccess: () => {
      toast.success("Đã bắt đầu quy trình tuyển dụng cho ứng viên.");
      void queryClient.invalidateQueries({ queryKey: ["applicants"] });
      onActionComplete?.();
    },
    onError: (err) => toast.error(getApiErrorMessage(err)),
  });

  const fmtScore = (value: number | null | undefined) =>
    value == null ? "—" : formatNumber(value, { maximumFractionDigits: 2 }, locale);

  const invited = rounds?.aiInterviewInvitedAt
    ? formatDateTime(rounds.aiInterviewInvitedAt, { dateStyle: "short", timeStyle: "short" }, locale)
    : null;

  const translateOrFallback = (key: string, fallback: string) => {
    const val = t(key);
    return !val || val === key ? fallback : val;
  };

  const labelOrRaw = (group: "cvStatus" | "aiStatus" | "testStatus", roundStatus?: string) => {
    const code = roundStatus ?? "MISSING";
    const key = `recruiter.ops.applicants.rounds.${group}.${code}`;
    const label = t(key);
    return label === key ? (roundStatus ?? code) : label;
  };

  const assessmentPassed =
    rounds?.assessment.passed === true ||
    (rounds?.assessment.status === "GRADED" && rounds?.assessment.passed !== false);

  const cvRequiredBeforeAi = hasStage("SCREENING") && stageRank("SCREENING") < stageRank("INTERVIEW");
  const assessmentRequiredBeforeAi = hasStage("ASSESSMENT") && stageRank("ASSESSMENT") < stageRank("INTERVIEW");

  const showInviteAiBtn =
    Boolean(applicationId) &&
    hasStage("INTERVIEW") &&
    !detail.archived &&
    !detail.withdrawnAt &&
    status !== "NEW" &&
    status !== "INTERVIEW" &&
    status !== "HUMAN_INTERVIEW" &&
    status !== "OFFER" &&
    status !== "HIRED" &&
    status !== "REJECTED" &&
    status !== "FAILED" &&
    rounds?.aiInterview.status !== "PASSED" &&
    rounds?.aiInterview.status !== "SCORED";

  const canInviteAi =
    showInviteAiBtn &&
    (!cvRequiredBeforeAi || rounds?.cv.passed === true) &&
    (!assessmentRequiredBeforeAi || assessmentPassed);

  const inCvRound = (status === "NEW" || status === "IN_REVIEW") && !detail.archived && !detail.withdrawnAt;
  const showStartWorkflowCard =
    status === "NEW" &&
    !hasStage("SCREENING") &&
    activeMiddleOrder.length > 0 &&
    !detail.archived &&
    !detail.withdrawnAt;

  const showAssessmentPanel =
    hasStage("ASSESSMENT") &&
    (status === "ASSESSMENT" || rounds?.cv.passed || !hasStage("SCREENING")) &&
    !detail.archived;

  const showHiringDecision =
    (Boolean(detail.canOffer) ||
      status === "HUMAN_INTERVIEW" ||
      status === "OFFER" ||
      status === "HIRED" ||
      status === "REJECTED") &&
    !detail.archived;

  const preHumanPrerequisitesDone =
    (!hasStage("SCREENING") || rounds?.cv.passed === true) &&
    (!hasStage("ASSESSMENT") || assessmentPassed) &&
    (!hasStage("INTERVIEW") || rounds?.aiInterview.passed === true);

  const renderRound = (code: MiddleRoundCode, displayNumber: number) => {
    if (code === "SCREENING") {
      return (
        <div key={code} className="rounded-2xl border border-[var(--color-border-default)] bg-[var(--color-surface-card)] p-4 shadow-2xs transition-all">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-blue-50 text-blue-600">
                <FileSearch className="size-4" aria-hidden="true" />
              </span>
              <div>
                <div className="flex items-center gap-2">
                  <h4 className="text-sm font-bold text-slate-900">
                    {displayNumber}. {t("recruiter.ops.applicants.rounds.cvScreening")}
                  </h4>
                  <span className={tone(rounds?.cv.status, rounds?.cv.passed)}>
                    {labelOrRaw("cvStatus", rounds?.cv.status)}
                  </span>
                </div>
                <p className="mt-0.5 text-xs text-slate-500">
                  {rounds?.cv.score != null
                    ? t("recruiter.ops.applicants.rounds.scoreOutOf100", { score: fmtScore(rounds.cv.score) })
                    : t("recruiter.ops.applicants.rounds.notAnalyzed")}
                  {rounds?.cv.threshold != null && (
                    <span className="ml-1 font-medium text-slate-600">
                      {t("recruiter.ops.applicants.rounds.thresholdInline", { score: fmtScore(rounds.cv.threshold) })}
                    </span>
                  )}
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2">
              {jobId && (
                <Link to={`/recruiter/jobs/${jobId}/cvs`} className={cn(button, "text-xs")}>
                  {translateOrFallback("recruiter.ops.applicants.rounds.viewCvScreeningList", "Sàng lọc CV")}
                  <ChevronRight className="size-3" aria-hidden="true" />
                </Link>
              )}
            </div>
          </div>

          {inCvRound && (
            <div className="mt-3 border-t border-slate-100 pt-3">
              <CvScreeningDecision applicationId={applicationId} onDecided={onActionComplete} />
            </div>
          )}
        </div>
      );
    }

    if (code === "ASSESSMENT") {
      return (
        <div key={code} className="rounded-2xl border border-[var(--color-border-default)] bg-[var(--color-surface-card)] p-4 shadow-2xs transition-all">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-purple-50 text-purple-600">
                <ClipboardList className="size-4" aria-hidden="true" />
              </span>
              <div>
                <div className="flex items-center gap-2">
                  <h4 className="text-sm font-bold text-slate-900">
                    {displayNumber}. {t("recruiter.ops.applicants.rounds.assessment")}
                  </h4>
                  <span className={tone(rounds?.assessment.status, rounds?.assessment.passed)}>
                    {labelOrRaw("testStatus", rounds?.assessment.status)}
                  </span>
                </div>
                <p className="mt-0.5 text-xs text-slate-500">
                  {rounds?.assessment.score != null
                    ? t("recruiter.ops.applicants.rounds.scoreOutOf100", { score: fmtScore(rounds.assessment.score) })
                    : t("recruiter.ops.applicants.rounds.noScore")}
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2">
              <Link to="/recruiter/assessments" className={cn(button, "text-xs")}>
                {t("recruiter.ops.applicants.rounds.manageTestsLink")}
                <ChevronRight className="size-3" aria-hidden="true" />
              </Link>
            </div>
          </div>

          {showAssessmentPanel && (
            <div className="mt-3 border-t border-slate-100 pt-3">
              <SendAssessmentPanel detail={detail} onSent={onActionComplete ?? (() => {})} />
            </div>
          )}
        </div>
      );
    }

    if (code === "INTERVIEW") {
      return (
        <div key={code} className="rounded-2xl border border-[var(--color-border-default)] bg-[var(--color-surface-card)] p-4 shadow-2xs transition-all">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-emerald-50 text-emerald-600">
                <Bot className="size-4" aria-hidden="true" />
              </span>
              <div>
                <div className="flex items-center gap-2">
                  <h4 className="text-sm font-bold text-slate-900">
                    {displayNumber}. {t("recruiter.ops.applicants.rounds.aiInterview")}
                  </h4>
                  <span className={tone(rounds?.aiInterview.status, rounds?.aiInterview.passed)}>
                    {labelOrRaw("aiStatus", rounds?.aiInterview.status)}
                  </span>
                </div>
                <p className="mt-0.5 text-xs text-slate-500">
                  {rounds?.aiInterview.score != null
                    ? t("recruiter.ops.applicants.rounds.scoreOutOf100", { score: fmtScore(rounds.aiInterview.score) })
                    : t("recruiter.ops.applicants.rounds.noScore")}
                  {invited && (
                    <span className="ml-1 text-slate-400">
                      • {t("recruiter.ops.applicants.rounds.invitedAtInline", { time: invited })}
                    </span>
                  )}
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2">
              {showInviteAiBtn && (
                <button
                  type="button"
                  className={cn(primary, "text-xs")}
                  disabled={inviteAi.isPending || !canInviteAi}
                  title={!canInviteAi ? "Ứng viên phải hoàn thành các vòng tiên quyết trước khi mời Phỏng vấn AI" : undefined}
                  onClick={() => inviteAi.mutate()}
                >
                  {inviteAi.isPending ? <Loader2 className="size-3.5 animate-spin" /> : <Bot className="size-3.5" />}
                  Gửi lời mời phỏng vấn AI
                </button>
              )}
              <Link to="/recruiter/interviews" className={cn(button, "text-xs")}>
                {t("recruiter.ops.applicants.rounds.aiInterviewsLink")}
                <ChevronRight className="size-3" aria-hidden="true" />
              </Link>
            </div>
          </div>
        </div>
      );
    }

    return (
      <div key={code} className="rounded-2xl border border-[var(--color-border-default)] bg-[var(--color-surface-card)] p-4 shadow-2xs transition-all">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-indigo-50 text-indigo-600">
              <Users className="size-4" aria-hidden="true" />
            </span>
            <div>
              <div className="flex items-center gap-2">
                <h4 className="text-sm font-bold text-slate-900">
                  {displayNumber}. {translateOrFallback("recruiter.ops.applicants.rounds.humanInterview", "Phỏng vấn trực tiếp & Tuyển dụng")}
                </h4>
                <span
                  className={cn(
                    chip,
                    status === "HIRED"
                      ? passChip
                      : status === "REJECTED"
                        ? failChip
                        : status === "HUMAN_INTERVIEW" || status === "OFFER"
                          ? "bg-indigo-50 text-indigo-700 border border-indigo-200"
                          : waitChip,
                  )}
                >
                  {status === "HIRED"
                    ? "Đã tuyển dụng"
                    : status === "OFFER"
                      ? "Đã gửi Offer"
                      : status === "HUMAN_INTERVIEW"
                        ? "Đang phỏng vấn"
                        : status === "REJECTED"
                          ? "Đã từ chối"
                          : "Chưa tới vòng này"}
                </span>
              </div>
              <p className="mt-0.5 text-xs text-slate-500">
                {preHumanPrerequisitesDone
                  ? "Đã hoàn thành các vòng đánh giá tiên quyết và sẵn sàng phỏng vấn trực tiếp."
                  : "Cần vượt qua các vòng sàng lọc tiên quyết trước khi lên lịch phỏng vấn trực tiếp."}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <Link to="/recruiter/schedules" className={cn(button, "text-xs")}>
              <Calendar className="size-3.5" aria-hidden="true" />
              {t("recruiter.ops.applicants.rounds.scheduleHumanLink")}
            </Link>
          </div>
        </div>

        {showHiringDecision && (
          <div className="mt-3 border-t border-slate-100 pt-3">
            <HiringDecisionPanel detail={detail} onChanged={onActionComplete ?? (() => {})} />
          </div>
        )}
      </div>
    );
  };

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <div>
          <h3 className="text-base font-bold text-slate-900">{t("recruiter.ops.applicants.rounds.title")}</h3>
          <p className="text-xs text-slate-500">{t("recruiter.ops.applicants.rounds.subtitle")}</p>
        </div>
        {jobId && (
          <Link
            className={cn(button, "text-xs font-semibold text-amber-700 hover:text-amber-800")}
            to={`/recruiter/jobs/${jobId}/rank`}
          >
            <Trophy className="size-3.5 text-amber-600" aria-hidden="true" />
            {translateOrFallback("recruiter.ops.applicants.rounds.rankingLink", "Bảng xếp hạng")}
          </Link>
        )}
      </div>

      {showStartWorkflowCard && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-brand-primary/30 bg-[var(--color-primary-subtle)] p-4">
          <div>
            <p className="text-sm font-semibold text-slate-900">Hồ sơ đang chờ bắt đầu quy trình</p>
            <p className="text-xs text-slate-600">
              Vị trí này không áp dụng vòng Lọc CV. Bấm bắt đầu để chuyển ứng viên sang vòng{" "}
              <strong>{steps.find((s) => s.stageCode === activeMiddleOrder[0])?.name ?? activeMiddleOrder[0]}</strong>.
            </p>
          </div>
          <button
            type="button"
            className={primary}
            disabled={startWorkflow.isPending}
            onClick={() => startWorkflow.mutate()}
          >
            {startWorkflow.isPending ? <Loader2 className="size-4 animate-spin" /> : <Play className="size-4" />}
            Bắt đầu quy trình
          </button>
        </div>
      )}

      <div className="space-y-3">
        {activeMiddleOrder.map((code, idx) => renderRound(code, idx + 1))}

        {!hasStage("HUMAN_INTERVIEW") && (
          <div className="rounded-2xl border border-[var(--color-border-default)] bg-[var(--color-surface-card)] p-4 shadow-2xs">
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-3">
                <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-orange-50 text-orange-600">
                  <Gavel className="size-4" aria-hidden="true" />
                </span>
                <div>
                  <h4 className="text-sm font-bold text-slate-900">
                    {activeMiddleOrder.length + 1}. Quyết định tuyển dụng & Offer
                  </h4>
                  <p className="text-xs text-slate-500">
                    {detail.canOffer
                      ? "Ứng viên đã hoàn thành các vòng đánh giá và sẵn sàng nhận Offer."
                      : "Hoàn thành các vòng phía trên để gửi Offer cho ứng viên."}
                  </p>
                </div>
              </div>
            </div>
            {showHiringDecision && (
              <div className="mt-3 border-t border-slate-100 pt-3">
                <HiringDecisionPanel detail={detail} onChanged={onActionComplete ?? (() => {})} />
              </div>
            )}
          </div>
        )}
      </div>

      {/* GATE SCORE SUMMARY */}
      {gate && (
        <div className="rounded-2xl border border-[var(--color-border-default)] bg-[var(--color-surface-card)] p-4 shadow-2xs">
          <div className="flex items-baseline justify-between gap-3">
            <div>
              <p className="text-sm font-bold text-slate-900">{t("recruiter.ops.applicants.rounds.gateTitle")}</p>
              <p className="mt-0.5 text-xs text-slate-500">
                {gate.complete
                  ? gate.passed
                    ? t("recruiter.ops.applicants.rounds.gatePassed")
                    : t("recruiter.ops.applicants.rounds.gateFailed")
                  : t("recruiter.ops.applicants.rounds.gateIncomplete")}
                {gate.passThreshold != null && (
                  <span className="ml-1 font-medium text-slate-700">
                    {t("recruiter.ops.applicants.rounds.thresholdInline", { score: fmtScore(gate.passThreshold) })}
                  </span>
                )}
              </p>
            </div>
            <div className="text-right">
              <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400">Composite Score</p>
              <p className={cn("text-2xl font-bold tabular-nums", gate.passed ? "text-emerald-600" : "text-brand-primary")}>
                {fmtScore(gate.score)}
                <span className="text-xs font-normal text-slate-400"> / 100</span>
              </p>
            </div>
          </div>

          <p className="mt-2.5 text-xs text-slate-500 border-t border-slate-100 pt-2.5">
            {t("recruiter.ops.applicants.rounds.gateFormula", {
              cvScore: gate.cvScore ?? "—",
              cvWeight: gate.cvWeight ?? "—",
              aiScore: gate.aiInterviewScore ?? "—",
              aiWeight: gate.aiInterviewWeight ?? "—",
              testScore: gate.assessmentScore ?? "—",
              testWeight: gate.assessmentWeight ?? "—",
            })}
          </p>
        </div>
      )}
    </div>
  );
}

function tone(status?: string, passed?: boolean | null) {
  if (passed === true || status === "PASSED" || status === "SCORED" || status === "GRADED" || status === "INVITED") {
    return passChip;
  }
  if (passed === false || status === "FAILED" || status === "ERROR" || status === "EXPIRED") return failChip;
  return waitChip;
}
