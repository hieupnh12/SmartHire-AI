import { useEffect, useRef, useState } from "react";
import { CheckCircle2, Loader2, Send, ShieldAlert, Video, X } from "lucide-react";
import type { SubmissionSummary } from "@/api/types/assessment";
import {
  useProctorWebRtcViewer,
  type ProctorViewerStatus,
} from "@/features/tenant/shared/proctor/useProctorWebRtcViewer";
import { cn } from "@/lib/utils";
import { toast } from "@/stores/toastStore";
import { isProctorSessionFinished } from "./AssessmentSubmissionRow";

export function proctorStatusBadge(status: ProctorViewerStatus, compact = false) {
  if (status === "connected") {
    return {
      label: compact ? "Trực tiếp" : "Đang phát trực tiếp",
      cls: "bg-emerald-500/20 text-emerald-200 border-emerald-500/40",
    };
  }
  if (status === "connecting") {
    return {
      label: compact ? "Đang nối..." : "Đang kết nối...",
      cls: "bg-sky-500/20 text-sky-200 border-sky-500/40",
    };
  }
  if (status === "error") {
    return {
      label: "Lỗi kết nối",
      cls: "bg-rose-500/20 text-rose-200 border-rose-500/40",
    };
  }
  return {
    label: compact ? "Chờ điện thoại" : "Đang chờ điện thoại ứng viên...",
    cls: "bg-amber-500/20 text-amber-200 border-amber-500/40",
  };
}

export function ProctorCameraVideo({
  stream,
  status,
  error,
  compact = false,
  muted = false,
  className,
}: {
  stream: MediaStream | null;
  status: ProctorViewerStatus;
  error: string | null;
  compact?: boolean;
  muted?: boolean;
  className?: string;
}) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const [autoMuted, setAutoMuted] = useState(false);

  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;
    setAutoMuted(false);
    if (stream) {
      video.srcObject = stream;
      video.muted = muted;
      void video.play().catch(() => {
        // Browser autoplay policy may block unmuted playback; fall back to muted so video still renders.
        video.muted = true;
        setAutoMuted(true);
        void video.play().catch(() => undefined);
      });
    } else {
      video.srcObject = null;
    }
  }, [stream, muted]);

  const handleUnmute = () => {
    const video = videoRef.current;
    if (!video) return;
    video.muted = false;
    setAutoMuted(false);
    void video.play().catch(() => undefined);
  };

  return (
    <div className={cn("relative aspect-video w-full overflow-hidden bg-slate-950 flex items-center justify-center", className)}>
      <video
        ref={videoRef}
        autoPlay
        playsInline
        muted={muted || autoMuted}
        className={cn("absolute inset-0 h-full w-full object-contain", !stream && "hidden")}
      />
      {stream && autoMuted && !muted && (
        <button
          type="button"
          onClick={handleUnmute}
          className="absolute bottom-2 right-2 z-10 rounded-full border border-white/25 bg-slate-900/80 px-2.5 py-1 text-[11px] font-medium text-white backdrop-blur-md hover:bg-slate-800 cursor-pointer"
        >
          Bấm để bật âm thanh
        </button>
      )}
      {!stream && (
        <div className="flex flex-col items-center gap-2 px-4 text-center text-slate-300">
          <Loader2 className={cn(compact ? "size-5" : "size-7", "text-indigo-400", status !== "error" && "animate-spin")} />
          <p className={cn(compact ? "text-xs" : "text-sm font-medium")}>
            {error ||
              (compact
                ? "Đang chờ camera điện thoại..."
                : "Đang chờ ứng viên quét mã QR và bật camera trên điện thoại...")}
          </p>
          {!compact && (
            <p className="text-xs text-slate-400">
              Hình ảnh sẽ tự động hiển thị ngay khi ứng viên mở trang camera trên điện thoại.
            </p>
          )}
        </div>
      )}
    </div>
  );
}

