import { useCallback, useEffect, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link, useNavigate } from "react-router-dom";
import { ArrowLeft, Bot, CheckCircle2, ClipboardCheck, Info, Loader2, LogOut, MessageSquareText, RefreshCw, ServerCrash, ShieldCheck, Sparkles, Timer, Wifi, AlertTriangle, AlertCircle, Clock } from "lucide-react";
import { Button } from "@/components/ux/Button";
import { useScreenRecorder, type CapturedScreenVideo } from "@/hooks/useScreenRecorder";
import { toast } from "@/stores/toastStore";
import { formatDateTime, useLocale, useT, type TranslateFn } from "@/i18n";
import { getApiErrorMessage } from "@/lib/axios";
import { useUiStore } from "@/stores/uiStore";
import type { AiAnswer, AiInterviewReport, AiQuestion } from "@/api/types/aiInterview";
import { candidateInterviewApi, type CandidateInterview } from "../api/candidateInterviewApi";
import { useCandidateInterviewScope } from "../hooks/useCandidateInterviews";
import { formatRemaining, useCountdown } from "../hooks/useCountdown";
import { getAiInterviewStatusLabel } from "../constants/interviewStatus";
import { getInterviewRules } from "../constants/interviewRules";
import { ConversationRoom } from "./ConversationRoom";
import { InterviewQuestionPanel } from "./InterviewQuestionPanel";
import { InterviewRoadmap } from "./InterviewRoadmap";
import { InterviewProcessNavigator } from "./InterviewProcessNavigator";
import { parseChoiceAnswer } from "@/lib/interview-choice-answer";
import { MonitoringRequired, ProctoredInterviewGuard, type ProctorSession } from "./ProctoredInterviewSession";
import { ProctoringPreFlight } from "./ProctoringPreFlight";
import { stopProctorSession } from "../utils/proctorDevices";

const card = "rounded-2xl border border-[var(--color-border-default)] bg-surface-card p-5 shadow-[var(--shadow-card)]";
const answered = (q: AiQuestion) => !!q.answer?.answerText?.trim();
// Anti-cheating & proctoring enabled.
const PROCTORING_ENABLED = true;

