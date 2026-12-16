import { useEffect, useMemo, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  ArrowLeft,
  Camera,
  CheckCircle2,
  Loader2,
  Maximize2,
  Pin,
  PinOff,
  RefreshCw,
  Send,
  ShieldAlert,
  ShieldCheck,
  Video,
  X,
} from "lucide-react";
import { assessmentApi } from "@/api/tenant/assessmentApi";
import type { SubmissionSummary } from "@/api/types/assessment";
import { Button } from "@/components/ux/Button";
import { AssessmentError } from "@/components/ux/assessmentUi";
import { useRecruitmentJob } from "@/features/tenant/recruiter/jobs/components/JobRecruitmentWorkspace";
import { useProctorWebRtcViewer } from "@/features/tenant/shared/proctor/useProctorWebRtcViewer";
import { getApiErrorMessage } from "@/lib/axios";
import { queryKeys } from "@/lib/query-keys";
import { cn } from "@/lib/utils";
import { toast } from "@/stores/toastStore";
import { useUiStore } from "@/stores/uiStore";

type HubFilter = "ALL" | "PENDING_APPROVAL" | "IN_PROGRESS";

const REFRESH_MS = 5_000;

export function AssessmentProctorHubPage() {
  const job = useRecruitmentJob();
  const client = useQueryClient();
  const askConfirm = useUiStore((s) => s.askConfirm);

  const [filter, setFilter] = useState<HubFilter>("ALL");
  const [pinnedId, setPinnedId] = useState<number | null>(null);
  const [expandedId, setExpandedId] = useState<number | null>(null);

  const submissions = useQuery({
    queryKey: [...queryKeys.assessments.all(), "submissions", job.id],
    queryFn: () => assessmentApi.jobSubmissions(job.id),
    refetchInterval: REFRESH_MS,
  });

  const report = useQuery({
    queryKey: [...queryKeys.assessments.all(), "job-report", job.id],
    queryFn: () => assessmentApi.jobReport(job.id),
    refetchInterval: REFRESH_MS,
  });

  const proctorMap = useMemo(() => {
    const map = new Map<number, number>();
    report.data?.attempts?.forEach((a) => map.set(a.submissionId, a.proctorEventCount));
    return map;
  }, [report.data]);

  const invalidateAll = () => {
    void client.invalidateQueries({ queryKey: queryKeys.assessments.all() });
  };

  const approveProctor = useMutation({
    mutationFn: (submissionId: number) => assessmentApi.approveProctor(submissionId),
    onSuccess: () => {
      toast.success("Đã phê duyệt góc máy. Ứng viên có thể bắt đầu làm bài.");
      invalidateAll();
    },
    onError: (err) => toast.error(getApiErrorMessage(err)),
  });

  const terminateProctor = useMutation({
    mutationFn: (submissionId: number) =>
      assessmentApi.terminateByProctor(
        submissionId,
        "Giám sát viên phát hiện vi phạm từ Phòng giám sát tập trung",
      ),
    onSuccess: () => {
      toast.warning("Đã đình chỉ bài thi của ứng viên.");
      invalidateAll();
    },
    onError: (err) => toast.error(getApiErrorMessage(err)),
  });

  const handleTerminate = (submissionId: number) => {
    askConfirm({
      title: "Dừng thi khẩn cấp?",
      description:
        "Bài thi của ứng viên sẽ bị đình chỉ ngay lập tức và khóa không thể tiếp tục làm bài.",
      confirmLabel: "Xác nhận dừng thi",
      danger: true,
      onConfirm: () => terminateProctor.mutate(submissionId),
    });
  };

  const liveRows = useMemo(() => {
    const rows = submissions.data ?? [];
    const finishedStatuses = new Set(["SUBMITTED", "PENDING", "GRADING", "COMPLETED", "GRADED", "FAILED", "EXPIRED"]);
    return rows.filter(
      (r) =>
        (r.proctorCandidateReady || r.proctorApproved || r.status === "IN_PROGRESS") &&
        !r.submittedAt &&
        !finishedStatuses.has(r.status) &&
        !r.proctorTerminatedReason,
    );
  }, [submissions.data]);

  const counts = useMemo(
    () => ({
      all: liveRows.length,
      pending: liveRows.filter((r) => r.proctorCandidateReady && !r.proctorApproved).length,
      inProgress: liveRows.filter((r) => r.status === "IN_PROGRESS").length,
    }),
    [liveRows],
  );

  const visibleRows = useMemo(() => {
    if (filter === "PENDING_APPROVAL") {
      return liveRows.filter((r) => r.proctorCandidateReady && !r.proctorApproved);
    }
    if (filter === "IN_PROGRESS") {
      return liveRows.filter((r) => r.status === "IN_PROGRESS");
    }
    return liveRows;
  }, [liveRows, filter]);

  const sortedRows = useMemo(() => {
    if (!pinnedId) return visibleRows;
    return [...visibleRows].sort((a, b) => (a.id === pinnedId ? -1 : b.id === pinnedId ? 1 : 0));
  }, [visibleRows, pinnedId]);

  const expandedRow = useMemo(
    () => liveRows.find((r) => r.id === expandedId) ?? null,
    [liveRows, expandedId],
  );

  return (
    <section className="space-y-4 text-[#101828] dark:text-slate-100">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200/80 bg-white px-5 py-4 shadow-2xs dark:border-slate-800 dark:bg-slate-900">
        <div className="flex items-center gap-3">
          <Link
            to={`/recruiter/jobs/${job.id}/assessments/submissions`}
            className="inline-flex size-9 items-center justify-center rounded-xl border border-slate-200 bg-slate-50 text-slate-600 hover:bg-slate-100 hover:text-slate-900 dark:border-slate-800 dark:bg-slate-800 dark:text-slate-300"
            title="Quay lại danh sách bài nộp"
            aria-label="Quay lại danh sách bài nộp"
          >
            <ArrowLeft className="size-4" />
          </Link>
          <div>
            <div className="flex items-center gap-2">
              <Camera className="size-4 text-[var(--color-primary)]" />
              <h1 className="text-base font-bold text-slate-900 dark:text-white">
                Phòng giám sát tập trung (Assessment Proctor Hub)
              </h1>
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {job.title} · Theo dõi đồng thời camera 45° của ứng viên đang chờ duyệt hoặc đang làm bài
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex rounded-xl border border-slate-200 bg-slate-50 p-1 dark:border-slate-800 dark:bg-slate-800/50">
            {(
              [
                { key: "ALL" as const, label: `Tất cả (${counts.all})` },
                { key: "PENDING_APPROVAL" as const, label: `Chờ duyệt (${counts.pending})` },
                { key: "IN_PROGRESS" as const, label: `Đang thi (${counts.inProgress})` },
              ]
            ).map((item) => (
              <button
                key={item.key}
                type="button"
                onClick={() => setFilter(item.key)}
                className={cn(
                  "rounded-lg px-2.5 py-1 text-xs font-semibold transition-colors cursor-pointer",
                  filter === item.key
                    ? "bg-white text-[var(--color-primary-hover)] shadow-2xs dark:bg-slate-900 dark:text-white"
                    : "text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200",
                )}
              >
                {item.label}
              </button>
            ))}
          </div>

          <Button
            variant="secondary"
            size="sm"
            onClick={() => void submissions.refetch()}
            disabled={submissions.isFetching}
            className="gap-1.5"
          >
            <RefreshCw className={cn("size-3.5", submissions.isFetching && "animate-spin")} />
            Làm mới
          </Button>
        </div>
      </div>

      <AssessmentError error={submissions.error} retry={() => void submissions.refetch()} />

      {/* Camera Grid */}
      {submissions.isPending ? (
        <div className="flex items-center justify-center rounded-2xl border border-slate-200 bg-white py-16 dark:border-slate-800 dark:bg-slate-900">
          <Loader2 className="size-6 animate-spin text-[var(--color-primary)]" />
        </div>
      ) : sortedRows.length === 0 ? (
        <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-slate-200 bg-white py-16 text-center dark:border-slate-800 dark:bg-slate-900">
          <ShieldCheck className="size-10 text-emerald-500/80 mb-3" />
          <h2 className="text-sm font-bold text-slate-800 dark:text-slate-100">
            Chưa có ứng viên nào đang trong phiên giám sát trực tiếp
          </h2>
          <p className="mt-1 max-w-md text-xs text-slate-500 dark:text-slate-400">
            Khi ứng viên mở bài kiểm tra có bật Giám sát nâng cao (QR &amp; Camera 45°), luồng camera của họ sẽ tự động hiển thị tại đây.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
          {sortedRows.map((row) => (
            <ProctorGridTile
              key={row.id}
              row={row}
              pinned={pinnedId === row.id}
              onTogglePin={() => setPinnedId((prev) => (prev === row.id ? null : row.id))}
              violationsCount={Math.max(row.proctorViolationsCount ?? 0, proctorMap.get(row.id) ?? 0)}
              onExpand={() => setExpandedId(row.id)}
              onApproveProctor={(id) => approveProctor.mutate(id)}
              onTerminateProctor={handleTerminate}
            />
          ))}
        </div>
      )}

      {/* Expanded Camera Modal */}
      {expandedRow && (
        <ProctorExpandedModal
          row={expandedRow}
          onClose={() => setExpandedId(null)}
          onApproveProctor={(id) => approveProctor.mutate(id)}
          onTerminateProctor={handleTerminate}
        />
      )}
    </section>
  );
}

