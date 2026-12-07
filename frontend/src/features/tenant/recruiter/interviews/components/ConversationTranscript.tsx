import { useEffect, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Bot, Loader2, MessageSquare, Square, User, Volume2 } from "lucide-react";
import { interviewConversationApi } from "@/api/tenant/interviewConversationApi";
import { useT } from "@/i18n";
import { getApiErrorMessage } from "@/lib/axios";
import { useAuthStore } from "@/features/tenant/auth/stores/authStore";
import { getTenantIdFromWindow } from "@/lib/tenant";
import { Skeleton } from "@/components/ux/Skeleton";
import { cn } from "@/lib/utils";

export function useInterviewTranscript(interviewId: number, enabled = true) {
  const userId = useAuthStore(state => state.user?.id);
  return useQuery({
    queryKey: ["interview-conversation", getTenantIdFromWindow(), userId, interviewId],
    queryFn: () => interviewConversationApi.get(interviewId),
    enabled,
    refetchInterval: enabled ? 5000 : false,
  });
}

function formatAudioTime(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return "0:00";
  const total = Math.floor(seconds);
  const mins = Math.floor(total / 60);
  const secs = total % 60;
  return `${mins}:${String(secs).padStart(2, "0")}`;
}

export function ConversationTranscript({
  interviewId,
  maxHeightClass = "max-h-[60vh]",
}: {
  interviewId: number;
  maxHeightClass?: string;
}) {
  const t = useT();
  const transcript = useInterviewTranscript(interviewId);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState<number | null>(null);
  const [playingId, setPlayingId] = useState<number | null>(null);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const audio = useRef<HTMLAudioElement | null>(null);
  const url = useRef<string | null>(null);

  const stopPlayback = () => {
    if (audio.current) {
      audio.current.pause();
      audio.current.onloadedmetadata = null;
      audio.current.ontimeupdate = null;
      audio.current.onended = null;
      audio.current = null;
    }
    if (url.current) {
      URL.revokeObjectURL(url.current);
      url.current = null;
    }
    setPlayingId(null);
    setCurrentTime(0);
    setDuration(0);
  };

  useEffect(() => () => {
    stopPlayback();
  }, []);

  async function play(messageId: number) {
    if (playingId === messageId) {
      stopPlayback();
      return;
    }
    setLoading(messageId);
    setError(null);
    stopPlayback();
    try {
      url.current = URL.createObjectURL(await interviewConversationApi.recording(interviewId, messageId));
      const el = new Audio(url.current);
      audio.current = el;
      el.onloadedmetadata = () => {
        if (Number.isFinite(el.duration) && el.duration > 0) {
          setDuration(el.duration);
        }
      };
      el.ontimeupdate = () => {
        setCurrentTime(el.currentTime);
        if (Number.isFinite(el.duration) && el.duration > 0) {
          setDuration(el.duration);
        }
      };
      el.onended = () => {
        stopPlayback();
      };
      setPlayingId(messageId);
      await el.play();
    } catch (failure) {
      stopPlayback();
      setError(getApiErrorMessage(failure));
    } finally {
      setLoading(null);
    }
  }

  return (
    <section className="space-y-4 rounded-2xl border border-[var(--color-border-default)] bg-[var(--color-surface-card)] p-5 shadow-2xs" aria-label={t("recruiter.interviews.ai.transcript.ariaLabel")}>
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-3 dark:border-slate-800">
        <div className="flex items-center gap-3">
          <div className="flex size-9 shrink-0 items-center justify-center rounded-xl border border-[var(--color-primary)]/20 bg-[var(--color-primary-subtle)] text-[var(--color-primary)]">
            <MessageSquare className="size-4.5" aria-hidden="true" />
          </div>
          <div>
            <h3 className="text-xs font-bold uppercase tracking-wider text-slate-800 dark:text-slate-200">
              {t("recruiter.interviews.ai.transcript.title")}
            </h3>
            <p className="text-xs text-slate-400">
              {t("recruiter.interviews.ai.transcript.subtitle")}
            </p>
          </div>
        </div>
        {transcript.data && (
          <span className="rounded-full border border-[var(--color-primary)]/20 bg-[var(--color-primary-soft)] px-2.5 py-0.5 text-xs font-semibold tabular-nums text-[var(--color-primary-hover)]">
            {t("recruiter.interviews.ai.transcript.turnsCount", {
              turns: transcript.data.candidateTurns,
              max: transcript.data.maxTurns,
            })}
          </span>
        )}
      </div>

      {transcript.isPending && (
        <div className="space-y-3" role="status" aria-busy="true">
          <Skeleton className="h-16 w-3/4 rounded-xl" />
          <Skeleton className="ml-auto h-16 w-2/3 rounded-xl" />
          <Skeleton className="h-16 w-4/5 rounded-xl" />
          <span className="sr-only">{t("recruiter.interviews.ai.transcript.loadingSr")}</span>
        </div>
      )}

      {(transcript.error || error) && (
        <p role="alert" className="rounded-xl border border-rose-200 bg-rose-50/70 p-3 text-xs text-rose-800 dark:border-rose-900/50 dark:bg-rose-950/30 dark:text-rose-200">
          {error ?? getApiErrorMessage(transcript.error)}
        </p>
      )}

      {transcript.data && transcript.data.messages.length === 0 && (
        <p className="rounded-xl border border-dashed border-slate-200 p-6 text-center text-xs text-slate-500">
          {t("recruiter.interviews.ai.transcript.empty")}
        </p>
      )}

      <ol className={cn("space-y-3 overflow-y-auto pr-1", maxHeightClass)}>
        {transcript.data?.messages.map((message) => {
          const isUser = message.role === "USER";
          return (
            <li
              key={message.id}
              className={cn(
                "rounded-2xl p-4 text-xs transition-colors",
                isUser
                  ? "ml-4 border border-[var(--color-primary)]/25 bg-[var(--color-primary-subtle)]/70"
                  : "mr-4 border border-slate-200/80 bg-slate-50/70 dark:border-slate-800 dark:bg-slate-800/40"
              )}
            >
              <div className="mb-1.5 flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 font-bold text-slate-800 dark:text-slate-200">
                  {isUser ? (
                    <>
                      <User className="size-3.5 text-[var(--color-primary)]" />
                      <span>{t("recruiter.interviews.ai.transcript.candidate")}</span>
                    </>
                  ) : (
                    <>
                      <Bot className="size-3.5 text-[var(--color-primary-hover)]" />
                      <span>{t("recruiter.interviews.ai.transcript.aiInterviewer")}</span>
                    </>
                  )}
                  <span className="text-[10px] font-normal text-slate-400">
                    {t("recruiter.interviews.ai.transcript.messageTag", { id: message.id })}
                  </span>
                </span>
                {message.hasRecording && (
                  <button
                    type="button"
                    disabled={loading !== null}
                    onClick={() => void play(message.id)}
                    className={cn(
                      "inline-flex h-7 items-center gap-1.5 rounded-lg border px-2.5 text-[11px] font-semibold transition-colors cursor-pointer disabled:opacity-50",
                      playingId === message.id
                        ? "border-[var(--color-primary)] bg-[var(--color-primary-subtle)] text-[var(--color-primary)]"
                        : "border-slate-200 bg-white text-slate-700 hover:border-[var(--color-primary)]/40 hover:bg-[var(--color-primary-subtle)] dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
                    )}
                  >
                    {loading === message.id ? (
                      <>
                        <Loader2 className="size-3 animate-spin text-[var(--color-primary)]" />
                        <span>{t("recruiter.interviews.ai.transcript.loadingAudio")}</span>
                      </>
                    ) : playingId === message.id ? (
                      <>
                        <Square className="size-3 fill-current text-[var(--color-primary)]" />
                        <span className="tabular-nums">
                          Đang phát • {formatAudioTime(currentTime)}
                          {duration > 0 ? ` / ${formatAudioTime(duration)}` : ""}
                        </span>
                      </>
                    ) : (
                      <>
                        <Volume2 className="size-3 text-[var(--color-primary)]" />
                        <span>{t("recruiter.interviews.ai.transcript.playRecording")}</span>
                      </>
                    )}
                  </button>
                )}
              </div>
              <p className="whitespace-pre-wrap break-words text-slate-700 dark:text-slate-300 leading-relaxed font-normal">
                {message.content}
              </p>
            </li>
          );
        })}
      </ol>
    </section>
  );
}
