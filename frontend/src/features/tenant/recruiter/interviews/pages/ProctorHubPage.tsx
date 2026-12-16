import { useEffect, useMemo, useRef, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import {
  ArrowLeft,
  Ban,
  Camera,
  CheckCircle2,
  ExternalLink,
  LayoutGrid,
  Maximize2,
  Pin,
  PinOff,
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

function useProctorTileActions(row: AiInterviewRow, onRefresh: () => void) {
  const candidateName = row.application?.candidateName || `Ứng viên #${row.candidateId ?? row.applicationId}`;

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

  return { candidateName, approve, unapprove, terminate };
}

function StatusBadge({ row }: { row: AiInterviewRow }) {
  if (row.status === "IN_PROGRESS") {
    return (
      <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] font-bold text-emerald-700">
        Đang thi
      </span>
    );
  }
  if (row.proctorApproved) {
    return (
      <span className="rounded-full bg-blue-100 px-2 py-0.5 text-[10px] font-bold text-blue-700">
        Đã duyệt góc
      </span>
    );
  }
  if (row.proctorCandidateReady) {
    return (
      <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-bold text-amber-800 animate-pulse">
        Chờ duyệt
      </span>
    );
  }
  return (
    <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-semibold text-slate-600">
      Chưa vào cam
    </span>
  );
}

function SingleProctorStage({
  jobId,
  row,
  listening,
  canShowAll,
  onShowAll,
  onToggleListen,
  onRefresh,
}: {
  jobId: number;
  row: AiInterviewRow;
  listening: boolean;
  canShowAll: boolean;
  onShowAll: () => void;
  onToggleListen: () => void;
  onRefresh: () => void;
}) {
  const askConfirm = useUiStore((s) => s.askConfirm);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const { stream, status: streamStatus, sendNote } = useProctorWebRtcViewer(row.id, true);
  const { candidateName, approve, unapprove, terminate } = useProctorTileActions(row, onRefresh);

  useEffect(() => {
    if (videoRef.current) {
      videoRef.current.srcObject = stream;
    }
  }, [stream]);

  const isApproved = !!row.proctorApproved;
  const candidateEmail = row.application?.candidateEmail;
  const questionsReady = ["QUESTIONS_READY", "IN_PROGRESS"].includes(row.status);

  return (
    <div className="flex h-[calc(100dvh-136px)] min-h-[500px] flex-col gap-3 overflow-hidden">
      <header className="flex shrink-0 flex-wrap items-center justify-between gap-3 rounded-2xl border border-[var(--color-border-default)] bg-[var(--color-surface)] px-4 py-3 shadow-2xs">
        <div className="flex items-center gap-3 min-w-0">
          <Link
            to={`/recruiter/jobs/${jobId}/ai-interviews?tab=tracking`}
            className="inline-flex items-center gap-1 rounded-lg border border-[var(--color-border-default)] px-2.5 py-1.5 text-xs font-semibold text-[var(--color-on-surface)] hover:bg-[var(--color-surface-container)]"
          >
            <ArrowLeft className="size-3.5" />
            Theo dõi làm bài
          </Link>
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <h1 className="truncate text-sm font-bold text-[var(--color-on-surface)]">{candidateName}</h1>
              <span className="rounded-md bg-slate-100 px-1.5 py-0.5 text-[10px] font-mono font-semibold text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                #{row.id}
              </span>
              <StatusBadge row={row} />
            </div>
            {candidateEmail && (
              <p className="truncate text-[11px] text-[var(--color-on-surface-variant)]">{candidateEmail}</p>
            )}
          </div>
        </div>

        <div className="flex items-center gap-2">
          {canShowAll && (
            <Button size="sm" variant="secondary" onClick={onShowAll}>
              <LayoutGrid className="size-3.5" />
              Xem tất cả (Meet)
            </Button>
          )}
          <Link
            to={`/recruiter/jobs/${jobId}/ai-interviews/${row.id}?from=tracking`}
            className="inline-flex h-8 items-center gap-1.5 rounded-xl border border-[var(--color-border-default)] px-3 text-xs font-semibold text-[var(--color-on-surface)] hover:bg-[var(--color-surface-container)]"
          >
            <ExternalLink className="size-3.5" />
            Chi tiết phiên
          </Link>
          <Button size="sm" variant="secondary" onClick={onRefresh}>
            <RefreshCw className="size-3.5" />
            Làm mới
          </Button>
        </div>
      </header>

      <div className="grid flex-1 min-h-0 gap-3 lg:grid-cols-[minmax(0,1fr)_360px]">
        <div className="relative flex min-h-0 items-center justify-center overflow-hidden rounded-2xl border border-slate-800 bg-slate-950">
          <video
            ref={videoRef}
            autoPlay
            playsInline
            muted={!listening}
            className="size-full object-contain"
          />
          {!stream && (
            <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 p-4 text-center text-slate-400">
              <VideoOff className="size-9 text-slate-500" />
              <p className="text-sm font-medium">
                {streamStatus === "connecting" ? "Đang kết nối camera ứng viên…" : "Chờ ứng viên bật camera"}
              </p>
            </div>
          )}

          <div className="absolute top-3 left-3 flex items-center gap-2">
            <span
              className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-semibold backdrop-blur-xs ${
                streamStatus === "connected"
                  ? "bg-emerald-950/80 text-emerald-300"
                  : "bg-black/75 text-slate-300"
              }`}
            >
              <Camera className="size-3.5" />
              {streamStatus === "connected" ? "Live" : "Offline"}
            </span>
          </div>

          {stream && (
            <button
              type="button"
              onClick={onToggleListen}
              className={`absolute bottom-3 right-3 inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-semibold backdrop-blur-xs transition-colors cursor-pointer ${
                listening
                  ? "bg-emerald-600/95 text-white hover:bg-emerald-700"
                  : "bg-black/75 text-slate-200 hover:bg-black/90"
              }`}
            >
              {listening ? <Volume2 className="size-4" /> : <VolumeX className="size-4" />}
              {listening ? "Đang nghe âm thanh" : "Nghe 1 chiều"}
            </button>
          )}
        </div>

        <aside className="flex min-h-0 flex-col justify-between gap-3 overflow-y-auto rounded-2xl border border-[var(--color-border-default)] bg-[var(--color-surface)] p-4 shadow-2xs">
          <div className="space-y-3">
            <div className="rounded-xl bg-[var(--color-surface-container-low)] p-3 text-xs space-y-1">
              <p className="font-semibold text-[var(--color-on-surface)]">Trạng thái giám sát</p>
              <p className="text-[var(--color-on-surface-variant)]">
                {row.status === "IN_PROGRESS"
                  ? "Ứng viên đang thực hiện phỏng vấn AI."
                  : row.proctorApproved
                    ? "Đã phê duyệt góc quay, ứng viên có thể vào thi."
                    : row.proctorCandidateReady && row.proctorCandidateReadyAt
                      ? `Ứng viên đã báo sẵn sàng lúc ${formatDateTime(row.proctorCandidateReadyAt)}.`
                      : "Đang chờ ứng viên quét QR và cố định góc quay điện thoại."}
              </p>
            </div>

            <ProctorNoteComposer
              disabled={streamStatus !== "connected"}
              onSend={sendNote}
            />
          </div>

          <div className="space-y-2 border-t border-[var(--color-border-default)] pt-3">
            {questionsReady && !row.startedAt && (
              isApproved ? (
                <Button
                  size="sm"
                  variant="secondary"
                  disabled={unapprove.isPending}
                  onClick={() => unapprove.mutate()}
                  className="w-full"
                >
                  <CheckCircle2 className="size-4 text-emerald-600" />
                  {unapprove.isPending ? "Đang hủy…" : "Hủy duyệt góc quay"}
                </Button>
              ) : (
                <Button
                  size="sm"
                  variant="primary"
                  disabled={approve.isPending}
                  onClick={() => approve.mutate()}
                  className="w-full bg-emerald-600 hover:bg-emerald-700"
                >
                  <ShieldCheck className="size-4" />
                  {approve.isPending ? "Đang duyệt…" : "Xác nhận góc quay đạt chuẩn"}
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
              className="w-full"
            >
              <Ban className="size-4" />
              Dừng phiên (Phát hiện gian lận)
            </Button>
          </div>
        </aside>
      </div>
    </div>
  );
}

function ProctorTile({
  jobId,
  row,
  listening,
  pinned,
  spotlight = false,
  compact = false,
  onTogglePin,
  onFocusSingle,
  onToggleListen,
  onRefresh,
}: {
  jobId: number;
  row: AiInterviewRow;
  listening: boolean;
  pinned: boolean;
  spotlight?: boolean;
  compact?: boolean;
  onTogglePin: () => void;
  onFocusSingle: () => void;
  onToggleListen: () => void;
  onRefresh: () => void;
}) {
  const askConfirm = useUiStore((s) => s.askConfirm);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const { stream, status: streamStatus, sendNote } = useProctorWebRtcViewer(row.id, true);
  const { candidateName, approve, unapprove, terminate } = useProctorTileActions(row, onRefresh);

  useEffect(() => {
    if (videoRef.current) {
      videoRef.current.srcObject = stream;
    }
  }, [stream]);

  const isApproved = !!row.proctorApproved;
  const candidateEmail = row.application?.candidateEmail;
  const questionsReady = ["QUESTIONS_READY", "IN_PROGRESS"].includes(row.status);

  return (
    <article className={`flex flex-col rounded-2xl border ${pinned ? "border-blue-400 ring-2 ring-blue-500/20" : "border-[var(--color-border-default)]"} bg-[var(--color-surface)] shadow-xs overflow-hidden ${spotlight ? "h-full" : ""}`}>
      <div className="flex items-start justify-between gap-2 border-b border-[var(--color-border-default)] px-3.5 py-2.5">
        <div className="min-w-0">
          <div className="flex items-center gap-1.5">
            <h3 className="text-xs sm:text-sm font-bold text-[var(--color-on-surface)] truncate">{candidateName}</h3>
            <span className="rounded-md bg-slate-100 px-1.5 py-0.5 text-[10px] font-mono font-semibold text-slate-600 dark:bg-slate-800 dark:text-slate-300">
              #{row.id}
            </span>
          </div>
          {candidateEmail && !compact && (
            <p className="text-[11px] text-[var(--color-on-surface-variant)] truncate">{candidateEmail}</p>
          )}
        </div>

        <div className="flex items-center gap-1 shrink-0">
          <StatusBadge row={row} />
          <button
            type="button"
            onClick={onTogglePin}
            title={pinned ? "Bỏ ghim" : "Ghim lên chính"}
            className={`rounded-lg p-1 transition-colors cursor-pointer ${
              pinned
                ? "bg-blue-100 text-blue-700 hover:bg-blue-200"
                : "text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800"
            }`}
          >
            {pinned ? <PinOff className="size-3.5" /> : <Pin className="size-3.5" />}
          </button>
          <button
            type="button"
            onClick={onFocusSingle}
            title="Xem riêng toàn màn hình"
            className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800 cursor-pointer"
          >
            <Maximize2 className="size-3.5" />
          </button>
          <Link
            to={`/recruiter/jobs/${jobId}/ai-interviews/${row.id}?from=tracking`}
            title="Mở chi tiết phiên"
            className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800"
          >
            <ExternalLink className="size-3.5" />
          </Link>
        </div>
      </div>

      <div className={`relative bg-slate-950 ${spotlight ? "flex-1 min-h-0" : "aspect-video"}`}>
        <video
          ref={videoRef}
          autoPlay
          playsInline
          muted={!listening}
          className={`size-full ${spotlight ? "object-contain" : "object-cover"}`}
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

      {!compact && row.proctorCandidateReady && !isApproved && row.proctorCandidateReadyAt && (
        <div className="bg-blue-50/70 px-3.5 py-1.5 text-[11px] text-blue-800 border-t border-blue-100">
          Đã báo sẵn sàng lúc {formatDateTime(row.proctorCandidateReadyAt)}
        </div>
      )}

      {!compact && (
        <div className="border-t border-[var(--color-border-default)] px-3 pt-2.5">
          <ProctorNoteComposer
            compact
            disabled={streamStatus !== "connected"}
            onSend={sendNote}
          />
        </div>
      )}

      {!compact && (
        <div className="mt-auto flex items-center justify-between gap-2 border-t border-[var(--color-border-default)] p-2.5">
          {questionsReady && !row.startedAt && (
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
      )}
    </article>
  );
}

export function ProctorHubPage() {
  const job = useRecruitmentJob();
  const client = useQueryClient();
  const [searchParams, setSearchParams] = useSearchParams();
  const requestedInterviewId = Number(searchParams.get("interviewId")) || null;

  const { rows, interviews } = useJobAiInterviews(job.id);
  const [filter, setFilter] = useState<HubFilter>("ALL");
  const [listeningId, setListeningId] = useState<number | null>(null);
  const [pinnedId, setPinnedId] = useState<number | null>(null);

  useEffect(() => {
    const timer = window.setInterval(() => {
      void client.invalidateQueries({ queryKey: queryKeys.aiInterviews.byJob(job.id) });
    }, 5000);
    return () => window.clearInterval(timer);
  }, [client, job.id]);

  // Only include sessions where questions have already been approved/ready (QUESTIONS_READY or IN_PROGRESS)
  const activeRows = useMemo(
    () =>
      rows.filter(
        (r) =>
          !r.completedAt &&
          !r.proctorTerminated &&
          ["QUESTIONS_READY", "IN_PROGRESS"].includes(r.status)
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

  const focusSingle = (id: number) => {
    const next = new URLSearchParams(searchParams);
    next.set("interviewId", String(id));
    setSearchParams(next);
  };

  const clearSingle = () => {
    const next = new URLSearchParams(searchParams);
    next.delete("interviewId");
    setSearchParams(next);
  };

  // Mode 2 (Single full-viewport, no scroll):
  // Triggered if URL has ?interviewId=... OR if there is only 1 active candidate in the day.
  const singleRow = useMemo(() => {
    if (requestedInterviewId) {
      return activeRows.find((r) => r.id === requestedInterviewId) ?? rows.find((r) => r.id === requestedInterviewId) ?? null;
    }
    if (visibleRows.length === 1 && filter === "ALL") {
      return visibleRows[0];
    }
    return null;
  }, [requestedInterviewId, activeRows, rows, visibleRows, filter]);

  if (singleRow) {
    return (
      <SingleProctorStage
        jobId={job.id}
        row={singleRow}
        listening={listeningId === singleRow.id}
        canShowAll={activeRows.length > 1}
        onShowAll={clearSingle}
        onToggleListen={() => setListeningId((prev) => (prev === singleRow.id ? null : singleRow.id))}
        onRefresh={refresh}
      />
    );
  }

  // Mode 1 (Google Meet Grid + Spotlight Pin):
  const pinnedRow = pinnedId ? visibleRows.find((r) => r.id === pinnedId) ?? null : null;
  const secondaryRows = pinnedRow ? visibleRows.filter((r) => r.id !== pinnedRow.id) : [];
  const gridColsClass =
    visibleRows.length <= 2
      ? "sm:grid-cols-2"
      : visibleRows.length <= 4
        ? "sm:grid-cols-2"
        : "sm:grid-cols-2 xl:grid-cols-3";

  return (
    <div className="space-y-4">
      <header className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[var(--color-border-default)] bg-[var(--color-surface)] p-4 shadow-2xs">
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <Link
              to={`/recruiter/jobs/${job.id}/ai-interviews?tab=tracking`}
              className="inline-flex items-center gap-1 rounded-lg border border-[var(--color-border-default)] px-2.5 py-1 text-xs font-semibold text-[var(--color-on-surface)] hover:bg-[var(--color-surface-container)]"
            >
              <ArrowLeft className="size-3.5" />
              Theo dõi làm bài
            </Link>
            <span className="rounded-full bg-blue-50 px-2.5 py-0.5 text-[11px] font-bold text-blue-700">
              Proctor Hub • {activeRows.length} phiên đang mở
            </span>
          </div>
          <h1 className="text-base sm:text-lg font-bold text-[var(--color-on-surface)]">
            Phòng giám sát tập trung — {job.title}
          </h1>
          <p className="text-xs text-[var(--color-on-surface-variant)]">
            Chế độ lưới nhiều ứng viên: bấm <strong>Ghim</strong> để phóng lớn kiểu Google Meet hoặc bấm <strong>Xem riêng</strong> để mở toàn màn hình 1 ứng viên.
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
            Chỉ các phiên đã duyệt câu hỏi và đang mở camera mới hiển thị tại đây.
          </p>
        </div>
      ) : pinnedRow ? (
        <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_320px] lg:h-[calc(100dvh-215px)] min-h-[520px]">
          <div className="min-h-0">
            <ProctorTile
              key={pinnedRow.id}
              jobId={job.id}
              row={pinnedRow}
              listening={listeningId === pinnedRow.id}
              pinned
              spotlight
              onTogglePin={() => setPinnedId(null)}
              onFocusSingle={() => focusSingle(pinnedRow.id)}
              onToggleListen={() => setListeningId((prev) => (prev === pinnedRow.id ? null : pinnedRow.id))}
              onRefresh={refresh}
            />
          </div>
          <div className="flex flex-col gap-3 overflow-y-auto pr-1">
            {secondaryRows.map((row) => (
              <ProctorTile
                key={row.id}
                jobId={job.id}
                row={row}
                listening={listeningId === row.id}
                pinned={false}
                compact
                onTogglePin={() => setPinnedId(row.id)}
                onFocusSingle={() => focusSingle(row.id)}
                onToggleListen={() => setListeningId((prev) => (prev === row.id ? null : row.id))}
                onRefresh={refresh}
              />
            ))}
          </div>
        </div>
      ) : (
        <div className={`grid gap-4 ${gridColsClass}`}>
          {visibleRows.map((row) => (
            <ProctorTile
              key={row.id}
              jobId={job.id}
              row={row}
              listening={listeningId === row.id}
              pinned={false}
              onTogglePin={() => setPinnedId(row.id)}
              onFocusSingle={() => focusSingle(row.id)}
              onToggleListen={() => setListeningId((prev) => (prev === row.id ? null : row.id))}
              onRefresh={refresh}
            />
          ))}
        </div>
      )}
    </div>
  );
}
