import { useMemo, useState, type ReactNode } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link, useNavigate, useParams, useSearchParams } from "react-router-dom";
import { ArrowLeft, RefreshCw } from "lucide-react";
import { applicantApi } from "@/api/tenant/applicantApi";
import { assessmentApi } from "@/api/tenant/assessmentApi";
import { Button } from "@/components/ux/Button";
import { LoadingState, SkeletonCard } from "@/components/ux/Skeleton";
import { useAuthStore } from "@/features/tenant/auth/stores/authStore";
import { useT } from "@/i18n";
import { getApiErrorMessage } from "@/lib/axios";
import { isDemoAssessmentTitle } from "@/lib/assessmentTitle";
import { queryKeys } from "@/lib/query-keys";
import { getTenantIdFromWindow } from "@/lib/tenant";
import { getTenantTheme } from "@/lib/tenantTheme";
import { AssessmentInvitationView } from "../components/AssessmentInvitationView";
import type { ProctorSession } from "../components/AssessmentProctorGate";
import {
  commitAssessmentProctor,
  discardPendingAssessmentProctor,
  handoffAssessmentProctor,
} from "../utils/assessmentProctorHandoff";

const OPEN_ASSESSMENT = new Set(["ASSESSMENT", "INTERVIEW", "HUMAN_INTERVIEW", "OFFER", "HIRED", "REJECTED", "FAILED"]);

/** Unified responsive container for assessment invitation. */
const roomShell =
  "mx-auto flex w-full max-w-6xl flex-col gap-4 py-4 px-3 sm:px-6 text-[var(--color-on-surface)] pb-12";

export function AssessmentInvitationPage() {
  const t = useT();
  const { testId: testIdParam } = useParams();
  const [params, setParams] = useSearchParams();
  const testId = Number(testIdParam);
  const applicationId = Number(params.get("applicationId")) || 0;
  const navigate = useNavigate();
  const client = useQueryClient();
  const user = useAuthStore((s) => s.user);
  const [acceptRules, setAcceptRules] = useState(false);
  const companyName = getTenantTheme(getTenantIdFromWindow() || "acme").name;

  const applications = useQuery({
    queryKey: [...queryKeys.assessments.all(), "applications"],
    queryFn: applicantApi.mine,
  });

  const eligible = useMemo(
    () => (applications.data?.data ?? []).filter((a) => !a.archived && OPEN_ASSESSMENT.has(a.status)),
    [applications.data?.data],
  );

  const resolvedApplicationId = useMemo(() => {
    if (applicationId > 0 && eligible.some((a) => a.id === applicationId)) return applicationId;
    return eligible[0]?.id ?? 0;
  }, [applicationId, eligible]);

  const available = useQuery({
    queryKey: queryKeys.assessments.available(resolvedApplicationId),
    queryFn: () => assessmentApi.available(resolvedApplicationId),
    enabled: resolvedApplicationId > 0 && Number.isSafeInteger(testId) && testId > 0,
    refetchInterval: (query) => {
      const currentTest = query.state.data?.find((item) => item.id === testId);
      if (currentTest?.strictProctorEnabled && currentTest?.proctorCandidateReady && !currentTest?.proctorApproved) {
        return 3000;
      }
      return false;
    },
  });

  const application = eligible.find((a) => a.id === resolvedApplicationId) ?? null;
  const test = available.data?.find((item) => item.id === testId) ?? null;
  const allowRetake = !!test && isDemoAssessmentTitle(test.title);

  const start = useMutation({
    mutationFn: () => assessmentApi.start(testId, resolvedApplicationId),
    onSuccess: (result) => {
      commitAssessmentProctor(result.id);
      client.setQueryData(queryKeys.assessments.submission(result.id), result);
      void client.invalidateQueries({ queryKey: queryKeys.assessments.available(result.applicationId) });
      navigate(`/assessments/${result.id}/take`, { replace: true });
    },
  });

  const onProctorReady = async (session: ProctorSession) => {
    handoffAssessmentProctor(session);
    if (test?.submissionStatus === "IN_PROGRESS" && test.submissionId) {
      commitAssessmentProctor(test.submissionId);
      navigate(`/assessments/${test.submissionId}/take`, { replace: true });
      return;
    }
    try {
      await start.mutateAsync();
    } catch (error) {
      discardPendingAssessmentProctor();
      throw error;
    }
  };

  const onContinue = () => {
    if (!test?.submissionId) return;
    // Results only — never enter /take for an active attempt without device check here.
    navigate(`/assessments/${test.submissionId}/take`);
  };

  const back = `/assessments${applicationId > 0 ? `?applicationId=${applicationId}` : ""}`;

  if (!Number.isSafeInteger(testId) || testId <= 0) {
    return <p role="alert">{t("candidate.assess.invitation.invalidTestId")}</p>;
  }

  return (
    <section className={roomShell}>
      <div className="flex shrink-0 items-center justify-between gap-3 pb-1">
        <Link className="inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 transition-colors shadow-2xs dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300" to={back}>
          <ArrowLeft className="size-3.5" aria-hidden="true" />
          <span>{t("candidate.assess.invitation.backToAssessments")}</span>
        </Link>
        {(applications.isError || available.isError || start.isError) && (
          <p role="alert" className="truncate text-xs font-semibold text-rose-600">
            {getApiErrorMessage(applications.error ?? available.error ?? start.error)}
          </p>
        )}
      </div>

      <div className="w-full">
        {(applications.isError || available.isError) && (
          <Panel>
            <Button
              variant="secondary"
              onClick={() => {
                void applications.refetch();
                void available.refetch();
              }}
            >
              <RefreshCw className="size-4" aria-hidden="true" />
              {t("candidate.assess.common.retry")}
            </Button>
          </Panel>
        )}

        {(applications.isPending || (resolvedApplicationId > 0 && available.isPending)) && (
          <LoadingState className="h-full" label={t("candidate.assess.invitation.loadingInvitation")}>
            <SkeletonCard className="h-full min-h-0" />
          </LoadingState>
        )}

        {!applications.isPending && eligible.length === 0 && (
          <Panel>
            <p className="font-semibold">{t("candidate.assess.invitation.noEligibleTitle")}</p>
            <p className="mt-1 text-sm text-[var(--color-on-surface-variant)]">
              {t("candidate.assess.invitation.noEligibleDesc")}
            </p>
          </Panel>
        )}

        {!available.isPending && resolvedApplicationId > 0 && !test && (
          <Panel>
            <p className="font-semibold">{t("candidate.assess.invitation.notFoundTitle")}</p>
            <p className="mt-1 text-sm text-[var(--color-on-surface-variant)]">
              {t("candidate.assess.invitation.notFoundDesc", { testId })}
            </p>
          </Panel>
        )}

        {application && test && (
          <AssessmentInvitationView
            application={application}
            test={test}
            user={user ?? null}
            companyName={companyName}
            acceptRules={acceptRules}
            onAcceptRulesChange={setAcceptRules}
            starting={start.isPending}
            allowRetake={allowRetake}
            onContinue={onContinue}
            onProctorReady={onProctorReady}
            onRefreshTest={() => void available.refetch()}
            applications={eligible}
            onSelectApplication={(id) => {
              setAcceptRules(false);
              setParams(id > 0 ? { applicationId: String(id) } : {});
            }}
          />
        )}
      </div>
    </section>
  );
}

function Panel({ children }: { children: ReactNode }) {
  return (
    <div className="flex h-full items-center justify-center rounded-2xl border border-dashed border-[var(--color-border-default)] bg-white p-6">
      <div className="max-w-md text-center">{children}</div>
    </div>
  );
}
