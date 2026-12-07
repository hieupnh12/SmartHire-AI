import { useEffect, useRef, useState } from "react";
import { useMutation } from "@tanstack/react-query";
import {
  AlertTriangle,
  Ban,
  Camera,
  CheckCircle2,
  LockKeyhole,
  ShieldAlert,
  ShieldCheck,
  Smartphone,
  Video,
  VideoOff,
  Volume2,
  VolumeX,
  X,
} from "lucide-react";
import { aiInterviewApi } from "@/api/tenant/aiInterviewApi";
import type { AiInterview } from "@/api/types/aiInterview";
import { Button } from "@/components/ux/Button";
import { useProctorWebRtcViewer } from "@/features/tenant/shared/proctor/useProctorWebRtcViewer";
import { ProctorNoteComposer } from "./ProctorNoteComposer";
import { toast } from "@/stores/toastStore";
import { formatDateTime } from "./aiInterviewUi";

type Props = {
  interview: AiInterview;
  onRefresh: () => void;
};

const FRAUD_REASONS = [
  "Có tiếng người ngoài nhắc bài",
  "Ứng viên chạm vào bàn phím / chuột máy tính",
  "Camera điện thoại bị tắt hoặc che khuất góc quay",
  "Sử dụng tài liệu hoặc công cụ AI trái phép",
  "Tư thế ngồi không hợp lệ / Rời khỏi khung hình",
];