export function AiInterviewRoom({ id }: { id: number }) {
  const t = useT();
  const scope = useCandidateInterviewScope();
  const client = useQueryClient();
  const navigate = useNavigate();
  const askConfirm = useUiStore(s => s.askConfirm);
  const key = [...scope, id];
  const session = useQuery({
    queryKey: key,
    queryFn: () => candidateInterviewApi.get(id),
    enabled: !!scope[2],
    refetchInterval: query => {
      const d = query.state.data;
      if (!d) return false;
      if (!d.startedAt && !d.completedAt) return 2500;
      if (d.status === "SCORING") return 3000;
      return 15000;
    },
  });
  const onConversationActivity = useCallback(() => {}, []);
  const [selected, setSelected] = useState<number | null>(null);
  const [openedAt, setOpenedAt] = useState(() => Date.now());
  const [dirtyQuestions, setDirtyQuestions] = useState<Record<number, boolean>>({});
  const [proctorSession, setProctorSession] = useState<ProctorSession | null>(null);
  const screenRecorder = useScreenRecorder();
  const recordingUploadedRef = useRef(false);
  const autoRecoveryAttempted = useRef(false);
  useEffect(() => () => {
    if (!proctorSession) return;
    stopProctorSession(proctorSession);
    if (document.fullscreenElement) void document.exitFullscreen().catch(() => undefined);
  }, [proctorSession]);
  const onDirty = useCallback((questionId: number, dirty: boolean) => setDirtyQuestions(previous => previous[questionId] === dirty ? previous : { ...previous, [questionId]: dirty }), []);
  function updated(value: CandidateInterview) {
    client.setQueryData(key, value);
    void client.invalidateQueries({ queryKey: scope });
  }
  function saved(questionId: number, answer: AiAnswer) {
    // Saving can advance to the next question and unmount its form before the clean-state effect runs.
    onDirty(questionId, false);
    setOpenedAt(Date.now());
    client.setQueryData<CandidateInterview>(key, previous => previous && ({ ...previous, questions: previous.questions.map(q => q.id === questionId ? { ...q, answer } : q) }));
    setSelected(null);
    void client.invalidateQueries({ queryKey: key });
  }
  const start = useMutation({
    mutationFn: async () => {
      await candidateInterviewApi.consent(id);
      return candidateInterviewApi.start(id);
    },
    onSuccess: updated,
    onError: err => toast.error(getApiErrorMessage(err)),
  });
  const uploadCapturedScreen = useCallback(
    async (capture: CapturedScreenVideo | null) => {
      if (!capture || recordingUploadedRef.current) return;
      recordingUploadedRef.current = true;
      const ok = await screenRecorder.uploadRecording({
        capture,
        getSignature: () => candidateInterviewApi.screenRecordingUploadSignature(id),
        saveRecording: (body) => candidateInterviewApi.saveScreenRecording(id, body),
        filename: `ai-interview-${id}.webm`,
      });
      if (!ok) {
        recordingUploadedRef.current = false;
      } else {
        void client.invalidateQueries({ queryKey: key });
      }
    },
    [client, id, key, screenRecorder],
  );

  const complete = useMutation({
    mutationFn: async () => {
      const capture = await screenRecorder.stopRecording();
      const result = await candidateInterviewApi.complete(id);
      return { result, capture };
    },
    onSuccess: ({ result, capture }) => {
      updated(result);
      setProctorSession(null);
      if (document.fullscreenElement) void document.exitFullscreen().catch(() => undefined);
      void uploadCapturedScreen(capture);
    },
    onError: err => toast.error(getApiErrorMessage(err)),
  });
  const retry = useMutation({
    mutationFn: (applicationId: number) => candidateInterviewApi.requestStart(applicationId),
    onSuccess: next => {
      toast.success("Khởi tạo lượt thi mới thành công!");
      client.setQueryData([...scope, next.id], next);
      void client.invalidateQueries({ queryKey: scope });
      navigate(`/interviews/${next.id}`);
    },
    onError: err => {
      toast.error(getApiErrorMessage(err, "Không thể khởi tạo lượt làm lại. Vui lòng thử lại."));
    },
  });
  const data = session.data;
  const inProgress = data?.status === "IN_PROGRESS";
  useEffect(() => {
    if (!inProgress || !proctorSession?.screen || !data?.startedAt) return;
    screenRecorder.startRecording(proctorSession.screen, proctorSession.camera.getAudioTracks());
  }, [inProgress, proctorSession, data?.startedAt, screenRecorder.startRecording]);

  useEffect(() => {
    if (!data?.completedAt) return;
    try { sessionStorage.removeItem(`smarthire_proctor_violations_${id}`); } catch {}
    void (async () => {
      const capture = await screenRecorder.stopRecording();
      setProctorSession(null);
      if (document.fullscreenElement) void document.exitFullscreen().catch(() => undefined);
      await uploadCapturedScreen(capture);
    })();
  }, [data?.completedAt, id, screenRecorder.stopRecording, uploadCapturedScreen]);
  useEffect(() => {
    if (!proctorSession || data?.startedAt) return;
    const tracks = proctorSession.camera.getTracks();
    const lost = () => setProctorSession(null);
    const fullscreen = () => { if (!document.fullscreenElement) lost(); };
    if (tracks.some(track => track.readyState !== "live")) { lost(); return; }
    tracks.forEach(track => track.addEventListener("ended", lost));
    document.addEventListener("fullscreenchange", fullscreen);
    return () => { tracks.forEach(track => track.removeEventListener("ended", lost)); document.removeEventListener("fullscreenchange", fullscreen); };
  }, [proctorSession, data?.startedAt]);
  const remaining = useCountdown(inProgress ? data.expiresAt : null);
  const timeUp = remaining === 0;
  // The backend submits saved answers once the deadline passes; reload to show the submitted state.
  const refetchSession = session.refetch;
  useEffect(() => { if (timeUp) void refetchSession(); }, [timeUp, refetchSession]);

  // Listen for immediate HR proctor termination over WebSocket so candidate is locked out without 15s polling delay.
  useEffect(() => {
    if (!PROCTORING_ENABLED || !inProgress) return;
    let cancelled = false;
    let ws: WebSocket | null = null;
    let pingTimer: number | undefined;
    let reconnectTimer: number | undefined;

    const connect = async () => {
      if (cancelled) return;
      try {
        const { token } = await candidateInterviewApi.proctorRoomToken(id);
        if (cancelled) return;
        const protocol = window.location.protocol === "https:" ? "wss:" : "ws:";
        ws = new WebSocket(`${protocol}//${window.location.host}/ws/proctor?token=${encodeURIComponent(token)}`);
        ws.onopen = () => {
          pingTimer = window.setInterval(() => {
            if (ws?.readyState === WebSocket.OPEN) {
              ws.send(JSON.stringify({ type: "ping" }));
            }
          }, 25_000);
        };
        ws.onmessage = (event) => {
          try {
            const msg = JSON.parse(event.data) as { type?: string; reason?: string };
            if (msg.type === "proctor-terminated") {
              toast.error(msg.reason || "Phiên phỏng vấn đã bị Giám sát viên chấm dứt.");
              void refetchSession();
            }
          } catch {
            // Ignore malformed message
          }
        };
        ws.onclose = () => {
          if (pingTimer) window.clearInterval(pingTimer);
          if (!cancelled) {
            reconnectTimer = window.setTimeout(() => void connect(), 3000);
          }
        };
      } catch {
        if (!cancelled) {
          reconnectTimer = window.setTimeout(() => void connect(), 5000);
        }
      }
    };

    void connect();
    return () => {
      cancelled = true;
      if (pingTimer) window.clearInterval(pingTimer);
      if (reconnectTimer) window.clearTimeout(reconnectTimer);
      if (ws) ws.close();
    };
  }, [id, inProgress, refetchSession]);
  const busy = start.isPending || complete.isPending || retry.isPending;
  const error = start.error ?? complete.error ?? retry.error;
  const questions = data?.questions ?? [];
  const done = questions.filter(answered).length;
  const unaskedMain = data?.processBased ? Math.max(0, data.questionCount - questions.filter(question => question.questionRole !== "FOLLOW_UP").length) : 0;
  const unanswered = questions.length - done + unaskedMain;
  const dirty = Object.values(dirtyQuestions).some(Boolean);
  const planned = !!data?.expiresAt || !!data?.roadmap || questions.some(q => q.stageTitle);
  const firstOpen = questions.findIndex(q => !answered(q));
  const index = Math.min(selected ?? (firstOpen >= 0 ? firstOpen : 0), Math.max(0, questions.length - 1));
  const canSubmit = !busy && !timeUp && (data?.conversational ? true : !dirty && questions.length > 0 && (planned || done === questions.length));
  const currentId = inProgress ? questions[index]?.id : undefined;
  useEffect(() => { setOpenedAt(Date.now()); }, [currentId]);
  useEffect(() => {
    if (data?.status !== "ERROR" || data.completedAt || proctorSession || autoRecoveryAttempted.current) return;
    autoRecoveryAttempted.current = true;
    retry.mutate(data.applicationId);
  }, [data?.applicationId, data?.completedAt, data?.status, proctorSession, retry.mutate]);
  const answerDuration = () => (questions[index]?.answer?.answerDuration ?? 0) + Math.round((Date.now() - openedAt) / 1000);

  // Prompt confirmation in question-based mode once all questions have been answered and saved
  const allAnswered = !data?.conversational && inProgress && questions.length > 0 && done === questions.length && !dirty;
  const autoPromptedRef = useRef(false);

  useEffect(() => {
    if (!allAnswered) {
      autoPromptedRef.current = false;
      return;
    }
    if (autoPromptedRef.current || complete.isPending || data?.completedAt) return;
    autoPromptedRef.current = true;
    toast.info("Bạn đã trả lời tất cả câu hỏi. Hãy kiểm tra lại hoặc xác nhận nộp bài.");
    submit();
  }, [allAnswered, complete.isPending, data?.completedAt]);

  function submit() {
    askConfirm({
      title: t("candidate.assess.interviews.room.submitTitle"),
      description: data?.conversational
        ? t("candidate.assess.interviews.room.submitDescConversational")
        : unanswered > 0
          ? t("candidate.assess.interviews.room.submitDescRemaining", { unanswered })
          : t("candidate.assess.interviews.room.submitDescAllAnswered"),
      confirmLabel: t("candidate.assess.interviews.room.submitConfirm"),
      danger: true,
      onConfirm: async () => { await complete.mutateAsync(); },
    });
  }

  if (session.isPending) return <RoomLoading />;
  if (session.isError && !session.data) return <RoomLoadError message={getApiErrorMessage(session.error)} onRetry={() => void session.refetch()} />;
  if (!data) return <RoomLoadError message={t("candidate.assess.interviews.room.noRoomData")} onRetry={() => void refetchSession()} />;
  if (PROCTORING_ENABLED && data.conversational && proctorSession && !data.startedAt && !data.completedAt) {
    const openingError = start.error
      ? getApiErrorMessage(start.error)
      : data.status === "ERROR"
        ? t("candidate.assess.interviews.room.openingErrorFallback")
        : null;
    return <main className="grid min-h-[100dvh] place-items-center bg-[var(--color-surface-container-low)] p-4">
      <section className={`${card} w-full max-w-xl space-y-4 text-center`} aria-busy={!openingError}>
        <Bot className={`mx-auto size-12 text-[var(--color-primary)] ${openingError ? "" : "animate-pulse motion-reduce:animate-none"}`} aria-hidden="true" />
        <h1 className="text-xl font-semibold">{t("candidate.assess.interviews.room.waitingTitle")}</h1>
        <p role="status">{t("candidate.assess.interviews.room.waitingStatus")}</p>
        <p className="text-sm text-[var(--color-on-surface-variant)]">{t("candidate.assess.interviews.room.waitingDesc")}</p>
        {openingError && <><p role="alert" className="text-sm text-[var(--color-error)]">{openingError}</p>
          <Button disabled={start.isPending} onClick={() => start.mutate()}>{t("candidate.assess.interviews.room.retryCreateChat")}</Button></>}
        <Button variant="secondary" disabled={start.isPending} onClick={() => { setProctorSession(null); start.reset(); if (document.fullscreenElement) void document.exitFullscreen().catch(() => undefined); }}>{t("candidate.assess.interviews.room.backToDeviceCheck")}</Button>
      </section>
    </main>;
  }
  if (data.status === "ERROR" && !data.completedAt) {
    return <RoomRecovery
      data={data}
      error={retry.error ? getApiErrorMessage(retry.error) : null}
      retrying={retry.isPending}
      onRetry={() => retry.mutate(data.applicationId)}
    />;
  }
  if (PROCTORING_ENABLED && inProgress && !proctorSession) {
    return <MonitoringRequired busy={busy} onReady={setProctorSession} preparing={!!data.conversational && !data.startedAt} />;
  }

  const content = <section className="mx-auto max-w-[1600px] space-y-4 pb-10 text-[var(--color-on-surface)]">
    <>
      {/* Header with enhanced Visual Hierarchy */}
      <header className={`${card} ${inProgress ? "sticky top-2 z-20" : ""} flex flex-col gap-4 bg-white/95 backdrop-blur-xl xl:flex-row xl:items-center xl:justify-between`}>
        <div className="flex flex-wrap items-start sm:items-center gap-4">
          <span className="grid size-12 shrink-0 place-items-center rounded-2xl bg-gradient-to-br from-blue-600 to-indigo-700 text-white shadow-md">
            <ClipboardCheck className="size-6" aria-hidden="true" />
          </span>
          <div className="min-w-0 space-y-1.5">
            <div className="flex flex-wrap items-center gap-2.5">
              <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-[var(--color-on-surface)]">
                {data.jobTitle ?? t("candidate.assess.interviews.room.defaultTitle")}
              </h1>
              <span className="rounded-lg bg-[var(--color-surface-container-high)] px-2.5 py-1 font-mono text-xs font-semibold text-[var(--color-on-surface-variant)] border border-[var(--color-border-subtle)]">
                #AI-{data.id}
              </span>
            </div>

            {/* Separated badges & status row (Clear Visual Hierarchy) */}
            <div className="flex flex-wrap items-center gap-2">
              {/* Attempt count badge */}
              {data.attemptNumber && data.attemptNumber > 1 && (
                <span className="inline-flex items-center gap-1.5 rounded-full bg-slate-100 px-3 py-1 text-xs font-semibold text-slate-700 border border-slate-200">
                  Lần thi thứ {data.attemptNumber}
                </span>
              )}

              {/* System status tag */}
              {data.status === "ERROR" ? (
                <span className="inline-flex items-center gap-1.5 rounded-full bg-amber-50 px-3 py-1 text-xs font-semibold text-amber-800 border border-amber-200/80">
                  <AlertTriangle className="size-3.5 text-amber-600" aria-hidden="true" />
                  {t("candidate.assess.interviews.room.statusErrorBadge")}
                </span>
              ) : data.status === "PASSED" ? (
                <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-100 px-3 py-1 text-xs font-bold text-emerald-800 border border-emerald-300">
                  <CheckCircle2 className="size-3.5 text-emerald-600" aria-hidden="true" />
                  {t("candidate.assess.interviews.room.statusPassedBadge")}
                </span>
              ) : data.status === "FAILED" ? (
                <span className="inline-flex items-center gap-1.5 rounded-full bg-rose-100 px-3 py-1 text-xs font-bold text-rose-800 border border-rose-300">
                  <AlertCircle className="size-3.5 text-rose-600" aria-hidden="true" />
                  {t("candidate.assess.interviews.room.statusFailedBadge")}
                </span>
              ) : data.status === "SCORING" || !!data.completedAt ? (
                <span className="inline-flex items-center gap-1.5 rounded-full bg-indigo-50 px-3 py-1 text-xs font-semibold text-indigo-700 border border-indigo-200">
                  <Sparkles className="size-3.5 text-indigo-500" aria-hidden="true" />
                  {t("candidate.assess.interviews.room.statusScoringBadge")}
                </span>
              ) : inProgress ? (
                <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 px-3 py-1 text-xs font-semibold text-emerald-700 border border-emerald-200">
                  <span className="relative flex h-2 w-2">
                    <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-400 opacity-75"></span>
                    <span className="relative inline-flex h-2 w-2 rounded-full bg-emerald-600"></span>
                  </span>
                  {t("candidate.assess.interviews.room.statusInProgressBadge")}
                </span>
              ) : (
                <span className="inline-flex items-center gap-1.5 rounded-full bg-slate-100 px-3 py-1 text-xs font-medium text-slate-700 border border-slate-200">
                  {getAiInterviewStatusLabel(data.status, t) || t("candidate.assess.interviews.room.statusReadyFallback")}
                </span>
              )}

              <span className="text-xs text-[var(--color-on-surface-variant)] hidden sm:inline">
                {t("candidate.assess.interviews.room.onlineSubtitle")}
              </span>
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 xl:justify-end">
          {!inProgress && (
            screenRecorder.uploadState === "uploading" ? (
              <button
                type="button"
                onClick={() => toast.info("Đang tải lên video quay màn hình, vui lòng đợi hoàn tất trước khi rời trang.")}
                className="inline-flex min-h-10 cursor-not-allowed items-center gap-2 rounded-lg border border-[var(--color-border-default)] px-3 text-sm font-semibold text-slate-400 opacity-75"
              >
                <Loader2 className="size-4 animate-spin" aria-hidden="true" />
                {t("candidate.assess.interviews.room.backToList")}
              </button>
            ) : (
              <Link to="/interviews" className="inline-flex min-h-10 items-center gap-2 rounded-lg border border-[var(--color-border-default)] px-3 text-sm font-semibold hover:bg-[var(--color-surface-container-low)] transition-colors">
                <ArrowLeft className="size-4" aria-hidden="true" />
                {t("candidate.assess.interviews.room.backToList")}
              </Link>
            )
          )}

          <span className={`inline-flex min-h-10 items-center gap-2 rounded-lg px-3 text-xs font-semibold ${inProgress ? "bg-emerald-50 text-emerald-700" : data.status === "ERROR" ? "bg-[var(--color-error-container)] text-[var(--color-on-error-container)]" : "bg-[var(--color-surface-container)] text-[var(--color-on-surface-variant)]"}`}>
            <Wifi className="size-4" aria-hidden="true" />
            {inProgress
              ? t("candidate.assess.interviews.room.stateActive")
              : data.status === "ERROR"
                ? (data.completedAt ? t("candidate.assess.interviews.room.stateErrorSubmitted") : t("candidate.assess.interviews.room.stateErrorRecover"))
                : data.completedAt
                  ? t("candidate.assess.interviews.room.stateSubmitted")
                  : t("candidate.assess.interviews.room.stateNotStarted")}
          </span>

          {inProgress && remaining != null ? (
            <div role="timer" aria-label={t("candidate.assess.interviews.room.timerAria", { time: formatRemaining(remaining) })}
              className={`flex items-center gap-2 rounded-lg px-3.5 py-2 ${remaining <= 300 ? "bg-[var(--color-error-container)] text-[var(--color-on-error-container)]" : "bg-[var(--color-surface-container)]"}`}>
              <Timer className="size-5 text-brand-primary" aria-hidden="true" />
              <div className="text-right">
                <span className="block text-xs font-semibold uppercase tracking-wider text-[var(--color-on-surface-variant)]">{t("candidate.assess.interviews.room.timeRemainingLabel")}</span>
                <span className="font-mono text-base font-semibold tabular-nums">
                  {timeUp ? t("candidate.assess.interviews.room.timeUpSubmitting") : formatRemaining(remaining)}
                  {data.durationMinutes && !timeUp ? <span className="text-sm font-normal text-[var(--color-on-surface-variant)]"> / {formatRemaining(data.durationMinutes * 60)}</span> : null}
                </span>
              </div>
            </div>
          ) : (
            <div className="flex items-center gap-2 rounded-lg bg-[var(--color-surface-container)] px-3.5 py-2" aria-label={t("candidate.assess.common.minutes", { count: data.durationMinutes ?? 30 })}>
              <Timer className="size-5 text-brand-primary" aria-hidden="true" />
              <div className="text-right">
                <span className="block text-xs font-semibold uppercase tracking-wider text-[var(--color-on-surface-variant)]">{t("candidate.assess.interviews.room.durationLabel")}</span>
                <span className="font-mono text-base font-semibold tabular-nums">{formatRemaining((data.durationMinutes ?? 30) * 60)}</span>
              </div>
            </div>
          )}

          {inProgress && (
            complete.isPending ? (
              <span className="inline-flex min-h-10 items-center gap-2 rounded-xl bg-emerald-50 px-3.5 py-2 text-xs font-semibold text-emerald-700 border border-emerald-200">
                <RefreshCw className="size-4 animate-spin text-emerald-600" aria-hidden="true" />
                {t("candidate.assess.interviews.room.submitting")}
              </span>
            ) : (
              <Button
                data-proctor-allowed="true"
                variant="ghost"
                className="text-xs text-slate-500 hover:text-rose-600 hover:bg-rose-50 border border-slate-200/80"
                disabled={!canSubmit}
                onClick={submit}
                title={t("candidate.assess.interviews.room.endButton")}
              >
                <LogOut className="size-3.5" aria-hidden="true" />
                {t("candidate.assess.interviews.room.endButton")}
              </Button>
            )
          )}
        </div>
      </header>

      {error && (
        <div role="alert" className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-700 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <AlertCircle className="size-5 shrink-0 text-red-600" />
            <span>{getApiErrorMessage(error)}</span>
          </div>
          <Button variant="ghost" size="sm" onClick={() => { start.reset(); complete.reset(); retry.reset(); }}>Đóng</Button>
        </div>
      )}

      {inProgress && !data.conversational && (
        <InterviewProcessNavigator steps={data.roadmap} questions={questions} current={index} onSelect={!dirty && !timeUp ? setSelected : undefined} />
      )}

      <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-12">
        <div className="flex flex-col gap-6 lg:col-span-8">
          {/* RESULT CARD: Rendered FIRST after submission so candidates don't have to scroll past chat (Issue 1) */}
          {data.completedAt && (
            <>
              {screenRecorder.uploadState !== "idle" && screenRecorder.uploadState !== "recording" && (
                <div
                  className={`flex flex-wrap items-center justify-between gap-3 rounded-xl border px-4 py-3 text-xs font-medium ${
                    screenRecorder.uploadState === "uploading"
                      ? "border-blue-200 bg-blue-50 text-blue-900"
                      : screenRecorder.uploadState === "saved"
                        ? "border-emerald-200 bg-emerald-50 text-emerald-900"
                        : "border-rose-200 bg-rose-50 text-rose-900"
                  }`}
                >
                  <div className="flex items-center gap-2">
                    {screenRecorder.uploadState === "uploading" && <Loader2 className="size-4 animate-spin text-blue-600" />}
                    {screenRecorder.uploadState === "saved" && <CheckCircle2 className="size-4 text-emerald-600" />}
                    {screenRecorder.uploadState === "error" && <AlertTriangle className="size-4 text-rose-600" />}
                    <span>
                      {screenRecorder.uploadState === "uploading"
                        ? "Đang tải lên video quay màn hình phiên phỏng vấn... Vui lòng không đóng trình duyệt."
                        : screenRecorder.uploadState === "saved"
                          ? "Đã lưu video quay màn hình phiên phỏng vấn thành công."
                          : `Tải video quay màn hình thất bại: ${screenRecorder.uploadError ?? "Lỗi kết nối"}`}
                    </span>
                  </div>
                  {screenRecorder.uploadState === "error" && screenRecorder.pendingCapture && (
                    <Button
                      size="sm"
                      variant="secondary"
                      onClick={() => void uploadCapturedScreen(screenRecorder.pendingCapture)}
                    >
                      <RefreshCw className="size-3.5" /> Thử tải lại video
                    </Button>
                  )}
                </div>
              )}
              <ResultCard data={data} />
            </>
          )}

          {data.conversational && inProgress && (
            <ConversationRoom
              id={id}
              active={!!inProgress}
              disabled={busy || timeUp}
              voiceEnabled={!!data.voiceEnabled}
              recordingEnabled={!!data.recordingEnabled}
              reportJson={data.reportJson}
              status={data.status}
              onActivity={onConversationActivity}
              onComplete={() => {
                if (!complete.isPending && inProgress) {
                  complete.mutate();
                }
              }}
            />
          )}

          {inProgress && !data.conversational && questions.length > 0 && <>
            <InterviewQuestionPanel recordingEnabled={data.recordingEnabled} interviewId={id} questions={questions} index={index} disabled={busy || timeUp} dirty={dirty}
              onSelect={setSelected} onSaved={saved} onDirty={onDirty} answerDuration={answerDuration} />
            <div className={`${card} flex flex-wrap items-center justify-between gap-3`}>
              <p className="text-sm">
                {done === questions.length ? (
                  <span className="text-emerald-700 font-semibold flex items-center gap-2">
                    <CheckCircle2 className="size-4 text-emerald-600" />
                    Đã hoàn thành toàn bộ {done}/{questions.length} câu. Đang tự động nộp bài...
                  </span>
                ) : (
                  <>
                    {t("candidate.assess.interviews.room.progressSummary", { done, total: questions.length })}
                    {unanswered > 0 && planned ? t("candidate.assess.interviews.room.progressRemainingNote", { unanswered }) : ""}
                    {!planned && unanswered > 0 ? t("candidate.assess.interviews.room.progressAllRequiredNote") : ""}
                  </>
                )}
              </p>
              <Button disabled={!canSubmit} onClick={submit}>
                {complete.isPending ? t("candidate.assess.interviews.room.submitting") : t("candidate.assess.interviews.room.submitInterviewButton")}
              </Button>
            </div>
          </>}

          {!inProgress && !data.completedAt && (
            <InvitationCard
              data={data}
              busy={busy}
              onReady={async (proctor) => {
                if (data.conversational) {
                  setProctorSession(proctor);
                  start.mutate();
                  return;
                }
                try {
                  await start.mutateAsync();
                  setProctorSession(proctor);
                } catch (cause) {
                  throw new Error(t("candidate.assess.interviews.room.startFailedError", { message: getApiErrorMessage(cause) }));
                }
              }}
              onStartDirect={async () => {
                await start.mutateAsync();
              }}
            />
          )}

          {!data.conversational && data.completedAt && questions.map((question, i) => (
            <article key={question.id} className={`${card} space-y-3`}>
              <p className="text-xs text-[var(--color-on-surface-variant)]">
                {t("candidate.assess.interviews.room.questionNumber", { num: i + 1 })}{question.stageTitle ? ` · ${question.stageTitle}` : ""}
              </p>
              <h3 className="font-semibold">{question.questionText}</h3>
              <p className="whitespace-pre-wrap rounded-lg bg-[var(--color-surface-container-low)] p-3 text-sm">{submittedAnswer(question, t)}</p>
              {question.correctOptions?.length ? (
                <p className="text-sm">
                  {t("candidate.assess.interviews.room.correctAnswerLabel", {
                    answers: question.correctOptions.map(option => String.fromCharCode(65 + option)).join(", "),
                  })}
                </p>
              ) : question.correctOption != null && (
                <p className="text-sm">
                  {t("candidate.assess.interviews.room.correctAnswerLabel", {
                    answers: String.fromCharCode(65 + question.correctOption),
                  })}
                </p>
              )}
              {question.explanation && (
                <p className="whitespace-pre-wrap text-sm">
                  {t("candidate.assess.interviews.room.explanationLabel", { text: question.explanation })}
                </p>
              )}
            </article>
          ))}
        </div>
        <aside className="flex flex-col gap-4 lg:sticky lg:top-32 lg:col-span-4">
          {inProgress && !data.conversational && <InterviewerCard question={questions[index]} done={done} total={questions.length} />}
          {!data.conversational && <InterviewRoadmap steps={data.roadmap} questions={questions} current={inProgress ? index : null} openedAt={openedAt}
            durationMinutes={data.durationMinutes} onSelect={inProgress && !dirty && !timeUp ? setSelected : undefined} />}
          {data.completedAt ? (
            <CompletedSessionSidebar data={data} />
          ) : (
            <section className={`${card} space-y-2`} aria-labelledby="interview-rules">
              <h2 id="interview-rules" className="flex items-center gap-2 font-semibold">
                <Info className="size-5 text-brand-primary" aria-hidden="true" />{t("candidate.assess.interviews.room.rulesHeading")}
              </h2>
              <ul className="list-disc space-y-1 pl-5 text-sm text-[var(--color-on-surface-variant)]">
                {getInterviewRules(t).map(rule => <li key={rule}>{rule}</li>)}
              </ul>
            </section>
          )}
        </aside>
      </div>
    </>
  </section>;
  return PROCTORING_ENABLED && inProgress && proctorSession
    ? <ProctoredInterviewGuard
        interviewId={id}
        session={proctorSession}
        zeroTouchMode={!!data?.conversational}
        isRecordingScreen={screenRecorder.uploadState === "recording"}
        onAutoSubmit={() => complete.mutate()}
      >{content}</ProctoredInterviewGuard>
    : content;
}