function ProctorGridTile({
  row,
  pinned,
  onTogglePin,
  violationsCount,
  onExpand,
  onApproveProctor,
  onTerminateProctor,
}: {
  row: SubmissionSummary;
  pinned: boolean;
  onTogglePin: () => void;
  violationsCount: number;
  onExpand: () => void;
  onApproveProctor: (id: number) => void;
  onTerminateProctor: (id: number) => void;
}) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const [noteText, setNoteText] = useState("");
  const { stream, status, error, sendNote } = useProctorWebRtcViewer(row.id, true, "assessment");
  const queryClient = useQueryClient();

  useEffect(() => {
    if (status === "disconnected") {
      void queryClient.invalidateQueries({ queryKey: queryKeys.assessments.all() });
    }
  }, [status, queryClient]);

  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;
    if (stream) {
      video.srcObject = stream;
      void video.play().catch(() => undefined);
    } else {
      video.srcObject = null;
    }
  }, [stream]);

  const handleSendNote = (e: React.FormEvent) => {
    e.preventDefault();
    if (!noteText.trim()) return;
    if (sendNote(noteText)) {
      toast.success(`Đã gửi nhắc nhở tới ${row.candidateName || `Ứng viên #${row.candidateId}`}.`);
      setNoteText("");
    } else {
      toast.warning("Chưa kết nối tới điện thoại ứng viên.");
    }
  };

  const statusMeta =
    status === "connected"
      ? { label: "Trực tiếp", cls: "bg-emerald-500/20 text-emerald-200 border-emerald-500/40" }
      : status === "connecting"
        ? { label: "Đang nối...", cls: "bg-sky-500/20 text-sky-200 border-sky-500/40" }
        : status === "error"
          ? { label: "Lỗi kết nối", cls: "bg-rose-500/20 text-rose-200 border-rose-500/40" }
          : { label: "Chờ điện thoại", cls: "bg-amber-500/20 text-amber-200 border-amber-500/40" };

  return (
    <div
      className={cn(
        "flex flex-col overflow-hidden rounded-2xl border bg-white shadow-2xs dark:bg-slate-900",
        pinned
          ? "border-[var(--color-primary)] ring-2 ring-[var(--color-primary)]/15 md:col-span-2"
          : "border-slate-200 dark:border-slate-800",
      )}
    >
      <div className="flex items-center justify-between gap-2 border-b border-slate-100 px-3.5 py-2.5 dark:border-slate-800">
        <div className="min-w-0">
          <p className="truncate text-xs font-bold text-slate-900 dark:text-slate-100">
            {row.candidateName || `Ứng viên #${row.candidateId}`}
          </p>
          <p className="truncate text-[11px] text-slate-500 dark:text-slate-400">
            {row.testTitle} · #{row.id}
          </p>
        </div>
        <div className="flex items-center gap-1 shrink-0">
          {violationsCount > 0 && (
            <span className="inline-flex items-center gap-0.5 rounded-full bg-rose-50 px-1.5 py-0.5 text-[10px] font-bold text-rose-700 border border-rose-200">
              <ShieldAlert className="size-3" /> {violationsCount}
            </span>
          )}
          <button
            type="button"
            onClick={onTogglePin}
            className={cn(
              "grid size-7 place-items-center rounded-lg transition-colors cursor-pointer",
              pinned
                ? "bg-[var(--color-primary-soft)] text-[var(--color-primary)]"
                : "text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800",
            )}
            title={pinned ? "Bỏ ghim" : "Ghim ô này"}
            aria-label={pinned ? "Bỏ ghim" : "Ghim ô này"}
          >
            {pinned ? <PinOff className="size-3.5" /> : <Pin className="size-3.5" />}
          </button>
          <button
            type="button"
            onClick={onExpand}
            className="grid size-7 place-items-center rounded-lg text-slate-500 hover:bg-slate-100 hover:text-[var(--color-primary)] dark:hover:bg-slate-800 cursor-pointer"
            title="Phóng to (có âm thanh)"
            aria-label="Phóng to"
          >
            <Maximize2 className="size-3.5" />
          </button>
        </div>
      </div>

      <div className="relative aspect-video w-full overflow-hidden bg-slate-950 flex items-center justify-center">
        <video
          ref={videoRef}
          autoPlay
          playsInline
          muted
          className={cn("absolute inset-0 h-full w-full object-contain", !stream && "hidden")}
        />
        {!stream && (
          <div className="flex flex-col items-center gap-1.5 px-4 text-center text-slate-300">
            <Loader2 className={cn("size-5 text-indigo-400", status !== "error" && "animate-spin")} />
            <p className="text-[11px] leading-snug text-slate-300">
              {error || "Đang chờ ứng viên mở camera điện thoại..."}
            </p>
          </div>
        )}
        <div className="absolute left-2 top-2 flex flex-wrap items-center gap-1">
          <span className={cn("inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-semibold backdrop-blur-md", statusMeta.cls)}>
            <span className={cn("size-1.5 rounded-full", status === "connected" ? "bg-emerald-400 animate-pulse" : "bg-current")} />
            {statusMeta.label}
          </span>
          {row.proctorApproved && (
            <span className="inline-flex items-center gap-0.5 rounded-full border border-emerald-500/40 bg-emerald-500/20 px-2 py-0.5 text-[10px] font-semibold text-emerald-200 backdrop-blur-md">
              <CheckCircle2 className="size-3" /> Đã duyệt
            </span>
          )}
        </div>
      </div>

      <div className="flex flex-col gap-2 bg-slate-50/70 p-2.5 dark:bg-slate-900/60">
        <form onSubmit={handleSendNote} className="flex items-center gap-1.5">
          <input
            type="text"
            value={noteText}
            onChange={(e) => setNoteText(e.target.value)}
            placeholder="Gửi nhắc nhở nhanh..."
            className="h-7 flex-1 min-w-0 rounded-lg border border-slate-200 bg-white px-2.5 text-[11px] text-slate-800 outline-none focus:border-indigo-500 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
          />
          <button
            type="submit"
            disabled={!noteText.trim()}
            className="inline-flex h-7 items-center gap-1 rounded-lg bg-indigo-600 px-2 text-[11px] font-semibold text-white hover:bg-indigo-700 disabled:opacity-40 cursor-pointer shrink-0"
          >
            <Send className="size-3" />
          </button>
        </form>

        <div className="flex items-center justify-end gap-1.5">
          {row.proctorCandidateReady && !row.proctorApproved && (
            <button
              type="button"
              onClick={() => onApproveProctor(row.id)}
              className="inline-flex h-7 items-center gap-1 rounded-lg bg-emerald-600 px-2.5 text-[11px] font-semibold text-white hover:bg-emerald-700 cursor-pointer"
            >
              <CheckCircle2 className="size-3" /> Duyệt góc máy
            </button>
          )}
          {row.status === "IN_PROGRESS" && (
            <button
              type="button"
              onClick={() => onTerminateProctor(row.id)}
              className="inline-flex h-7 items-center gap-1 rounded-lg border border-rose-200 bg-rose-50 px-2 text-[11px] font-semibold text-rose-700 hover:bg-rose-100 cursor-pointer"
            >
              <ShieldAlert className="size-3" /> Dừng thi
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

function ProctorExpandedModal({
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
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const { stream, status, error } = useProctorWebRtcViewer(row.id, true, "assessment");

  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;
    if (stream) {
      video.srcObject = stream;
      void video.play().catch(() => undefined);
    } else {
      video.srcObject = null;
    }
  }, [stream]);

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/70 backdrop-blur-xs p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Camera giám sát trực tiếp"
    >
      <div className="w-full max-w-3xl overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl dark:border-slate-800 dark:bg-slate-900">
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

        <div className="relative aspect-video w-full overflow-hidden bg-slate-950 flex items-center justify-center">
          <video
            ref={videoRef}
            autoPlay
            playsInline
            className={cn("absolute inset-0 h-full w-full object-contain", !stream && "hidden")}
          />
          {!stream && (
            <div className="flex flex-col items-center gap-2 px-6 text-center text-slate-300">
              <Loader2 className={cn("size-7 text-indigo-400", status !== "error" && "animate-spin")} />
              <p className="text-sm font-medium">
                {error || "Đang chờ ứng viên quét mã QR và bật camera trên điện thoại..."}
              </p>
            </div>
          )}
        </div>

        <div className="flex items-center justify-end gap-2 border-t border-slate-200 bg-slate-50/70 px-5 py-3 dark:border-slate-800 dark:bg-slate-900/60">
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
  );
}

