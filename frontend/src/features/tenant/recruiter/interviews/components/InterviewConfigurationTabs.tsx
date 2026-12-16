import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useForm, type FieldErrors } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { AlertTriangle, BrainCircuit, ChevronDown, ClipboardList, RotateCcw, Save, Scale, Settings2, ShieldCheck } from "lucide-react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { aiInterviewApi } from "@/api/tenant/aiInterviewApi";
import { jobApi } from "@/api/tenant/jobApi";
import { knowledgeApi } from "@/api/tenant/knowledgeApi";
import { type AiInterviewConfig, type InterviewProcessConfig } from "@/api/types/aiInterview";
import { AssessmentError, FieldError, assessmentInput, assessmentMuted } from "@/components/ux/assessmentUi";
import { useT } from "@/i18n";
import { getApiErrorMessage } from "@/lib/axios";
import { queryKeys } from "@/lib/query-keys";
import { cn } from "@/lib/utils";
import { toast } from "@/stores/toastStore";
import { createAiInterviewConfigSchema, toFormValues, toRequest, type ConfigValues } from "../utils/aiInterviewConfigSchema";
import { ExerciseStructureConfigurator } from "./ExerciseStructureConfigurator";
import { SpeechPreviewPanel } from "./SpeechPreviewPanel";
import {
  createConversationAssessmentSchema,
  defaultProcesses,
  getAssessmentCriteria,
  interviewDurationMinutes,
  normalizeProcesses,
  processCount,
} from "../utils/interviewProcessSettings";

type Tab = "general" | "exercise";

type Props = {
  jobId: number;
  config: AiInterviewConfig;
  jobSkills: string[];
  activeSubTab?: Tab;
  onSubTabChange?: (tab: Tab) => void;
  hideInternalTabs?: boolean;
};

