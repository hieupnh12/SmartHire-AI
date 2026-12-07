import { useEffect, useMemo, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import {
  ArrowLeft,
  Ban,
  Camera,
  CheckCircle2,
  ExternalLink,
  RefreshCw,
  ShieldCheck,
  VideoOff,
  Volume2,
  VolumeX,
} from "lucide-react";
import { aiInterviewApi } from "@/api/tenant/aiInterviewApi";
import { Button } from "@/components/ux/Button";
import { useRecruitmentJob } from "@/features/tenant/recruiter/jobs/components/JobRecruitmentWorkspace";
import { useProctorWebRtcViewer } from "@/features/tenant/shared/proctor/useProctorWebRtcViewer";
import { ProctorNoteComposer } from "../components/ProctorNoteComposer";
import { queryKeys } from "@/lib/query-keys";
import { toast } from "@/stores/toastStore";
import { useUiStore } from "@/stores/uiStore";
import { useJobAiInterviews, type AiInterviewRow } from "../hooks/useJobAiInterviews";
import { formatDateTime } from "../components/aiInterviewUi";

type HubFilter = "ALL" | "PENDING_APPROVAL" | "IN_PROGRESS";

function ProctorTile({
  jobId,
  row,
  listening,
  onToggleListen,
  onRefresh,
}: {
  jobId: number;
  row: AiInterviewRow;
  listening: boolean;
  onToggleListen: () => void;
  onRefresh: () => void;
}) {
  const askConfirm = useUiStore((s) => s.askConfirm);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const { stream, status: streamStatus, sendNote } = useProctorWebRtcViewer(row.id, true);

  useEffect(() => {
    if (videoRef.current) {
      videoRef.current.srcObject = stream;
    }
  }, [stream]);

  const candidateName = row.application?.candidateName || `Ứng viên #${row.candidateId ?? row.applicationId}`;
  const candidateEmail = row.application?.candidateEmail;

  const approve = useMutation({
    mutationFn: () => aiInterviewApi.approveProctorSetup(row.id),
    onSuccess: () => {
      toast.success(`Đã duyệt góc quay cho ${candidateName}`);
      onRefresh();
    },
    onError: (err: any) => {
      toast.error(err?.response?.data?.message || "Không thể phê duyệt góc quay");
    },
  });

  const unapprove = useMutation({
    mutationFn: () => aiInterviewApi.unapproveProctorSetup(row.id),
    onSuccess: () => {
      toast.warning(`Đã hủy duyệt góc quay của ${candidateName}`);
      onRefresh();
    },
    onError: (err: any) => {
      toast.error(err?.response?.data?.message || "Không thể hủy duyệt");
    },
  });

  const terminate = useMutation({
    mutationFn: () =>
      aiInterviewApi.terminateByProctor(row.id, "Giám sát viên phát hiện vi phạm từ Phòng giám sát tập trung"),
    onSuccess: () => {
      toast.error(`Đã dừng phiên phỏng vấn #${row.id} của ${candidateName}`);
      onRefresh();
    },
    onError: (err: any) => {
      toast.error(err?.response?.data?.message || "Không thể dừng phiên phỏng vấn");
    },
  });

  const isApproved = !!row.proctorApproved;
  const inProgress = row.status === "IN_PROGRESS";

  return (
    <article className="flex flex-col rounded-2xl border border-[var(--color-border-default)] bg-[var(--color-surface)] shadow-xs overflow-hidden">
      <div className="flex items-start justify-between gap-2 border-b border-[var(--color-border-default)] px-4 py-3">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <h3 className="text-sm font-bold text-[var(--color-on-surface)] truncate">{candidateName}</h3>
            <span className="rounded-md bg-slate-100 px-1.5 py-0.5 text-[10px] font-mono font-semibold text-slate-600 dark:bg-slate-800 dark:text-slate-300">
              #{row.id}
            </span>
          </div>
          {candidateEmail && (
            <p className="text-[11px] text-[var(--color-on-surface-variant)] truncate">{candidateEmail}</p>
          )}
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          {inProgress ? (
            <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] font-bold text-emerald-700">
              Đang thi
            </span>
          ) : isApproved ? (
            <span className="rounded-full bg-blue-100 px-2 py-0.5 text-[10px] font-bold text-blue-700">
              Đã duyệt góc
            </span>
          ) : row.proctorCandidateReady ? (
            <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-bold text-amber-800">
              Chờ duyệt
            </span>
          ) : (
            <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-semibold text-slate-600">
              Chưa vào cam
            </span>
          )}
          <Link
            to={`/recruiter/jobs/${jobId}/ai-interviews/${row.id}`}
            title="Mở chi tiết phiên"
            className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800"
          >
            <ExternalLink className="size-3.5" />
          </Link>
        </div>
      </div>

      <div className="relative bg-slate-950 aspect-video">
        <video
          ref={videoRef}
          autoPlay
          playsInline
          muted={!listening}
          className="size-full object-cover"
        />
        {!stream && (
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-1 text-slate-400 p-3 text-center">
            <VideoOff className="size-5 text-slate-500" />
            <span className="text-[11px]">
              {streamStatus === "connecting" ? "Đang kết nối camera…" : "Chờ ứng viên bật camera"}
            </span>
          </div>
        )}
        <div className="absolute top-2 left-2 flex items-center gap-1.5">
          <span
            className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-semibold backdrop-blur-xs ${
              streamStatus === "connected"
                ? "bg-emerald-950/80 text-emerald-300"
                : "bg-black/70 text-slate-300"
            }`}
          >
            <Camera className="size-3" />
            {streamStatus === "connected" ? "Live" : "Offline"}
          </span>
        </div>

        {stream && (
          <button
            type="button"
            onClick={onToggleListen}
            className={`absolute bottom-2 right-2 inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-[11px] font-semibold backdrop-blur-xs transition-colors cursor-pointer ${
              listening
                ? "bg-emerald-600/95 text-white hover:bg-emerald-700"
                : "bg-black/70 text-slate-200 hover:bg-black/90"
            }`}
          >
            {listening ? <Volume2 className="size-3.5" /> : <VolumeX className="size-3.5" />}
            {listening ? "Đang nghe" : "Nghe 1 chiều"}
          </button>
        )}
      </div>

      {row.proctorCandidateReady && !isApproved && row.proctorCandidateReadyAt && (
        <div className="bg-blue-50/70 px-4 py-1.5 text-[11px] text-blue-800 border-t border-blue-100">
          Đã báo sẵn sàng lúc {formatDateTime(row.proctorCandidateReadyAt)}
        </div>
      )}

      <div className="border-t border-[var(--color-border-default)] px-3 pt-3">
        <ProctorNoteComposer
          compact
          disabled={streamStatus !== "connected"}
          onSend={sendNote}
        />
      </div>

      <div className="mt-auto flex items-center justify-between gap-2 border-t border-[var(--color-border-default)] p-3">
        {!row.startedAt && (
          isApproved ? (
            <Button
              size="sm"
              variant="secondary"
              disabled={unapprove.isPending}
              onClick={() => unapprove.mutate()}
              className="flex-1 text-xs"
            >
              <CheckCircle2 className="size-3.5 text-emerald-600" />
              {unapprove.isPending ? "Đang hủy…" : "Hủy duyệt"}
            </Button>
          ) : (
            <Button
              size="sm"
              variant="primary"
              disabled={approve.isPending}
              onClick={() => approve.mutate()}
              className="flex-1 text-xs bg-emerald-600 hover:bg-emerald-700"
            >
              <ShieldCheck className="size-3.5" />
              {approve.isPending ? "Đang duyệt…" : "Duyệt góc quay"}
            </Button>
          )
        )}

        <Button
          size="sm"
          variant="danger"
          disabled={terminate.isPending}
          onClick={() =>
            askConfirm({
              title: `Dừng phiên phỏng vấn #${row.id}?`,
              description: `Xác nhận dừng khẩn cấp phiên của ${candidateName} do phát hiện vi phạm giám sát.`,
              confirmLabel: "Dừng phiên",
              danger: true,
              onConfirm: async () => {
                await terminate.mutateAsync();
              },
            })
          }
          className="text-xs"
        >
          <Ban className="size-3.5" />
          Dừng vi phạm
        </Button>
      </div>
    </article>
  );
}

