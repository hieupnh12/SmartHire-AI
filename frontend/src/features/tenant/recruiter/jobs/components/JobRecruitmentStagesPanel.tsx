import { useEffect, useMemo, useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { jobApi } from "@/api/tenant/jobApi";
import type { StageItemInput, StageView } from "@/api/types/job";
import { Button } from "@/components/ux/Button";
import {
  normalizeStageInputs,
  StageWorkflowConfigurator,
} from "@/features/tenant/shared/components/StageWorkflowConfigurator";
import { useT } from "@/i18n";
import { getApiErrorMessage } from "@/lib/axios";
import { queryKeys } from "@/lib/query-keys";
import { toast } from "@/stores/toastStore";
import { button, muted } from "@/features/tenant/recruiter/matching/components/rankingUi";

type Props = {
  jobId: number;
  stages: StageView[];
  editable: boolean;
  lockReason?: string;
  onSaved?: () => void;
};

function toInputs(stages: StageView[]): StageItemInput[] {
  return normalizeStageInputs(
    stages.map((s) => ({
      stageCode: s.stageCode,
      sortOrder: s.sortOrder,
      active: s.active,
    })),
  );
}

export function JobRecruitmentStagesPanel({ jobId, stages, editable, lockReason, onSaved }: Props) {
  const t = useT();
  const queryClient = useQueryClient();
  const initialPayload = useMemo(() => toInputs(stages), [stages]);
  const [draft, setDraft] = useState<StageItemInput[]>(initialPayload);

  useEffect(() => {
    setDraft(toInputs(stages));
  }, [stages]);

  const dirty = JSON.stringify(normalizeStageInputs(draft)) !== JSON.stringify(initialPayload);
  const lockKey = lockReason && lockReason !== "NONE" ? `recruiter.ops.jobs.stagesPanel.lockReasons.${lockReason}` : "";
  const lockText = lockKey ? t(lockKey) : "";
  const resolvedNotice =
    lockText && lockText !== lockKey ? lockText : t("recruiter.ops.jobs.stagesPanel.readOnlyNotice");

  const save = useMutation({
    mutationFn: () => jobApi.updateStages(jobId, { stages: normalizeStageInputs(draft) }),
    onSuccess: (res) => {
      if (!res.success) throw new Error(res.message);
      toast.success(t("recruiter.ops.jobs.stagesPanel.savedToast"));
      void queryClient.invalidateQueries({ queryKey: queryKeys.jobs.detail(jobId) });
      onSaved?.();
    },
    onError: (err) => toast.error(getApiErrorMessage(err, t("recruiter.ops.jobs.stagesPanel.saveError"))),
  });

  return (
    <div className="space-y-4">
      {editable && (
        <p className={`text-sm ${muted}`}>
          {t("recruiter.ops.jobs.stagesPanel.editableDraftHint")}
        </p>
      )}

      <StageWorkflowConfigurator
        value={draft}
        onChange={setDraft}
        editable={editable}
        readOnlyNotice={resolvedNotice}
      />

      {editable && (
        <div className="flex flex-wrap items-center gap-3 border-t border-[var(--color-border-default)] pt-4">
          <Button type="button" disabled={!dirty || save.isPending} onClick={() => save.mutate()}>
            {save.isPending ? t("recruiter.ops.common.saving") : t("recruiter.ops.jobs.stagesPanel.saveBtn")}
          </Button>
          {dirty && (
            <button
              type="button"
              className={`text-sm font-semibold text-brand-primary ${button}`}
              onClick={() => setDraft(initialPayload)}
            >
              {t("recruiter.ops.jobs.stagesPanel.undoBtn")}
            </button>
          )}
        </div>
      )}
    </div>
  );
}
