import { t as globalT, useT, type TranslateFn } from "@/i18n";
import type { WorkflowStepView } from "@/api/types/job";
import { muted } from "@/features/tenant/recruiter/matching/components/rankingUi";

export type PipelineStep = {
  id: "cv" | "test" | "ai" | "human" | "decision";
  label: string;
  statuses: readonly string[];
};

export const PIPELINE_STEPS: readonly PipelineStep[] = [
  { id: "cv", label: "Sàng lọc CV", statuses: ["NEW", "IN_REVIEW"] },
  { id: "test", label: "Technical test", statuses: ["ASSESSMENT"] },
  { id: "ai", label: "Phỏng vấn AI", statuses: ["INTERVIEW"] },
  { id: "human", label: "Phỏng vấn trực tiếp", statuses: ["HUMAN_INTERVIEW"] },
  { id: "decision", label: "Đánh giá chung", statuses: ["OFFER", "HIRED"] },
];

export function getPipelineSteps(
  translate: TranslateFn = globalT,
  workflowSteps?: WorkflowStepView[] | null,
): readonly PipelineStep[] {
  if (!workflowSteps || workflowSteps.length === 0) {
    return [
      { id: "cv", label: translate("recruiter.screening.pipeline.cv"), statuses: ["NEW", "IN_REVIEW"] },
      { id: "test", label: translate("recruiter.screening.pipeline.test"), statuses: ["ASSESSMENT"] },
      { id: "ai", label: translate("recruiter.screening.pipeline.ai"), statuses: ["INTERVIEW"] },
      { id: "human", label: translate("recruiter.screening.pipeline.human"), statuses: ["HUMAN_INTERVIEW"] },
      { id: "decision", label: translate("recruiter.screening.pipeline.decision"), statuses: ["OFFER", "HIRED"] },
    ];
  }

  const ordered = [...workflowSteps].sort((a, b) => a.sortOrder - b.sortOrder);
  const hasScreening = ordered.some((s) => s.stageCode === "SCREENING");
  const result: PipelineStep[] = [];
  let addedDecision = false;

  for (const step of ordered) {
    if (step.stageCode === "APPLIED") {
      result.push({
        id: "cv",
        label: hasScreening ? translate("recruiter.screening.pipeline.cv") : "Nộp hồ sơ",
        statuses: hasScreening ? ["NEW", "IN_REVIEW"] : ["NEW"],
      });
    } else if (step.stageCode === "SCREENING") {
      if (!result.some((item) => item.id === "cv")) {
        result.push({ id: "cv", label: translate("recruiter.screening.pipeline.cv"), statuses: ["NEW", "IN_REVIEW"] });
      }
    } else if (step.stageCode === "ASSESSMENT") {
      result.push({ id: "test", label: translate("recruiter.screening.pipeline.test"), statuses: ["ASSESSMENT"] });
    } else if (step.stageCode === "INTERVIEW") {
      result.push({ id: "ai", label: translate("recruiter.screening.pipeline.ai"), statuses: ["INTERVIEW"] });
    } else if (step.stageCode === "HUMAN_INTERVIEW") {
      result.push({ id: "human", label: translate("recruiter.screening.pipeline.human"), statuses: ["HUMAN_INTERVIEW"] });
    } else if ((step.stageCode === "OFFER" || step.stageCode === "HIRED") && !addedDecision) {
      addedDecision = true;
      result.push({ id: "decision", label: translate("recruiter.screening.pipeline.decision"), statuses: ["OFFER", "HIRED"] });
    }
  }
  return result.length > 0 ? result : PIPELINE_STEPS;
}

export function pipelineIndex(status: string, workflowSteps?: WorkflowStepView[] | null) {
  if (status === "REJECTED" || status === "FAILED" || status === "WITHDRAWN") return -1;
  const steps = workflowSteps && workflowSteps.length > 0 ? getPipelineSteps(globalT, workflowSteps) : PIPELINE_STEPS;
  const index = steps.findIndex((step) => step.statuses.includes(status));
  return index < 0 ? 0 : index;
}

const GRID_COLS: Record<number, string> = {
  1: "sm:grid-cols-1",
  2: "sm:grid-cols-2",
  3: "sm:grid-cols-3",
  4: "sm:grid-cols-4",
  5: "sm:grid-cols-5",
};

export function ApplicationPipeline({
  status,
  steps: workflowSteps,
}: {
  status: string;
  steps?: WorkflowStepView[] | null;
}) {
  const t = useT();
  const steps = getPipelineSteps(t, workflowSteps);
  const current = pipelineIndex(status, workflowSteps);
  const gridClass = GRID_COLS[steps.length] ?? "sm:grid-cols-5";
  return (
    <ol className={`grid gap-2 ${gridClass}`}>
      {steps.map((step, index) => {
        const active = current === index;
        const done = current > index;
        return (
          <li
            key={`${step.id}-${index}`}
            className={`rounded-lg border px-2 py-2 text-xs ${
              active ? "border-[var(--color-primary)] font-semibold" : "border-[var(--color-border-default)]"
            } ${done ? "bg-[var(--color-surface-container-low)]" : ""}`}
          >
            <span className={muted}>{index + 1}. {step.label}</span>
          </li>
        );
      })}
    </ol>
  );
}