function RoomLoading() {
  const t = useT();
  return <main className="grid min-h-[100dvh] place-items-center bg-[var(--color-surface-container-low)] p-4" aria-busy="true">
    <section className="w-full max-w-3xl rounded-3xl border border-[var(--color-border-default)] bg-white p-6 shadow-[var(--shadow-ambient)] sm:p-8">
      <div className="flex items-center gap-4">
        <span className="grid size-12 place-items-center rounded-xl bg-[var(--color-primary-soft)]"><RefreshCw className="size-6 animate-spin text-[var(--color-primary)]" aria-hidden="true" /></span>
        <div>
          <p className="text-xs font-semibold uppercase tracking-wider text-[var(--color-primary)]">{t("candidate.assess.interviews.room.loadingEyebrow")}</p>
          <h1 className="mt-1 text-xl font-semibold">{t("candidate.assess.interviews.room.loadingTitle")}</h1>
        </div>
      </div>
      <div className="mt-8 grid gap-3 sm:grid-cols-3" aria-hidden="true">{[0, 1, 2].map(item => <div key={item} className="h-20 animate-pulse rounded-xl bg-[var(--color-surface-container)]" />)}</div>
      <div className="mt-4 h-56 animate-pulse rounded-2xl bg-[var(--color-surface-container-low)]" aria-hidden="true" />
    </section>
  </main>;
}

