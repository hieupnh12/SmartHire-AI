import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { assessmentApi } from "@/api/tenant/assessmentApi";
import { useT } from "@/i18n";
import { getApiErrorMessage } from "@/lib/axios";
import { toast } from "@/stores/toastStore";
import { queryKeys } from "@/lib/query-keys";
import { button, input, muted } from "@/features/tenant/recruiter/matching/components/rankingUi";
import { Skeleton } from "@/components/ux/Skeleton";
import type { ApplicationDetail } from "@/api/types/applicant";
import { CheckCircle2, Send, RefreshCw } from "lucide-react";

export function SendAssessmentPanel({ detail, onSent }: { detail: ApplicationDetail; onSent: () => void }) {
  const t = useT();
  const client = useQueryClient();
  const [testId, setTestId] = useState<number | null>(null);
  const [displayTimeNote, setDisplayTimeNote] = useState("");

  const tests = useQuery({
    queryKey: [...queryKeys.assessments.all(), "job", detail.jobId],
    queryFn: () => assessmentApi.listForJob(detail.jobId),
  });

  // Chỉ hiển thị đề đã gán cho ứng viên này hoặc đề mẫu chung (chưa gán cho ai)
  const candidateAssignedTest = (tests.data?.items ?? []).find(
    (test) => test.status === "PUBLISHED" && test.assignedApplicationId === detail.id,
  );

  const availableTests = (tests.data?.items ?? []).filter(
    (test) => test.status === "PUBLISHED" && (!test.assignedApplicationId || test.assignedApplicationId === detail.id),
  );

  const selected = availableTests.find((test) => test.id === testId) ?? (candidateAssignedTest ?? availableTests[0] ?? null);

  const assignAndSend = useMutation({
    mutationFn: (id: number) => assessmentApi.assignToApplication(id, detail.id, displayTimeNote),
    onSuccess: async (result) => {
      toast.success(
        result.emailSent
          ? t("recruiter.ops.applicants.sendAssessment.sentWithEmail")
          : t("recruiter.ops.applicants.sendAssessment.sentWithoutEmail"),
      );
      await client.invalidateQueries({ queryKey: queryKeys.assessments.all() });
      onSent();
    },
    onError: (err) => {
      toast.error(getApiErrorMessage(err));
    },
  });

  const isAssigned = selected?.assignedApplicationId === detail.id;
  const canSend = detail.status === "ASSESSMENT" && !detail.archived && !detail.withdrawnAt;

  return (
    <div className="space-y-3 rounded-xl border border-[var(--color-border-default)] bg-[var(--color-surface-container-low)] p-4">
      <div className="flex items-center justify-between">
        <p className="font-semibold text-sm">{t("recruiter.ops.applicants.sendAssessment.title")}</p>
        {candidateAssignedTest && (
          <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 px-2 py-0.5 text-xs font-medium text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300">
            <CheckCircle2 className="size-3.5" /> {t("recruiter.ops.applicants.sendAssessment.assignedBadge")}
          </span>
        )}
      </div>

      {candidateAssignedTest ? (
        <p className={muted}>
          {t("recruiter.ops.applicants.sendAssessment.assignedDescPrefix")}{" "}
          <strong>{candidateAssignedTest.title}</strong>{" "}
          {t("recruiter.ops.applicants.sendAssessment.assignedDescSuffix", {
            minutes: candidateAssignedTest.durationMinutes,
          })}
        </p>
      ) : (
        <p className={muted}>
          {t("recruiter.ops.applicants.sendAssessment.unassignedDesc")}
        </p>
      )}

      {tests.isPending && <Skeleton className="h-10 w-full sm:max-w-xs" />}
      {tests.isError && <p role="alert" className="text-sm text-red-600">{getApiErrorMessage(tests.error)}</p>}
      {tests.isSuccess && availableTests.length === 0 && (
        <p className={muted}>{t("recruiter.ops.applicants.sendAssessment.noPublishedTests")}</p>
      )}
      {selected && (
        <div className="space-y-2.5">
          <div className="flex flex-col gap-1.5 sm:flex-row sm:items-center">
            <input
              type="text"
              maxLength={255}
              value={displayTimeNote}
              onChange={(e) => setDisplayTimeNote(e.target.value)}
              placeholder="Thời gian hiển thị trong lời mời (tùy chọn, không khóa bài)"
              className={`${input} flex-1`}
            />
            <input
              type="datetime-local"
              aria-label="Chọn ngày giờ hiển thị"
              onChange={(e) => {
                const val = e.target.value;
                if (!val) return;
                const [d, hm] = val.split("T");
                if (d && hm) {
                  const [y, m, day] = d.split("-");
                  setDisplayTimeNote(`Trước ${hm} ngày ${day}/${m}/${y}`);
                }
              }}
              className={`${input} sm:w-auto`}
            />
          </div>
          <div className="flex flex-wrap items-center gap-2">
          {!candidateAssignedTest && (
            <select
              className={`${input} sm:max-w-xs`}
              value={selected.id}
              onChange={(e) => {
                setTestId(Number(e.target.value));
                assignAndSend.reset();
              }}
            >
              {availableTests.map((test) => (
                <option key={test.id} value={test.id}>
                  {t("recruiter.ops.applicants.sendAssessment.optionFormat", {
                    title: test.title,
                    minutes: test.durationMinutes,
                    kind: test.assignedApplicationId
                      ? t("recruiter.ops.applicants.sendAssessment.kindDedicated")
                      : t("recruiter.ops.applicants.sendAssessment.kindTemplate"),
                  })}
                </option>
              ))}
            </select>
          )}

          <button
            className={`${button} inline-flex items-center gap-1.5`}
            type="button"
            disabled={assignAndSend.isPending || !canSend}
            title={!canSend ? t("recruiter.assessments.assigner.stageNotAllowedTooltip") : undefined}
            onClick={() => assignAndSend.mutate(selected.id)}
          >
            {assignAndSend.isPending ? (
              <>
                <RefreshCw className="size-4 animate-spin" /> {t("recruiter.ops.applicants.sendAssessment.processing")}
              </>
            ) : isAssigned ? (
              <>
                <Send className="size-4" /> {t("recruiter.ops.applicants.sendAssessment.resendBtn")}
              </>
            ) : (
              <>
                <Send className="size-4" /> {t("recruiter.ops.applicants.sendAssessment.assignAndSendBtn")}
              </>
            )}
          </button>
          </div>
        </div>
      )}

      {assignAndSend.isError && (
        <p role="alert" className="text-xs text-red-600">
          {getApiErrorMessage(assignAndSend.error)}
        </p>
      )}
    </div>
  );
}