export function AssessmentProctorCameraModal({
  row,
  onClose,
  onApproveProctor,
  onTerminateProctor,
}: {
  row: SubmissionSummary;
  onClose: () => void;
  onApproveProctor: (id: number) => void;
  onTerminateProctor: (id: number) => void;
}) {
  const [noteText, setNoteText] = useState("");
  const isFinished = isProctorSessionFinished(row);
  const { stream, status, error, sendNote } = useProctorWebRtcViewer(row.id, !isFinished, "assessment");

  useEffect(() => {
    if (isFinished || status === "disconnected") {
      toast.info("Phiên làm bài đã kết thúc — đã đóng kết nối camera giám sát.");
      onClose();
    }
  }, [isFinished, status, onClose]);

  const handleSendNote = (e: React.FormEvent) => {
    e.preventDefault();
    if (!noteText.trim()) return;
    if (sendNote(noteText)) {
      toast.success("Đã gửi nhắc nhở lên màn hình điện thoại ứng viên.");
      setNoteText("");
    } else {
      toast.warning("Chưa kết nối tới điện thoại ứng viên để gửi nhắc nhở.");
    }
  };

  const statusBadge = proctorStatusBadge(status);

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/70 backdrop-blur-xs p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Camera giám sát trực tiếp"
    >
      <div className="w-full max-w-3xl overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl dark:border-slate-800 dark:bg-slate-900">
        {/* Header */}
        <div className="flex items-center justify-between gap-3 border-b border-slate-200 px-5 py-3.5 dark:border-slate-800">
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <Video className="size-4 text-indigo-600 shrink-0" />
              <h3 className="truncate text-sm font-bold text-slate-900 dark:text-slate-100">
                Camera giám sát 45° — {row.candidateName || `Ứng viên #${row.candidateId}`}
              </h3>
            </div>
            <p className="mt-0.5 truncate text-xs text-slate-500 dark:text-slate-400">
              {row.testTitle} · Phiên #{row.id}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="grid size-8 place-items-center rounded-lg text-slate-500 hover:bg-slate-100 hover:text-slate-800 dark:hover:bg-slate-800 dark:hover:text-slate-200 cursor-pointer"
            aria-label="Đóng"
          >
            <X className="size-4" />
          </button>
        </div>

        {/* Video viewport */}
        <div className="relative">
          <ProctorCameraVideo stream={stream} status={status} error={error} />
          <div className="absolute left-3 top-3 flex items-center gap-2">
            <span
              className={cn(
                "inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-semibold backdrop-blur-md",
                statusBadge.cls,
              )}
            >
              <span className={cn("size-2 rounded-full", status === "connected" ? "bg-emerald-400 animate-pulse" : "bg-current")} />
              {statusBadge.label}
            </span>
            {row.proctorApproved && (
              <span className="inline-flex items-center gap-1 rounded-full border border-emerald-500/40 bg-emerald-500/20 px-2.5 py-1 text-xs font-semibold text-emerald-200 backdrop-blur-md">
                <CheckCircle2 className="size-3.5" /> Đã duyệt góc máy
              </span>
            )}
          </div>
        </div>

        {/* Footer: Quick proctor note + actions */}
        <div className="flex flex-col gap-3 border-t border-slate-200 bg-slate-50/70 px-5 py-3.5 sm:flex-row sm:items-center sm:justify-between dark:border-slate-800 dark:bg-slate-900/60">
          <form onSubmit={handleSendNote} className="flex flex-1 items-center gap-2">
            <input
              type="text"
              value={noteText}
              onChange={(e) => setNoteText(e.target.value)}
              placeholder="Gửi nhắc nhở lên điện thoại ứng viên (vd: Điều chỉnh góc máy thấy rõ bàn phím)..."
              className="h-9 flex-1 rounded-lg border border-slate-200 bg-white px-3 text-xs text-slate-800 outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
            />
            <button
              type="submit"
              disabled={!noteText.trim()}
              className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-indigo-600 px-3 text-xs font-semibold text-white hover:bg-indigo-700 disabled:opacity-40 cursor-pointer"
            >
              <Send className="size-3.5" /> Gửi
            </button>
          </form>

          <div className="flex items-center justify-end gap-2 shrink-0">
            {row.proctorCandidateReady && !row.proctorApproved && (
              <button
                type="button"
                onClick={() => onApproveProctor(row.id)}
                className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-emerald-600 px-3 text-xs font-semibold text-white hover:bg-emerald-700 cursor-pointer"
              >
                <CheckCircle2 className="size-3.5" /> Duyệt góc máy
              </button>
            )}
            {row.status === "IN_PROGRESS" && (
              <button
                type="button"
                onClick={() => onTerminateProctor(row.id)}
                className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-rose-200 bg-rose-50 px-3 text-xs font-semibold text-rose-700 hover:bg-rose-100 cursor-pointer"
              >
                <ShieldAlert className="size-3.5" /> Dừng thi
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              className="inline-flex h-9 items-center rounded-lg border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 cursor-pointer"
            >
              Đóng
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