function RoomLoadError({ message, onRetry }: { message: string; onRetry: () => void }) {
  const t = useT();
  return <main className="grid min-h-[100dvh] place-items-center bg-[var(--color-surface-container-low)] p-4">
    <section className="w-full max-w-xl rounded-3xl border border-[var(--color-border-default)] bg-white p-7 text-center shadow-[var(--shadow-ambient)]" role="alert">
      <span className="mx-auto grid size-16 place-items-center rounded-2xl bg-[var(--color-error-container)] text-[var(--color-on-error-container)]"><ServerCrash className="size-8" aria-hidden="true" /></span>
      <p className="mt-5 text-xs font-semibold uppercase tracking-wider text-[var(--color-error)]">{t("candidate.assess.interviews.room.loadErrorEyebrow")}</p>
      <h1 className="mt-2 text-2xl font-semibold">{t("candidate.assess.interviews.room.loadErrorTitle")}</h1>
      <p className="mt-3 text-sm leading-6 text-[var(--color-on-surface-variant)]">{t("candidate.assess.interviews.room.loadErrorDesc", { message })}</p>
      <div className="mt-6 flex flex-wrap justify-center gap-3">
        <Button onClick={onRetry}><RefreshCw className="size-4" aria-hidden="true" />{t("candidate.assess.interviews.room.reloadRoom")}</Button>
        <Link to="/interviews" className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-[var(--color-border-default)] px-4 text-sm font-semibold hover:bg-[var(--color-surface-container-low)]"><ArrowLeft className="size-4" aria-hidden="true" />{t("candidate.assess.interviews.room.backToList")}</Link>
      </div>
    </section>
  </main>;
}

