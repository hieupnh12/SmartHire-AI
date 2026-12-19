import { useEffect, useMemo, useRef, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  ArrowLeft,
  CheckCircle2,
  ClipboardList,
  Download,
  ExternalLink,
  LoaderCircle,
  Mic,
  MicOff,
  PanelRightClose,
  PanelRightOpen,
  Radio,
  Square,
  Upload,
  Video,
  VideoOff,
  Volume2,
  X,
} from "lucide-react";
import { humanInterviewApi } from "@/api/tenant/humanInterviewApi";
import { uploadBlobToCloudinary } from "@/lib/screenRecording";
import { useAuthStore } from "@/features/tenant/auth/stores/authStore";
import { HumanInterviewScorecardPanel } from "@/features/tenant/recruiter/interviews/components/HumanInterviewScorecardPanel";
import { useT } from "@/i18n";
import { getApiErrorMessage } from "@/lib/axios";
import { Button } from "@/components/ux/Button";
import { Skeleton } from "@/components/ux/Skeleton";
import { toast } from "@/stores/toastStore";
import { cn } from "@/lib/utils";
import { humanMeetingEngine, jitsiDomain, jitsiRoomName } from "./meetingEngine";
import { useSmartHireMeeting } from "./useSmartHireMeeting";

function formatDurationSeconds(sec: number): string {
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return `${m.toString().padStart(2, "0")}:${s.toString().padStart(2, "0")}`;
}

function VideoTile({
  stream,
  label,
  muted,
  mirror,
  camOff,
  micOff,
}: {
  stream: MediaStream | null;
  label: string;
  muted?: boolean;
  mirror?: boolean;
  camOff?: boolean;
  micOff?: boolean;
}) {
  const t = useT();
  const ref = useRef<HTMLVideoElement>(null);
  const [hasLiveVideo, setHasLiveVideo] = useState(false);
  const [autoplayBlocked, setAutoplayBlocked] = useState(false);

  useEffect(() => {
    const videoEl = ref.current;
    if (videoEl) {
      videoEl.srcObject = stream;
      if (stream) {
        const playPromise = videoEl.play();
        if (playPromise && typeof playPromise.catch === "function") {
          playPromise
            .then(() => setAutoplayBlocked(false))
            .catch((err: unknown) => {
              const name = (err as { name?: string })?.name;
              if (!muted && name === "NotAllowedError") {
                setAutoplayBlocked(true);
              }
            });
        }
      } else {
        setAutoplayBlocked(false);
      }
    }

    const boundTracks = new Set<MediaStreamTrack>();
    const checkTracks = () => {
      const videoTracks = stream?.getVideoTracks() || [];
      const hasLive = videoTracks.some((tr) => tr.enabled && tr.readyState === "live");
      setHasLiveVideo(hasLive);
    };

    const bindTrackListeners = () => {
      if (!stream) return;
      for (const tr of stream.getVideoTracks()) {
        if (boundTracks.has(tr)) continue;
        boundTracks.add(tr);
        tr.addEventListener("mute", checkTracks);
        tr.addEventListener("unmute", checkTracks);
        tr.addEventListener("ended", checkTracks);
      }
      checkTracks();
    };

    const handleTrackChange = () => {
      bindTrackListeners();
      if (videoEl && stream && videoEl.paused) {
        void videoEl.play().catch(() => undefined);
      }
    };

    bindTrackListeners();
    if (!stream) return;
    stream.addEventListener("addtrack", handleTrackChange);
    stream.addEventListener("removetrack", handleTrackChange);

    return () => {
      stream.removeEventListener("addtrack", handleTrackChange);
      stream.removeEventListener("removetrack", handleTrackChange);
      boundTracks.forEach((tr) => {
        tr.removeEventListener("mute", checkTracks);
        tr.removeEventListener("unmute", checkTracks);
        tr.removeEventListener("ended", checkTracks);
      });
    };
  }, [stream, muted]);

  const isVideoHidden = camOff || !hasLiveVideo;
  const initial = label.trim().charAt(0).toUpperCase() || "?";

  return (
    <div className="relative min-h-0 overflow-hidden rounded-xl bg-slate-900 ring-1 ring-white/10 flex items-center justify-center">
      <video
        ref={ref}
        autoPlay
        playsInline
        muted={muted}
        className={cn(
          "h-full w-full object-cover",
          mirror && "scale-x-[-1]",
          isVideoHidden && "opacity-0 absolute pointer-events-none",
        )}
      />
      {isVideoHidden && (
        <div className="flex flex-col items-center justify-center gap-2.5 p-4 text-center">
          <div className="flex size-16 sm:size-20 items-center justify-center rounded-full bg-slate-800 border border-white/10 text-xl sm:text-2xl font-bold text-sky-400 shadow-inner">
            {initial}
          </div>
          <div className="flex items-center gap-1.5 rounded-full bg-black/40 px-2.5 py-1 text-xs text-slate-400">
            <VideoOff className="size-3.5 text-slate-500" />
            <span>{t("candidate.assess.humanMeeting.camOffStatus")}</span>
          </div>
        </div>
      )}
      {autoplayBlocked && !muted && (
        <button
          type="button"
          onClick={() => {
            const videoEl = ref.current;
            if (!videoEl) return;
            void videoEl
              .play()
              .then(() => setAutoplayBlocked(false))
              .catch(() => undefined);
          }}
          className="absolute top-3 left-1/2 z-20 -translate-x-1/2 inline-flex items-center gap-1.5 rounded-full bg-amber-500 px-3.5 py-1.5 text-xs font-bold text-slate-950 shadow-lg hover:bg-amber-400 transition-colors cursor-pointer"
        >
          <Volume2 className="size-3.5" aria-hidden="true" />
          <span>{t("candidate.assess.humanMeeting.enableRemoteAudio")}</span>
        </button>
      )}
      <div className="absolute bottom-2 left-2 right-2 z-10 flex items-center justify-between gap-2 pointer-events-none">
        <span className="truncate rounded-md bg-black/60 px-2 py-0.5 text-[11px] font-medium backdrop-blur-sm">
          {label}
        </span>
        {micOff && (
          <span className="inline-flex shrink-0 items-center gap-1 rounded-md bg-rose-600/85 px-1.5 py-0.5 text-[10px] font-semibold text-white backdrop-blur-sm">
            <MicOff className="size-3" aria-hidden="true" />
            <span>{t("candidate.assess.humanMeeting.remoteMicMutedBadge")}</span>
          </span>
        )}
      </div>
    </div>
  );
}

