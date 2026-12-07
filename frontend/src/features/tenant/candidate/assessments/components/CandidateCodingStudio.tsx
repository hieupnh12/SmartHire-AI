import { useEffect, useRef, useState } from "react";
import Editor, { loader, type OnMount } from "@monaco-editor/react";
import * as monaco from "monaco-editor/editor/editor.api";
import "monaco-editor/languages/definitions/java/register.js";
import "monaco-editor/languages/definitions/python/register.js";
import "monaco-editor/languages/definitions/javascript/register.js";
import "monaco-editor/languages/definitions/sql/register.js";
import "monaco-editor/languages/definitions/cpp/register.js";
import EditorWorker from "monaco-editor/editor/editor.worker.js?worker";
import { useMutation } from "@tanstack/react-query";
import {
  CheckCircle2,
  CheckSquare,
  ChevronDown,
  ChevronUp,
  CircleAlert,
  Clock,
  Loader2,
  PanelLeftClose,
  PanelLeftOpen,
  Play,
  RotateCcw,
  Send,
  Sparkles,
  Terminal,
  WandSparkles,
  XCircle,
} from "lucide-react";
import { assessmentApi } from "@/api/tenant/assessmentApi";
import type { CandidateQuestion, SavedAnswer, SampleResult } from "@/api/types/assessment";
import { Button } from "@/components/ux/Button";
import { AssessmentError, assessmentInput, FieldError } from "@/components/ux/assessmentUi";
import { formatNumber, useLocale, useT } from "@/i18n";
import { getApiErrorMessage } from "@/lib/axios";
import { useUiStore } from "@/stores/uiStore";
import { toast } from "@/stores/toastStore";
import { ExamMarkdown } from "./ExamMarkdown";
import { formatCandidateCode } from "../utils/formatCode";

self.MonacoEnvironment = { getWorker: () => new EditorWorker() };
loader.config({ monaco });
const languageLabels: Record<string, string> = { java: "Java", python: "Python", javascript: "JavaScript", cpp: "C++", sql: "SQL" };

function isAccepted(result?: SampleResult | null) {
  return result?.status?.id === 3;
}

function isCompileError(result?: SampleResult | null) {
  return result?.status?.id === 6;
}

function isExecutionError(result?: SampleResult | null) {
  const id = result?.status?.id;
  return id != null && id >= 5;
}

function extractErrorDetail(result?: SampleResult | null): string {
  if (!result) return "";
  const parts: string[] = [];
  for (const raw of [result.compile_output, result.stderr, result.message]) {
    const trimmed = raw?.trim();
    if (trimmed && !parts.includes(trimmed)) {
      parts.push(trimmed);
    }
  }
  if (parts.length > 0) return parts.join("\n\n");
  if (isExecutionError(result) && result.status?.description) {
    return result.status.description;
  }
  return "";
}

function formatRuntimeMs(timeSec?: string | null): string | null {
  if (!timeSec) return null;
  const num = Number(timeSec);
  if (!Number.isFinite(num) || num < 0) return null;
  return `${Math.round(num * 1000)} ms`;
}

function resolveCodingStatus(
  statusId: number | undefined,
  t: ReturnType<typeof useT>,
  customMode = false,
): { tone: "passed" | "failed" | "error" | "processing"; label: string } {
  if (statusId === 3) {
    return {
      tone: "passed",
      label: customMode ? t("candidate.assess.coding.customCompleted") : t("candidate.assess.coding.statusPassed"),
    };
  }
  if (statusId == null || statusId < 3) {
    return { tone: "processing", label: t("candidate.assess.coding.statusProcessing") };
  }
  if (statusId === 4) {
    return { tone: "failed", label: t("candidate.assess.coding.statusWrongAnswer") };
  }
  if (statusId === 5) {
    return { tone: "error", label: t("candidate.assess.coding.statusTimeLimit") };
  }
  if (statusId === 6) {
    return { tone: "error", label: t("candidate.assess.coding.statusCompileError") };
  }
  if (statusId >= 7 && statusId <= 12) {
    return { tone: "error", label: t("candidate.assess.coding.statusRuntimeError") };
  }
  return { tone: "error", label: t("candidate.assess.coding.statusSandboxError") };
}

