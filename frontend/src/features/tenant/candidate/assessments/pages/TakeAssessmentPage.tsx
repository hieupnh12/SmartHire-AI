import { useCallback, useEffect, useRef, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { ArrowLeft, ArrowRight, CheckCircle2, Clock3, Expand, Loader2, RefreshCw, Send, Sparkles, TriangleAlert } from "lucide-react";
import { assessmentApi } from "@/api/tenant/assessmentApi";
import { Button } from "@/components/ux/Button";
import { Skeleton, SkeletonCard } from "@/components/ux/Skeleton";
import { AssessmentError, assessmentMuted as muted } from "@/components/ux/assessmentUi";
import { useScreenRecorder, type CapturedScreenVideo } from "@/hooks/useScreenRecorder";
import { useT } from "@/i18n";
import { useUiStore } from "@/stores/uiStore";
import { AssessmentResult } from "../components/AssessmentResult";
import { AssessmentAnswerInput } from "../components/AssessmentAnswerInput";
import {
  AssessmentProctorGuard,
  clearAssessmentViolationStorage,
  ExamFullscreenButton,
  ExamMonitor,
} from "../components/AssessmentProctorGuard";
import { examIsFullscreen } from "../utils/examFullscreen";
import type { ProctorSession } from "../components/AssessmentProctorGate";
import { ExamStepper } from "../components/ExamStepper";
import { hasAnswer } from "../utils/hasAnswer";
import { getAssessmentProctor, releaseAssessmentProctor } from "../utils/assessmentProctorHandoff";
import { useSubmission } from "../hooks/useSubmission";
import { isDemoAssessmentTitle } from "@/lib/assessmentTitle";

const isQuiz = (type: string) => type === "MCQ" || type === "MULTIPLE_CHOICE" || type === "ESSAY";

function formatTimer(seconds: number) {
  return `${Math.floor(seconds / 60)
    .toString()
    .padStart(2, "0")}:${(seconds % 60).toString().padStart(2, "0")}`;
}

export function TakeAssessmentPage() {
  const t = useT();
  const { submissionId } = useParams();
  const id = Number(submissionId);
  return Number.isSafeInteger(id) && id > 0 ? <SubmissionRoom key={id} id={id} /> : <p role="alert">{t("candidate.assess.take.invalidSubmissionId")}</p>;
}

function SubmissionRoom({ id }: { id: number }) {
  const t = useT();
  const navigate = useNavigate();
  const askConfirm = useUiStore((s) => s.askConfirm);
  const room = useSubmission(id);
  const screenRecorder = useScreenRecorder();
  const recordingUploadedRef = useRef(false);
  const finishingRef = useRef(false);
  const [index, setIndex] = useState(0);
  const [proctor, setProctor] = useState<ProctorSession | null>(() => getAssessmentProctor(id));
  const [fullscreen, setFullscreen] = useState(examIsFullscreen);
  const submission = room.query.data;
  const isDemo = isDemoAssessmentTitle(submission?.title);
  const quiz = submission?.questions.filter((q) => isQuiz(q.questionType)) ?? [];
  const coding = submission?.questions.filter((q) => q.questionType === "CODING") ?? [];
  const inCoding = quiz.length === 0 || !!submission?.objectiveCompletedAt;
  const visible = inCoding ? coding : quiz;
  const safeIndex = Math.min(index, Math.max(0, visible.length - 1));
  const question = visible[safeIndex];
  const active = submission?.status === "IN_PROGRESS";
  const locked = room.submitting || room.remaining === 0;
  const answered = submission?.questions.filter((q) => hasAnswer(room.choices[q.id])).length ?? 0;
  const seconds = room.remaining ?? submission?.remainingSeconds ?? 0;
  const back = `/assessments${submission ? `?applicationId=${submission.applicationId}` : ""}`;
  const invite =
    submission != null
      ? `/assessments/${submission.testId}/invite?applicationId=${submission.applicationId}`
      : "/assessments";

  const releaseProctor = useCallback(() => {
    clearAssessmentViolationStorage(id);
    releaseAssessmentProctor(id);
    setProctor(null);
    if (document.fullscreenElement) void document.exitFullscreen().catch(() => undefined);
  }, [id]);

  useEffect(() => {
    const sync = () => setFullscreen(examIsFullscreen());
    sync();
    document.addEventListener("fullscreenchange", sync);
    document.addEventListener("webkitfullscreenchange", sync as EventListener);
    const timer = window.setInterval(sync, 400);
    return () => {
      document.removeEventListener("fullscreenchange", sync);
      document.removeEventListener("webkitfullscreenchange", sync as EventListener);
      window.clearInterval(timer);
    };
  }, []);

  // Device check only lives on invite — bounce back if /take opened without an active proctor session.
  useEffect(() => {
    if (room.query.isPending || !submission) return;
    if (submission.status !== "IN_PROGRESS") return;
    const session = getAssessmentProctor(id);
    if (session) {
      setProctor(session);
      return;
    }
    navigate(invite, { replace: true });
  }, [id, invite, navigate, room.query.isPending, submission]);

  useEffect(() => {
    if (!active || !proctor) return;
    const blockLeave = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = "";
    };
    const lockHistory = () => {
      if (document.fullscreenElement) return;
      window.history.pushState({ examLock: true }, "", window.location.href);
    };
    lockHistory();
    const onPopState = () => lockHistory();
    window.addEventListener("beforeunload", blockLeave);
    window.addEventListener("popstate", onPopState);
    return () => {
      window.removeEventListener("beforeunload", blockLeave);
      window.removeEventListener("popstate", onPopState);
    };
  }, [active, proctor]);

  const uploadCapturedScreen = useCallback(
    async (capture: CapturedScreenVideo | null) => {
      if (isDemo || !capture || recordingUploadedRef.current) return;
      recordingUploadedRef.current = true;
      const ok = await screenRecorder.uploadRecording({
        capture,
        getSignature: () => assessmentApi.screenRecordingUploadSignature(id),
        saveRecording: (body) => assessmentApi.saveScreenRecording(id, body),
        filename: `assessment-${id}.webm`,
      });
      if (!ok) {
        recordingUploadedRef.current = false;
      } else {
        void room.query.refetch();
      }
    },
    [id, isDemo, room.query, screenRecorder],
  );

  useEffect(() => {
    if (!active || !proctor?.screen || isDemo) return;
    screenRecorder.startRecording(proctor.screen, proctor.camera.getAudioTracks());
  }, [active, isDemo, proctor, screenRecorder.startRecording]);

  // Handle timer auto-submit or external termination cleanly without losing the recorded video.
  useEffect(() => {
    if (active || !proctor) return;
    void (async () => {
      const capture = await screenRecorder.stopRecording();
      releaseProctor();
      await uploadCapturedScreen(capture);
    })();
  }, [active, proctor, releaseProctor, screenRecorder.stopRecording, uploadCapturedScreen]);

  const finishExam = useCallback(
    async (expired: boolean) => {
      if (finishingRef.current) return;
      finishingRef.current = true;
      const capture = await screenRecorder.stopRecording();
      try {
        await room.finish(expired);
      } finally {
        releaseProctor();
        finishingRef.current = false;
      }
      await uploadCapturedScreen(capture);
    },
    [releaseProctor, room, screenRecorder.stopRecording, uploadCapturedScreen],
  );

  const confirmSubmit = () => {
    if (!submission) return;
    if (seconds === 0) {
      void finishExam(true);
      return;
    }
    askConfirm({
      title: t("candidate.assess.take.submitTitle"),
      description: t("candidate.assess.take.submitDesc", { answered, total: submission.questions.length }),
      confirmLabel: t("candidate.assess.take.submitConfirm"),
      onConfirm: async () => {
        await finishExam(false);
      },
    });
  };

  const confirmRetake = () => {
    askConfirm({
      title: t("candidate.assess.take.retakeTitle"),
      description: t("candidate.assess.take.retakeDesc"),
      confirmLabel: t("candidate.assess.take.retakeConfirm"),
      onConfirm: async () => {
        navigate(invite);
      },
    });
  };

  const confirmCompleteObjective = () => {
    askConfirm({
      title: t("candidate.assess.take.completeObjTitle"),
      description: t("candidate.assess.take.completeObjDesc"),
      confirmLabel: t("candidate.assess.take.completeObjConfirm"),
      onConfirm: async () => {
        await room.completeObjective();
        setIndex(0);
      },
    });
  };

  if (!active) {
    return (
      <section className="flex h-dvh flex-col overflow-hidden bg-[var(--color-surface-alt)] px-2.5 py-2.5 text-[var(--color-on-surface)] sm:px-4 sm:py-3.5">
        <AssessmentError error={room.query.error} retry={() => void room.query.refetch()} />
        {room.query.isPending && (
          <div className="flex-1 space-y-4 p-6" role="status" aria-busy="true">
            <Skeleton className="h-8 w-64" />
            <SkeletonCard className="h-72" />
            <span className="sr-only">{t("candidate.assess.take.loadingResults")}</span>
          </div>
        )}
        {submission && (
          <div className="scrollbar-subtle min-h-0 flex-1 space-y-3 overflow-y-auto">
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
                  {screenRecorder.uploadState === "error" && <TriangleAlert className="size-4 text-rose-600" />}
                  <span>
                    {screenRecorder.uploadState === "uploading"
                      ? "Đang tải lên video quay màn hình bài làm... Vui lòng không đóng trình duyệt."
                      : screenRecorder.uploadState === "saved"
                        ? "Đã lưu video quay màn hình bài làm thành công."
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
            <AssessmentResult submission={submission} back={back} retaking={false} onRetake={confirmRetake} />
          </div>
        )}
      </section>
    );
  }

  if (submission?.status === "FAILED" && submission?.proctorTerminatedReason) {
    return (
      <main className="grid min-h-dvh place-items-center bg-slate-950 p-6 text-white">
        <div className="w-full max-w-md rounded-2xl border border-rose-500/40 bg-slate-900 p-8 text-center shadow-2xl">
          <div className="mx-auto mb-4 flex size-14 items-center justify-center rounded-full bg-rose-500/20 text-rose-400">
            <TriangleAlert className="size-8" />
          </div>
          <h1 className="text-xl font-bold text-rose-400">Bài thi đã bị đình chỉ</h1>
          <p className="mt-2 text-sm text-slate-300">
            Giám sát viên đã dừng bài thi do phát hiện hành vi vi phạm quy chế thi trực tuyến.
          </p>
          <div className="mt-4 rounded-xl bg-rose-950/60 p-3.5 text-left text-xs text-rose-200 border border-rose-800/40">
            <span className="font-semibold text-rose-300">Lý do đình chỉ:</span> {submission.proctorTerminatedReason}
          </div>
          <Button variant="secondary" className="mt-6 w-full" onClick={() => navigate(back)}>
            Quay lại trang ứng viên
          </Button>
        </div>
      </main>
    );
  }

  const saveLabel = room.submitting
    ? t("candidate.assess.take.statusSubmitting")
    : room.saving
      ? t("candidate.assess.take.statusSaving")
      : room.unsaved
        ? t("candidate.assess.take.statusUnsaved")
        : t("candidate.assess.take.statusSaved");

  if (!proctor) {
    return (
      <main className="grid min-h-dvh place-items-center bg-[var(--color-surface-alt)] p-4 text-[var(--color-on-surface)]">
        <p role="status" className="text-sm text-[var(--color-on-surface-variant)]">
          {t("candidate.assess.take.redirectingToInvite")}
        </p>
      </main>
    );
  }

  return (
    <AssessmentProctorGuard
      submissionId={id}
      session={proctor}
      isRecordingScreen={screenRecorder.uploadState === "recording"}
      onAutoSubmit={() => void finishExam(false)}
    >
      {!fullscreen ? (
        <main className="grid h-full min-h-0 flex-1 place-items-center bg-[var(--color-surface-alt)] p-6 text-[var(--color-on-surface)]">
          <div className="w-full max-w-md rounded-2xl border border-[var(--color-border-default)] bg-white p-6 shadow-[var(--shadow-card)]">
            <Expand className="size-9 text-[var(--color-primary)]" aria-hidden="true" />
            <h1 className="mt-3 text-xl font-semibold">{t("candidate.assess.take.fullscreenHeading")}</h1>
            <p className="mt-2 text-sm leading-6 text-[var(--color-on-surface-variant)]">
              {t("candidate.assess.take.fullscreenDesc")}
            </p>
            <ExamFullscreenButton />
          </div>
        </main>
      ) : (
      <section className="flex h-full min-h-0 w-full flex-1 flex-col overflow-hidden bg-[var(--color-surface-alt)] text-[var(--color-on-surface)]">
        {/* HEADER BAR */}
        <header className="flex shrink-0 flex-wrap items-center justify-between gap-3 border-b border-[var(--color-border-default)] bg-white px-4 py-2.5 sm:px-6">
          <div className="flex items-center gap-3 min-w-0">
            <span className="hidden md:inline-flex items-center gap-1.5 rounded-full bg-[var(--color-primary-subtle)] px-2.5 py-1 text-xs font-bold text-[var(--color-primary)] shrink-0">
              <Sparkles className="size-3" /> {submission.title || t("candidate.assess.take.officialTitleFallback")}
            </span>
            <ExamStepper
              quizCount={quiz.length}
              codingCount={coding.length}
              inCoding={inCoding}
              quizCompleted={!!submission.objectiveCompletedAt}
              quizRemaining={room.objectiveRemaining}
            />
          </div>
          <div className="flex shrink-0 items-center gap-2 sm:gap-3">
            <ExamMonitor />
            <div
              role="timer"
              aria-label={t("candidate.assess.take.timerAria")}
              className={`flex shrink-0 items-center gap-2 rounded-xl border px-3 py-1.5 font-semibold tabular-nums shadow-sm ${
                seconds < 60
                  ? "border-[var(--color-status-danger)] bg-[var(--color-error-container)] text-[var(--color-status-danger)] animate-pulse"
                  : seconds < 300
                    ? "border-amber-200 bg-amber-50 text-amber-900"
                    : "border-[var(--color-border-default)] bg-[var(--color-surface-container-low)] text-[var(--color-on-surface)]"
              }`}
            >
              <Clock3 className={`size-4 shrink-0 ${seconds < 60 ? "text-[var(--color-status-danger)]" : "text-[var(--color-primary)]"}`} aria-hidden="true" />
              <span className="font-mono text-base sm:text-lg">{formatTimer(seconds)}</span>
            </div>
          </div>
        </header>

        {/* QUESTION NAVIGATOR SUB-HEADER */}
        {visible.length > 0 && (
          <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-[var(--color-border-default)]/70 bg-white px-4 py-2 sm:px-6">
            <div className="flex items-center gap-1.5 overflow-x-auto py-0.5 scrollbar-none max-w-full">
              <span className="mr-1 text-xs font-semibold text-[var(--color-on-surface-variant)] shrink-0">
                {inCoding ? t("candidate.assess.take.codingNavLabel") : t("candidate.assess.take.quizNavLabel")}
              </span>
              {visible.map((q, idx) => {
                const isAnswered = hasAnswer(room.choices[q.id]);
                const isCurrent = idx === safeIndex;
                return (
                  <button
                    key={q.id}
                    type="button"
                    disabled={locked}
                    onClick={() => setIndex(idx)}
                    className={`flex size-8 shrink-0 items-center justify-center rounded-xl text-xs font-bold transition-all ${
                      isCurrent
                        ? "bg-[var(--color-primary)] text-white shadow-xs ring-2 ring-[var(--color-primary)]/30"
                        : isAnswered
                        ? "bg-emerald-100 text-emerald-800 border border-emerald-300 hover:bg-emerald-200"
                        : "bg-[var(--color-surface-container-low)] text-[var(--color-on-surface-variant)] border border-[var(--color-border-default)] hover:bg-slate-200"
                    }`}
                    title={t("candidate.assess.take.questionTitle", { index: idx + 1, points: q.points })}
                  >
                    {idx + 1}
                  </button>
                );
              })}
            </div>

            <div className="flex items-center gap-2 text-xs font-medium text-[var(--color-on-surface-variant)]">
              <span className="hidden sm:inline">{t("candidate.assess.take.progressLabel")}</span>
              <span className="font-bold text-emerald-700">
                {t("candidate.assess.take.progressCount", {
                  answered: visible.filter((q) => hasAnswer(room.choices[q.id])).length,
                  total: visible.length,
                })}
              </span>
            </div>
          </div>
        )}

        <div className={`flex min-h-0 flex-1 flex-col overflow-hidden ${inCoding ? "p-2 sm:p-2.5" : "p-3 sm:p-5"}`}>
          <AssessmentError error={room.query.error} retry={() => void room.query.refetch()} />
          <AssessmentError error={room.error} retry={seconds > 0 ? room.retrySave : undefined} />
          {room.query.isPending && (
            <div className="flex-1 space-y-4" role="status" aria-busy="true">
              <Skeleton className="h-6 w-1/3" />
              <div className="grid h-[calc(100%-2rem)] gap-4 lg:grid-cols-12">
                <Skeleton className="h-full rounded-2xl lg:col-span-8" />
                <Skeleton className="h-full rounded-2xl lg:col-span-4" />
              </div>
              <span className="sr-only">{t("candidate.assess.take.loadingExam")}</span>
            </div>
          )}
          {inCoding ? (
            <div className="flex min-h-0 flex-1 flex-col">
              {!question && <p>{t("candidate.assess.take.noCodingQuestions")}</p>}
              {question && (
                <div className="h-full min-h-0 flex-1">
                  <AssessmentAnswerInput
                    submissionId={id}
                    question={question}
                    answer={room.choices[question.id]}
                    onChange={room.choose}
                    locked={locked}
                    number={safeIndex + 1}
                    isDemo={isDemo}
                    onSubmitExam={confirmSubmit}
                    submittingExam={room.submitting}
                    submitExamLabel={
                      room.submitting
                        ? t("candidate.assess.take.submittingButton")
                        : seconds === 0
                          ? t("candidate.assess.take.finishButton")
                          : t("candidate.assess.take.submitExamButton")
                    }
                  />
                </div>
              )}
            </div>
          ) : (
            <div className="flex min-h-0 flex-1 flex-col">
              {!question && (
                <p>{t("candidate.assess.take.noQuizQuestions")}</p>
              )}
              {question && question.questionType === "ESSAY" && (
                <div className="h-full min-h-0 flex-1">
                  <AssessmentAnswerInput
                    submissionId={id}
                    question={question}
                    answer={room.choices[question.id]}
                    onChange={room.choose}
                    locked={locked}
                    number={safeIndex + 1}
                    draftSavedAt={room.draftSavedAt}
                    draftError={room.draftError}
                  />
                </div>
              )}
              {question && question.questionType !== "ESSAY" && (
                <section className="flex h-full min-h-0 w-full flex-col overflow-hidden rounded-2xl border border-[var(--color-border-default)] bg-white shadow-sm">
                  <div className="shrink-0 border-b border-[var(--color-border-default)]/80 bg-[var(--color-surface-alt)]/60 px-5 py-4 sm:px-7">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="inline-flex items-center rounded-md bg-[var(--color-primary-subtle)] px-2.5 py-0.5 text-xs font-bold text-[var(--color-primary)]">
                          {t("candidate.assess.take.questionCounter", { current: safeIndex + 1, total: quiz.length })}
                        </span>
                        <span className="inline-flex items-center rounded-md bg-[var(--color-surface-container)] px-2.5 py-0.5 text-xs font-semibold text-[var(--color-on-surface-variant)]">
                          {t("candidate.assess.common.points", { count: question.points })}
                        </span>
                        <span className="inline-flex items-center rounded-md bg-blue-50 px-2.5 py-0.5 text-xs font-medium text-blue-700">
                          {question.questionType === "MULTIPLE_CHOICE"
                            ? t("candidate.assess.take.questionTypeMultiple")
                            : t("candidate.assess.take.questionTypeSingle")}
                        </span>
                      </div>
                    </div>
                    <h2 className="mt-3 text-left whitespace-pre-wrap break-words text-[15px] font-semibold leading-6 text-[var(--color-on-surface)] sm:text-[17px] sm:leading-7">
                      {question.questionText}
                    </h2>
                  </div>
                  <fieldset disabled={locked} className="scrollbar-subtle min-h-0 flex-1 overflow-y-auto px-5 py-4 sm:px-7 sm:py-5">
                    <AssessmentAnswerInput
                      submissionId={id}
                      question={question}
                      answer={room.choices[question.id]}
                      onChange={room.choose}
                      locked={locked}
                      number={safeIndex + 1}
                      draftSavedAt={room.draftSavedAt}
                      draftError={room.draftError}
                    />
                  </fieldset>
                </section>
              )}
            </div>
          )}
        </div>

        <footer className={`shrink-0 border-t border-[var(--color-border-default)] bg-white px-4 sm:px-6 ${inCoding ? "py-2" : "py-3"}`}>
          {inCoding ? (
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2.5">
                {coding.length > 1 && (
                  <>
                    <Button size="sm" variant="secondary" disabled={safeIndex === 0} onClick={() => setIndex(Math.max(0, safeIndex - 1))}>
                      <ArrowLeft className="size-3.5" aria-hidden="true" />
                      {t("candidate.assess.take.prevProblem")}
                    </Button>
                    <Button
                      size="sm"
                      variant="secondary"
                      disabled={safeIndex >= coding.length - 1}
                      onClick={() => setIndex(safeIndex + 1)}
                    >
                      {t("candidate.assess.take.nextProblem")}
                      <ArrowRight className="size-3.5" aria-hidden="true" />
                    </Button>
                  </>
                )}
                <p role="status" className={muted}>
                  {t("candidate.assess.take.footerProgress", {
                    saveLabel,
                    answered,
                    total: submission.questions.length,
                  })}
                </p>
              </div>
              {!question && (
                <div className="flex flex-wrap items-center gap-2">
                  <Button size="sm" disabled={room.submitting} onClick={confirmSubmit} className="gap-1.5 bg-emerald-600 hover:bg-emerald-700 font-bold">
                    <Send className="size-3.5" aria-hidden="true" />
                    {room.submitting
                      ? t("candidate.assess.take.submittingButton")
                      : seconds === 0
                        ? t("candidate.assess.take.finishButton")
                        : t("candidate.assess.take.submitExamButton")}
                  </Button>
                </div>
              )}
            </div>
          ) : (
            <div className="flex flex-wrap items-center justify-between gap-3">
              <Button variant="secondary" disabled={safeIndex === 0} onClick={() => setIndex(Math.max(0, safeIndex - 1))}>
                <ArrowLeft className="size-4" aria-hidden="true" />
                {t("candidate.assess.take.prevQuestion")}
              </Button>
              <p role="status" className={muted}>
                {room.saving
                  ? t("candidate.assess.take.statusSaving")
                  : room.unsaved
                    ? t("candidate.assess.take.statusUnsaved")
                    : t("candidate.assess.take.statusSaved")}
              </p>
              {safeIndex < quiz.length - 1 ? (
                <Button onClick={() => setIndex(safeIndex + 1)}>
                  {t("candidate.assess.take.nextQuestion")}
                  <ArrowRight className="size-4" aria-hidden="true" />
                </Button>
              ) : coding.length > 0 ? (
                <Button disabled={locked} onClick={confirmCompleteObjective} className="gap-2 bg-emerald-600 hover:bg-emerald-700 font-bold">
                  {t("candidate.assess.take.completePart1Button")}
                  <ArrowRight className="size-4" aria-hidden="true" />
                </Button>
              ) : (
                <Button disabled={room.submitting} onClick={confirmSubmit} className="gap-2 bg-emerald-600 hover:bg-emerald-700 font-bold">
                  <Send className="size-4" aria-hidden="true" />
                  {room.submitting
                    ? t("candidate.assess.take.submittingButton")
                    : seconds === 0
                      ? t("candidate.assess.take.finishButton")
                      : t("candidate.assess.take.submitExamButton")}
                </Button>
              )}
            </div>
          )}
        </footer>
      </section>
      )}
    </AssessmentProctorGuard>
  );
}