function RoomRecovery({ data, error, retrying, onRetry }: { data: CandidateInterview; error: string | null; retrying: boolean; onRetry: () => void }) {
  const t = useT();
  return <main className="min-h-[100dvh] bg-[var(--color-surface-container-low)] p-4 sm:p-6">
    <section className="mx-auto max-w-5xl overflow-hidden rounded-3xl border border-[var(--color-border-default)] bg-white shadow-[var(--shadow-ambient)]">
      <header className="flex flex-col gap-4 border-b border-[var(--color-border-default)] p-5 sm:flex-row sm:items-center sm:justify-between sm:p-7">
        <div className="flex items-center gap-4">
          <span className="grid size-12 place-items-center rounded-xl bg-[var(--color-primary)] text-white"><ClipboardCheck className="size-6" aria-hidden="true" /></span>
          <div>
            <p className="text-xs font-semibold uppercase tracking-wider text-[var(--color-primary)]">{t("candidate.assess.interviews.room.recoveryEyebrow", { id: data.id })}</p>
            <h1 className="mt-1 text-xl font-semibold">{data.jobTitle ?? t("candidate.assess.interviews.room.defaultTitle")}</h1>
          </div>
        </div>
        <div className="flex items-center gap-3 rounded-xl bg-[var(--color-surface-container)] px-4 py-3">
          <Timer className="size-5 text-[var(--color-primary)]" aria-hidden="true" />
          <div>
            <p className="text-[10px] font-semibold uppercase tracking-wider text-[var(--color-on-surface-variant)]">{t("candidate.assess.interviews.room.recoveryDuration")}</p>
            <p className="font-mono text-lg font-semibold">{formatRemaining((data.durationMinutes ?? 30) * 60)}</p>
          </div>
        </div>
      </header>
      <div className="grid gap-8 p-6 lg:grid-cols-[1fr_18rem] lg:p-10">
        <div className="flex min-h-80 flex-col justify-center">
          <span className="grid size-14 place-items-center rounded-2xl bg-[var(--color-error-container)] text-[var(--color-on-error-container)]"><ServerCrash className="size-7" aria-hidden="true" /></span>
          <p className="mt-5 text-xs font-semibold uppercase tracking-wider text-[var(--color-error)]">{t("candidate.assess.interviews.room.recoveryBadge")}</p>
          <h2 className="mt-2 text-2xl font-semibold">{t("candidate.assess.interviews.room.recoveryTitle")}</h2>
          <p className="mt-3 max-w-2xl text-sm leading-6 text-[var(--color-on-surface-variant)]">
            {t("candidate.assess.interviews.room.recoveryDesc", {
              message: data.errorMessage ?? t("candidate.assess.interviews.room.recoveryDefaultError"),
            })}
          </p>
          {error && <p className="mt-4 rounded-xl bg-[var(--color-error-container)] p-3 text-sm text-[var(--color-on-error-container)]" role="alert">{error}</p>}
          <div className="mt-6 flex flex-wrap gap-3">
            <Button size="lg" disabled={retrying} onClick={onRetry}>
              <RefreshCw className={`size-4 ${retrying ? "animate-spin" : ""}`} aria-hidden="true" />
              {retrying ? t("candidate.assess.interviews.room.recovering") : t("candidate.assess.interviews.room.reloadQuestions")}
            </Button>
            <Link to="/interviews" className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-[var(--color-border-default)] px-4 text-sm font-semibold hover:bg-[var(--color-surface-container-low)]">
              <ArrowLeft className="size-4" aria-hidden="true" />{t("candidate.assess.interviews.room.exitRoom")}
            </Link>
          </div>
        </div>
        <aside className="rounded-2xl border border-[var(--color-border-default)] bg-[var(--color-surface-container-low)] p-5">
          <h2 className="font-semibold">{t("candidate.assess.interviews.room.sessionStatusHeading")}</h2>
          <ul className="mt-4 space-y-4 text-sm">
            <li className="flex gap-3"><CheckCircle2 className="size-5 shrink-0 text-emerald-600" aria-hidden="true" /><span><strong className="block">{t("candidate.assess.interviews.room.sessionStatusAttemptTitle")}</strong><span className="text-[var(--color-on-surface-variant)]">{t("candidate.assess.interviews.room.sessionStatusAttemptDesc")}</span></span></li>
            <li className="flex gap-3"><Timer className="size-5 shrink-0 text-[var(--color-primary)]" aria-hidden="true" /><span><strong className="block">{t("candidate.assess.interviews.room.sessionStatusTimerTitle")}</strong><span className="text-[var(--color-on-surface-variant)]">{t("candidate.assess.interviews.room.sessionStatusTimerDesc")}</span></span></li>
            <li className="flex gap-3"><ShieldCheck className="size-5 shrink-0 text-[var(--color-primary)]" aria-hidden="true" /><span><strong className="block">{t("candidate.assess.interviews.room.sessionStatusProctorTitle")}</strong><span className="text-[var(--color-on-surface-variant)]">{t("candidate.assess.interviews.room.sessionStatusProctorDesc")}</span></span></li>
          </ul>
        </aside>
      </div>
    </section>
  </main>;
}