export function LiveProctoringPanel({ interview, onRefresh }: Props) {
  const [muted, setMuted] = useState(true);
  const [showTerminateDialog, setShowTerminateDialog] = useState(false);
  const [selectedReason, setSelectedReason] = useState(FRAUD_REASONS[0]);
  const [customReason, setCustomReason] = useState("");
  const videoRef = useRef<HTMLVideoElement | null>(null);

  const isApproved = !!interview.proctorApproved;
  const isTerminated = !!interview.proctorTerminated;
  const inProgress = interview.status === "IN_PROGRESS";
  const isFinished = !!interview.completedAt || ["SCORED", "PASSED", "FAILED"].includes(interview.status);
  const { stream, status: streamStatus, sendNote } = useProctorWebRtcViewer(interview.id, !isFinished);

  useEffect(() => {
    if (videoRef.current) {
      videoRef.current.srcObject = stream;
    }
  }, [stream]);

  // Approve Proctor Mutation
  const approve = useMutation({
    mutationFn: () => aiInterviewApi.approveProctorSetup(interview.id),
    onSuccess: () => {
      toast.success("Đã xác nhận góc quay đạt chuẩn! Ứng viên có thể bắt đầu phỏng vấn.");
      onRefresh();
    },
    onError: (err: any) => {
      toast.error(err?.response?.data?.message || "Không thể phê duyệt góc quay");
    },
  });

  // Unapprove Proctor Mutation
  const unapprove = useMutation({
    mutationFn: () => aiInterviewApi.unapproveProctorSetup(interview.id),
    onSuccess: () => {
      toast.warning("Đã hủy duyệt. Yêu cầu ứng viên điều chỉnh lại góc quay điện thoại.");
      onRefresh();
    },
    onError: (err: any) => {
      toast.error(err?.response?.data?.message || "Không thể hủy phê duyệt");
    },
  });

  // Terminate for Fraud Mutation
  const terminate = useMutation({
    mutationFn: (reason: string) => aiInterviewApi.terminateByProctor(interview.id, reason),
    onSuccess: () => {
      toast.error("Đã dừng phiên phỏng vấn và ghi nhận vi phạm gian lận.");
      setShowTerminateDialog(false);
      onRefresh();
    },
    onError: (err: any) => {
      toast.error(err?.response?.data?.message || "Không thể dừng phiên phỏng vấn");
    },
  });

  const handleConfirmTerminate = () => {
    const finalReason = customReason.trim() ? customReason.trim() : selectedReason;
    terminate.mutate(finalReason);
  };

  return (
    <section className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-2xs dark:border-slate-800 dark:bg-slate-900">
      {/* Header */}
      <div className="flex items-center justify-between border-b border-slate-100 pb-3 dark:border-slate-800">
        <div className="flex items-center gap-3">
          <span className="grid size-9 place-items-center rounded-xl bg-purple-50 text-purple-600 border border-purple-200 dark:bg-purple-950 dark:text-purple-300">
            <Video className="size-4.5" aria-hidden="true" />
          </span>
          <div>
            <h3 className="font-bold text-xs uppercase tracking-wider text-slate-800 dark:text-slate-200">
              Giám sát Trực tiếp (Dual-Device)
            </h3>
            <p className="text-[11px] text-slate-400">
              Quan sát camera điện thoại ứng viên &amp; phê duyệt bắt đầu
            </p>
          </div>
        </div>

        {/* Live Badge */}
        {isTerminated ? (
          <span className="inline-flex items-center gap-1.5 rounded-full bg-rose-100 px-2.5 py-0.5 text-xs font-bold text-rose-800 border border-rose-300">
            <Ban className="size-3" />
            Đã dừng (Gian lận)
          </span>
        ) : inProgress ? (
          <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-100 px-2.5 py-0.5 text-xs font-bold text-emerald-800 border border-emerald-300 animate-pulse">
            <span className="size-1.5 rounded-full bg-emerald-600" />
            Đang thi (Zero-Touch)
          </span>
        ) : isApproved ? (
          <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 px-2.5 py-0.5 text-xs font-semibold text-emerald-700 border border-emerald-200">
            <CheckCircle2 className="size-3" />
            Đã duyệt góc quay
          </span>
        ) : (
          <span className="inline-flex items-center gap-1.5 rounded-full bg-amber-50 px-2.5 py-0.5 text-xs font-semibold text-amber-800 border border-amber-200">
            <LockKeyhole className="size-3" />
            Chờ duyệt góc quay
          </span>
        )}
      </div>

      {/* Terminated Notice if applicable */}
      {isTerminated && (
        <div className="mt-3 rounded-xl border border-rose-300 bg-rose-50/90 p-3 text-xs text-rose-900">
          <p className="font-bold flex items-center gap-1.5 text-rose-800">
            <AlertTriangle className="size-4 text-rose-600" />
            Phiên đã bị Giám sát viên chấm dứt khẩn cấp
          </p>
          <p className="mt-1 text-slate-700 leading-relaxed">
            Lý do: <strong>{interview.proctorTerminationReason || "Phát hiện gian lận trong phiên"}</strong>
          </p>
        </div>
      )}

      {/* Video Proctor Room Box (Embedded WebRTC 1-way camera & audio) */}
      <div className="mt-3 rounded-xl border border-slate-200/70 bg-slate-50/50 p-3.5 dark:border-slate-800 dark:bg-slate-800/40 space-y-2.5">
        <div className="flex items-center justify-between gap-2 text-xs">
          <span className="font-semibold text-slate-700 dark:text-slate-300 flex items-center gap-1.5">
            <Smartphone className="size-3.5 text-[#0066FF]" />
            Camera phụ ứng viên (WebRTC trực tiếp)
          </span>
          <span
            className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-semibold ${
              streamStatus === "connected"
                ? "bg-emerald-100 text-emerald-700"
                : streamStatus === "connecting"
                ? "bg-blue-100 text-blue-700"
                : "bg-slate-200 text-slate-600"
            }`}
          >
            <Camera className="size-3" />
            {streamStatus === "connected"
              ? "Đang phát trực tiếp"
              : streamStatus === "connecting"
              ? "Đang kết nối…"
              : "Chờ ứng viên mở camera"}
          </span>
        </div>

        <div className="relative overflow-hidden rounded-xl border border-slate-800 bg-slate-950 aspect-video">
          <video
            ref={videoRef}
            autoPlay
            playsInline
            muted={muted}
            className="size-full object-cover"
          />
          {!stream && (
            <div className="absolute inset-0 flex flex-col items-center justify-center gap-1.5 text-center p-4 text-slate-400">
              <VideoOff className="size-6 text-slate-500" />
              <p className="text-xs font-medium text-slate-300">
                {isFinished
                  ? "Phiên phỏng vấn đã kết thúc"
                  : "Chờ ứng viên quét mã QR trên điện thoại"}
              </p>
            </div>
          )}
          {stream && (
            <button
              type="button"
              onClick={() => setMuted((prev) => !prev)}
              className={`absolute bottom-2.5 right-2.5 inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-[11px] font-semibold backdrop-blur-xs transition-colors cursor-pointer ${
                muted
                  ? "bg-black/70 text-slate-200 hover:bg-black/85"
                  : "bg-emerald-600/90 text-white hover:bg-emerald-700"
              }`}
            >
              {muted ? <VolumeX className="size-3.5" /> : <Volume2 className="size-3.5" />}
              {muted ? "Bật nghe âm thanh (1 chiều)" : "Đang nghe âm thanh"}
            </button>
          )}
        </div>
      </div>

      {/* Control Actions */}
      <div className="mt-4 space-y-2.5">
        {!isFinished && (
          <ProctorNoteComposer
            disabled={streamStatus !== "connected"}
            onSend={sendNote}
          />
        )}
        {!isFinished && !interview.startedAt && !isApproved && interview.proctorCandidateReady && (
          <div className="flex items-center gap-2 rounded-xl border border-blue-200 bg-blue-50/80 px-3 py-2 text-xs font-medium text-blue-900 dark:border-blue-900/60 dark:bg-blue-950/40 dark:text-blue-200">
            <CheckCircle2 className="size-4 shrink-0 text-blue-600" />
            <span>
              Ứng viên đã xác nhận kết nối điện thoại &amp; đặt góc quay
              {interview.proctorCandidateReadyAt ? ` (${formatDateTime(interview.proctorCandidateReadyAt)})` : ""}.
            </span>
          </div>
        )}
        {/* Approve / Unapprove Button */}
        {!isFinished && !interview.startedAt && (
          <div>
            {!isApproved ? (
              <Button
                variant="primary"
                size="md"
                className="w-full bg-emerald-600 hover:bg-emerald-700 text-white shadow-xs"
                disabled={approve.isPending}
                onClick={() => approve.mutate()}
              >
                <ShieldCheck className="size-4" />
                {approve.isPending ? "Đang phê duyệt..." : "Xác nhận góc quay đạt chuẩn (Phê duyệt)"}
              </Button>
            ) : (
              <div className="flex items-center justify-between gap-2 rounded-xl bg-emerald-50/70 border border-emerald-200 p-2.5 text-xs text-emerald-800 dark:bg-emerald-950/40 dark:border-emerald-900/60 dark:text-emerald-300">
                <span className="flex items-center gap-1.5 font-medium">
                  <CheckCircle2 className="size-4 text-emerald-600" />
                  Đã duyệt góc quay ({formatDateTime(interview.proctorApprovedAt)})
                </span>
                <button
                  type="button"
                  disabled={unapprove.isPending}
                  onClick={() => unapprove.mutate()}
                  className="font-semibold text-rose-600 hover:text-rose-700 hover:underline cursor-pointer"
                >
                  Hủy duyệt
                </button>
              </div>
            )}
          </div>
        )}

        {/* Emergency Terminate Button (Active during IN_PROGRESS or before finish) */}
        {!isFinished && (
          <Button
            variant="danger"
            size="md"
            className="w-full font-bold shadow-xs flex items-center justify-center gap-2"
            onClick={() => setShowTerminateDialog(true)}
          >
            <Ban className="size-4" />
            Dừng phiên phỏng vấn (Phát hiện gian lận)
          </Button>
        )}
      </div>

      {/* Terminate Fraud Dialog Modal */}
      {showTerminateDialog && (
        <div
          className="fixed inset-0 z-[100] flex items-center justify-center bg-slate-950/70 p-4 backdrop-blur-xs animate-in fade-in-50"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-lg rounded-2xl bg-white p-6 shadow-2xl dark:bg-slate-900 border border-rose-200 dark:border-rose-900 space-y-4">
            <div className="flex items-start justify-between">
              <div className="flex items-center gap-3">
                <span className="grid size-10 place-items-center rounded-xl bg-rose-100 text-rose-700">
                  <ShieldAlert className="size-6" />
                </span>
                <div>
                  <h4 className="text-base font-bold text-slate-900 dark:text-slate-100">
                    Dừng phiên phỏng vấn khẩn cấp
                  </h4>
                  <p className="text-xs text-slate-500">
                    Hệ thống sẽ ngay lập tức ngắt phiên thi của ứng viên và đánh dấu FAILED.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowTerminateDialog(false)}
                className="text-slate-400 hover:text-slate-600 p-1"
              >
                <X className="size-5" />
              </button>
            </div>

            <div className="space-y-2.5">
              <label className="text-xs font-bold uppercase tracking-wider text-slate-700 dark:text-slate-300">
                Chọn lý do gian lận phát hiện:
              </label>
              <div className="space-y-2">
                {FRAUD_REASONS.map((reason) => (
                  <label
                    key={reason}
                    className={`flex items-center gap-2.5 rounded-xl border p-2.5 text-xs font-medium cursor-pointer transition-colors ${
                      selectedReason === reason
                        ? "border-rose-300 bg-rose-50/70 text-rose-900 dark:bg-rose-950/50 dark:text-rose-200 dark:border-rose-800"
                        : "border-slate-200 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300"
                    }`}
                  >
                    <input
                      type="radio"
                      name="fraudReason"
                      value={reason}
                      checked={selectedReason === reason}
                      onChange={() => setSelectedReason(reason)}
                      className="accent-rose-600 size-3.5"
                    />
                    <span>{reason}</span>
                  </label>
                ))}
              </div>

              <div className="pt-2">
                <label className="text-xs font-medium text-slate-600 dark:text-slate-400">
                  Chi tiết vi phạm khác (tùy chọn):
                </label>
                <textarea
                  className="mt-1 w-full rounded-xl border border-slate-300 bg-white p-2.5 text-xs text-slate-800 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                  rows={2}
                  placeholder="Mô tả cụ thể vi phạm quan sát được qua camera hoặc âm thanh..."
                  value={customReason}
                  onChange={(e) => setCustomReason(e.target.value)}
                />
              </div>
            </div>

            <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100 dark:border-slate-800">
              <Button
                variant="ghost"
                size="md"
                onClick={() => setShowTerminateDialog(false)}
                disabled={terminate.isPending}
              >
                Hủy bỏ
              </Button>
              <Button
                variant="danger"
                size="md"
                disabled={terminate.isPending}
                onClick={handleConfirmTerminate}
              >
                {terminate.isPending ? "Đang xử lý dừng phiên..." : "Xác nhận Dừng & Đánh trượt"}
              </Button>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}

