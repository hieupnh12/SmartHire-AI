import { useEffect, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import {
  AlertCircle,
  ArrowLeft,
  Bot,
  CalendarDays,
  Code2,
  FileText,
  Gavel,
  Send,
} from "lucide-react";
import { matchingApi } from "@/api/tenant/matchingApi";
import { applicantApi } from "@/api/tenant/applicantApi";
import { humanInterviewApi } from "@/api/tenant/humanInterviewApi";
import { useLocale, useT } from "@/i18n";
import { getApiErrorMessage } from "@/lib/axios";
import { toast } from "@/stores/toastStore";
import type { ScreeningRoundsView } from "@/api/types/applicant";
import type { RankingRow } from "../types/ranking";
import { applicationStatusLabel, scoreText, stickyDetailSidebar } from "./rankingUi";
import { Skeleton } from "@/components/ux/Skeleton";
import { HumanInterviewScheduleDialog } from "@/features/tenant/recruiter/interviews/components/HumanInterviewScheduleDialog";
import "@/features/tenant/recruiter/interviews/styles/human-interview-reference.css";
import { cn } from "@/lib/utils";

import { CandidateAiInterviewTab } from "./detail/CandidateAiInterviewTab";
import { CandidateAssessmentTab } from "./detail/CandidateAssessmentTab";
import { CandidateSchedulingTab } from "./detail/CandidateSchedulingTab";
import { CandidateOverviewTab } from "./detail/CandidateOverviewTab";
import { HiringDecisionPanel } from "@/features/tenant/recruiter/applicants/components/HiringDecisionPanel";

export type DetailTab = "ai_interview" | "assessment" | "schedule" | "overview" | "offer";

function roundPassed(passed: boolean | null | undefined, status?: string) {
  return passed === true || status === "PASSED";
}

function canScheduleLiveInterview(
  rounds?: ScreeningRoundsView | null,
  cvScreeningStatus?: string | null,
  workflowSteps?: Array<{ stageCode: string }> | null,
) {
  const hasStage = (code: string) =>
    !workflowSteps || workflowSteps.length === 0 || workflowSteps.some((s) => s.stageCode === code);
  if (!hasStage("HUMAN_INTERVIEW")) return false;
  if (!rounds) return cvScreeningStatus === "PASSED";
  const cvOk = roundPassed(rounds.cv.passed, rounds.cv.status) || cvScreeningStatus === "PASSED";
  const aiOk = !hasStage("INTERVIEW") || roundPassed(rounds.aiInterview.passed, rounds.aiInterview.status);
  const assessmentOk = !hasStage("ASSESSMENT") || roundPassed(rounds.assessment.passed, rounds.assessment.status);
  return cvOk && aiOk && assessmentOk;
}

export interface RankingCandidateDetailViewProps {
  row: RankingRow;
  jobId: number;
  jobTitle: string;
  tenantKey: string;
  preview?: boolean;
  fallback?: boolean;
  onClose?: () => void;
  onBack?: () => void;
}

export function RankingCandidateDetailView({
  row,
  jobId,
  jobTitle,
  tenantKey,
  preview = false,
  fallback = false,
  onClose,
  onBack,
}: RankingCandidateDetailViewProps) {
  const t = useT();
  const locale = useLocale();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const tabParam = searchParams.get("tab") as DetailTab | null;
  const [activeTab, setActiveTab] = useState<DetailTab>(() => {
    if (tabParam && ["ai_interview", "assessment", "schedule", "overview", "offer"].includes(tabParam)) {
      return tabParam;
    }
    return "ai_interview";
  });
  const [visitedTabs, setVisitedTabs] = useState<Set<DetailTab>>(() => new Set([activeTab]));
  const [scheduling, setScheduling] = useState(false);

  useEffect(() => {
    if (tabParam && ["ai_interview", "assessment", "schedule", "overview", "offer"].includes(tabParam)) {
      setActiveTab(tabParam);
      setVisitedTabs((prev) => new Set(prev).add(tabParam));
    }
  }, [tabParam]);

  const handleTabChange = (tab: DetailTab) => {
    setActiveTab(tab);
    setVisitedTabs((prev) => new Set(prev).add(tab));
    setSearchParams(
      (prev) => {
        const next = new URLSearchParams(prev);
        next.set("tab", tab);
        return next;
      },
      { replace: true }
    );
  };

  const handleBack = onBack || onClose || (() => navigate(`/recruiter/jobs/${jobId}/rank`));

  useEffect(() => {
    if (!scheduling) return;
    const font = document.createElement("link");
    font.rel = "stylesheet";
    font.href =
      "https://fonts.googleapis.com/css2?family=Material+Symbols+Outlined:opsz,wght,FILL,GRAD@20..48,100..700,0..1,-50..200";
    document.head.appendChild(font);
    return () => font.remove();
  }, [scheduling]);

  const sources = useQuery({
    queryKey: ["ranking-sources", tenantKey, row.applicationId],
    queryFn: () => matchingApi.sources(row.applicationId),
    enabled: !preview && !fallback,
    staleTime: 5 * 60 * 1000,
  });

  const application = useQuery({
    queryKey: ["applications", row.applicationId, "ranking-rounds"],
    queryFn: () => applicantApi.get(row.applicationId),
    enabled: !preview,
    staleTime: 5 * 60 * 1000,
  });

  const interviewOptions = useQuery({
    queryKey: ["human-interviews", "options", jobId],
    queryFn: () => humanInterviewApi.options(jobId),
    enabled: scheduling,
    staleTime: 5 * 60 * 1000,
  });

  const humanInterviews = useQuery({
    queryKey: ["human-interviews", jobId, row.applicationId],
    queryFn: () => humanInterviewApi.list({ jobId, size: 50 }),
    enabled: !preview,
    staleTime: 5 * 60 * 1000,
  });

  const appDetail = application.data?.data;
  const rounds = appDetail?.rounds;
  const workflowSteps = appDetail?.workflowSteps ?? [];
  const hasStage = (code: string) =>
    preview || workflowSteps.length === 0 || workflowSteps.some((s) => s.stageCode === code);
  const aiEnabled = hasStage("INTERVIEW");
  const assessmentEnabled = hasStage("ASSESSMENT");
  const humanEnabled = hasStage("HUMAN_INTERVIEW");
  const showOfferTab =
    !preview &&
    Boolean(appDetail) &&
    !appDetail?.archived &&
    (Boolean(appDetail?.canOffer) || appDetail?.status === "OFFER" || appDetail?.status === "HIRED");
  const canSendOfferNow =
    showOfferTab &&
    Boolean(appDetail?.canOffer) &&
    appDetail?.status !== "OFFER" &&
    appDetail?.status !== "HIRED";
  const eligible = preview
    ? true
    : canScheduleLiveInterview(rounds, appDetail?.cvScreeningStatus, workflowSteps);

  const scheduledInterview = preview
    ? true
    : humanInterviews.data?.items?.some((i) => i.applicationId === row.applicationId);

  const effectiveInterviewId =
    row.sources?.aiInterviewId ||
    sources.data?.data.selected?.aiInterviewId ||
    sources.data?.data.aiInterviews?.[0]?.id ||
    null;

  const effectiveSubmissionId =
    row.sources?.submissionId ||
    sources.data?.data.selected?.submissionId ||
    sources.data?.data.submissions?.[0]?.id ||
    null;

  const aiScore = row.result.components.find((c) => c.key === "interview")?.score ?? null;
  const assessmentScore = row.result.components.find((c) => c.key === "assessment")?.score ?? null;
  const skillsScore = row.result.components.find((c) => c.key === "skills")?.score ?? null;

  const tabs = [
    ...(aiEnabled
      ? [
          {
            key: "ai_interview" as const,
            label: t("recruiter.screening.rankingDetail.tabs.aiInterview"),
            icon: Bot,
            badge:
              aiScore != null
                ? t("recruiter.screening.common.pointsShort", { score: scoreText(aiScore, locale) })
                : effectiveInterviewId
                  ? t("recruiter.screening.rankingDetail.tabs.done")
                  : t("recruiter.screening.rankingDetail.tabs.notDone"),
            activeText: "text-[var(--color-primary-hover)]",
            activeBg: "bg-[var(--color-primary-subtle)]",
            activeBorder: "border-[var(--color-primary)]/25",
          },
        ]
      : []),
    ...(assessmentEnabled
      ? [
          {
            key: "assessment" as const,
            label: t("recruiter.screening.rankingDetail.tabs.assessment"),
            icon: Code2,
            badge:
              assessmentScore != null
                ? t("recruiter.screening.common.pointsShort", { score: scoreText(assessmentScore, locale) })
                : effectiveSubmissionId
                  ? t("recruiter.screening.rankingDetail.tabs.submitted")
                  : t("recruiter.screening.rankingDetail.tabs.notDone"),
            activeText: "text-[var(--color-primary-hover)]",
            activeBg: "bg-[var(--color-primary-subtle)]",
            activeBorder: "border-[var(--color-primary)]/25",
          },
        ]
      : []),
    ...(humanEnabled
      ? [
          {
            key: "schedule" as const,
            label: t("recruiter.screening.rankingDetail.tabs.schedule"),
            icon: CalendarDays,
            badge: scheduledInterview
              ? t("recruiter.screening.rankingDetail.tabs.scheduled")
              : eligible
                ? t("recruiter.screening.rankingDetail.tabs.eligible")
                : t("recruiter.screening.rankingDetail.tabs.notScheduled"),
            activeText: "text-[var(--color-primary-hover)]",
            activeBg: "bg-[var(--color-primary-subtle)]",
            activeBorder: "border-[var(--color-primary)]/25",
          },
        ]
      : []),
    {
      key: "overview" as const,
      label: t("recruiter.screening.rankingDetail.tabs.overview"),
      icon: FileText,
      badge: skillsScore != null
        ? t("recruiter.screening.rankingDetail.tabs.matchBadge", { score: scoreText(skillsScore, locale) })
        : t("recruiter.screening.rankingDetail.tabs.overviewFallback"),
      activeText: "text-[var(--color-primary-hover)]",
      activeBg: "bg-[var(--color-primary-subtle)]",
      activeBorder: "border-[var(--color-primary)]/25",
    },
    ...(showOfferTab
      ? [
          {
            key: "offer" as const,
            label: "Quyết định & Offer",
            icon: Gavel,
            badge:
              appDetail?.status === "HIRED"
                ? "Đã tuyển"
                : appDetail?.status === "OFFER"
                  ? "Đã gửi Offer"
                  : "Sẵn sàng",
            activeText: "text-[var(--color-primary-hover)]",
            activeBg: "bg-[var(--color-primary-subtle)]",
            activeBorder: "border-[var(--color-primary)]/25",
          },
        ]
      : []),
  ];

  useEffect(() => {
    if (!tabs.some((tab) => tab.key === activeTab) && tabs.length > 0) {
      setActiveTab(tabs[0].key);
      setVisitedTabs((prev) => new Set(prev).add(tabs[0].key));
    }
  }, [activeTab, aiEnabled, assessmentEnabled, humanEnabled, showOfferTab]);

  return (
    <div className="flex w-full flex-col gap-4 text-slate-900 dark:text-slate-100">
      <header className="rounded-2xl border border-slate-200/80 bg-white px-5 py-4 dark:border-slate-800 dark:bg-slate-900">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex flex-wrap items-center gap-3.5">
            <button
              type="button"
              onClick={handleBack}
              className="grid size-9 shrink-0 place-items-center rounded-full border border-slate-200 bg-slate-50 text-slate-600 hover:border-[var(--color-primary)] hover:bg-[var(--color-primary-subtle)] hover:text-[var(--color-primary)] dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300 transition-colors cursor-pointer"
              title={t("recruiter.screening.rankingDetail.backToRanking")}
              aria-label={t("recruiter.screening.rankingDetail.backToRanking")}
            >
              <ArrowLeft className="size-4" />
            </button>

            <div className="min-w-0 space-y-0.5">
              <Link
                to={`/recruiter/jobs/${jobId}/rank`}
                className="block truncate text-xs font-medium text-slate-500 transition-colors hover:text-[var(--color-primary)]"
              >
                {t("recruiter.screening.rankingDetailPage.breadcrumbPrefix", { jobTitle })}
              </Link>
              <div className="flex items-center gap-2">
                <h1
                  id="ranking-detail-title"
                  className="text-base font-semibold text-slate-900 dark:text-white truncate sm:text-lg"
                >
                  {row.candidateName}
                </h1>
                <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-medium text-slate-700 dark:bg-slate-800 dark:text-slate-300">
                  {applicationStatusLabel(row.status, t)}
                </span>
              </div>
            </div>

            <div className="hidden h-8 w-px bg-slate-200 dark:bg-slate-800 sm:block mx-1" />

            <div className="flex items-center gap-3">
              <div className="flex flex-col">
                <span className="text-xs font-medium text-slate-500">
                  {t("recruiter.screening.rankingDetail.totalRankScore")}
                </span>
                <div className="flex items-baseline gap-1.5 tabular-nums">
                  <span className="text-xl font-semibold text-[var(--color-primary)]">
                    {row.result.score != null ? scoreText(row.result.score, locale) : "—"}
                  </span>
                  <span className="text-xs text-slate-400">/ 100</span>
                  <span className="ml-1 text-xs font-medium text-slate-600 dark:text-slate-300">
                    {row.result.complete
                      ? t("recruiter.screening.rankingDetail.rankLabel", { rank: row.rank ?? "—" })
                      : t("recruiter.screening.rankingDetail.provisionalLabel")}
                  </span>
                </div>
              </div>
            </div>
          </div>

          {(eligible || canSendOfferNow) && (
            <div className="flex flex-wrap items-center gap-2">
              {canSendOfferNow && (
                <button
                  type="button"
                  onClick={() => handleTabChange("offer")}
                  className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-emerald-600 px-3.5 text-xs font-semibold text-white hover:bg-emerald-700 transition-colors cursor-pointer"
                >
                  <Send className="size-3.5" />
                  <span>Gửi Offer</span>
                </button>
              )}
              {eligible && (
                <Link
                  to={`/recruiter/jobs/${jobId}/interviews/new?applicationId=${row.applicationId}`}
                  className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-brand-primary px-3.5 text-xs font-semibold text-white hover:bg-brand-primary-hover transition-colors cursor-pointer"
                >
                  <CalendarDays className="size-3.5" />
                  <span>{t("recruiter.screening.rankingDetail.scheduleBtn")}</span>
                </Link>
              )}
            </div>
          )}
        </div>
      </header>

      <div className="flex flex-col gap-5 lg:flex-row lg:items-start">
        <aside className={cn("w-full lg:w-72 shrink-0", stickyDetailSidebar)}>
          <div className="space-y-1 rounded-2xl border border-slate-200/80 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
            <span className="block px-3 pb-2 text-xs font-medium text-slate-500">
              {t("recruiter.screening.rankingDetail.sectionsHeading")}
            </span>

            {tabs.map((tab) => {
              const Icon = tab.icon;
              const isActive = activeTab === tab.key;

              return (
                <button
                  key={tab.key}
                  type="button"
                  onClick={() => handleTabChange(tab.key)}
                  className={cn(
                    "relative w-full flex items-center justify-between gap-2 rounded-xl px-3 py-2 text-left text-sm transition-[color,background-color,border-color,transform] duration-150 active:scale-[0.98] cursor-pointer border",
                    isActive
                      ? cn(tab.activeBg, tab.activeText, tab.activeBorder, "font-medium")
                      : "border-transparent text-slate-600 hover:bg-slate-50 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800/60 dark:hover:text-slate-200"
                  )}
                >
                  {isActive && (
                    <span
                      aria-hidden="true"
                      className="absolute left-0 top-2 bottom-2 w-[3px] rounded-r-full bg-[var(--color-primary)] animate-nav-panel-left"
                    />
                  )}
                  <div className="flex min-w-0 items-center gap-2.5">
                    <Icon
                      className={cn(
                        "size-4 shrink-0 transition-transform",
                        isActive ? "text-[var(--color-primary)] animate-nav-icon-pop" : "text-slate-400 dark:text-slate-500"
                      )}
                    />
                    <span className="truncate">{tab.label}</span>
                  </div>

                  <span
                    className={cn(
                      "shrink-0 whitespace-nowrap text-xs tabular-nums",
                      isActive
                        ? "font-medium text-[var(--color-primary-hover)]"
                        : "text-slate-500 dark:text-slate-400"
                    )}
                  >
                    {tab.badge}
                  </span>
                </button>
              );
            })}
          </div>
        </aside>

        <main className="flex-1 min-w-0 space-y-6">
          <div className={activeTab === "ai_interview" ? "block animate-nav-panel-right" : "hidden"}>
            {(visitedTabs.has("ai_interview") || activeTab === "ai_interview") && (
              <CandidateAiInterviewTab
                applicationId={row.applicationId}
                interviewId={effectiveInterviewId}
                candidateName={row.candidateName}
                jobId={jobId}
                preview={preview}
              />
            )}
          </div>

          <div className={activeTab === "assessment" ? "block animate-nav-panel-right" : "hidden"}>
            {(visitedTabs.has("assessment") || activeTab === "assessment") && (
              <CandidateAssessmentTab
                applicationId={row.applicationId}
                submissionId={effectiveSubmissionId}
                candidateName={row.candidateName}
                jobId={jobId}
                preview={preview}
              />
            )}
          </div>

          <div className={activeTab === "schedule" ? "block animate-nav-panel-right" : "hidden"}>
            {(visitedTabs.has("schedule") || activeTab === "schedule") && (
              <CandidateSchedulingTab
                applicationId={row.applicationId}
                candidateName={row.candidateName}
                jobId={jobId}
                rounds={rounds}
                cvScreeningStatus={application.data?.data.cvScreeningStatus}
                preview={preview}
                onOpenScheduleDialog={() => setScheduling(true)}
              />
            )}
          </div>

          <div className={activeTab === "overview" ? "block animate-nav-panel-right" : "hidden"}>
            {(visitedTabs.has("overview") || activeTab === "overview") && (
              <CandidateOverviewTab
                row={row}
                sourcesData={sources.data?.data}
                tenantKey={tenantKey}
                preview={preview}
                assessmentEnabled={assessmentEnabled}
                aiEnabled={aiEnabled}
              />
            )}
          </div>
          {showOfferTab && appDetail && (
            <div className={activeTab === "offer" ? "block animate-nav-tab-enter" : "hidden"}>
              {visitedTabs.has("offer") && (
                <HiringDecisionPanel
                  detail={appDetail}
                  onChanged={() => {
                    void application.refetch();
                  }}
                />
              )}
            </div>
          )}
        </main>
      </div>

      {scheduling && interviewOptions.data && (
        <HumanInterviewScheduleDialog
          jobId={jobId}
          options={interviewOptions.data}
          lockedApplicationId={row.applicationId}
          onClose={() => setScheduling(false)}
          onSaved={(draft) => {
            setScheduling(false);
            toast.success(
              draft
                ? t("recruiter.screening.rankingDetail.toastDraftSaved")
                : t("recruiter.screening.rankingDetail.toastInviteSent")
            );
            void application.refetch();
            void humanInterviews.refetch();
          }}
          onProfile={() =>
            navigate(`/recruiter/jobs/${jobId}/applicants?applicationId=${row.applicationId}`)
          }
          onAiReport={() =>
            navigate(`/recruiter/jobs/${jobId}/ai-interviews?applicationId=${row.applicationId}`)
          }
        />
      )}
      {scheduling && interviewOptions.isPending && (
        <div className="fixed inset-0 z-[60] grid place-items-center bg-slate-900/40">
          <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xl dark:border-slate-800 dark:bg-slate-900">
            <Skeleton className="h-4 w-40" />
            <div className="mt-3 space-y-2">
              <Skeleton className="h-3 w-64" />
              <Skeleton className="h-3 w-52" />
            </div>
          </div>
        </div>
      )}
      {scheduling && interviewOptions.isError && (
        <div className="fixed inset-0 z-[60] grid place-items-center bg-slate-900/40 p-4">
          <div
            className="rounded-2xl border border-rose-200 bg-white p-6 shadow-xl dark:border-rose-900/50 dark:bg-slate-900"
            role="alert"
          >
            <p className="text-sm text-rose-600">{getApiErrorMessage(interviewOptions.error)}</p>
            <button
              type="button"
              className="mt-3 rounded-xl bg-slate-100 px-3.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-200 transition-colors cursor-pointer"
              onClick={() => setScheduling(false)}
            >
              {t("recruiter.screening.common.close")}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

export const RankingDetailContent = RankingCandidateDetailView;

export function RankingDetailLoading() {
  return (
    <div className="flex w-full flex-col gap-4 py-2">
      <div className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-2xs dark:border-slate-800 dark:bg-slate-900">
        <div className="flex items-center gap-4">
          <Skeleton className="size-9 rounded-xl" />
          <div className="flex-1 space-y-2">
            <Skeleton className="h-5 w-48" />
            <Skeleton className="h-3 w-32" />
          </div>
          <Skeleton className="h-9 w-28 rounded-xl" />
        </div>
      </div>
      <div className="flex flex-col gap-6 lg:flex-row lg:items-start">
        <div className="w-full lg:w-64 shrink-0 rounded-2xl border border-slate-200/80 bg-white p-3 space-y-2 dark:border-slate-800 dark:bg-slate-900">
          <Skeleton className="h-4 w-24 mb-3" />
          {Array.from({ length: 4 }).map((_, i) => (
            <Skeleton key={i} className="h-10 w-full rounded-xl" />
          ))}
        </div>
        <div className="flex-1 min-w-0 rounded-2xl border border-slate-200/80 bg-white p-6 space-y-4 dark:border-slate-800 dark:bg-slate-900">
          <Skeleton className="h-6 w-1/3" />
          <Skeleton className="h-24 w-full rounded-xl" />
          <Skeleton className="h-48 w-full rounded-xl" />
        </div>
      </div>
    </div>
  );
}

export function RankingDetailError({
  message,
  onBack,
  onRetry,
}: {
  message?: string;
  onBack?: () => void;
  onRetry?: () => void;
}) {
  const t = useT();
  return (
    <div className="mx-auto flex w-full max-w-lg flex-col items-center justify-center py-12 text-center">
      <div className="w-full rounded-2xl border border-slate-200/80 bg-white p-8 shadow-xs dark:border-slate-800 dark:bg-slate-900">
        <div className="mx-auto flex size-12 items-center justify-center rounded-2xl bg-rose-50 text-rose-600 dark:bg-rose-950/50 dark:text-rose-400 mb-4">
          <AlertCircle className="size-6" />
        </div>
        <h2 className="text-base font-bold text-slate-900 dark:text-white">
          {t("recruiter.screening.rankingDetail.errorTitle")}
        </h2>
        <p className="mt-2 text-xs text-slate-500 dark:text-slate-400">
          {message || t("recruiter.screening.rankingDetail.errorFallback")}
        </p>
        <div className="mt-6 flex items-center justify-center gap-3">
          {onRetry && (
            <button
              type="button"
              onClick={onRetry}
              className="rounded-xl border border-slate-200 bg-white px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 transition-colors cursor-pointer"
            >
              {t("recruiter.screening.common.retry")}
            </button>
          )}
          {onBack && (
            <button
              type="button"
              onClick={onBack}
              className="inline-flex items-center gap-1.5 rounded-xl bg-brand-primary px-4 py-2 text-xs font-bold text-white hover:bg-brand-primary-hover transition-colors cursor-pointer"
            >
              <ArrowLeft className="size-3.5" />
              <span>{t("recruiter.screening.rankingDetail.backToRanking")}</span>
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

export function RankingDetail({
  applicationId,
  previewRow,
  fallbackRow,
  jobId,
  jobTitle,
  tenantKey,
  onClose,
}: {
  applicationId: number;
  previewRow?: RankingRow;
  fallbackRow?: RankingRow;
  jobId: number;
  jobTitle: string;
  tenantKey: string;
  onClose: () => void;
}) {
  const detail = useQuery({
    queryKey: ["ranking-detail", tenantKey, applicationId],
    queryFn: () => matchingApi.detail(applicationId),
    enabled: !previewRow,
  });

  if (previewRow) {
    return (
      <RankingCandidateDetailView
        row={previewRow}
        jobId={jobId}
        jobTitle={jobTitle}
        tenantKey={tenantKey}
        preview
        onClose={onClose}
      />
    );
  }

  if (detail.isPending) {
    return <RankingDetailLoading />;
  }

  if (detail.isError && fallbackRow) {
    return (
      <RankingCandidateDetailView
        row={fallbackRow}
        jobId={jobId}
        jobTitle={jobTitle}
        tenantKey={tenantKey}
        fallback
        onClose={onClose}
      />
    );
  }

  if (detail.isError) {
    return (
      <RankingDetailError
        message={getApiErrorMessage(detail.error)}
        onBack={onClose}
        onRetry={() => void detail.refetch()}
      />
    );
  }

  return (
    <RankingCandidateDetailView
      row={detail.data.data}
      jobId={jobId}
      jobTitle={jobTitle}
      tenantKey={tenantKey}
      onClose={onClose}
    />
  );
}