function InterviewerCard({ question, done, total }: { question?: AiQuestion; done: number; total: number }) {
  const t = useT();
  const focusAreas = [...(question?.competencies ?? []), ...(question?.skills ?? [])].slice(0, 4);
  return <section className={`${card} overflow-hidden p-0`} aria-labelledby="ai-interviewer-title">
    <div className="bg-gradient-to-br from-[var(--color-primary-soft)] via-white to-white p-5 text-center">
      <div className="relative mx-auto mb-3 grid size-20 place-items-center rounded-full border-2 border-[var(--color-primary)] bg-white shadow-sm">
        <Bot className="size-9 text-[var(--color-primary)]" aria-hidden="true" />
        <span className="absolute bottom-0 right-0 size-4 rounded-full border-2 border-white bg-emerald-500" aria-hidden="true" />
      </div>
      <p className="text-xs font-semibold uppercase tracking-wider text-brand-primary">{t("candidate.assess.interviews.room.interviewerInProgress")}</p>
      <h2 id="ai-interviewer-title" className="mt-1 text-lg font-semibold">{t("candidate.assess.interviews.room.interviewerName")}</h2>
      <p className="mt-1 text-xs text-[var(--color-on-surface-variant)]">{t("candidate.assess.interviews.room.interviewerSubtitle")}</p>
      <div className="mt-4 rounded-xl border border-[var(--color-border-default)] bg-white/80 p-3 text-left">
        <div className="flex items-center justify-between text-xs"><span className="font-medium">{t("candidate.assess.interviews.room.answerProgress")}</span><strong>{done}/{total}</strong></div>
        <progress className="mt-2 h-1.5 w-full accent-[var(--color-primary)]" max={Math.max(total, 1)} value={done} aria-label={t("candidate.assess.interviews.room.answerProgressAria", { done, total })} />
      </div>
    </div>
    <div className="space-y-3 border-t border-[var(--color-border-default)] p-5">
      <div className="flex items-start gap-3"><MessageSquareText className="mt-0.5 size-5 shrink-0 text-brand-primary" aria-hidden="true" /><div><p className="text-sm font-semibold">{t("candidate.assess.interviews.room.textFormatTitle")}</p><p className="text-xs text-[var(--color-on-surface-variant)]">{t("candidate.assess.interviews.room.textFormatDesc")}</p></div></div>
      <div className="flex items-start gap-3"><ShieldCheck className="mt-0.5 size-5 shrink-0 text-brand-primary" aria-hidden="true" /><div><p className="text-sm font-semibold">{t("candidate.assess.interviews.room.preservedTitle")}</p><p className="text-xs text-[var(--color-on-surface-variant)]">{t("candidate.assess.interviews.room.preservedDesc")}</p></div></div>
      {focusAreas.length > 0 && <div className="border-t border-[var(--color-border-default)] pt-3"><p className="mb-2 flex items-center gap-2 text-xs font-semibold uppercase tracking-wide text-[var(--color-on-surface-variant)]"><Sparkles className="size-4" aria-hidden="true" />{t("candidate.assess.interviews.room.currentFocusLabel")}</p><div className="flex flex-wrap gap-2">{focusAreas.map(area => <span key={area} className="rounded-full bg-[var(--color-primary-soft)] px-2.5 py-1 text-xs font-medium text-brand-primary">{area}</span>)}</div></div>}
    </div>
  </section>;
}

function InvitationCard({ data, busy, onReady, onStartDirect }: {
  data: CandidateInterview;
  busy: boolean;
  onReady: (session: ProctorSession) => void | Promise<void>;
  onStartDirect?: () => void | Promise<void>;
}) {
  const t = useT();
  const target = data.jobTitle ?? t("candidate.assess.interviews.list.applicationFallback", { id: data.applicationId });
  return <section className={`${card} space-y-5`} aria-labelledby="invitation-title">
    <div>
      <p className="text-xs font-semibold uppercase tracking-wider text-brand-primary">{t("candidate.assess.interviews.room.invitationEyebrow")}</p>
      <h2 id="invitation-title" className="mt-1 text-xl font-semibold">{t("candidate.assess.interviews.room.invitationTitle", { target })}</h2>
      <p className="mt-2 text-sm text-[var(--color-on-surface-variant)]">
        {data.conversational
          ? t("candidate.assess.interviews.room.invitationDescConversational")
          : t("candidate.assess.interviews.room.invitationDescStandard")}
      </p>
    </div>
    {data.status === "GENERATING" && <p role="status">{t("candidate.assess.interviews.room.statusGenerating")}</p>}
    {data.status === "CREATED" && <p role="status">{t("candidate.assess.interviews.room.statusCreated")}</p>}
    {data.status === "QUESTIONS_READY" && !data.questionsApproved && (
      <div className="rounded-xl border border-amber-200 bg-amber-50/80 p-4 dark:border-amber-900/60 dark:bg-amber-950/40 space-y-1.5">
        <div className="flex items-center gap-2 font-semibold text-amber-800 dark:text-amber-200 text-sm">
          <Info className="size-4 shrink-0 text-amber-600 dark:text-amber-400" />
          <span>Đang chờ Nhà tuyển dụng phê duyệt đề thi</span>
        </div>
        <p className="text-xs text-amber-700 dark:text-amber-300 leading-relaxed">
          Bộ câu hỏi phỏng vấn đã được AI khởi tạo và đang được nhà tuyển dụng kiểm tra, phê duyệt. Bạn sẽ có thể bắt đầu phiên phỏng vấn ngay sau khi nhà tuyển dụng hoàn tất phê duyệt đề thi.
        </p>
      </div>
    )}
    {data.status === "QUESTIONS_READY" && data.questionsApproved && (
      PROCTORING_ENABLED ? (
        <ProctoringPreFlight data={data} busy={busy} onReady={onReady} />
      ) : (
        <div className="pt-2">
          <Button size="lg" disabled={busy} onClick={() => void onStartDirect?.()}>
            <Sparkles className="size-4" aria-hidden="true" />
            {busy ? t("candidate.assess.interviews.proctor.openingSession") : "Bắt đầu phỏng vấn ngay"}
          </Button>
        </div>
      )
    )}
  </section>;
}

