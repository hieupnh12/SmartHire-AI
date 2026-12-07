import { lazy, Suspense } from "react";
const CandidateCodingStudio = lazy(() => import("./CandidateCodingStudio").then(module => ({ default: module.CandidateCodingStudio })));
import { Check, RotateCcw } from "lucide-react";
import type { CandidateQuestion, SavedAnswer } from "@/api/types/assessment";
import { Button } from "@/components/ux/Button";
import { Skeleton } from "@/components/ux/Skeleton";
import { useT } from "@/i18n";
import { hasAnswer } from "../utils/hasAnswer";
import { CandidateEssayWorkspace } from "./CandidateEssayWorkspace";

export function AssessmentAnswerInput({ submissionId, question, answer, onChange, locked, number, draftSavedAt, draftError, isDemo = false, onSubmitExam, submittingExam, submitExamLabel }: {
  submissionId: number; question: CandidateQuestion; answer?: SavedAnswer; onChange: (answer: SavedAnswer) => void; locked: boolean;
  number?: number; draftSavedAt?: number; draftError?: boolean; isDemo?: boolean;
  onSubmitExam?: () => void; submittingExam?: boolean; submitExamLabel?: string;
}) {
  const t = useT();
  const questionId = question.id;
  if (question.questionType === "CODING") {
    return (
      <div className="h-full min-h-0">
        <Suspense
          fallback={
            <div className="flex h-full w-full flex-col gap-3 rounded-2xl border border-[var(--color-border-default)] bg-[var(--color-surface-card)] p-4" role="status" aria-busy="true">
              <div className="flex items-center justify-between border-b border-[var(--color-border-default)] pb-3">
                <Skeleton className="h-6 w-48" />
                <Skeleton className="h-8 w-24 rounded-lg" />
              </div>
              <Skeleton className="h-full min-h-[320px] w-full flex-1 rounded-xl" />
              <span className="sr-only">{t("candidate.assess.answerInput.loadingCodeEditor")}</span>
            </div>
          }
        >
          <CandidateCodingStudio
            key={questionId}
            submissionId={submissionId}
            question={question}
            answer={answer}
            onChange={onChange}
            locked={locked}
            isDemo={isDemo}
            onSubmitExam={onSubmitExam}
            submittingExam={submittingExam}
            submitExamLabel={submitExamLabel}
          />
        </Suspense>
      </div>
    );
  }
  if (question.questionType === "ESSAY") {
    return (
      <CandidateEssayWorkspace
        question={question}
        answer={answer}
        onChange={onChange}
        locked={locked}
        number={number}
        draftSavedAt={draftSavedAt}
        draftError={draftError}
      />
    );
  }

  const multiple = question.questionType === "MULTIPLE_CHOICE";
  if (!multiple && question.questionType !== "MCQ") return <p role="alert">{t("candidate.assess.answerInput.unsupportedType")}</p>;
  const selected = (optionId: number) => multiple ? !!answer?.selectedOptionIds?.includes(optionId) : answer?.selectedOptionId === optionId;

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between gap-2">
        <p className="text-xs font-medium text-[var(--color-on-surface-variant)]">
          {multiple ? t("candidate.assess.answerInput.selectMultiplePrompt") : t("candidate.assess.answerInput.selectSinglePrompt")}
        </p>
        {hasAnswer(answer) && !locked && (
          <Button
            variant="ghost"
            size="sm"
            className="h-7 gap-1.5 px-2 text-xs text-[var(--color-on-surface-variant)] hover:text-[var(--color-status-danger)]"
            onClick={() => onChange(multiple ? { questionId, selectedOptionIds: [] } : { questionId, selectedOptionId: null })}
          >
            <RotateCcw className="size-3.5" aria-hidden="true" /> {t("candidate.assess.answerInput.clearSelection")}
          </Button>
        )}
      </div>

      <div className="space-y-2" role={multiple ? "group" : "radiogroup"} aria-label={t("candidate.assess.answerInput.optionsAriaLabel")}>
        {question.options.map((option, i) => {
          const isSelected = selected(option.id);
          const letter = String.fromCharCode(65 + i);
          return (
            <label
              key={option.id}
              className={`group flex w-full cursor-pointer items-center gap-3 rounded-xl border px-3.5 py-2.5 transition-all sm:px-4 sm:py-3 ${
                locked ? "cursor-not-allowed opacity-75" : ""
              } ${
                isSelected
                  ? "border-[var(--color-primary)] bg-[var(--color-primary-subtle)]/75 shadow-sm ring-1 ring-[var(--color-primary)]"
                  : "border-[var(--color-border-default)] bg-white hover:border-[var(--color-primary)]/45 hover:bg-[var(--color-surface-alt)]"
              }`}
            >
              <input
                className="sr-only"
                type={multiple ? "checkbox" : "radio"}
                name={`question-${questionId}`}
                value={option.id}
                checked={isSelected}
                disabled={locked}
                onChange={(event) =>
                  onChange(
                    multiple
                      ? {
                          questionId,
                          selectedOptionIds: event.target.checked
                            ? [...(answer?.selectedOptionIds ?? []), option.id]
                            : (answer?.selectedOptionIds ?? []).filter((id) => id !== option.id),
                        }
                      : { questionId, selectedOptionId: option.id }
                  )
                }
              />
              <span
                className={`flex size-7 shrink-0 items-center justify-center rounded-lg text-xs font-bold transition-colors ${
                  isSelected
                    ? "bg-[var(--color-primary)] text-white"
                    : "bg-[var(--color-surface-container)] text-[var(--color-on-surface-variant)] group-hover:bg-[var(--color-surface-container-highest)] group-hover:text-[var(--color-on-surface)]"
                }`}
              >
                {letter}
              </span>
              <span
                className={`min-w-0 flex-1 whitespace-pre-wrap break-words text-sm leading-5 sm:leading-6 ${
                  isSelected
                    ? "font-medium text-[var(--color-on-surface)]"
                    : "font-normal text-[var(--color-on-surface)]"
                }`}
              >
                {option.optionText}
              </span>
              <span
                aria-hidden="true"
                className={`flex size-5 shrink-0 items-center justify-center border transition-colors ${
                  multiple ? "rounded-md" : "rounded-full"
                } ${
                  isSelected
                    ? "border-[var(--color-primary)] bg-[var(--color-primary)] text-white"
                    : "border-[var(--color-outline-variant)] bg-white group-hover:border-[var(--color-primary)]/60"
                }`}
              >
                {isSelected && (
                  multiple ? (
                    <Check className="size-3 stroke-[3]" />
                  ) : (
                    <span className="size-2 rounded-full bg-white" />
                  )
                )}
              </span>
            </label>
          );
        })}
      </div>
    </div>
  );
}