export function InterviewConfigurationTabs({
  jobId,
  config,
  jobSkills,
  activeSubTab,
  onSubTabChange,
  hideInternalTabs = false,
}: Props) {
  const t = useT();
  const [internalTab, setInternalTab] = useState<Tab>("general");
  const tab = activeSubTab ?? internalTab;
  const setTab = (nextTab: Tab) => {
    setInternalTab(nextTab);
    onSubTabChange?.(nextTab);
  };

  const schema = useMemo(() => createAiInterviewConfigSchema(t), [t]);
  const assessmentSchema = useMemo(() => createConversationAssessmentSchema(t), [t]);
  const criteria = useMemo(() => getAssessmentCriteria(t), [t]);

  const client = useQueryClient();
  const form = useForm<ConfigValues>({ resolver: zodResolver(schema), defaultValues: toFormValues(config) });
  const [processes, setProcesses] = useState<InterviewProcessConfig[]>(() => normalizeProcesses(config?.policy?.processes ?? defaultProcesses()));
  const [exerciseDirty, setExerciseDirty] = useState(() => JSON.stringify(config?.policy?.processes ?? []) !== JSON.stringify(normalizeProcesses(config?.policy?.processes ?? defaultProcesses())));
  const [saveMessage, setSaveMessage] = useState<string | null>(null);
  const [autoBalanceWeights, setAutoBalanceWeights] = useState(true);
  const processesRef = useRef(processes);

  useEffect(() => {
    form.setValue("questionCount", processCount(processes), { shouldValidate: true, shouldDirty: true });
    form.setValue("policy.durationMinutes", interviewDurationMinutes(processes), { shouldValidate: true, shouldDirty: true });
    form.setValue("policy.miniAssessmentEnabled", false);
    form.setValue("policy.schemaVersion", 2);
  }, [form, processes]);

  useEffect(() => {
    const selectedSkills = form.getValues("policy.selectedSkills") ?? [];
    if (selectedSkills.length === 0 && (jobSkills ?? []).length > 0) {
      form.setValue("policy.selectedSkills", jobSkills, { shouldDirty: false, shouldValidate: true });
    }
  }, [form, jobSkills]);

  const communication = processes.find(process => process.key === "COMMUNICATION") ?? {
    key: "COMMUNICATION",
    enabled: true,
    order: 1,
    weight: 100,
    config: {},
  };
  const commConfig = (communication.config ?? {}) as Record<string, unknown>;
  const assessmentValidation = assessmentSchema.safeParse(commConfig);
  const totalWeight = criteria.reduce((total, criterion) => total + (Number(commConfig[criterion.key]) || 0), 0);

  const jobDetailQuery = useQuery({
    queryKey: queryKeys.jobs.detail(jobId),
    queryFn: () => jobApi.get(jobId),
    staleTime: 60_000,
  });
  const jobDetail = jobDetailQuery.data?.data;
  const interviewStage = jobDetail?.stages?.find((s) => s.stageCode === "INTERVIEW");
  const stageActive = interviewStage ? interviewStage.active : config.enabled;

  useEffect(() => {
    if (interviewStage) {
      form.setValue("enabled", interviewStage.active, { shouldDirty: false });
    }
  }, [form, interviewStage]);

  const save = useMutation({
    mutationFn: (values: ConfigValues) =>
      aiInterviewApi.saveConfig(
        jobId,
        request({ ...values, enabled: stageActive }, processesRef.current),
      ),
    onMutate: () => setSaveMessage(t("recruiter.interviews.ai.configTabs.savingAll")),
    onSuccess: saved => {
      form.reset(toFormValues(saved));
      if (saved.policy?.processes) { processesRef.current = saved.policy.processes; setProcesses(saved.policy.processes); }
      setExerciseDirty(false);
      const msg = t("recruiter.interviews.ai.configTabs.savedSuccess");
      setSaveMessage(msg);
      toast.success(msg);
      void client.invalidateQueries({ queryKey: ["ai-interview-config", jobId] });
      void client.invalidateQueries({ queryKey: queryKeys.jobs.detail(jobId) });
      void client.invalidateQueries({ queryKey: queryKeys.aiInterviews.byJob(jobId) });
    },
    onError: (err) => {
      const msg = getApiErrorMessage(err, t("recruiter.interviews.ai.configTabs.saveError"));
      setSaveMessage(msg);
      toast.error(msg);
    },
  });

  const busy = save.isPending;
  const aiEnabled = stageActive;
  const availabilityMode = form.watch("policy.availability.mode");
  const availableFrom = form.watch("availableFrom");
  const startDelayHours = form.watch("policy.availability.startDelayHours");
  const completionWindowHours = form.watch("policy.availability.completionWindowHours");
  const minNowDateTime = useMemo(() => {
    const d = new Date();
    return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
  }, []);
  const vectorWeight = form.watch("policy.hybridScoring.vectorWeight") ?? 40;
  const llmWeight = form.watch("policy.hybridScoring.llmWeight") ?? 60;
  const similarityThreshold = form.watch("policy.hybridScoring.similarityThreshold") ?? 0.65;

  const { data: jobKnowledgeDocs, isFetched: jobKnowledgeFetched } = useQuery({
    queryKey: ["job-knowledge", jobId],
    queryFn: () => knowledgeApi.listJobKnowledge(jobId),
    enabled: tab === "general" && vectorWeight > 0,
    staleTime: 60_000,
  });
  const { data: companyKnowledgeDocs, isFetched: companyKnowledgeFetched } = useQuery({
    queryKey: ["company-knowledge"],
    queryFn: () => knowledgeApi.listCompanyKnowledge(),
    enabled: tab === "general" && vectorWeight > 0,
    staleTime: 60_000,
  });
  const processedRagDocsCount =
    (jobKnowledgeDocs?.filter((d) => d.status === "PROCESSED").length ?? 0) +
    (companyKnowledgeDocs?.filter((d) => d.status === "PROCESSED").length ?? 0);
  const showNoRagDocsWarning =
    vectorWeight > 0 && jobKnowledgeFetched && companyKnowledgeFetched && processedRagDocsCount === 0;

  function updateHybridWeights(nextVector: number) {
    const clamped = Math.max(0, Math.min(100, Math.round(Number.isFinite(nextVector) ? nextVector : 40)));
    form.setValue("policy.hybridScoring.vectorWeight", clamped, { shouldDirty: true, shouldValidate: true });
    form.setValue("policy.hybridScoring.llmWeight", 100 - clamped, { shouldDirty: true, shouldValidate: true });
  }

  function updateProcesses(next: InterviewProcessConfig[]) {
    processesRef.current = next; setProcesses(next); setExerciseDirty(true);
  }

  function updateAssessment(key: string, value: string | number) {
    updateProcesses(processes.map(process => process.key === "COMMUNICATION"
      ? { ...process, config: { ...(process.config ?? {}), [key]: value } } : process));
  }

  function applyCriteriaPreset(weights: Record<string, number>) {
    updateProcesses(processes.map(process => process.key === "COMMUNICATION"
      ? { ...process, config: { ...(process.config ?? {}), ...weights } } : process));
  }

  function updateCriterionWeight(targetKey: string, rawValue: number) {
    const nextValue = Math.max(0, Math.min(100, Math.round(Number.isFinite(rawValue) ? rawValue : 0)));
    if (!autoBalanceWeights) {
      updateAssessment(targetKey, nextValue);
      return;
    }
    const otherKeys = criteria.map((c) => c.key).filter((k) => k !== targetKey);
    const remaining = 100 - nextValue;
    const currentOthers = otherKeys.map((k) => Math.max(0, Math.round(Number(commConfig[k]) || 0)));
    const othersSum = currentOthers.reduce((s, v) => s + v, 0);

    const nextOthers: Record<string, number> = {};
    if (remaining === 0) {
      otherKeys.forEach((k) => { nextOthers[k] = 0; });
    } else if (othersSum === 0) {
      const base = Math.floor(remaining / otherKeys.length);
      let rem = remaining - base * otherKeys.length;
      otherKeys.forEach((k) => {
        nextOthers[k] = base + (rem > 0 ? 1 : 0);
        if (rem > 0) rem -= 1;
      });
    } else {
      const exacts = currentOthers.map((v) => (v / othersSum) * remaining);
      const floored = exacts.map((v) => Math.floor(v));
      let rem = remaining - floored.reduce((s, v) => s + v, 0);
      const order = exacts
        .map((v, idx) => ({ idx, frac: v - floored[idx] }))
        .sort((a, b) => b.frac - a.frac);
      for (let i = 0; i < rem; i += 1) {
        floored[order[i % order.length].idx] += 1;
      }
      otherKeys.forEach((k, idx) => { nextOthers[k] = floored[idx]; });
    }

    applyCriteriaPreset({ [targetKey]: nextValue, ...nextOthers });
  }

  function rebalanceWeightsTo100() {
    if (totalWeight <= 0) {
      applyCriteriaPreset({ technicalKnowledgeWeight: 25, problemSolvingWeight: 25, reasoningWeight: 25, communicationWeight: 25 });
      return;
    }
    const keys = criteria.map((c) => c.key);
    const exacts = keys.map((k) => ((Math.max(0, Number(commConfig[k]) || 0)) / totalWeight) * 100);
    const floored = exacts.map((v) => Math.floor(v));
    let rem = 100 - floored.reduce((s, v) => s + v, 0);
    const order = exacts
      .map((v, idx) => ({ idx, frac: v - floored[idx] }))
      .sort((a, b) => b.frac - a.frac);
    for (let i = 0; i < rem; i += 1) {
      floored[order[i % order.length].idx] += 1;
    }
    const balanced: Record<string, number> = {};
    keys.forEach((k, idx) => { balanced[k] = floored[idx]; });
    applyCriteriaPreset(balanced);
  }

  function submitInvalid(errors: FieldErrors<ConfigValues>) {
    const msg = firstValidationMessage(errors) ?? t("recruiter.interviews.ai.configTabs.invalidConfigFallback");
    setSaveMessage(msg);
    toast.error(msg);
  }

  return (
    <form
      className="space-y-6"
      onSubmit={form.handleSubmit(values => {
        if (!assessmentValidation.success) {
          const firstIssue = assessmentValidation.error.issues[0];
          const firstKey = firstIssue?.path[0] ? String(firstIssue.path[0]) : "";
          setTab(["maxFollowUp", "questionCount"].includes(firstKey) ? "exercise" : "general");
          setSaveMessage(firstIssue?.message ?? "Cấu hình đánh giá chưa hợp lệ.");
          return;
        }
        save.mutate(values);
      }, submitInvalid)}
    >
      {/* Header section matching AssessmentCreationPage */}
      {hideInternalTabs ? (
        <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between border-b border-slate-200/80 pb-4 dark:border-slate-800">
          <div>
            <h2 className="text-[18px] font-bold tracking-tight text-[#101828] dark:text-white">
              {tab === "general" ? t("recruiter.interviews.ai.configTabs.generalTitle") : t("recruiter.interviews.ai.configTabs.exerciseTitle")}
            </h2>
            <p className="mt-1 text-[12px] text-[#667085] dark:text-slate-400">
              {tab === "general"
                ? t("recruiter.interviews.ai.configTabs.generalDesc")
                : t("recruiter.interviews.ai.configTabs.exerciseDesc")}
            </p>
          </div>
          <div className="flex shrink-0 items-center gap-2.5">
            <span className="rounded-full bg-[var(--color-primary-soft)] px-3 py-1 text-[12px] font-semibold text-[var(--color-primary-hover)] border border-[var(--color-primary)]/25">
              {t("recruiter.interviews.ai.configTabs.durationSummary", {
                minutes: interviewDurationMinutes(processes),
                count: processCount(processes),
              })}
            </span>
            <button
              type="button"
              onClick={() => {
                form.reset(toFormValues(config));
                setProcesses(normalizeProcesses(config?.policy?.processes ?? defaultProcesses()));
                setExerciseDirty(false);
              }}
              disabled={!form.formState.isDirty && !exerciseDirty}
              className="inline-flex h-8 items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-40 disabled:cursor-not-allowed dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300 cursor-pointer"
            >
              <RotateCcw className="size-3.5" />
              <span>{t("recruiter.interviews.ai.configTabs.restore")}</span>
            </button>
            <button
              type="submit"
              disabled={busy || (!form.formState.isDirty && !exerciseDirty)}
              className="inline-flex h-8 items-center gap-1.5 rounded-xl bg-[var(--color-primary)] px-3.5 text-xs font-semibold text-white shadow-xs hover:bg-[var(--color-primary-hover)] disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer"
            >
              <Save className="size-3.5" />
              <span>{busy ? t("recruiter.interviews.ai.configTabs.saving") : t("recruiter.interviews.ai.configTabs.saveConfig")}</span>
            </button>
          </div>
        </div>
      ) : (
        <div className="flex border-b border-slate-200 dark:border-slate-800 gap-1 overflow-x-auto scrollbar-none" role="tablist" aria-label={t("recruiter.interviews.ai.configTabs.tablistAria")}>
          <TabButton active={tab === "general"} label={t("recruiter.interviews.ai.configTabs.tabGeneral")} icon={Settings2} onClick={() => setTab("general")} />
          <TabButton active={tab === "exercise"} label={t("recruiter.interviews.ai.configTabs.tabExercise")} icon={ClipboardList} onClick={() => setTab("exercise")} />
        </div>
      )}

      {tab === "general" && (
        <div role="tabpanel" className="space-y-5">
          <div className="flex flex-wrap items-center gap-2 rounded-xl border border-slate-200/80 bg-slate-50/70 px-3.5 py-2.5 text-[11px] font-semibold text-slate-600 dark:border-slate-800 dark:bg-slate-900/50 dark:text-slate-300">
            <span className="text-slate-400">Trình tự cấu hình:</span>
            <span className="rounded-md bg-white px-2 py-0.5 border border-slate-200 dark:bg-slate-900 dark:border-slate-700">1. Thiết lập phiên</span>
            <span className="text-slate-300">→</span>
            <span className="rounded-md bg-white px-2 py-0.5 border border-slate-200 dark:bg-slate-900 dark:border-slate-700">2. Chọn kỹ năng</span>
            <span className="text-slate-300">→</span>
            <span className="rounded-md bg-white px-2 py-0.5 border border-slate-200 dark:bg-slate-900 dark:border-slate-700">3. Tiêu chí &amp; Trọng tâm</span>
            <span className="text-slate-300">→</span>
            <span className="rounded-md bg-white px-2 py-0.5 border border-slate-200 dark:bg-slate-900 dark:border-slate-700">4. Cơ chế chấm điểm</span>
          </div>

          <fieldset className={card}>
            <legend className="px-1 text-xs font-bold uppercase tracking-wider text-slate-700 dark:text-slate-300">
              Bước 1 · {t("recruiter.interviews.ai.configTabs.sessionSettingsLegend")}
            </legend>
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200/80 bg-slate-50/70 px-3.5 py-2 dark:border-slate-800 dark:bg-slate-800/40">
              <label className="flex min-h-8 items-center gap-3 text-xs font-semibold text-slate-800 dark:text-slate-200 cursor-not-allowed">
                <input
                  type="checkbox"
                  className="size-4 accent-[var(--color-primary)] rounded cursor-not-allowed opacity-80"
                  checked={stageActive}
                  disabled
                />
                <span>{t("recruiter.interviews.ai.configTabs.enableAiInterview")}</span>
              </label>
              <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                Đồng bộ từ Quy trình tuyển dụng của tin
              </span>
            </div>
            {!stageActive && (
              <div className="rounded-xl border border-amber-200/80 bg-amber-50/70 px-3.5 py-2.5 text-xs text-amber-800 dark:border-amber-900/50 dark:bg-amber-950/30 dark:text-amber-200">
                Vòng Phỏng vấn AI đang tắt trong Quy trình tuyển dụng của tin này nên không thể bật trực tiếp tại đây.
                {jobDetail?.canEditRecruitmentWorkflow
                  ? " Tin vẫn đang ở trạng thái Nháp — hãy chỉnh sửa quy trình các vòng của tin nếu muốn kích hoạt vòng Phỏng vấn AI."
                  : " Quy trình của tin đã được khóa cố định."}
              </div>
            )}
            <div className={cn("grid gap-4 sm:grid-cols-2", !aiEnabled && "opacity-50 pointer-events-none select-none")}>
              <Field label={t("recruiter.interviews.ai.configTabs.passingScoreLabel")} error={form.formState.errors.passingScore?.message}>
                <input className={assessmentInput} type="number" min={0} max={100} {...form.register("passingScore")} />
              </Field>
              <Field label={t("recruiter.interviews.ai.configTabs.availabilityModeLabel")}>
                <select className={assessmentInput} disabled={busy} {...form.register("policy.availability.mode")}>
                  <option value="RELATIVE">{t("recruiter.interviews.ai.configTabs.modeRelative")}</option>
                  <option value="ABSOLUTE">{t("recruiter.interviews.ai.configTabs.modeAbsolute")}</option>
                </select>
              </Field>
              {availabilityMode === "RELATIVE" ? (
                <>
                  <Field label={t("recruiter.interviews.ai.configTabs.startDelayLabel")} error={form.formState.errors.policy?.availability?.startDelayHours?.message}>
                    <input className={assessmentInput} type="number" min={0} max={8760} step={1} disabled={busy} {...form.register("policy.availability.startDelayHours")} />
                    <span className={assessmentMuted}>{t("recruiter.interviews.ai.configTabs.startDelayHint")}</span>
                  </Field>
                  <Field label={t("recruiter.interviews.ai.configTabs.completionWindowLabel")} error={form.formState.errors.policy?.availability?.completionWindowHours?.message}>
                    <input className={assessmentInput} type="number" min={1} max={8760} step={1} disabled={busy} {...form.register("policy.availability.completionWindowHours")} />
                    <span className={assessmentMuted}>{t("recruiter.interviews.ai.configTabs.completionWindowHint")}</span>
                  </Field>
                </>
              ) : (
                <>
                  <Field label={t("recruiter.interviews.ai.configTabs.availableFromLabel")} error={form.formState.errors.availableFrom?.message}>
                    <input className={assessmentInput} type="datetime-local" min={minNowDateTime} disabled={busy} {...form.register("availableFrom")} />
                    <span className={assessmentMuted}>Chọn ngày &amp; giờ từ thời điểm hiện tại trở đi</span>
                  </Field>
                  <Field label={t("recruiter.interviews.ai.configTabs.availableUntilLabel")} error={form.formState.errors.availableUntil?.message}>
                    <input className={assessmentInput} type="datetime-local" min={availableFrom && availableFrom > minNowDateTime ? availableFrom : minNowDateTime} disabled={busy} {...form.register("availableUntil")} />
                    <span className={assessmentMuted}>Ngày &amp; giờ kết thúc phải sau thời gian bắt đầu</span>
                  </Field>
                </>
              )}
            </div>
            {availabilityMode === "RELATIVE" && (
              <p role="status" className={assessmentMuted}>
                {t("recruiter.interviews.ai.configTabs.relativeSummary", {
                  when:
                    Number(startDelayHours) === 0
                      ? t("recruiter.interviews.ai.configTabs.relativeImmediately")
                      : t("recruiter.interviews.ai.configTabs.relativeAfterHours", { hours: startDelayHours ?? "…" }),
                  window: completionWindowHours ?? "…",
                })}
              </p>
            )}
          </fieldset>

          <div className={cn("space-y-5", !aiEnabled && "opacity-50 pointer-events-none select-none")}>
          <fieldset className={card} disabled={!aiEnabled || busy}>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <legend className="px-1 text-xs font-bold uppercase tracking-wider text-slate-700 dark:text-slate-300">
                Bước 2 · {t("recruiter.interviews.ai.configTabs.jobSkillsLegend")}
              </legend>
              {(jobSkills ?? []).length > 0 && (
                <div className="flex items-center gap-2 text-[11px]">
                  <button
                    type="button"
                    onClick={() => form.setValue("policy.selectedSkills", [...jobSkills], { shouldDirty: true })}
                    className="font-semibold text-[var(--color-primary)] hover:underline cursor-pointer"
                  >
                    Chọn tất cả
                  </button>
                  <span className="text-slate-300 dark:text-slate-700">|</span>
                  <button
                    type="button"
                    onClick={() => form.setValue("policy.selectedSkills", [], { shouldDirty: true })}
                    className="font-semibold text-slate-500 hover:text-slate-800 dark:hover:text-slate-200 hover:underline cursor-pointer"
                  >
                    Bỏ chọn
                  </button>
                </div>
              )}
            </div>
            {(jobSkills ?? []).length === 0 ? (
              <p className={assessmentMuted}>
                Job hiện chưa gắn kỹ năng nào. AI sẽ tạo câu hỏi dựa trên Mô tả công việc (JD) và Trọng tâm phỏng vấn.
              </p>
            ) : (
            <div className="flex flex-wrap gap-2">
              {(jobSkills ?? []).map(skill => (
                <label
                  key={skill}
                  className="inline-flex min-h-9 cursor-pointer items-center gap-2 rounded-xl border border-slate-200 bg-white px-3 text-xs font-medium text-slate-700 transition-all hover:bg-slate-50 has-[:checked]:border-[var(--color-primary)] has-[:checked]:bg-[var(--color-primary-soft)] has-[:checked]:text-[var(--color-primary-hover)] dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300"
                >
                  <input
                    type="checkbox"
                    className="accent-[var(--color-primary)] rounded"
                    checked={(form.watch("policy.selectedSkills") ?? []).includes(skill)}
                    onChange={() => {
                      const selected = form.getValues("policy.selectedSkills") ?? [];
                      form.setValue("policy.selectedSkills", selected.includes(skill) ? selected.filter(item => item !== skill) : [...selected, skill], { shouldDirty: true });
                    }}
                  />
                  {skill}
                </label>
              ))}
            </div>
            )}
          </fieldset>

          <fieldset className={card} disabled={!aiEnabled || busy}>
            <legend className="px-1 text-xs font-bold uppercase tracking-wider text-slate-700 dark:text-slate-300">
              Bước 3 · {t("recruiter.interviews.ai.configTabs.criteriaLegend")}
            </legend>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-[11px] font-medium text-slate-500">Gợi ý nhanh:</span>
                {[
                  { label: "Cân bằng (25/25/25/25)", weights: { technicalKnowledgeWeight: 25, problemSolvingWeight: 25, reasoningWeight: 25, communicationWeight: 25 } },
                  { label: "Kỹ thuật sâu (40/30/20/10)", weights: { technicalKnowledgeWeight: 40, problemSolvingWeight: 30, reasoningWeight: 20, communicationWeight: 10 } },
                  { label: "Giao tiếp trọng tâm (20/20/20/40)", weights: { technicalKnowledgeWeight: 20, problemSolvingWeight: 20, reasoningWeight: 20, communicationWeight: 40 } },
                ].map((preset) => {
                  const isActivePreset = Object.entries(preset.weights).every(([k, v]) => Number(commConfig[k]) === v);
                  return (
                    <button
                      key={preset.label}
                      type="button"
                      disabled={!aiEnabled || busy}
                      onClick={() => applyCriteriaPreset(preset.weights)}
                      className={cn(
                        "rounded-lg border px-2.5 py-1 text-[11px] font-semibold transition-colors cursor-pointer",
                        isActivePreset
                          ? "border-[var(--color-primary)] bg-[var(--color-primary-soft)] text-[var(--color-primary-hover)]"
                          : "border-slate-200 bg-white text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300"
                      )}
                    >
                      {preset.label}
                    </button>
                  );
                })}
              </div>
              <label className="inline-flex items-center gap-1.5 text-[11px] font-medium text-slate-600 dark:text-slate-300 cursor-pointer">
                <input
                  type="checkbox"
                  className="size-3.5 accent-[var(--color-primary)] rounded cursor-pointer"
                  checked={autoBalanceWeights}
                  disabled={!aiEnabled || busy}
                  onChange={(e) => setAutoBalanceWeights(e.target.checked)}
                />
                <span>Tự động cân bằng tổng 100%</span>
              </label>
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
              {criteria.map(criterion => (
                <div key={criterion.key} className="space-y-1">
                  <Field
                    label={t("recruiter.interviews.ai.configTabs.criterionPercentLabel", { label: criterion.label })}
                    error={!assessmentValidation.success ? assessmentValidation.error.issues.find(issue => issue.path[0] === criterion.key)?.message : undefined}
                  >
                    <input
                      className={assessmentInput}
                      type="number"
                      min={0}
                      max={100}
                      step={1}
                      disabled={busy}
                      value={Number.isNaN(Number(commConfig[criterion.key])) ? "" : Number(commConfig[criterion.key])}
                      aria-invalid={!assessmentValidation.success && assessmentValidation.error.issues.some(issue => issue.path[0] === criterion.key)}
                      onChange={event => updateCriterionWeight(criterion.key, event.target.valueAsNumber)}
                    />
                  </Field>
                  <p className={assessmentMuted}>{criterion.description}</p>
                </div>
              ))}
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <p role="status" className={totalWeight === 100 ? assessmentMuted : "text-xs font-semibold text-rose-600 dark:text-rose-400"}>
                {t("recruiter.interviews.ai.configTabs.totalWeightLabel", { total: totalWeight })}
                {totalWeight !== 100 && t("recruiter.interviews.ai.configTabs.totalWeightMustEqual")}
              </p>
              {totalWeight !== 100 && (
                <button
                  type="button"
                  disabled={!aiEnabled || busy}
                  onClick={rebalanceWeightsTo100}
                  className="rounded-lg border border-[var(--color-primary)]/40 bg-[var(--color-primary-soft)] px-2.5 py-0.5 text-[11px] font-semibold text-[var(--color-primary-hover)] hover:bg-[var(--color-primary)]/15 cursor-pointer"
                >
                  Cân bằng về 100%
                </button>
              )}
            </div>
            <Field label={t("recruiter.interviews.ai.configTabs.assessmentFocusLabel")} error={!assessmentValidation.success ? assessmentValidation.error.issues.find(issue => issue.path[0] === "assessmentFocus")?.message : undefined}>
              <textarea
                className={cn(assessmentInput, "min-h-24 resize-y")}
                rows={4}
                maxLength={2000}
                disabled={busy}
                value={String(commConfig.assessmentFocus ?? "")}
                placeholder={t("recruiter.interviews.ai.configTabs.assessmentFocusPlaceholder")}
                onChange={event => updateAssessment("assessmentFocus", event.target.value)}
              />
            </Field>
          </fieldset>

          <fieldset className={card}>
            <legend className="px-1 text-xs font-bold uppercase tracking-wider text-slate-700 dark:text-slate-300 flex items-center gap-1.5">
              <Scale className="size-3.5 text-[var(--color-primary)]" />
              <span>Bước 4 · Cơ chế Chấm điểm Hybrid (Vector RAG vs LLM)</span>
            </legend>
            <div className="space-y-4 rounded-xl border border-slate-200/80 bg-slate-50/60 p-4 dark:border-slate-800 dark:bg-slate-950/40">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-semibold">
                <span className="inline-flex items-center gap-1.5 text-indigo-700 dark:text-indigo-400">
                  <BrainCircuit className="size-4" />
                  Đối soát Vector RAG: {vectorWeight}%
                </span>
                <span className="text-slate-400">|</span>
                <span className="text-emerald-700 dark:text-emerald-400">
                  Đánh giá Định tính LLM: {llmWeight}%
                </span>
              </div>

              <input
                type="range"
                min={0}
                max={100}
                step={5}
                disabled={busy}
                value={vectorWeight}
                onChange={(e) => updateHybridWeights(e.target.valueAsNumber)}
                aria-label="Tỷ lệ Vector RAG"
                className="w-full accent-[var(--color-primary)] cursor-pointer"
              />

              <div className="grid gap-4 sm:grid-cols-2">
                <Field label="Tỷ trọng Vector RAG (%)">
                  <input
                    className={assessmentInput}
                    type="number"
                    min={0}
                    max={100}
                    step={1}
                    disabled={busy}
                    value={vectorWeight}
                    onChange={(e) => updateHybridWeights(e.target.valueAsNumber)}
                  />
                </Field>
                <Field label="Tỷ trọng LLM (%)">
                  <input
                    className={assessmentInput}
                    type="number"
                    min={0}
                    max={100}
                    step={1}
                    disabled={busy}
                    value={llmWeight}
                    onChange={(e) => updateHybridWeights(100 - e.target.valueAsNumber)}
                  />
                </Field>
              </div>

              <div className="flex flex-wrap items-center gap-2 pt-1">
                <span className="text-[11px] font-medium text-slate-500">Mức gợi ý nhanh:</span>
                {[
                  { label: "Chuẩn (40 / 60)", v: 40 },
                  { label: "Cân bằng (50 / 50)", v: 50 },
                  { label: "Tư duy mở (20 / 80)", v: 20 },
                  { label: "Thuần LLM (0 / 100)", v: 0 },
                ].map((preset) => (
                  <button
                    key={preset.label}
                    type="button"
                    disabled={busy}
                    onClick={() => updateHybridWeights(preset.v)}
                    className={cn(
                      "rounded-lg border px-2.5 py-1 text-[11px] font-semibold transition-colors cursor-pointer",
                      vectorWeight === preset.v
                        ? "border-[var(--color-primary)] bg-[var(--color-primary-soft)] text-[var(--color-primary-hover)]"
                        : "border-slate-200 bg-white text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300"
                    )}
                  >
                    {preset.label}
                  </button>
                ))}
              </div>

              {vectorWeight > 0 && (
                <div className="space-y-2 rounded-xl border border-slate-200/80 bg-white/80 p-3 dark:border-slate-800 dark:bg-slate-900/60">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-slate-700 dark:text-slate-200">
                      Ngưỡng tương đồng ngữ nghĩa (Cosine Similarity)
                    </span>
                    <span className="rounded-md bg-indigo-50 px-2 py-0.5 font-mono text-[11px] font-bold text-indigo-700 dark:bg-indigo-950/60 dark:text-indigo-300">
                      {similarityThreshold.toFixed(2)}
                    </span>
                  </div>
                  <div className="grid gap-2 sm:grid-cols-3">
                    {[
                      { value: 0.55, title: "Linh hoạt (0.55)", desc: "Phù hợp phỏng vấn giọng nói (STT), chấp nhận diễn đạt tự nhiên & từ đồng nghĩa." },
                      { value: 0.65, title: "Cân bằng (0.65)", desc: "Mức mặc định khuyến nghị cho đa số vị trí tuyển dụng." },
                      { value: 0.75, title: "Khắt khe (0.75)", desc: "Yêu cầu bám sát thuật ngữ chuyên môn và quy chuẩn kỹ thuật." },
                    ].map((opt) => {
                      const active = Math.abs(similarityThreshold - opt.value) < 0.01;
                      return (
                        <button
                          key={opt.value}
                          type="button"
                          disabled={busy}
                          onClick={() =>
                            form.setValue("policy.hybridScoring.similarityThreshold", opt.value, {
                              shouldDirty: true,
                              shouldValidate: true,
                            })
                          }
                          className={cn(
                            "rounded-xl border p-2.5 text-left transition-colors cursor-pointer",
                            active
                              ? "border-[var(--color-primary)] bg-[var(--color-primary-soft)]/60 text-[var(--color-on-surface)]"
                              : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300"
                          )}
                        >
                          <p className="text-xs font-bold">{opt.title}</p>
                          <p className="mt-0.5 text-[11px] leading-snug text-slate-500 dark:text-slate-400">
                            {opt.desc}
                          </p>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {showNoRagDocsWarning && (
                <div className="flex items-start gap-2.5 rounded-xl border border-amber-200/80 bg-amber-50/70 p-3 text-[11px] leading-relaxed text-amber-900 dark:border-amber-900/50 dark:bg-amber-950/30 dark:text-amber-200">
                  <AlertTriangle className="mt-0.5 size-4 shrink-0 text-amber-600 dark:text-amber-400" aria-hidden="true" />
                  <div>
                    <p className="font-semibold">Job và Công ty hiện chưa có tài liệu RAG nội bộ nào ở trạng thái sẵn sàng.</p>
                    <p className="mt-0.5 text-amber-800/90 dark:text-amber-300/90">
                      Hệ thống vẫn sinh câu hỏi và chấm điểm dựa trên JD, Job Skills và Key Points câu hỏi (tự fallback 100% sang LLM nếu câu hỏi chưa có Key Points). Để khai thác ngữ cảnh nội bộ, hãy tải lên tài liệu kiến thức cho Job hoặc Công ty.
                    </p>
                  </div>
                </div>
              )}
            </div>
          </fieldset>

          <details className="group rounded-xl border-2 border-slate-300 bg-slate-50/40 p-4 shadow-2xs dark:border-slate-700 dark:bg-slate-900/40">
            <summary className="flex cursor-pointer list-none items-center justify-between gap-2 text-xs font-bold uppercase tracking-wider text-slate-700 dark:text-slate-300">
              <span className="flex items-center gap-1.5">
                <ShieldCheck className="size-3.5 text-emerald-600 dark:text-emerald-400" />
                <span>Thước đo Chấm điểm LLM (Score Anchors &amp; Quy tắc đánh giá)</span>
              </span>
              <ChevronDown className="size-4 text-slate-400 transition-transform group-open:rotate-180" aria-hidden="true" />
            </summary>
            <div className="mt-3 space-y-3">
            <p className={assessmentMuted}>
              Hệ thống chấm điểm LLM tuân thủ nghiêm ngặt khung thang điểm chuẩn (0–100) và nguyên tắc kiểm chứng bằng chứng dưới đây:
            </p>
            <div className="overflow-hidden rounded-xl border border-slate-200/80 dark:border-slate-800">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 text-[11px] font-semibold uppercase text-slate-500 dark:bg-slate-900 dark:text-slate-400">
                  <tr>
                    <th className="px-3.5 py-2.5 w-32">Thang điểm</th>
                    <th className="px-3.5 py-2.5 w-44">Mức độ đánh giá</th>
                    <th className="px-3.5 py-2.5">Biểu hiện câu trả lời của ứng viên</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200/80 bg-white dark:divide-slate-800 dark:bg-slate-950/30">
                  <tr>
                    <td className="px-3.5 py-2.5 font-bold text-emerald-700 dark:text-emerald-400">80 – 100</td>
                    <td className="px-3.5 py-2.5 font-semibold text-slate-800 dark:text-slate-200">Xuất sắc / Chuyên sâu</td>
                    <td className="px-3.5 py-2.5 text-slate-600 dark:text-slate-400">Giải pháp tối ưu, giải thích rõ nguyên lý, phân tích được trade-off &amp; bảo mật, áp dụng sát sườn thực tế.</td>
                  </tr>
                  <tr>
                    <td className="px-3.5 py-2.5 font-bold text-sky-700 dark:text-sky-400">60 – 79</td>
                    <td className="px-3.5 py-2.5 font-semibold text-slate-800 dark:text-slate-200">Đạt yêu cầu thực tế</td>
                    <td className="px-3.5 py-2.5 text-slate-600 dark:text-slate-400">Giải thích đúng trọng tâm, có tính ứng dụng thực tiễn nhưng còn một vài thiếu sót nhỏ.</td>
                  </tr>
                  <tr>
                    <td className="px-3.5 py-2.5 font-bold text-amber-700 dark:text-amber-400">40 – 59</td>
                    <td className="px-3.5 py-2.5 font-semibold text-slate-800 dark:text-slate-200">Hiểu biết một phần</td>
                    <td className="px-3.5 py-2.5 text-slate-600 dark:text-slate-400">Nắm được định nghĩa lý thuyết cơ bản nhưng chưa biết cách áp dụng vào giải quyết bài toán thực tế.</td>
                  </tr>
                  <tr>
                    <td className="px-3.5 py-2.5 font-bold text-orange-700 dark:text-orange-400">1 – 39</td>
                    <td className="px-3.5 py-2.5 font-semibold text-slate-800 dark:text-slate-200">Sai lệch nghiêm trọng</td>
                    <td className="px-3.5 py-2.5 text-slate-600 dark:text-slate-400">Lỗ hổng kiến thức lớn, giải pháp sai bản chất kỹ thuật hoặc hiểu sai nguyên lý.</td>
                  </tr>
                  <tr>
                    <td className="px-3.5 py-2.5 font-bold text-rose-700 dark:text-rose-400">0</td>
                    <td className="px-3.5 py-2.5 font-semibold text-slate-800 dark:text-slate-200">Không đạt / Lạc đề</td>
                    <td className="px-3.5 py-2.5 text-slate-600 dark:text-slate-400">Bỏ trống, im lặng hoặc trả lời hoàn toàn không liên quan đến câu hỏi.</td>
                  </tr>
                </tbody>
              </table>
            </div>
            <div className="rounded-xl border border-emerald-200/80 bg-emerald-50/50 p-3 text-[11px] text-emerald-900 dark:border-emerald-900/50 dark:bg-emerald-950/20 dark:text-emerald-200 space-y-1">
              <p className="font-semibold">Quy tắc chống chấm bừa của hệ thống:</p>
              <ul className="list-disc pl-4 space-y-0.5">
                <li><strong>Bắt buộc trích dẫn bằng chứng nguyên văn (Verbatim Evidence):</strong> Mọi điểm số LLM đưa ra đều phải trích xuất chính xác câu nói từ transcript của ứng viên.</li>
                <li><strong>Không dùng thông tin CV để bù điểm:</strong> Chỉ chấm điểm dựa trên nội dung thực sự trả lời trong buổi phỏng vấn; không đánh giá giọng vùng miền hay phong thái cá nhân.</li>
              </ul>
            </div>
            </div>
          </details>
          <SpeechPreviewPanel />
          </div>
        </div>
      )}

      <div className={tab === "exercise" ? undefined : "hidden"} aria-hidden={tab !== "exercise"}>
        <ExerciseStructureConfigurator jobSkills={form.watch("policy.selectedSkills") ?? []} processes={processes} onChange={updateProcesses} />
      </div>

      <AssessmentError error={save.error} />
      {saveMessage && (
        <p role="status" className={cn("text-xs font-semibold", save.isError ? "text-rose-600 dark:text-rose-400" : "text-emerald-600 dark:text-emerald-400")}>
          {saveMessage}
        </p>
      )}

      {/* Bottom Save Bar (when not in hideInternalTabs mode, or as fallback) */}
      {!hideInternalTabs && (
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 dark:border-slate-800 pt-4">
          <p className={assessmentMuted}>{t("recruiter.interviews.ai.configTabs.configAppliesNewOnly")}</p>
          <div className="flex items-center gap-3">
            {save.isSuccess && !form.formState.isDirty && !exerciseDirty && (
              <span className="text-xs font-semibold text-emerald-600 dark:text-emerald-400">
                {t("recruiter.interviews.ai.configTabs.savedShort")}
              </span>
            )}
            <button
              type="submit"
              disabled={busy || (!form.formState.isDirty && !exerciseDirty)}
              className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-[var(--color-primary)] px-4 text-xs font-semibold text-white shadow-xs hover:bg-[var(--color-primary-hover)] transition-all cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
            >
              <Save className="size-3.5" />
              <span>{busy ? t("recruiter.interviews.ai.configTabs.saving") : t("recruiter.interviews.ai.configTabs.saveConfig")}</span>
            </button>
          </div>
        </div>
      )}
    </form>
  );
}

function request(values: ConfigValues, processes: InterviewProcessConfig[]): AiInterviewConfig {
  const value = toRequest(values);
  const normalized = normalizeProcesses(processes);
  return { ...value, questionCount: processCount(normalized), policy: { ...value.policy, durationMinutes: interviewDurationMinutes(normalized), miniAssessmentEnabled: false, stages: [], schemaVersion: 2, processes: normalized } };
}

function firstValidationMessage(errors: FieldErrors<ConfigValues>): string | undefined {
  for (const value of Object.values(errors)) {
    if (value && typeof value === "object") {
      if ("message" in value && typeof value.message === "string") return value.message;
      const nested = firstValidationMessage(value as FieldErrors<ConfigValues>);
      if (nested) return nested;
    }
  }
  return undefined;
}

const card = "space-y-4 rounded-xl border-2 border-slate-300 bg-slate-50/40 p-5 shadow-2xs dark:border-slate-700 dark:bg-slate-900/40";

function TabButton({ active, label, icon: Icon, onClick }: { active: boolean; label: string; icon: typeof Settings2; onClick: () => void }) {
  return (
    <button
      type="button"
      role="tab"
      aria-selected={active}
      onClick={onClick}
      className={cn(
        "inline-flex items-center gap-2 border-b-2 px-4 py-2.5 text-xs font-semibold transition-all cursor-pointer whitespace-nowrap",
        active
          ? "border-[var(--color-primary)] text-[var(--color-primary)]"
          : "border-transparent text-slate-500 hover:text-slate-800 hover:border-slate-300 dark:text-slate-400 dark:hover:text-slate-200"
      )}
    >
      <Icon className="size-4 shrink-0" aria-hidden="true" />
      <span>{label}</span>
    </button>
  );
}

function Field({ label, error, children }: { label: string; error?: string; children: ReactNode }) {
  return (
    <label className="space-y-1.5 text-xs font-medium text-slate-700 dark:text-slate-300">
      <span className="block">{label}</span>
      {children}
      <FieldError message={error} />
    </label>
  );
}