export function ProctorHubPage() {
  const job = useRecruitmentJob();
  const client = useQueryClient();
  const { rows, interviews } = useJobAiInterviews(job.id);
  const [filter, setFilter] = useState<HubFilter>("ALL");
  const [listeningId, setListeningId] = useState<number | null>(null);

  useEffect(() => {
    const timer = window.setInterval(() => {
      void client.invalidateQueries({ queryKey: queryKeys.aiInterviews.byJob(job.id) });
    }, 5000);
    return () => window.clearInterval(timer);
  }, [client, job.id]);

  const activeRows = useMemo(
    () =>
      rows.filter(
        (r) =>
          !r.completedAt &&
          !r.proctorTerminated &&
          ["CREATED", "QUESTIONS_READY", "IN_PROGRESS"].includes(r.status)
      ),
    [rows]
  );

  const visibleRows = useMemo(() => {
    if (filter === "PENDING_APPROVAL") {
      return activeRows.filter((r) => !r.proctorApproved && !r.startedAt);
    }
    if (filter === "IN_PROGRESS") {
      return activeRows.filter((r) => r.status === "IN_PROGRESS");
    }
    return activeRows;
  }, [activeRows, filter]);

  const refresh = () => {
    void client.invalidateQueries({ queryKey: queryKeys.aiInterviews.byJob(job.id) });
  };

  return (
    <div className="space-y-5">
      <header className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[var(--color-border-default)] bg-[var(--color-surface)] p-5 shadow-2xs">
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <Link
              to={`/recruiter/jobs/${job.id}/ai-interviews`}
              className="inline-flex items-center gap-1 rounded-lg border border-[var(--color-border-default)] px-2.5 py-1 text-xs font-semibold text-[var(--color-on-surface)] hover:bg-[var(--color-surface-container)]"
            >
              <ArrowLeft className="size-3.5" />
              Quay lại danh sách
            </Link>
            <span className="rounded-full bg-blue-50 px-2.5 py-0.5 text-[11px] font-bold text-blue-700">
              Proctor Hub • {activeRows.length} phiên đang mở
            </span>
          </div>
          <h1 className="text-lg font-bold text-[var(--color-on-surface)]">
            Phòng giám sát tập trung — {job.title}
          </h1>
          <p className="text-xs text-[var(--color-on-surface-variant)]">
            Mỗi ứng viên truyền hình ảnh &amp; âm thanh 1 chiều qua kênh riêng (không lọt tiếng giữa các ứng viên). Mặc định tất cả ô đều tắt tiếng; bấm <strong>Nghe 1 chiều</strong> trên ô cần kiểm tra.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex rounded-xl border border-[var(--color-border-default)] bg-[var(--color-surface-container-low)] p-1 text-xs">
            {(
              [
                ["ALL", `Tất cả (${activeRows.length})`],
                ["PENDING_APPROVAL", `Chờ duyệt (${activeRows.filter((r) => !r.proctorApproved && !r.startedAt).length})`],
                ["IN_PROGRESS", `Đang thi (${activeRows.filter((r) => r.status === "IN_PROGRESS").length})`],
              ] as const
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                onClick={() => setFilter(key)}
                className={`rounded-lg px-3 py-1.5 font-semibold transition-colors cursor-pointer ${
                  filter === key
                    ? "bg-[var(--color-surface)] text-[var(--color-on-surface)] shadow-2xs"
                    : "text-[var(--color-on-surface-variant)] hover:text-[var(--color-on-surface)]"
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          <Button size="sm" variant="secondary" onClick={refresh} disabled={interviews.isFetching}>
            <RefreshCw className={`size-3.5 ${interviews.isFetching ? "animate-spin" : ""}`} />
            Làm mới
          </Button>
        </div>
      </header>

      {visibleRows.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-[var(--color-border-default)] bg-[var(--color-surface)] p-12 text-center">
          <Camera className="mx-auto size-9 text-slate-400 mb-2" />
          <p className="text-sm font-semibold text-[var(--color-on-surface)]">
            Chưa có phiên phỏng vấn nào đang hoạt động trong mục này
          </p>
          <p className="mt-1 text-xs text-[var(--color-on-surface-variant)]">
            Khi ứng viên vào phòng chờ hoặc bắt đầu phỏng vấn AI, khung camera sẽ tự động hiển thị tại đây.
          </p>
        </div>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {visibleRows.map((row) => (
            <ProctorTile
              key={row.id}
              jobId={job.id}
              row={row}
              listening={listeningId === row.id}
              onToggleListen={() => setListeningId((prev) => (prev === row.id ? null : row.id))}
              onRefresh={refresh}
            />
          ))}
        </div>
      )}
    </div>
  );
}