export function HumanInterviewRoomPage() {
  const t = useT();
  const { interviewId: rawId } = useParams<{ interviewId: string }>();
  const interviewId = rawId && /^\d+$/.test(rawId) ? Number(rawId) : NaN;
  const navigate = useNavigate();
  const client = useQueryClient();
  const user = useAuthStore((s) => s.user);
  const displayName = user?.fullName?.trim() || user?.email || t("candidate.assess.humanMeeting.guestFallback");
  const isCandidate = user?.role === "CANDIDATE";
  const engine = humanMeetingEngine();
  const [scorecardOpen, setScorecardOpen] = useState(!isCandidate);

  // Recording State (Phương án 2: Trình ghi hình trực tiếp MediaRecorder trong SmartHire Room)
  const [isRecording, setIsRecording] = useState(false);
  const [recordingSeconds, setRecordingSeconds] = useState(0);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const recordingStreamRef = useRef<MediaStream | null>(null);
  const recordedChunksRef = useRef<Blob[]>([]);
  const [recordedBlob, setRecordedBlob] = useState<Blob | null>(null);
  const [recordedBlobUrl, setRecordedBlobUrl] = useState<string | null>(null);
  const [previewModalOpen, setPreviewModalOpen] = useState(false);
  const [isSavingRecording, setIsSavingRecording] = useState(false);
  const [autoSaveSucceeded, setAutoSaveSucceeded] = useState(false);

  // Timer for recording
  useEffect(() => {
    let interval: ReturnType<typeof setInterval> | null = null;
    if (isRecording) {
      interval = setInterval(() => {
        setRecordingSeconds((prev) => prev + 1);
      }, 1000);
    }
    return () => {
      if (interval) clearInterval(interval);
    };
  }, [isRecording]);

  // Clean up recording stream on unmount only
  useEffect(() => {
    return () => {
      if (mediaRecorderRef.current && mediaRecorderRef.current.state !== "inactive") {
        mediaRecorderRef.current.stop();
      }
      if (recordingStreamRef.current) {
        recordingStreamRef.current.getTracks().forEach((track) => track.stop());
      }
    };
  }, []);

  // Revoke previous object URL when replaced or unmounted
  useEffect(() => {
    return () => {
      if (recordedBlobUrl) {
        URL.revokeObjectURL(recordedBlobUrl);
      }
    };
  }, [recordedBlobUrl]);

  const saveRecordedBlob = async (blob: Blob, closeOnSuccess = false) => {
    if (blob.size === 0) return;
    setIsSavingRecording(true);
    setAutoSaveSucceeded(false);
    try {
      try {
        const signed = await humanInterviewApi.recordingUploadSignature(interviewId);
        const uploaded = await uploadBlobToCloudinary(
          signed,
          blob,
          `smarthire-room-session-${interviewId}-${Date.now()}.webm`,
        );
        await humanInterviewApi.attachRecordingLink(interviewId, {
          recordingUrl: uploaded.videoUrl,
          recordingType: blob.type || "video/webm",
          recordingSize: blob.size,
          source: "SMARTHIRE_RECORDER",
        });
      } catch {
        // Fallback to backend multipart upload (supports local disk storage)
        await humanInterviewApi.uploadRecording(interviewId, blob, "SMARTHIRE_RECORDER");
      }
      setAutoSaveSucceeded(true);
      toast.success("Đã tự động lưu video bản ghi mới nhất vào buổi phỏng vấn!");
      await Promise.all([
        client.invalidateQueries({ queryKey: ["human-interview", interviewId] }),
        client.invalidateQueries({ queryKey: ["human-interviews", "detail", interviewId] }),
        client.invalidateQueries({ queryKey: ["human-interviews"] }),
      ]);
      if (closeOnSuccess) {
        setPreviewModalOpen(false);
      }
    } catch (err) {
      toast.error(`Không thể tự động lưu video: ${getApiErrorMessage(err)}`);
    } finally {
      setIsSavingRecording(false);
    }
  };

  const startRecording = async () => {
    try {
      const stream = await navigator.mediaDevices.getDisplayMedia({
        video: { displaySurface: "browser" },
        audio: true,
      });

      recordingStreamRef.current = stream;
      recordedChunksRef.current = [];

      let mimeType = "video/webm;codecs=vp9,opus";
      if (!MediaRecorder.isTypeSupported(mimeType)) {
        mimeType = MediaRecorder.isTypeSupported("video/webm;codecs=vp8,opus")
          ? "video/webm;codecs=vp8,opus"
          : MediaRecorder.isTypeSupported("video/webm")
            ? "video/webm"
            : "video/mp4";
      }

      const recorder = new MediaRecorder(stream, { mimeType });
      mediaRecorderRef.current = recorder;

      recorder.ondataavailable = (event) => {
        if (event.data && event.data.size > 0) {
          recordedChunksRef.current.push(event.data);
        }
      };

      recorder.onstop = () => {
        const pureType = mimeType.split(";")[0] || "video/webm";
        const blob = new Blob(recordedChunksRef.current, { type: pureType });
        setRecordedBlob(blob);
        const url = URL.createObjectURL(blob);
        setRecordedBlobUrl(url);
        setPreviewModalOpen(true);
        setIsRecording(false);
        stream.getTracks().forEach((track) => track.stop());
        if (!isCandidate && blob.size > 0) {
          void saveRecordedBlob(blob, false);
        }
      };

      const videoTrack = stream.getVideoTracks()[0];
      if (videoTrack) {
        videoTrack.onended = () => {
          if (mediaRecorderRef.current && mediaRecorderRef.current.state !== "inactive") {
            mediaRecorderRef.current.stop();
          }
        };
      }

      recorder.start(1000);
      setIsRecording(true);
      setRecordingSeconds(0);
      toast.info("Đã bắt đầu ghi hình SmartHire Room (màn hình & âm thanh cuộc họp).");
    } catch (err) {
      console.error("Recording start failed:", err);
      toast.error(t("candidate.assess.humanMeeting.recordPermissionError"));
    }
  };

  const stopRecording = () => {
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== "inactive") {
      mediaRecorderRef.current.stop();
    }
  };

  const handleDownloadRecordedBlob = () => {
    if (!recordedBlob) return;
    const url = recordedBlobUrl || URL.createObjectURL(recordedBlob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `smarthire-room-session-${interviewId}-${Date.now()}.webm`;
    a.click();
    toast.success("Đang tải tệp ghi hình về máy tính...");
  };

  const handleSaveToInterview = async () => {
    if (!recordedBlob) return;
    await saveRecordedBlob(recordedBlob, true);
  };

  const interview = useQuery({
    queryKey: ["human-interview", interviewId],
    queryFn: () => humanInterviewApi.get(interviewId),
    enabled: Number.isFinite(interviewId),
    refetchInterval: scorecardOpen ? 15_000 : false,
  });

  const isDoneOrCancelled = interview.data?.status === "DONE" || interview.data?.status === "CANCELLED";
  // Grace period: allow 60 minutes after scheduled end time before locking room, unless already completed/cancelled
  const isTimeExpired = interview.data
    ? new Date(interview.data.end).getTime() + 60 * 60 * 1000 < Date.now()
    : false;
  const isExpired = isDoneOrCancelled || isTimeExpired;

  const meeting = useSmartHireMeeting({
    interviewId,
    displayName,
    enabled: Number.isFinite(interviewId) && interview.isSuccess && engine === "peerjs" && !isExpired,
  });

  const evaluate = useMutation({
    mutationFn: (body: Parameters<typeof humanInterviewApi.evaluate>[1]) => humanInterviewApi.evaluate(interviewId, body),
    onSuccess: async () => {
      toast.success(t("candidate.assess.humanMeeting.scorecardSaved"));
      await client.invalidateQueries({ queryKey: ["human-interview", interviewId] });
      await client.invalidateQueries({ queryKey: ["human-interviews"] });
    },
    onError: (e) => toast.error(getApiErrorMessage(e)),
  });

  const jitsiFallbackUrl = useMemo(() => {
    if (!interview.data) return null;
    const room = jitsiRoomName(interview.data.id, interview.data.jobId);
    const domain = jitsiDomain();
    return `https://${domain}/${encodeURIComponent(room)}#userInfo.displayName="${encodeURIComponent(displayName)}"&config.prejoinPageEnabled=false&config.disableDeepLinking=true`;
  }, [interview.data, displayName]);

  const jitsiSrc = useMemo(() => {
    if (!interview.data || engine !== "jitsi") return null;
    const room = jitsiRoomName(interview.data.id, interview.data.jobId);
    const domain = jitsiDomain();
    return `https://${domain}/${encodeURIComponent(room)}#userInfo.displayName="${encodeURIComponent(displayName)}"&config.prejoinConfig.enabled=true&config.disableDeepLinking=true`;
  }, [interview.data, displayName, engine]);

  if (!Number.isFinite(interviewId)) {
    return (
      <div className="grid min-h-dvh place-items-center bg-slate-950 p-6 text-white">
        <p>{t("candidate.assess.humanMeeting.invalidRoomLink")}</p>
      </div>
    );
  }

  if (interview.isError) {
    return (
      <div className="grid min-h-dvh place-items-center bg-slate-950 p-6 text-center text-white">
        <div className="max-w-md space-y-3">
          <p className="text-lg font-semibold">{t("candidate.assess.humanMeeting.cannotJoinTitle")}</p>
          <p className="text-sm text-slate-300">{getApiErrorMessage(interview.error)}</p>
          <Button variant="secondary" onClick={() => navigate(-1)}>{t("candidate.assess.humanMeeting.backButton")}</Button>
        </div>
      </div>
    );
  }

  if (interview.isSuccess && isExpired) {
    const backToExpired = isCandidate
      ? "/interview-schedules"
      : `/recruiter/jobs/${interview.data.jobId}/interviews`;
    return (
      <div className="grid min-h-dvh place-items-center bg-slate-950 p-6 text-center text-white">
        <div className="max-w-md space-y-3">
          <p className="text-2xl">⏰</p>
          <p className="text-lg font-semibold">{t("candidate.assess.humanMeeting.endedTitle")}</p>
          <p className="text-sm text-slate-300">
            {t("candidate.assess.humanMeeting.endedDesc")}
          </p>
          <Button variant="secondary" onClick={() => navigate(backToExpired)}>
            {t("candidate.assess.humanMeeting.backToList")}
          </Button>
        </div>
      </div>
    );
  }

  const row = interview.data;
  const backTo = row
    ? (isCandidate ? "/interview-schedules" : `/recruiter/jobs/${row.jobId}/interviews`)
    : "/";
  const tiles = meeting.remotes.length + (meeting.localStream ? 1 : 0);
  const gridClass = tiles <= 1 ? "grid-cols-1" : tiles === 2 ? "grid-cols-1 md:grid-cols-2" : "grid-cols-1 md:grid-cols-2 xl:grid-cols-3";

  return (
    <div className="flex h-dvh flex-col bg-slate-950 text-white">
      <header className="flex shrink-0 items-center justify-between gap-3 border-b border-white/10 px-4 py-3">
        <div className="min-w-0">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-sky-300">{t("candidate.assess.humanMeeting.eyebrow")}</p>
          {interview.isPending ? (
            <Skeleton className="mt-1 h-5 w-48 bg-white/20" />
          ) : (
            <h1 className="truncate text-sm font-semibold sm:text-base">
              {row?.jobTitle ?? t("candidate.assess.humanMeeting.defaultRoomTitle")} · {row?.candidateName}
            </h1>
          )}
          <p className="mt-0.5 truncate text-[11px] text-slate-400">
            {engine === "jitsi"
              ? t("candidate.assess.humanMeeting.jitsiProvider", { domain: jitsiDomain() })
              : meeting.status}
          </p>
        </div>
        <div className="flex shrink-0 items-center gap-2">
          {/* Recording Control (SmartHire Room Phương án 2) */}
          {engine === "peerjs" && (
            isRecording ? (
              <button
                type="button"
                onClick={stopRecording}
                className="inline-flex min-h-9 items-center gap-2 rounded-lg bg-rose-600 px-3 text-xs font-semibold text-white shadow-md hover:bg-rose-500 animate-pulse transition-all cursor-pointer"
                title={t("candidate.assess.humanMeeting.stopRecord")}
              >
                <Square className="size-3.5 fill-white" />
                <span>{t("candidate.assess.humanMeeting.recordingActive")} ({formatDurationSeconds(recordingSeconds)})</span>
                <span className="rounded bg-black/25 px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wider">
                  {t("candidate.assess.humanMeeting.stopRecord")}
                </span>
              </button>
            ) : (
              <button
                type="button"
                onClick={startRecording}
                className="inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-white/10 bg-white/10 px-3 text-xs font-semibold text-white hover:bg-white/20 hover:border-white/20 transition-all cursor-pointer"
                title="Bắt đầu ghi hình buổi phỏng vấn trực tiếp bằng SmartHire Room"
              >
                <span className="size-2 rounded-full bg-rose-500 animate-pulse" />
                <Radio className="size-3.5 text-rose-400" />
                <span>{t("candidate.assess.humanMeeting.startRecord")}</span>
              </button>
            )
          )}

          {!isCandidate && (
            <button
              type="button"
              onClick={() => setScorecardOpen((v) => !v)}
              className="inline-flex min-h-9 items-center gap-1.5 rounded-lg bg-sky-600/90 px-3 text-xs font-semibold hover:bg-sky-500 transition-colors"
            >
              {scorecardOpen ? <PanelRightClose className="size-3.5" /> : <PanelRightOpen className="size-3.5" />}
              <ClipboardList className="size-3.5" aria-hidden="true" />
              {t("candidate.assess.humanMeeting.scorecardButton")}
            </button>
          )}

          <Link
            to={backTo}
            className="inline-flex min-h-9 items-center gap-1.5 rounded-lg bg-white/10 px-3 text-xs font-semibold hover:bg-white/15 transition-colors"
          >
            <ArrowLeft className="size-3.5" aria-hidden="true" />
            {t("candidate.assess.humanMeeting.exitRoom")}
          </Link>
        </div>
      </header>

      <div className={cn("flex min-h-0 flex-1", scorecardOpen && !isCandidate ? "flex-col lg:flex-row" : "flex-col")}>
        <div className="flex min-h-0 min-w-0 flex-1 flex-col">
          {meeting.deviceWarning && !meeting.error && (
            <div className="mx-3 mt-3 sm:mx-4 sm:mt-4 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-500/30 bg-amber-950/40 px-3.5 py-2.5 text-xs text-amber-200">
              <div className="flex items-center gap-2">
                <span className="shrink-0 text-amber-400">⚠️</span>
                <span>{meeting.deviceWarning}</span>
              </div>
              <button
                type="button"
                onClick={() => (!meeting.camOn ? meeting.toggleCam() : meeting.toggleMic())}
                className="shrink-0 rounded-lg bg-amber-500/20 px-2.5 py-1 text-xs font-semibold text-amber-100 hover:bg-amber-500/30 transition-colors cursor-pointer"
              >
                {!meeting.camOn
                  ? t("candidate.assess.humanMeeting.tryTurnOnCam")
                  : t("candidate.assess.humanMeeting.unmuteMic")}
              </button>
            </div>
          )}

          {meeting.networkWarning && !meeting.error && (
            <div className="mx-3 mt-3 sm:mx-4 sm:mt-4 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-rose-500/30 bg-rose-950/40 px-3.5 py-2.5 text-xs text-rose-200">
              <div className="flex items-center gap-2">
                <span className="shrink-0 text-rose-400">⚠️</span>
                <span>{meeting.networkWarning}</span>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={meeting.retry}
                  className="rounded-lg bg-rose-500/25 px-2.5 py-1 text-xs font-semibold text-rose-100 hover:bg-rose-500/35 transition-colors cursor-pointer"
                >
                  {t("candidate.assess.humanMeeting.retryConnection")}
                </button>
                {jitsiFallbackUrl && (
                  <a
                    href={jitsiFallbackUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 rounded-lg border border-white/15 bg-white/10 px-2.5 py-1 text-xs font-semibold text-white hover:bg-white/20 transition-colors"
                  >
                    <ExternalLink className="size-3" aria-hidden="true" />
                    <span>{t("candidate.assess.humanMeeting.openJitsiFallbackBtn")}</span>
                  </a>
                )}
              </div>
            </div>
          )}

          <div className="min-h-0 flex-1 p-3 sm:p-4">
            {engine === "jitsi" ? (
              jitsiSrc ? (
                <iframe
                  title={t("candidate.assess.humanMeeting.jitsiFrameTitle")}
                  src={jitsiSrc}
                  allow="camera; microphone; fullscreen; display-capture; autoplay; clipboard-write"
                  className="h-full w-full rounded-xl border-0 bg-black"
                  allowFullScreen
                />
              ) : (
                <div className="grid h-full place-items-center text-sm text-slate-300">{t("candidate.assess.humanMeeting.openingJitsi")}</div>
              )
            ) : meeting.error ? (
              <div className="grid h-full place-items-center p-6 text-center">
                <div className="max-w-md space-y-4 rounded-2xl border border-red-500/20 bg-slate-900/90 p-6 shadow-2xl backdrop-blur">
                  <div className="mx-auto flex size-14 items-center justify-center rounded-full bg-red-500/10 text-red-400">
                    <VideoOff className="size-7" />
                  </div>
                  <div className="space-y-1.5">
                    <h2 className="text-base font-semibold text-red-200">
                      {t("candidate.assess.humanMeeting.connectionErrorTitle")}
                    </h2>
                    <p className="text-sm leading-relaxed text-slate-300">
                      {meeting.error}
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
                    <Button
                      variant="primary"
                      onClick={meeting.retry}
                      className="bg-sky-600 hover:bg-sky-500 text-white"
                    >
                      {t("candidate.assess.humanMeeting.retryConnection")}
                    </Button>
                    <Button
                      variant="secondary"
                      onClick={() => navigate(backTo)}
                      className="border-white/10 bg-white/10 hover:bg-white/15 text-white"
                    >
                      {t("candidate.assess.humanMeeting.backButton")}
                    </Button>
                  </div>
                </div>
              </div>
            ) : (
              <div className={cn("grid h-full gap-3", gridClass)}>
                <VideoTile
                  stream={meeting.localStream}
                  label={
                    meeting.isHost
                      ? t("candidate.assess.humanMeeting.localTileHostLabel", { name: displayName })
                      : t("candidate.assess.humanMeeting.localTileLabel", { name: displayName })
                  }
                  muted
                  mirror
                  camOff={!meeting.camOn}
                  micOff={!meeting.micOn}
                />
                {meeting.remotes.map((remote) => (
                  <VideoTile
                    key={remote.peerId}
                    stream={remote.stream}
                    label={remote.name}
                    camOff={!remote.camOn}
                    micOff={!remote.micOn}
                  />
                ))}
              </div>
            )}
          </div>

          {engine === "peerjs" && !meeting.error && (
            <footer className="flex shrink-0 flex-wrap items-center justify-center gap-2 border-t border-white/10 px-4 py-3">
              <button
                type="button"
                onClick={meeting.toggleMic}
                className={cn(
                  "inline-flex min-h-10 items-center gap-2 rounded-full px-4 text-xs font-semibold cursor-pointer transition-colors",
                  meeting.micOn ? "bg-white/10 hover:bg-white/15" : "bg-red-600 hover:bg-red-500",
                )}
              >
                {meeting.micOn ? <Mic className="size-4" /> : <MicOff className="size-4" />}
                {meeting.micOn ? t("candidate.assess.humanMeeting.muteMic") : t("candidate.assess.humanMeeting.unmuteMic")}
              </button>
              <button
                type="button"
                onClick={meeting.toggleCam}
                className={cn(
                  "inline-flex min-h-10 items-center gap-2 rounded-full px-4 text-xs font-semibold cursor-pointer transition-colors",
                  meeting.camOn ? "bg-white/10 hover:bg-white/15" : "bg-red-600 hover:bg-red-500",
                )}
              >
                {meeting.camOn ? <Video className="size-4" /> : <VideoOff className="size-4" />}
                {meeting.camOn ? t("candidate.assess.humanMeeting.turnOffCam") : t("candidate.assess.humanMeeting.turnOnCam")}
              </button>
              <button
                type="button"
                onClick={isRecording ? stopRecording : startRecording}
                className={cn(
                  "inline-flex min-h-10 items-center gap-2 rounded-full px-4 text-xs font-semibold cursor-pointer transition-colors",
                  isRecording ? "bg-rose-600 hover:bg-rose-500 animate-pulse text-white shadow-lg" : "bg-white/10 hover:bg-white/15 text-white",
                )}
              >
                {isRecording ? <Square className="size-4 fill-white" /> : <Radio className="size-4 text-rose-400" />}
                {isRecording
                  ? `${t("candidate.assess.humanMeeting.stopRecord")} (${formatDurationSeconds(recordingSeconds)})`
                  : t("candidate.assess.humanMeeting.startRecord")}
              </button>
              {jitsiFallbackUrl && (
                <a
                  href={jitsiFallbackUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex min-h-10 items-center gap-1.5 rounded-full border border-white/15 bg-white/5 px-3.5 text-xs font-medium text-slate-300 hover:bg-white/15 hover:text-white transition-colors"
                >
                  <ExternalLink className="size-3.5" aria-hidden="true" />
                  <span>{t("candidate.assess.humanMeeting.openJitsiFallbackBtn")}</span>
                </a>
              )}
            </footer>
          )}
        </div>

        {scorecardOpen && !isCandidate && row && (
          <aside className="flex max-h-[45vh] w-full shrink-0 flex-col overflow-hidden border-t border-white/10 bg-white text-slate-900 lg:max-h-none lg:w-[380px] lg:border-l lg:border-t-0">
            <div className="flex items-center justify-between border-b border-slate-200 px-4 py-3">
              <div>
                <p className="text-xs font-semibold uppercase tracking-wide text-sky-700">{t("candidate.assess.humanMeeting.scorecardEyebrow")}</p>
                <p className="text-sm font-semibold">{t("candidate.assess.humanMeeting.scorecardSubtitle")}</p>
              </div>
              <button type="button" className="rounded-lg px-2 py-1 text-xs font-semibold text-slate-500 hover:bg-slate-100 cursor-pointer" onClick={() => setScorecardOpen(false)}>
                {t("candidate.assess.humanMeeting.hideScorecard")}
              </button>
            </div>
            <div className="min-h-0 flex-1 overflow-y-auto p-4">
              <HumanInterviewScorecardPanel interview={row} pending={evaluate.isPending} onSubmit={(v) => evaluate.mutate(v)} />
            </div>
          </aside>
        )}
      </div>

      {/* Modal Hoàn tất ghi hình SmartHire Room (Phương án 2) */}
      {previewModalOpen && recordedBlob && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/75 p-4 backdrop-blur-xs"
          role="dialog"
          aria-modal="true"
        >
          <div className="flex w-full max-w-xl flex-col overflow-hidden rounded-2xl border border-slate-700 bg-slate-900 text-white shadow-2xl animate-in fade-in zoom-in-95 duration-150">
            <header className="flex items-center justify-between border-b border-slate-800 px-5 py-4">
              <div className="flex items-center gap-2.5">
                <span className="flex size-8 items-center justify-center rounded-xl bg-emerald-500/20 text-emerald-400">
                  <CheckCircle2 className="size-4" />
                </span>
                <div>
                  <h3 className="text-sm font-semibold">{t("candidate.assess.humanMeeting.recordingModalTitle")}</h3>
                  <p className="text-xs text-slate-400">
                    Thời lượng: {formatDurationSeconds(recordingSeconds)} · Dung lượng: {(recordedBlob.size / (1024 * 1024)).toFixed(1)} MB
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setPreviewModalOpen(false)}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-800 hover:text-white cursor-pointer"
              >
                <X className="size-4" />
              </button>
            </header>

            <div className="p-5 space-y-3.5">
              {recordedBlobUrl && (
                <div className="aspect-video overflow-hidden rounded-xl bg-black ring-1 ring-white/10">
                  <video src={recordedBlobUrl} controls playsInline className="h-full w-full object-contain" />
                </div>
              )}
              <p className="text-xs text-slate-300 leading-relaxed">
                {isSavingRecording
                  ? "Đang tự động tải lên và lưu video vào buổi phỏng vấn..."
                  : autoSaveSucceeded
                    ? "Video đã được tự động lưu thành công và ưu tiên làm bản ghi mới nhất cho buổi phỏng vấn."
                    : t("candidate.assess.humanMeeting.recordingModalDesc")}
              </p>
            </div>

            <footer className="flex flex-wrap items-center justify-end gap-2.5 border-t border-slate-800 bg-slate-950/40 px-5 py-3.5">
              <button
                type="button"
                onClick={() => setPreviewModalOpen(false)}
                className="rounded-xl px-4 py-2 text-xs font-medium text-slate-400 hover:bg-slate-800 hover:text-white cursor-pointer"
              >
                Đóng
              </button>
              <button
                type="button"
                onClick={handleDownloadRecordedBlob}
                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-800 px-4 py-2 text-xs font-semibold text-slate-200 hover:bg-slate-700 transition-colors cursor-pointer"
              >
                <Download className="size-3.5" />
                <span>{t("candidate.assess.humanMeeting.downloadLocal")}</span>
              </button>
              <button
                type="button"
                disabled={isSavingRecording}
                onClick={handleSaveToInterview}
                className="inline-flex items-center gap-1.5 rounded-xl bg-sky-600 px-4 py-2 text-xs font-semibold text-white hover:bg-sky-500 disabled:opacity-50 transition-colors cursor-pointer"
              >
                {isSavingRecording ? (
                  <LoaderCircle className="size-3.5 animate-spin" />
                ) : (
                  <Upload className="size-3.5" />
                )}
                <span>{isSavingRecording ? t("candidate.assess.humanMeeting.saving") : t("candidate.assess.humanMeeting.saveToInterview")}</span>
              </button>
            </footer>
          </div>
        </div>
      )}
    </div>
  );
}