function parseInterviewReport(raw?: string | null): AiInterviewReport | null {
  if (!raw) return null;
  try {
    return JSON.parse(raw) as AiInterviewReport;
  } catch {
    return null;
  }
}

const CRITERIA_LABELS: Record<string, string> = {
  TECHNICAL_KNOWLEDGE: "Kiến thức chuyên môn",
  PROBLEM_SOLVING: "Giải quyết vấn đề",
  REASONING: "Tư duy logic",
  COMMUNICATION: "Kỹ năng giao tiếp",
};

function ResultCard({ data }: { data: CandidateInterview }) {
  const t = useT();
  const locale = useLocale();
  const finished = ["SCORED", "PASSED", "FAILED"].includes(data.status);
  const failedScoring = data.status === "ERROR";
  const isPassed = data.status === "PASSED";
  const isFailed = data.status === "FAILED";
  const isScoring = data.status === "SCORING" || (!finished && !failedScoring);
  const report = parseInterviewReport(data.reportJson);
  const criteriaEntries = Object.entries(report?.communicationCriteria ?? {});
  const passingThreshold = data.passingScore ?? 70;
  const numericScore = data.overallScore != null ? Math.min(Math.max(Number(data.overallScore), 0), 100) : null;

  return (
    <section
      className="rounded-2xl border border-slate-200/90 bg-white p-6 shadow-xs space-y-6"
      aria-live="polite"
    >
      {data.proctorTerminated && (
        <div className="rounded-xl border border-rose-200 bg-rose-50/80 p-4 text-rose-900">
          <div className="flex items-center gap-2 font-semibold text-sm">
            <AlertCircle className="size-4 text-rose-600 shrink-0" />
            <span>Phiên phỏng vấn đã bị Giám sát viên chấm dứt</span>
          </div>
          <p className="mt-1.5 text-xs text-rose-800 leading-relaxed">
            Lý do ghi nhận: <strong>{data.proctorTerminationReason || data.errorMessage || "Vi phạm quy chế giám sát"}</strong>. Toàn bộ transcript và nhật ký giám sát đã được lưu trong hồ sơ ứng tuyển.
          </p>
        </div>
      )}

      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-4 border-b border-slate-100 pb-5">
        <div className="flex items-start gap-3">
          <span
            className={`flex size-9 shrink-0 items-center justify-center rounded-xl ${
              failedScoring
                ? "bg-amber-50 text-amber-700"
                : isPassed
                ? "bg-emerald-50 text-emerald-700"
                : isFailed
                ? "bg-rose-50 text-rose-700"
                : "bg-slate-100 text-slate-600"
            }`}
          >
            {failedScoring ? (
              <AlertTriangle className="size-4" aria-hidden="true" />
            ) : isPassed ? (
              <CheckCircle2 className="size-4" aria-hidden="true" />
            ) : isFailed ? (
              <AlertCircle className="size-4" aria-hidden="true" />
            ) : (
              <Clock className="size-4" aria-hidden="true" />
            )}
          </span>
          <div>
            <h2 className="text-lg font-semibold text-slate-900 leading-snug">
              {finished
                ? t("candidate.assess.interviews.room.resultTitleFinished")
                : failedScoring
                  ? t("candidate.assess.interviews.room.resultTitleFailedScoring")
                  : t("candidate.assess.interviews.room.resultTitleSubmitted")}
            </h2>
            <p className="mt-0.5 text-xs text-slate-500 tabular-nums">
              {t("candidate.assess.interviews.room.submittedAtLabel")}{" "}
              <span className="font-medium text-slate-700">{formatDateTime(data.completedAt!, undefined, locale)}</span>
            </p>
          </div>
        </div>

        <div>
          {failedScoring && (
            <span className="inline-flex items-center gap-1.5 rounded-full bg-amber-50 px-3 py-1 text-xs font-medium text-amber-800 border border-amber-200/80">
              <AlertTriangle className="size-3.5 text-amber-600" />
              {t("candidate.assess.interviews.room.badgeFailedScoring")}
            </span>
          )}
          {isScoring && (
            <span className="inline-flex items-center gap-1.5 rounded-full bg-slate-100 px-3 py-1 text-xs font-medium text-slate-700 border border-slate-200">
              <RefreshCw className="size-3.5 text-slate-500 animate-spin" />
              {t("candidate.assess.interviews.room.badgeScoring")}
            </span>
          )}
          {isPassed && (
            <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 px-3 py-1 text-xs font-medium text-emerald-800 border border-emerald-200">
              <CheckCircle2 className="size-3.5 text-emerald-600" />
              {t("candidate.assess.interviews.room.badgePassed")}
            </span>
          )}
          {isFailed && (
            <span className="inline-flex items-center gap-1.5 rounded-full bg-rose-50 px-3 py-1 text-xs font-medium text-rose-800 border border-rose-200">
              <AlertCircle className="size-3.5 text-rose-600" />
              {t("candidate.assess.interviews.room.badgeFailed")}
            </span>
          )}
        </div>
      </div>

      {failedScoring && (
        <div className="rounded-xl border border-amber-200/80 bg-amber-50/40 p-4 text-sm text-slate-700 leading-relaxed">
          <p className="font-medium flex items-center gap-2 text-amber-900 mb-1 text-sm">
            <ShieldCheck className="size-4 text-amber-600" />
            {t("candidate.assess.interviews.room.failedScoringBoxTitle")}
          </p>
          <p className="text-xs sm:text-sm text-slate-600 leading-relaxed">
            {t("candidate.assess.interviews.room.failedScoringBoxDescPrefix")}{" "}
            <strong className="text-slate-800 font-medium">{t("candidate.assess.interviews.room.failedScoringBoxDescHighlight")}</strong>
          </p>
        </div>
      )}

      {isScoring && (
        <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-4 text-sm text-slate-700 leading-relaxed">
          <p className="text-xs sm:text-sm text-slate-600">
            {t("candidate.assess.interviews.room.scoringBoxDesc")}
          </p>
        </div>
      )}

      {/* Score & Passing Threshold Comparison */}
      {numericScore != null && (
        <div className="rounded-xl border border-slate-200/80 bg-slate-50/50 p-5 space-y-4">
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div>
              <p className="text-xs font-medium text-slate-500">
                {t("candidate.assess.interviews.room.overallScoreLabel")}
              </p>
              <div className="mt-1 flex items-baseline gap-1.5 tabular-nums">
                <span className="text-3xl sm:text-4xl font-semibold tracking-tight text-slate-900">
                  {data.overallScore}
                </span>
                <span className="text-sm font-medium text-slate-500">/100 điểm</span>
              </div>
            </div>

            <div className="text-right tabular-nums">
              <span className="text-xs text-slate-500 block">
                {t("candidate.assess.interviews.room.passingThresholdLabel")}
              </span>
              <span className="mt-0.5 inline-block text-sm font-semibold text-slate-800">
                {passingThreshold}/100 điểm
              </span>
            </div>
          </div>

          {/* Progress bar with passing threshold marker */}
          <div className="space-y-1.5">
            <div className="relative h-2.5 w-full rounded-full bg-slate-200/80">
              <div
                className={`h-full rounded-full transition-[width] duration-300 ${
                  isPassed ? "bg-emerald-600" : isFailed ? "bg-rose-500" : "bg-[var(--color-primary)]"
                }`}
                style={{ width: `${numericScore}%` }}
              />
              <div
                className="absolute top-1/2 -translate-y-1/2 h-4 w-0.5 bg-slate-700"
                style={{ left: `${Math.min(Math.max(passingThreshold, 0), 100)}%` }}
                title={`Mức đạt: ${passingThreshold}/100`}
              />
            </div>
            <div className="flex items-center justify-between text-[11px] text-slate-500 tabular-nums">
              <span>0</span>
              <span>Ngưỡng đạt: {passingThreshold}</span>
              <span>100</span>
            </div>
          </div>
        </div>
      )}

      {/* AI Evaluation Summary & Criteria Breakdown */}
      {report && (report.summary || criteriaEntries.length > 0 || report.strengths || report.weaknesses) && (
        <div className="space-y-5 pt-1">
          {report.summary && (
            <div className="space-y-1.5">
              <h3 className="text-sm font-semibold text-slate-900">Nhận xét tổng quan</h3>
              <p className="text-sm leading-relaxed text-slate-600 whitespace-pre-wrap">
                {report.summary}
              </p>
            </div>
          )}

          {criteriaEntries.length > 0 && (
            <div className="space-y-3">
              <h3 className="text-sm font-semibold text-slate-900">Điểm theo tiêu chí đánh giá</h3>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                {criteriaEntries.map(([key, score]) => {
                  const val = Math.min(Math.max(Number(score) || 0, 0), 100);
                  return (
                    <div key={key} className="rounded-xl border border-slate-200/80 bg-white p-3.5 space-y-2">
                      <div className="flex items-center justify-between gap-2 text-xs">
                        <span className="font-medium text-slate-700">
                          {CRITERIA_LABELS[key] ?? key}
                        </span>
                        <span className="font-semibold text-slate-900 tabular-nums">{val}/100</span>
                      </div>
                      <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-100">
                        <div
                          className="h-full rounded-full bg-[var(--color-primary)]"
                          style={{ width: `${val}%` }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {(report.strengths || report.weaknesses) && (
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              {report.strengths && (
                <div className="rounded-xl border border-emerald-200/70 bg-emerald-50/30 p-4 space-y-1.5">
                  <h4 className="text-xs font-semibold text-emerald-900">Điểm nổi bật</h4>
                  <p className="text-xs leading-relaxed text-slate-700 whitespace-pre-wrap">
                    {report.strengths}
                  </p>
                </div>
              )}
              {report.weaknesses && (
                <div className="rounded-xl border border-slate-200/90 bg-slate-50/60 p-4 space-y-1.5">
                  <h4 className="text-xs font-semibold text-slate-900">Điểm cần cải thiện</h4>
                  <p className="text-xs leading-relaxed text-slate-600 whitespace-pre-wrap">
                    {report.weaknesses}
                  </p>
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* Footer Actions */}
      {data.status === "PASSED" && (
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-4">
          <p className="text-sm text-emerald-800 font-medium">
            {t("candidate.assess.interviews.room.passedCongrats")}
          </p>
          <Link
            className="inline-flex min-h-10 items-center gap-2 rounded-xl bg-[var(--color-primary)] px-4 py-2 text-sm font-medium text-white hover:bg-[var(--color-primary-hover)] transition-colors"
            to="/interview-schedules"
          >
            <span>{t("candidate.assess.interviews.room.goToAssessments")}</span>
            <ArrowLeft className="size-4 rotate-180" aria-hidden="true" />
          </Link>
        </div>
      )}

      {data.status === "FAILED" && (
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-4">
          <p className="text-sm text-slate-600">
            {t("candidate.assess.interviews.room.failedNoRetry")}
          </p>
          <Link
            className="inline-flex min-h-10 items-center gap-2 rounded-xl border border-slate-200 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 transition-colors"
            to="/interviews"
          >
            <span>Quay lại danh sách phỏng vấn</span>
          </Link>
        </div>
      )}
    </section>
  );
}

function CompletedSessionSidebar({ data }: { data: CandidateInterview }) {
  const locale = useLocale();
  return (
    <section className="rounded-2xl border border-slate-200/90 bg-white p-5 shadow-xs space-y-4">
      <h2 className="text-sm font-semibold text-slate-900">Thông tin phiên phỏng vấn</h2>
      <dl className="space-y-3 text-xs">
        <div className="flex items-start justify-between gap-3 border-b border-slate-100 pb-2.5">
          <dt className="text-slate-500">Vị trí ứng tuyển</dt>
          <dd className="font-medium text-slate-900 text-right">{data.jobTitle || "—"}</dd>
        </div>
        <div className="flex items-start justify-between gap-3 border-b border-slate-100 pb-2.5">
          <dt className="text-slate-500">Hình thức</dt>
          <dd className="font-medium text-slate-900 text-right">
            {data.conversational ? "Hội thoại AI" : "Hỏi đáp cấu trúc"}
          </dd>
        </div>
        {data.startedAt && (
          <div className="flex items-start justify-between gap-3 border-b border-slate-100 pb-2.5">
            <dt className="text-slate-500">Bắt đầu lúc</dt>
            <dd className="font-medium text-slate-900 text-right tabular-nums">
              {formatDateTime(data.startedAt, undefined, locale)}
            </dd>
          </div>
        )}
        {data.completedAt && (
          <div className="flex items-start justify-between gap-3 border-b border-slate-100 pb-2.5">
            <dt className="text-slate-500">Hoàn thành lúc</dt>
            <dd className="font-medium text-slate-900 text-right tabular-nums">
              {formatDateTime(data.completedAt, undefined, locale)}
            </dd>
          </div>
        )}
        <div className="flex items-start justify-between gap-3">
          <dt className="text-slate-500">Thời lượng quy định</dt>
          <dd className="font-medium text-slate-900 text-right tabular-nums">
            {data.durationMinutes ?? 30} phút
          </dd>
        </div>
      </dl>

      <div className="rounded-xl bg-slate-50 p-3.5 text-xs text-slate-600 leading-relaxed">
        {data.status === "PASSED"
          ? "Hồ sơ của bạn đã đạt yêu cầu vòng phỏng vấn AI. Vui lòng theo dõi email hoặc mục Lịch phỏng vấn để nhận lịch vòng tiếp theo."
          : data.status === "FAILED"
            ? "Kết quả phiên phỏng vấn đã được ghi nhận vào hồ sơ ứng tuyển. Bạn có thể xem lại nhận xét chi tiết ở khung bên trái."
            : "Hệ thống đang hoàn tất chấm điểm và tổng hợp nhận xét chi tiết cho phiên phỏng vấn của bạn."}
      </div>
    </section>
  );
}

function submittedAnswer(question: AiQuestion, t: TranslateFn) {
  const text = question.answer?.answerText?.trim();
  if (!text) return t("candidate.assess.interviews.room.unansweredZeroPoints");
  if (question.options?.length) {
    const answer = parseChoiceAnswer(text);
    return answer.selectedOptions.map(i => `${String.fromCharCode(65 + i)}. ${question.options![i]}`).join("\n")
      + (answer.explanation ? `\n${t("candidate.assess.interviews.room.submittedExplanation", { text: answer.explanation })}` : "");
  }
  return text;
}