export function CandidateCodingStudio({ submissionId, question, answer, locked, onChange, isDemo = false, onSubmitExam, submittingExam = false, submitExamLabel }: {
  submissionId: number; question: CandidateQuestion; answer?: SavedAnswer; locked: boolean; onChange: (answer: SavedAnswer) => void;
  isDemo?: boolean; onSubmitExam?: () => void; submittingExam?: boolean; submitExamLabel?: string;
}) {
  const t = useT();
  const locale = useLocale();
  const askConfirm = useUiStore(state => state.askConfirm);
  const starters = question.coding?.starterCode ?? {};
  const languages = Object.keys(starters);
  const language = answer?.language && Object.hasOwn(starters, answer.language) ? answer.language : languages[0] ?? "";
  const source = answer?.answerText ?? starters[language] ?? "";
  const samples = question.coding?.testCases.filter(test => test.sample).slice(0, 5) ?? [];

  const [sampleIndex, setSampleIndex] = useState(0);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [bottomTab, setBottomTab] = useState<"testcase" | "result">("testcase");
  const [bottomOpen, setBottomOpen] = useState(false);
  const [bottomHeight, setBottomHeight] = useState(260);
  const [testcaseSelection, setTestcaseSelection] = useState<number | "custom">(0);
  const [resultSource, setResultSource] = useState<"samples" | "custom">("samples");
  const [customInput, setCustomInput] = useState(samples[0]?.input ?? "");
  const [sourceTooLong, setSourceTooLong] = useState(false);

  const editorInstance = useRef<monaco.editor.IStandaloneCodeEditor | null>(null);
  const rightPaneRef = useRef<HTMLDivElement | null>(null);
  const resizingRef = useRef<{ startY: number; startHeight: number } | null>(null);

  const safeIndex = Math.min(sampleIndex, Math.max(0, samples.length - 1));
  const selectedSampleForTestcase = typeof testcaseSelection === "number"
    ? samples[Math.min(testcaseSelection, Math.max(0, samples.length - 1))]
    : undefined;
  const sample = samples[safeIndex];

  const sampleComment = t("candidate.assess.coding.sampleComment");
  const sampleSolutions: Record<string, string> = {
    python: `def solve(n):\n    # ${sampleComment}\n    return n * (n + 1) // 2\n`,
    javascript: `function solve(n) {\n  // ${sampleComment}\n  return (n * (n + 1)) / 2;\n}\n`,
    java: `public class Solution {\n    // ${sampleComment}\n    public static int solve(int n) {\n        return n * (n + 1) / 2;\n    }\n}\n`,
    cpp: `#include <iostream>\nusing namespace std;\n\nint solve(int n) {\n    return n * (n + 1) / 2;\n}\n`,
  };

  useEffect(() => {
    const onPointerMove = (event: PointerEvent) => {
      const drag = resizingRef.current;
      const pane = rightPaneRef.current;
      if (!drag || !pane) return;
      const paneHeight = pane.getBoundingClientRect().height;
      const maxHeight = Math.max(220, Math.floor(paneHeight * 0.68));
      const next = Math.min(maxHeight, Math.max(150, drag.startHeight + (drag.startY - event.clientY)));
      setBottomHeight(next);
    };
    const onPointerUp = () => {
      if (!resizingRef.current) return;
      resizingRef.current = null;
      document.body.style.cursor = "";
      document.body.style.userSelect = "";
    };
    window.addEventListener("pointermove", onPointerMove);
    window.addEventListener("pointerup", onPointerUp);
    return () => {
      window.removeEventListener("pointermove", onPointerMove);
      window.removeEventListener("pointerup", onPointerUp);
    };
  }, []);

  const startResize = (event: React.PointerEvent<HTMLDivElement>) => {
    if (!bottomOpen) return;
    resizingRef.current = { startY: event.clientY, startHeight: bottomHeight };
    document.body.style.cursor = "row-resize";
    document.body.style.userSelect = "none";
  };

  const openBottomPanel = (tab: "testcase" | "result") => {
    setBottomTab(tab);
    setBottomOpen(true);
  };

  const run = useMutation({
    mutationFn: () => assessmentApi.runSamples(submissionId, question.id, source, language),
    onMutate: () => {
      setResultSource("samples");
      setBottomTab("result");
      setBottomOpen(true);
    },
    onSuccess: (results) => {
      const totalCount = results.length;
      if (totalCount === 0) return;
      const passedCount = results.filter(isAccepted).length;
      const firstFail = results.findIndex((item) => !isAccepted(item));
      setSampleIndex(firstFail >= 0 ? firstFail : 0);

      const hasExecError = results.some(isExecutionError);
      const summaryText = t("candidate.assess.coding.toastSamplesSummaryDesc", {
        passed: passedCount,
        total: totalCount,
      });

      if (passedCount === totalCount) {
        toast.success(t("candidate.assess.coding.toastAllSamplesTitle"), summaryText);
      } else if (hasExecError) {
        toast.error(t("candidate.assess.coding.toastExecErrorTitle"), summaryText);
      } else if (passedCount > 0) {
        toast.warning(t("candidate.assess.coding.toastPartialSamplesTitle"), summaryText);
      } else {
        toast.warning(t("candidate.assess.coding.toastFailedSamplesTitle"), summaryText);
      }
    },
    onError: (err) => {
      toast.error(t("candidate.assess.coding.toastSandboxErrorTitle"), getApiErrorMessage(err));
    },
  });

  const custom = useMutation({
    mutationFn: () => assessmentApi.runCustom(submissionId, question.id, source, language, customInput),
    onMutate: () => {
      setResultSource("custom");
      setBottomTab("result");
      setBottomOpen(true);
    },
    onSuccess: (res) => {
      const info = resolveCodingStatus(res?.status?.id, t, true);
      if (info.tone === "passed") {
        toast.success(info.label);
      } else {
        toast.error(t("candidate.assess.coding.customError"), info.label);
      }
    },
    onError: (err) => {
      toast.error(t("candidate.assess.coding.toastSandboxErrorTitle"), getApiErrorMessage(err));
    },
  });

  const formatCode = () => {
    if (locked || !source.trim()) return;
    const formatted = formatCandidateCode(source, language);
    if (formatted === source) {
      toast.info("Code đã gọn đẹp rồi");
      return;
    }
    if (formatted.length > 10000) {
      setSourceTooLong(true);
      return;
    }
    const editor = editorInstance.current;
    const model = editor?.getModel();
    if (editor && model) {
      editor.pushUndoStop();
      editor.executeEdits("format-candidate-code", [{ range: model.getFullModelRange(), text: formatted }]);
      editor.pushUndoStop();
    } else {
      changeCode(formatted);
    }
    toast.success("Đã format code");
  };

  const latest = useRef({
    locked,
    pending: run.isPending,
    source,
    language,
    run: () => {
      run.mutate();
    },
    format: formatCode,
  });
  latest.current = {
    locked,
    pending: run.isPending,
    source,
    language,
    run: () => {
      run.mutate();
    },
    format: formatCode,
  };

  const action = useRef<monaco.IDisposable | undefined>(undefined);
  const formatAction = useRef<monaco.IDisposable | undefined>(undefined);
  useEffect(() => () => {
    action.current?.dispose();
    formatAction.current?.dispose();
  }, []);

  const onMount: OnMount = editor => {
    editorInstance.current = editor;
    action.current?.dispose();
    formatAction.current?.dispose();
    action.current = editor.addAction({
      id: "run-assessment-samples",
      label: t("candidate.assess.coding.runSamplesAction"),
      keybindings: [monaco.KeyMod.CtrlCmd | monaco.KeyCode.Enter],
      run: () => {
        const state = latest.current;
        if (!state.locked && !state.pending && state.source.trim() && state.language) state.run();
      },
    });
    formatAction.current = editor.addAction({
      id: "format-assessment-code",
      label: "Format Code",
      keybindings: [monaco.KeyMod.Shift | monaco.KeyMod.Alt | monaco.KeyCode.KeyF],
      run: () => {
        latest.current.format();
      },
    });
  };

  const changeCode = (nextSource: string, nextLanguage = language) => {
    if (locked) return;
    onChange({ questionId: question.id, answerText: nextSource, language: nextLanguage });
    run.reset(); custom.reset(); setSourceTooLong(false);
  };

  const sampleResults = run.data;
  const activeSampleResult = sampleResults?.[safeIndex];
  const passedSampleCount = sampleResults ? sampleResults.filter(isAccepted).length : 0;
  const totalSampleCount = sampleResults?.length ?? 0;
  const allSamplesPassed = totalSampleCount > 0 && passedSampleCount === totalSampleCount;
  const firstFailedSample = sampleResults?.find((item) => !isAccepted(item));
  const overallSampleResult = allSamplesPassed ? sampleResults?.[0] : (firstFailedSample ?? sampleResults?.[0]);
  const overallSampleStatus = overallSampleResult ? resolveCodingStatus(overallSampleResult.status?.id, t, false) : null;
  const activeSampleStatus = activeSampleResult ? resolveCodingStatus(activeSampleResult.status?.id, t, false) : null;
  const allCompileError = Boolean(sampleResults && sampleResults.length > 0 && sampleResults.every(isCompileError));

  const customResult = custom.data;
  const customStatus = customResult ? resolveCodingStatus(customResult.status?.id, t, true) : null;

  const isRunningAny = run.isPending || custom.isPending;
  const hasAnyResult = Boolean(
    (resultSource === "samples" && (sampleResults || run.error))
    || (resultSource === "custom" && (customResult || custom.error))
    || sampleResults
    || customResult,
  );

  // Determine status pill shown on the Test Result tab header
  const headerBadge = (() => {
    if (isRunningAny) return null;
    if (resultSource === "custom" && customStatus) {
      return {
        tone: customStatus.tone,
        text: customStatus.label,
      };
    }
    if (sampleResults && totalSampleCount > 0 && overallSampleStatus) {
      if (allSamplesPassed) {
        return { tone: "passed" as const, text: `${passedSampleCount}/${totalSampleCount} Accepted` };
      }
      if (allCompileError) {
        return { tone: "error" as const, text: t("candidate.assess.coding.statusCompileError") };
      }
      return {
        tone: overallSampleStatus.tone,
        text: `${passedSampleCount}/${totalSampleCount} · ${overallSampleStatus.label}`,
      };
    }
    return null;
  })();

  const activeErrorDetail = extractErrorDetail(activeSampleResult);
  const compileErrorDetail = extractErrorDetail(sampleResults?.[0]);
  const customErrorDetail = extractErrorDetail(customResult);

  return (
    <div
      className={`grid h-full min-h-0 min-w-0 gap-2.5 ${
        sidebarCollapsed
          ? "grid-cols-1 grid-rows-1"
          : "max-lg:grid-rows-[minmax(7.5rem,0.32fr)_minmax(0,1fr)] lg:grid-cols-[minmax(18rem,0.35fr)_minmax(0,1fr)] lg:grid-rows-1"
      }`}
    >
      {/* LEFT PANE: Problem Description */}
      {!sidebarCollapsed && (
        <section className="flex h-full min-h-0 min-w-0 flex-col overflow-hidden rounded-xl border border-[var(--color-border-default)] bg-[var(--color-surface-card)]">
          <div className="flex shrink-0 items-center justify-between gap-2 border-b border-[var(--color-border-default)] px-3.5 py-2.5">
            <h2 className="min-w-0 truncate text-base font-semibold">
              {t("candidate.assess.coding.defaultTitle", {
                title: question.coding?.title ?? t("candidate.assess.coding.fallbackTitleName"),
                points: question.points,
              })}
            </h2>
            <button
              type="button"
              onClick={() => setSidebarCollapsed(true)}
              title="Thu gọn đề bài"
              aria-label="Thu gọn đề bài"
              className="inline-flex size-8 shrink-0 items-center justify-center rounded-lg border border-transparent text-[var(--color-on-surface-variant)] transition-colors hover:border-[var(--color-border-default)] hover:bg-[var(--color-surface-container-low)] hover:text-[var(--color-on-surface)]"
            >
              <PanelLeftClose className="size-4" aria-hidden="true" />
            </button>
          </div>
          <div className="scrollbar-subtle min-h-0 flex-1 space-y-4 overflow-y-auto p-4 sm:p-5">
            <ExamMarkdown text={question.questionText} />
            <div className="flex flex-wrap gap-3 rounded-lg bg-[var(--color-primary-subtle)] p-3 text-sm">
              <span className="inline-flex items-center gap-2">
                <Clock className="size-4" aria-hidden="true" />
                {question.coding?.timeLimitMs} ms
              </span>
              <span>{question.coding?.memoryMb} MB</span>
            </div>
            {question.coding?.constraints?.trim() && (
              <div className="space-y-2">
                <h3 className="font-medium">{t("candidate.assess.coding.constraintsHeading")}</h3>
                <pre className="overflow-auto whitespace-pre-wrap break-words rounded-lg bg-[var(--color-surface-container-low)] p-3 text-sm">{question.coding.constraints}</pre>
              </div>
            )}
            <h3 className="font-medium">{t("candidate.assess.coding.examplesHeading")}</h3>
            {samples.map((test, index) => (
              <details key={index} open={index === 0} className="rounded-lg bg-[var(--color-surface-container-low)] p-3 text-sm">
                <summary className="cursor-pointer font-medium">{t("candidate.assess.coding.exampleItem", { index: index + 1 })}</summary>
                <pre className="mt-3 overflow-auto whitespace-pre-wrap break-words font-mono text-xs leading-5">
                  {t("candidate.assess.coding.exampleIo", { input: test.input, output: test.expectedOutput })}
                </pre>
                {test.explanation?.trim() && (
                  <p className="mt-2 text-xs leading-5 text-[var(--color-on-surface-variant)]">
                    {t("candidate.assess.coding.exampleExplanation", { text: test.explanation })}
                  </p>
                )}
              </details>
            ))}
            <p className="text-xs leading-5 text-[var(--color-on-surface-variant)]">
              {t("candidate.assess.coding.sandboxHint")}
            </p>
          </div>
        </section>
      )}

      {/* RIGHT PANE: Editor + Bottom Testcase/Test Result Drawer */}
      <div ref={rightPaneRef} className="flex h-full min-h-0 min-w-0 flex-col gap-2 overflow-hidden">
        {/* TOP: Code Editor Card */}
        <section className="flex min-h-0 flex-1 flex-col overflow-hidden rounded-xl border border-[var(--color-border-default)] bg-[var(--color-surface-card)]">
          <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-[var(--color-border-default)] px-3 py-1.5">
            <div className="flex min-w-0 flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => setSidebarCollapsed((prev) => !prev)}
                title={sidebarCollapsed ? "Mở lại đề bài" : "Thu gọn đề bài"}
                aria-label={sidebarCollapsed ? "Mở lại đề bài" : "Thu gọn đề bài"}
                aria-pressed={sidebarCollapsed}
                className={`inline-flex h-8 items-center gap-1.5 rounded-lg border px-2 text-xs font-medium transition-colors ${
                  sidebarCollapsed
                    ? "border-[var(--color-primary)]/30 bg-[var(--color-primary-subtle)] text-[var(--color-primary)] hover:bg-[var(--color-primary)]/15"
                    : "border-[var(--color-border-default)] bg-white text-[var(--color-on-surface-variant)] hover:bg-[var(--color-surface-container-low)] hover:text-[var(--color-on-surface)]"
                }`}
              >
                {sidebarCollapsed ? (
                  <PanelLeftOpen className="size-4 shrink-0" aria-hidden="true" />
                ) : (
                  <PanelLeftClose className="size-4 shrink-0" aria-hidden="true" />
                )}
                {sidebarCollapsed && <span className="hidden sm:inline">Đề bài</span>}
              </button>
              <span className="hidden h-5 w-px bg-[var(--color-border-default)] sm:block" aria-hidden="true" />
              <label className="inline-flex items-center gap-2 text-xs font-medium text-[var(--color-on-surface-variant)] sm:text-sm">
                <span className="shrink-0">{t("candidate.assess.coding.languageLabel")}</span>
                <select
                  className="h-8 min-w-28 rounded-lg border border-[var(--color-border-default)] bg-white px-2.5 text-xs font-semibold text-[var(--color-on-surface)] outline-none transition-colors focus:border-[var(--color-primary)] focus:ring-2 focus:ring-[var(--color-primary)]/15 disabled:cursor-not-allowed disabled:opacity-60 sm:text-sm"
                  value={language}
                  disabled={locked || run.isPending || custom.isPending}
                  onChange={(event) => {
                    const next = event.target.value;
                    const switchLanguage = () => {
                      if (!latest.current.locked) changeCode(starters[next] ?? "", next);
                    };
                    if (source !== (starters[language] ?? "")) {
                      askConfirm({
                        title: t("candidate.assess.coding.switchLangTitle"),
                        description: t("candidate.assess.coding.switchLangDesc"),
                        confirmLabel: t("candidate.assess.coding.switchLangConfirm"),
                        onConfirm: switchLanguage,
                      });
                    } else switchLanguage();
                  }}
                >
                  {languages.map((item) => (
                    <option key={item} value={item}>
                      {languageLabels[item] ?? item}
                    </option>
                  ))}
                </select>
              </label>
            </div>
            <div className="flex items-center gap-1.5">
              {isDemo && (
                <Button
                  size="sm"
                  variant="secondary"
                  disabled={locked || run.isPending || custom.isPending || !language}
                  onClick={() => {
                    const solution = sampleSolutions[language] ?? t("candidate.assess.coding.sampleFallbackComment");
                    changeCode(solution);
                    toast.success(t("candidate.assess.coding.sampleCodeInserted"));
                  }}
                  title={t("candidate.assess.coding.insertSampleTitle")}
                >
                  <Sparkles className="size-3.5 text-amber-500" aria-hidden="true" />
                  {t("candidate.assess.coding.insertSampleButton")}
                </Button>
              )}
              <button
                type="button"
                disabled={locked || run.isPending || custom.isPending || !source.trim()}
                onClick={formatCode}
                title="Format code (Shift+Alt+F)"
                aria-label="Format code"
                className="inline-flex size-8 items-center justify-center rounded-lg border border-[var(--color-border-default)] bg-white text-[var(--color-on-surface-variant)] transition-colors hover:border-[var(--color-primary)]/40 hover:bg-[var(--color-primary-subtle)] hover:text-[var(--color-primary)] disabled:cursor-not-allowed disabled:opacity-50"
              >
                <WandSparkles className="size-3.5" aria-hidden="true" />
              </button>
              <Button
                size="sm"
                variant="secondary"
                disabled={locked || run.isPending || custom.isPending || !language}
                onClick={() =>
                  askConfirm({
                    title: t("candidate.assess.coding.resetCodeTitle"),
                    description: t("candidate.assess.coding.resetCodeDesc"),
                    confirmLabel: t("candidate.assess.coding.resetCodeConfirm"),
                    onConfirm: () => {
                      if (!latest.current.locked) changeCode(starters[language] ?? "");
                    },
                  })
                }
              >
                <RotateCcw className="size-3.5" aria-hidden="true" />
                {t("candidate.assess.coding.resetCodeButton")}
              </Button>
            </div>
          </div>
          <div className="min-h-0 flex-1 select-text overflow-hidden bg-[#1e1e1e]">
            <Editor
              height="100%"
              language={language}
              theme="vs-dark"
              value={source}
              onMount={onMount}
              options={{
                readOnly: locked,
                minimap: { enabled: false },
                fontSize: 13.5,
                lineHeight: 21,
                padding: { top: 10, bottom: 10 },
                fontFamily: "'Fira Code', 'Cascadia Code', 'JetBrains Mono', Consolas, monospace",
                fontLigatures: true,
                automaticLayout: true,
                wordWrap: "on",
                scrollBeyondLastLine: false,
                accessibilitySupport: "on",
                ariaLabel: t("candidate.assess.coding.editorAriaLabel"),
                tabFocusMode: true,
              }}
              onChange={(value) => {
                if (locked) return;
                if ((value ?? "") === source) return;
                if ((value?.length ?? 0) > 10000) {
                  editorInstance.current?.setValue(source);
                  setSourceTooLong(true);
                } else {
                  changeCode(value ?? "");
                  setSourceTooLong(false);
                }
              }}
            />
          </div>
          {sourceTooLong && (
            <div className="shrink-0 border-t border-[var(--color-border-default)] bg-[var(--color-surface-card)] px-3 py-2">
              <FieldError message={t("candidate.assess.coding.sourceTooLongError")} />
            </div>
          )}

          {/* Action Bar directly underneath Code Editor */}
          <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-t border-[var(--color-border-default)] bg-[var(--color-surface-card)] px-3 py-2">
            <div className="flex min-w-0 flex-wrap items-center gap-2 text-xs text-[var(--color-on-surface-variant)]">
              <span>
                {formatNumber(source.length, undefined, locale)}/{formatNumber(10000, undefined, locale)}
              </span>
            </div>
            <div className="flex shrink-0 items-center gap-2">
              <Button
                size="sm"
                variant="secondary"
                disabled={locked || run.isPending || custom.isPending || !language || !source.trim() || !samples.length}
                onClick={() => run.mutate()}
              >
                <Play className="size-3.5" aria-hidden="true" />
                {run.isPending ? t("candidate.assess.coding.runningSamples") : t("candidate.assess.coding.runSamplesButton")}
              </Button>
              {onSubmitExam && (
                <Button
                  size="sm"
                  disabled={submittingExam}
                  onClick={onSubmitExam}
                  className="gap-1.5 bg-emerald-600 font-bold hover:bg-emerald-700"
                >
                  <Send className="size-3.5" aria-hidden="true" />
                  {submitExamLabel ?? t("candidate.assess.take.submitExamButton")}
                </Button>
              )}
            </div>
          </div>
        </section>

        {/* BOTTOM DRAWER: LeetCode-style Testcase | Test Result */}
        <section
          aria-label={t("candidate.assess.coding.consoleAria")}
          style={bottomOpen ? { height: `${bottomHeight}px` } : undefined}
          className="flex shrink-0 flex-col overflow-hidden rounded-xl border border-[var(--color-border-default)] bg-[var(--color-surface-card)] shadow-sm transition-[height] duration-150 ease-out"
        >
          {/* Optional drag resize handle when expanded */}
          {bottomOpen && (
            <div
              role="separator"
              aria-orientation="horizontal"
              aria-label="Kéo để thay đổi chiều cao khung Testcase / Test Result"
              onPointerDown={startResize}
              className="group flex h-2 shrink-0 cursor-row-resize items-center justify-center bg-[var(--color-surface-alt)] hover:bg-[var(--color-primary-subtle)]"
            >
              <span className="h-0.5 w-10 rounded-full bg-[var(--color-outline-variant)] transition-colors group-hover:bg-[var(--color-primary)]" />
            </div>
          )}

          {/* Tab Header Bar (matches LeetCode style: ✓ Testcase | >_ Test Result) */}
          <div className="flex shrink-0 items-center justify-between gap-2 border-b border-[var(--color-border-default)]/80 bg-[var(--color-surface-alt)]/80 px-2.5 py-1.5">
            <div className="flex min-w-0 items-center gap-1" role="tablist" aria-label={t("candidate.assess.coding.consoleModesAria")}>
              <button
                type="button"
                role="tab"
                aria-selected={bottomOpen && bottomTab === "testcase"}
                onClick={() => openBottomPanel("testcase")}
                className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-xs font-semibold transition-colors sm:text-[13px] ${
                  bottomOpen && bottomTab === "testcase"
                    ? "bg-white text-[var(--color-on-surface)] shadow-sm ring-1 ring-[var(--color-border-default)]"
                    : "text-[var(--color-on-surface-variant)] hover:bg-white/70 hover:text-[var(--color-on-surface)]"
                }`}
              >
                <CheckSquare className="size-3.5 shrink-0 text-emerald-600" aria-hidden="true" />
                <span>Testcase</span>
              </button>

              <span className="mx-0.5 h-4 w-px bg-[var(--color-border-default)]" aria-hidden="true" />

              <button
                type="button"
                role="tab"
                aria-selected={bottomOpen && bottomTab === "result"}
                onClick={() => openBottomPanel("result")}
                className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-xs font-semibold transition-colors sm:text-[13px] ${
                  bottomOpen && bottomTab === "result"
                    ? "bg-white text-[var(--color-on-surface)] shadow-sm ring-1 ring-[var(--color-border-default)]"
                    : "text-[var(--color-on-surface-variant)] hover:bg-white/70 hover:text-[var(--color-on-surface)]"
                }`}
              >
                {isRunningAny ? (
                  <Loader2 className="size-3.5 shrink-0 animate-spin text-[var(--color-primary)]" aria-hidden="true" />
                ) : (
                  <Terminal className="size-3.5 shrink-0 text-emerald-600" aria-hidden="true" />
                )}
                <span>Test Result</span>
                {headerBadge && (
                  <span
                    className={`ml-0.5 size-2 rounded-full ${
                      headerBadge.tone === "passed"
                        ? "bg-emerald-500"
                        : headerBadge.tone === "processing"
                          ? "bg-amber-500"
                          : "bg-rose-500"
                    }`}
                    aria-hidden="true"
                  />
                )}
              </button>
            </div>

            <div className="flex shrink-0 items-center gap-2">
              {headerBadge && (
                <button
                  type="button"
                  onClick={() => openBottomPanel("result")}
                  className={`hidden items-center gap-1 rounded-full border px-2.5 py-0.5 text-[11px] font-semibold transition-opacity hover:opacity-85 sm:inline-flex ${
                    headerBadge.tone === "passed"
                      ? "border-emerald-200 bg-emerald-50 text-emerald-700"
                      : headerBadge.tone === "processing"
                        ? "border-amber-200 bg-amber-50 text-amber-800"
                        : "border-rose-200 bg-rose-50 text-rose-700"
                  }`}
                >
                  {headerBadge.tone === "passed" ? (
                    <CheckCircle2 className="size-3 shrink-0" aria-hidden="true" />
                  ) : (
                    <CircleAlert className="size-3 shrink-0" aria-hidden="true" />
                  )}
                  <span className="max-w-[200px] truncate">{headerBadge.text}</span>
                </button>
              )}

              <button
                type="button"
                onClick={() => setBottomOpen((prev) => !prev)}
                title={bottomOpen ? "Thu gọn bảng Testcase / Test Result" : "Mở bảng Testcase / Test Result"}
                aria-label={bottomOpen ? "Thu gọn bảng Testcase / Test Result" : "Mở bảng Testcase / Test Result"}
                aria-expanded={bottomOpen}
                className="inline-flex size-7 items-center justify-center rounded-lg text-[var(--color-on-surface-variant)] transition-colors hover:bg-white hover:text-[var(--color-on-surface)]"
              >
                {bottomOpen ? (
                  <ChevronDown className="size-4" aria-hidden="true" />
                ) : (
                  <ChevronUp className="size-4" aria-hidden="true" />
                )}
              </button>
            </div>
          </div>

          {/* Drawer Body (only rendered when expanded) */}
          {bottomOpen && (
            <div className="scrollbar-subtle min-h-0 flex-1 overflow-y-auto bg-white p-3.5 sm:p-4">
              {bottomTab === "testcase" ? (
                <div className="space-y-3">
                  <div className="flex flex-wrap items-center gap-1.5" aria-label={t("candidate.assess.coding.sampleCaseNavAria")}>
                    {samples.map((_, index) => {
                      const active = testcaseSelection === index;
                      return (
                        <button
                          key={index}
                          type="button"
                          onClick={() => setTestcaseSelection(index)}
                          className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors ${
                            active
                              ? "bg-[var(--color-surface-container-highest)] text-[var(--color-on-surface)]"
                              : "bg-transparent text-[var(--color-on-surface-variant)] hover:bg-[var(--color-surface-container-low)] hover:text-[var(--color-on-surface)]"
                          }`}
                        >
                          Case {index + 1}
                        </button>
                      );
                    })}
                    <button
                      type="button"
                      onClick={() => setTestcaseSelection("custom")}
                      className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors ${
                        testcaseSelection === "custom"
                          ? "bg-[var(--color-primary-subtle)] text-[var(--color-primary)]"
                          : "bg-transparent text-[var(--color-on-surface-variant)] hover:bg-[var(--color-surface-container-low)] hover:text-[var(--color-on-surface)]"
                      }`}
                    >
                      + {t("candidate.assess.coding.customInputTab")}
                    </button>
                  </div>

                  {testcaseSelection === "custom" ? (
                    <div className="space-y-2.5">
                      <p className="text-xs text-[var(--color-on-surface-variant)]">
                        {t("candidate.assess.coding.customStdinHint")}
                      </p>
                      <textarea
                        rows={4}
                        maxLength={10000}
                        spellCheck={false}
                        aria-label={t("candidate.assess.coding.customStdinLabel")}
                        className={`${assessmentInput} font-mono text-xs`}
                        value={customInput}
                        disabled={locked || custom.isPending}
                        onChange={event => { setCustomInput(event.target.value); custom.reset(); }}
                      />
                      <div className="flex items-center gap-2">
                        <Button
                          size="sm"
                          variant="secondary"
                          disabled={locked || custom.isPending || run.isPending || !language || !source.trim()}
                          onClick={() => custom.mutate()}
                        >
                          <Play className="size-3.5" aria-hidden="true" />
                          {custom.isPending ? t("candidate.assess.coding.runningCustom") : t("candidate.assess.coding.runCustomButton")}
                        </Button>
                      </div>
                    </div>
                  ) : selectedSampleForTestcase ? (
                    <div className="space-y-3 text-xs">
                      <div>
                        <p className="mb-1 text-[11px] font-semibold uppercase tracking-wide text-[var(--color-on-surface-variant)]">
                          {t("candidate.assess.coding.inputLabel")}
                        </p>
                        <pre className="overflow-auto whitespace-pre-wrap break-words rounded-lg border border-[var(--color-border-default)]/70 bg-[var(--color-surface-container-low)] px-3 py-2 font-mono text-xs text-[var(--color-on-surface)]">
                          {selectedSampleForTestcase.input || t("candidate.assess.coding.emptyOutput")}
                        </pre>
                      </div>
                      <div>
                        <p className="mb-1 text-[11px] font-semibold uppercase tracking-wide text-[var(--color-on-surface-variant)]">
                          {t("candidate.assess.coding.expectedOutputLabel")}
                        </p>
                        <pre className="overflow-auto whitespace-pre-wrap break-words rounded-lg border border-[var(--color-border-default)]/70 bg-[var(--color-surface-container-low)] px-3 py-2 font-mono text-xs text-[var(--color-on-surface)]">
                          {selectedSampleForTestcase.expectedOutput || t("candidate.assess.coding.emptyOutput")}
                        </pre>
                      </div>
                      {selectedSampleForTestcase.explanation?.trim() && (
                        <p className="text-xs leading-5 text-[var(--color-on-surface-variant)]">
                          {t("candidate.assess.coding.exampleExplanation", { text: selectedSampleForTestcase.explanation })}
                        </p>
                      )}
                    </div>
                  ) : (
                    <p className="text-xs text-[var(--color-on-surface-variant)]">
                      {t("candidate.assess.coding.noOutputYet")}
                    </p>
                  )}
                </div>
              ) : (
                /* TEST RESULT TAB */
                <div className="space-y-3">
                  {isRunningAny ? (
                    <div role="status" className="flex items-center gap-2.5 rounded-xl border border-[var(--color-border-default)] bg-[var(--color-surface-alt)] px-4 py-3 text-xs font-medium text-[var(--color-on-surface)]">
                      <Loader2 className="size-4 animate-spin text-[var(--color-primary)]" aria-hidden="true" />
                      <span>{t("candidate.assess.coding.runningInSandbox")}</span>
                    </div>
                  ) : !hasAnyResult ? (
                    <div className="flex flex-col items-center justify-center gap-2 py-8 text-center">
                      <Terminal className="size-6 text-[var(--color-outline)]" aria-hidden="true" />
                      <p className="text-xs font-medium text-[var(--color-on-surface-variant)]">
                        {t("candidate.assess.coding.noOutputYet")} — Bấm <strong>{t("candidate.assess.coding.runSamplesButton")}</strong> để xem kết quả.
                      </p>
                    </div>
                  ) : resultSource === "custom" ? (
                    /* CUSTOM INPUT RESULT */
                    <div className="space-y-3">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2.5">
                          {customStatus && (
                            <span
                              role="status"
                              className={`inline-flex items-center gap-1.5 text-sm font-bold ${
                                customStatus.tone === "passed"
                                  ? "text-emerald-600"
                                  : customStatus.tone === "processing"
                                    ? "text-amber-700"
                                    : "text-rose-600"
                              }`}
                            >
                              {customStatus.tone === "passed" ? (
                                <CheckCircle2 className="size-4 shrink-0" aria-hidden="true" />
                              ) : (
                                <XCircle className="size-4 shrink-0" aria-hidden="true" />
                              )}
                              {customStatus.label}
                            </span>
                          )}
                          {formatRuntimeMs(customResult?.time) && (
                            <span className="text-xs text-[var(--color-on-surface-variant)]">
                              Runtime: {formatRuntimeMs(customResult?.time)}
                            </span>
                          )}
                        </div>
                        {sampleResults && (
                          <button
                            type="button"
                            onClick={() => setResultSource("samples")}
                            className="text-xs font-medium text-[var(--color-primary)] hover:underline"
                          >
                            Xem kết quả Sample Tests
                          </button>
                        )}
                      </div>

                      <AssessmentError error={custom.error} />

                      {customErrorDetail && (
                        <div className="rounded-xl border border-rose-200 bg-rose-50/90 p-3">
                          <p className="mb-1.5 text-[11px] font-bold uppercase tracking-wide text-rose-700">
                            {isCompileError(customResult)
                              ? t("candidate.assess.coding.statusCompileError")
                              : t("candidate.assess.coding.terminalLabel")}
                          </p>
                          <pre className="overflow-auto whitespace-pre-wrap break-words font-mono text-xs leading-5 text-rose-900">
                            {customErrorDetail}
                          </pre>
                        </div>
                      )}

                      {customResult && !isCompileError(customResult) && (
                        <div className="space-y-2.5 text-xs">
                          <div>
                            <p className="mb-1 text-[11px] font-semibold uppercase tracking-wide text-[var(--color-on-surface-variant)]">
                              {t("candidate.assess.coding.inputLabel")}
                            </p>
                            <pre className="overflow-auto whitespace-pre-wrap break-words rounded-lg border border-[var(--color-border-default)]/70 bg-[var(--color-surface-container-low)] px-3 py-2 font-mono text-xs">
                              {customInput || t("candidate.assess.coding.emptyOutput")}
                            </pre>
                          </div>
                          <div>
                            <p className="mb-1 text-[11px] font-semibold uppercase tracking-wide text-[var(--color-on-surface-variant)]">
                              {t("candidate.assess.coding.stdoutLabel")}
                            </p>
                            <pre className="overflow-auto whitespace-pre-wrap break-words rounded-lg border border-[var(--color-border-default)]/70 bg-[var(--color-surface-container-low)] px-3 py-2 font-mono text-xs">
                              {customResult.stdout || t("candidate.assess.coding.emptyOutput")}
                            </pre>
                          </div>
                        </div>
                      )}
                    </div>
                  ) : (
                    /* SAMPLE TESTS RESULT */
                    <div className="space-y-3">
                      <AssessmentError error={run.error} />

                      {sampleResults && overallSampleStatus && (
                        <>
                          {/* Verdict Header */}
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div className="flex flex-wrap items-center gap-2.5">
                              <span
                                role="status"
                                className={`inline-flex items-center gap-1.5 text-sm font-bold ${
                                  overallSampleStatus.tone === "passed"
                                    ? "text-emerald-600"
                                    : overallSampleStatus.tone === "processing"
                                      ? "text-amber-700"
                                      : "text-rose-600"
                                }`}
                              >
                                {overallSampleStatus.tone === "passed" ? (
                                  <CheckCircle2 className="size-4 shrink-0" aria-hidden="true" />
                                ) : overallSampleStatus.tone === "processing" ? (
                                  <Clock className="size-4 shrink-0" aria-hidden="true" />
                                ) : (
                                  <XCircle className="size-4 shrink-0" aria-hidden="true" />
                                )}
                                {overallSampleStatus.label}
                              </span>
                              <span className="text-xs font-medium text-[var(--color-on-surface-variant)]">
                                {passedSampleCount}/{totalSampleCount} testcases passed
                              </span>
                              {!allCompileError && formatRuntimeMs(activeSampleResult?.time) && (
                                <span className="text-xs text-[var(--color-on-surface-variant)]">
                                  · Runtime: {formatRuntimeMs(activeSampleResult?.time)}
                                </span>
                              )}
                            </div>
                            {customResult && (
                              <button
                                type="button"
                                onClick={() => setResultSource("custom")}
                                className="text-xs font-medium text-[var(--color-primary)] hover:underline"
                              >
                                Xem kết quả Custom Input
                              </button>
                            )}
                          </div>

                          {/* If Compilation Error: show clean full-width compiler error without redundant Case I/O */}
                          {allCompileError ? (
                            <div className="rounded-xl border border-rose-200 bg-rose-50/90 p-3.5">
                              <p className="mb-1.5 text-[11px] font-bold uppercase tracking-wide text-rose-700">
                                {t("candidate.assess.coding.statusCompileError")}
                              </p>
                              <pre className="overflow-auto whitespace-pre-wrap break-words font-mono text-xs leading-5 text-rose-900">
                                {compileErrorDetail || t("candidate.assess.coding.statusCompileError")}
                              </pre>
                            </div>
                          ) : (
                            <>
                              {/* Case Selector Pills */}
                              <div className="flex flex-wrap items-center gap-1.5" aria-label={t("candidate.assess.coding.sampleCaseNavAria")}>
                                {samples.map((_, index) => {
                                  const caseRes = sampleResults[index];
                                  const passed = isAccepted(caseRes);
                                  const isSelected = safeIndex === index;
                                  return (
                                    <button
                                      key={index}
                                      type="button"
                                      onClick={() => setSampleIndex(index)}
                                      className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors ${
                                        isSelected
                                          ? "bg-[var(--color-surface-container-highest)] text-[var(--color-on-surface)]"
                                          : "bg-transparent text-[var(--color-on-surface-variant)] hover:bg-[var(--color-surface-container-low)] hover:text-[var(--color-on-surface)]"
                                      }`}
                                    >
                                      <span
                                        className={`size-1.5 rounded-full ${
                                          passed ? "bg-emerald-500" : "bg-rose-500"
                                        }`}
                                        aria-hidden="true"
                                      />
                                      Case {index + 1}
                                    </button>
                                  );
                                })}
                              </div>

                              {/* Per-case error output (Runtime Error / TLE / Compile Error / Stderr) */}
                              {activeErrorDetail && (
                                <div className="rounded-xl border border-rose-200 bg-rose-50/90 p-3">
                                  <p className="mb-1.5 text-[11px] font-bold uppercase tracking-wide text-rose-700">
                                    {activeSampleStatus?.tone === "error"
                                      ? activeSampleStatus.label
                                      : t("candidate.assess.coding.terminalLabel")}
                                  </p>
                                  <pre className="overflow-auto whitespace-pre-wrap break-words font-mono text-xs leading-5 text-rose-900">
                                    {activeErrorDetail}
                                  </pre>
                                </div>
                              )}

                              {/* Input / Output / Expected */}
                              {sample && (
                                <div className="space-y-2.5 text-xs">
                                  <div>
                                    <p className="mb-1 text-[11px] font-semibold uppercase tracking-wide text-[var(--color-on-surface-variant)]">
                                      {t("candidate.assess.coding.inputLabel")}
                                    </p>
                                    <pre className="overflow-auto whitespace-pre-wrap break-words rounded-lg border border-[var(--color-border-default)]/70 bg-[var(--color-surface-container-low)] px-3 py-2 font-mono text-xs">
                                      {sample.input || t("candidate.assess.coding.emptyOutput")}
                                    </pre>
                                  </div>

                                  {(!isExecutionError(activeSampleResult) || Boolean(activeSampleResult?.stdout?.trim())) && (
                                    <div>
                                      <p className="mb-1 text-[11px] font-semibold uppercase tracking-wide text-[var(--color-on-surface-variant)]">
                                        {t("candidate.assess.coding.actualOutputLabel")}
                                      </p>
                                      <pre
                                        className={`overflow-auto whitespace-pre-wrap break-words rounded-lg border px-3 py-2 font-mono text-xs ${
                                          activeSampleStatus?.tone === "failed"
                                            ? "border-rose-200 bg-rose-50/60 text-rose-900"
                                            : activeSampleStatus?.tone === "passed"
                                              ? "border-emerald-200 bg-emerald-50/50 text-emerald-950"
                                              : "border-[var(--color-border-default)]/70 bg-[var(--color-surface-container-low)]"
                                        }`}
                                      >
                                        {activeSampleResult?.stdout && activeSampleResult.stdout.length > 0
                                          ? activeSampleResult.stdout
                                          : t("candidate.assess.coding.emptyOutput")}
                                      </pre>
                                    </div>
                                  )}

                                  <div>
                                    <p className="mb-1 text-[11px] font-semibold uppercase tracking-wide text-[var(--color-on-surface-variant)]">
                                      {t("candidate.assess.coding.expectedOutputLabel")}
                                    </p>
                                    <pre className="overflow-auto whitespace-pre-wrap break-words rounded-lg border border-[var(--color-border-default)]/70 bg-[var(--color-surface-container-low)] px-3 py-2 font-mono text-xs">
                                      {sample.expectedOutput || t("candidate.assess.coding.emptyOutput")}
                                    </pre>
                                  </div>
                                </div>
                              )}
                            </>
                          )}
                        </>
                      )}
                    </div>
                  )}
                </div>
              )}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
