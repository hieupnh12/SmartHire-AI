import { useState, useRef } from "react";
import { createPortal } from "react-dom";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import {
  knowledgeApi,
  type KnowledgeDocument,
  type KnowledgeDocumentDetail,
} from "@/api/tenant/knowledgeApi";
import { toast } from "@/stores/toastStore";
import { useUiStore } from "@/stores/uiStore";
import { getApiErrorMessage } from "@/lib/axios";
import {
  BrainCircuit,
  FileText,
  Upload,
  Plus,
  Trash2,
  Eye,
  Loader2,
  CheckCircle2,
  AlertCircle,
  FileCode,
  FileUp,
  X,
  Layers,
  Sparkles,
  Download,
} from "lucide-react";

const RAG_TEMPLATE_TITLE = "Kịch bản thực tế & Quy chuẩn kỹ thuật nội bộ";

const RAG_TEMPLATE_CONTENT = `# TÀI LIỆU ĐỊNH HƯỚNG PHỎNG VẤN NỘI BỘ (MẪU CHUẨN)
(Lưu ý: Thông tin Job, kỹ năng & mô tả JD đã được hệ thống tự động kế thừa. Bạn chỉ cần điền các tình huống thực tế và tiêu chuẩn kỹ thuật ngầm của team vào đây.)

## 1. QUY CHUẨN KỸ THUẬT & RÀNG BUỘC HỆ THỐNG NỘI BỘ
- Kiến trúc hiện tại: [Ví dụ: Microservices / Multi-Tenant Database per Tenant / Clean Architecture...]
- Tiêu chuẩn bắt buộc: [Ví dụ: Mọi truy vấn DB phải có Index, không dùng SELECT *, xử lý Exception tập trung...]
- Bảo mật dữ liệu: [Ví dụ: Không log PII/Token, bắt buộc validate input, chống SQL Injection...]

## 2. KỊCH BẢN TÌNH HUỐNG THỰC TẾ (CASE STUDIES)
### Tình huống 1: Bài toán xử lý đồng thời (Concurrency & Race Condition)
- Bối cảnh thực tế: [Mô tả bài toán thực tế, ví dụ: Hai người dùng cùng đặt cùng 1 khung giờ/sản phẩm tại cùng một thời điểm.]
- Hướng giải quyết kỳ vọng: [Ví dụ: Dùng Distributed Lock (Redis) hoặc Optimistic/Pessimistic Lock ở DB.]
- Giải pháp không chấp nhận (Cờ đỏ): [Ví dụ: Chỉ check if/else trong code hoặc dùng synchronized cục bộ trên hệ thống đa server.]

### Tình huống 2: Bài toán nghẽn hiệu năng / Tối ưu Database
- Bối cảnh thực tế: [Ví dụ: Báo cáo hoặc tác vụ nền chạy nặng làm cạn kiệt Connection Pool của hệ thống.]
- Hướng giải quyết kỳ vọng: [Ví dụ: Tách pool riêng cho worker, tối ưu query N+1, dùng Redis Cache hoặc Pagination.]

### Tình huống 3: Xử lý sự cố Production
- Bối cảnh thực tế: [Ví dụ: Sau khi release, CPU Database tăng vọt 100% hoặc hàng đợi Message Queue bị ứ đọng.]
- Hướng giải quyết kỳ vọng: [Ví dụ: Kiểm tra APM/Log, xác định slow query, thiết lập Retry + Dead Letter Queue (DLQ).]
`;

async function downloadRagTemplate(jobId: number) {
  try {
    const blob = await knowledgeApi.downloadJobTemplate(jobId);
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = "Mau_Tai_Lieu_Dinh_Huong_RAG.docx";
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
    toast.success("Đã tải xuống file Word mẫu (.docx)");
  } catch (err) {
    toast.error(getApiErrorMessage(err, "Không thể tải file Word mẫu"));
  }
}

interface JobKnowledgeSectionProps {
  jobId: number;
  canEdit: boolean;
}

export function JobKnowledgeSection({ jobId, canEdit }: JobKnowledgeSectionProps) {
  const queryClient = useQueryClient();
  const askConfirm = useUiStore((s) => s.askConfirm);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [textModalOpen, setTextModalOpen] = useState(false);
  const [selectedDocId, setSelectedDocId] = useState<number | null>(null);

  const queryKey = ["job-knowledge", jobId];

  const { data: documents = [], isLoading } = useQuery({
    queryKey,
    queryFn: () => knowledgeApi.listJobKnowledge(jobId),
  });

  const uploadMutation = useMutation({
    mutationFn: (file: File) => knowledgeApi.uploadJobDocument(jobId, file),
    onSuccess: (newDoc) => {
      toast.success(`Đã tải lên và nạp thành công tài liệu: ${newDoc.title} (${newDoc.chunkCount} đoạn)`);
      void queryClient.invalidateQueries({ queryKey });
    },
    onError: (err) => {
      toast.error(getApiErrorMessage(err, "Không thể tải lên tài liệu tri thức"));
    },
  });

  const deleteMutation = useMutation({
    mutationFn: (docId: number) => knowledgeApi.deleteJobDocument(jobId, docId),
    onSuccess: () => {
      toast.success("Đã xóa tài liệu tri thức khỏi kho RAG");
      void queryClient.invalidateQueries({ queryKey });
    },
    onError: (err) => {
      toast.error(getApiErrorMessage(err, "Không thể xóa tài liệu"));
    },
  });

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    uploadMutation.mutate(file);
    if (fileInputRef.current) {
      fileInputRef.current.value = "";
    }
  };

  const confirmDelete = (doc: KnowledgeDocument) => {
    askConfirm({
      title: "Xóa tài liệu định hướng phỏng vấn?",
      description: `Bạn có chắc muốn xóa "${doc.title}"? Các đoạn vector embedding của tài liệu này sẽ bị gỡ khỏi kho RAG của Job.`,
      danger: true,
      confirmLabel: "Xóa tài liệu",
      onConfirm: async () => {
        await deleteMutation.mutateAsync(doc.id);
      },
    });
  };

  const formatFileSize = (bytes?: number | null) => {
    if (!bytes) return "";
    if (bytes < 1024) return `${bytes} B`;
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
    return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  };

  return (
    <article className="rounded-2xl border border-[var(--color-border-default)] bg-[var(--color-surface)] p-6 space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4 border-b border-[var(--color-border-default)] pb-5">
        <div className="flex items-start gap-3">
          <span className="grid size-10 place-items-center rounded-xl bg-indigo-50 text-indigo-600 dark:bg-indigo-950/60 dark:text-indigo-400">
            <BrainCircuit className="size-5" />
          </span>
          <div>
            <div className="flex items-center gap-2">
              <h2 className="text-lg font-semibold text-[var(--color-on-surface)]">
                Tài liệu định hướng phỏng vấn &amp; Tri thức nội bộ (RAG)
              </h2>
              <span className="inline-flex items-center gap-1 rounded-full bg-indigo-50 px-2 py-0.5 text-xs font-semibold text-indigo-700 dark:bg-indigo-950/80 dark:text-indigo-300">
                <Sparkles className="size-3" />
                True RAG Pipeline
              </span>
            </div>
            <p className="mt-1 text-xs text-[var(--color-on-surface-variant)] leading-relaxed max-w-2xl">
              Thông tin Job (JD, kỹ năng, mô tả công việc) đã được tự động kế thừa. Tại đây, bạn chỉ cần nạp <strong>các kịch bản tình huống thực tế (Case Studies) &amp; quy chuẩn kỹ thuật nội bộ của team</strong> để AI sinh câu hỏi thực chiến và đối soát chấm điểm.
            </p>
          </div>
        </div>

        {canEdit && (
          <div className="flex flex-wrap items-center gap-2">
            <input
              type="file"
              ref={fileInputRef}
              className="hidden"
              accept=".pdf,.docx,.doc,.txt,.md"
              onChange={handleFileChange}
              disabled={uploadMutation.isPending}
            />
            <button
              type="button"
              disabled={uploadMutation.isPending}
              onClick={() => fileInputRef.current?.click()}
              className="inline-flex items-center gap-1.5 rounded-xl bg-[var(--color-primary)] px-3.5 py-2 text-xs font-semibold text-white shadow-xs hover:bg-[var(--color-primary-hover)] transition-colors disabled:opacity-50 cursor-pointer"
            >
              {uploadMutation.isPending ? (
                <Loader2 className="size-3.5 animate-spin" />
              ) : (
                <Upload className="size-3.5" />
              )}
              <span>{uploadMutation.isPending ? "Đang xử lý RAG…" : "Tải lên file (PDF/Word)"}</span>
            </button>

            <button
              type="button"
              disabled={uploadMutation.isPending}
              onClick={() => setTextModalOpen(true)}
              className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--color-border-default)] bg-[var(--color-surface)] px-3.5 py-2 text-xs font-semibold text-[var(--color-on-surface)] hover:bg-[var(--color-surface-container-low)] transition-colors cursor-pointer"
            >
              <Plus className="size-3.5" />
              <span>Nhập văn bản trực tiếp</span>
            </button>

            <button
              type="button"
              onClick={() => void downloadRagTemplate(jobId)}
              className="inline-flex items-center gap-1.5 rounded-xl border border-indigo-200 bg-indigo-50/70 px-3.5 py-2 text-xs font-semibold text-indigo-700 hover:bg-indigo-100 transition-colors dark:border-indigo-800 dark:bg-indigo-950/50 dark:text-indigo-300 dark:hover:bg-indigo-900/60 cursor-pointer"
            >
              <Download className="size-3.5" />
              <span>Tải file Word mẫu (.docx)</span>
            </button>
          </div>
        )}
      </div>

      {isLoading ? (
        <div className="py-8 text-center text-xs text-[var(--color-on-surface-variant)]">
          <Loader2 className="mx-auto size-5 animate-spin mb-2 text-[var(--color-primary)]" />
          Đang tải kho tri thức RAG của Job…
        </div>
      ) : documents.length === 0 ? (
        <div className="rounded-xl border border-dashed border-indigo-200 bg-indigo-50/40 p-6 text-center dark:border-indigo-900/60 dark:bg-indigo-950/20">
          <FileUp className="mx-auto size-8 text-indigo-400 mb-2" />
          <h3 className="text-sm font-semibold text-indigo-950 dark:text-indigo-200">
            Chưa có tài liệu định hướng nào được nạp cho Job này
          </h3>
          <p className="mt-1 text-xs text-indigo-800/80 dark:text-indigo-300/80 max-w-md mx-auto leading-relaxed">
            Hãy tải lên tài liệu khung năng lực hoặc kịch bản tình huống thực tế của team để AI sinh đề bám sát bài toán thực tế của công ty thay vì hỏi lý thuyết chung chung.
          </p>
          {canEdit && (
            <div className="mt-4 flex flex-wrap items-center justify-center gap-2">
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-3.5 py-1.5 text-xs font-medium text-white shadow-2xs hover:bg-indigo-700 cursor-pointer"
              >
                <Upload className="size-3.5" />
                Tải lên tài liệu đầu tiên
              </button>
              <button
                type="button"
                onClick={() => void downloadRagTemplate(jobId)}
                className="inline-flex items-center gap-1.5 rounded-lg border border-indigo-300 bg-white px-3.5 py-1.5 text-xs font-medium text-indigo-700 hover:bg-indigo-50 dark:border-indigo-700 dark:bg-slate-900 dark:text-indigo-300 cursor-pointer"
              >
                <Download className="size-3.5" />
                Tải file Word mẫu (.docx)
              </button>
            </div>
          )}
        </div>
      ) : (
        <div className="space-y-3">
          <div className="flex items-center justify-between text-xs font-medium text-[var(--color-on-surface-variant)] px-1">
            <span>Đã nạp {documents.length} tài liệu vào kho RAG</span>
            <span>Tổng cộng {documents.reduce((acc, d) => acc + d.chunkCount, 0)} đoạn vector (chunks)</span>
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            {documents.map((doc) => (
              <div
                key={doc.id}
                className="group relative flex flex-col justify-between rounded-xl border border-[var(--color-border-default)] bg-[var(--color-surface-container-low)] p-4 transition-all hover:border-indigo-300 hover:shadow-xs dark:hover:border-indigo-800"
              >
                <div>
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-start gap-2.5 min-w-0">
                      <span className="grid size-8 shrink-0 place-items-center rounded-lg bg-white border border-slate-200 text-indigo-600 dark:bg-slate-800 dark:border-slate-700">
                        {doc.fileName?.endsWith(".pdf") ? (
                          <FileText className="size-4 text-red-500" />
                        ) : doc.fileName?.endsWith(".docx") || doc.fileName?.endsWith(".doc") ? (
                          <FileText className="size-4 text-blue-500" />
                        ) : (
                          <FileCode className="size-4 text-emerald-500" />
                        )}
                      </span>
                      <div className="min-w-0">
                        <h4 className="text-sm font-semibold text-[var(--color-on-surface)] truncate" title={doc.title}>
                          {doc.title}
                        </h4>
                        <p className="text-[11px] text-[var(--color-on-surface-variant)] truncate">
                          {doc.fileName || "Văn bản trực tiếp"} {doc.fileSizeBytes ? `• ${formatFileSize(doc.fileSizeBytes)}` : ""}
                        </p>
                      </div>
                    </div>

                    <span
                      className={`inline-flex shrink-0 items-center gap-1 rounded-md px-2 py-0.5 text-[10px] font-semibold ${
                        doc.status === "PROCESSED"
                          ? "bg-emerald-50 text-emerald-700 border border-emerald-200 dark:bg-emerald-950 dark:text-emerald-300 dark:border-emerald-800"
                          : doc.status === "PROCESSING"
                          ? "bg-amber-50 text-amber-700 border border-amber-200 animate-pulse"
                          : "bg-red-50 text-red-700 border border-red-200"
                      }`}
                    >
                      {doc.status === "PROCESSED" ? (
                        <>
                          <CheckCircle2 className="size-3" />
                          <span>{doc.chunkCount} chunks</span>
                        </>
                      ) : doc.status === "PROCESSING" ? (
                        <span>Đang xử lý</span>
                      ) : (
                        <>
                          <AlertCircle className="size-3" />
                          <span>Lỗi</span>
                        </>
                      )}
                    </span>
                  </div>

                  {doc.errorMessage && (
                    <p className="mt-2 text-[11px] text-red-600 dark:text-red-400 bg-red-50 dark:bg-red-950/40 p-2 rounded-lg">
                      {doc.errorMessage}
                    </p>
                  )}
                </div>

                <div className="mt-4 flex items-center justify-between border-t border-[var(--color-border-default)]/60 pt-3 text-[11px] text-[var(--color-on-surface-variant)]">
                  <span>
                    {doc.jobId ? "Tài liệu riêng của Job" : "Tri thức chung công ty"}
                  </span>

                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => setSelectedDocId(doc.id)}
                      className="inline-flex items-center gap-1 rounded-lg border border-[var(--color-border-default)] px-2.5 py-1 text-[11px] font-medium text-[var(--color-on-surface)] hover:bg-[var(--color-surface)] transition-colors cursor-pointer"
                      title="Xem các đoạn trích (chunks)"
                    >
                      <Eye className="size-3 text-indigo-500" />
                      <span>Xem chunks</span>
                    </button>

                    {canEdit && (
                      <button
                        type="button"
                        onClick={() => confirmDelete(doc)}
                        className="inline-flex items-center justify-center size-7 rounded-lg text-slate-400 hover:text-red-600 hover:bg-red-50 transition-colors cursor-pointer dark:hover:bg-red-950/40"
                        title="Xóa tài liệu"
                      >
                        <Trash2 className="size-3.5" />
                      </button>
                    )}
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Modal: Nhập văn bản trực tiếp */}
      {textModalOpen && (
        <CreateTextModal
          jobId={jobId}
          isOpen={textModalOpen}
          onClose={() => setTextModalOpen(false)}
          onSuccess={() => {
            setTextModalOpen(false);
            void queryClient.invalidateQueries({ queryKey });
          }}
        />
      )}

      {/* Modal: Xem chi tiết các chunks */}
      {selectedDocId != null && (
        <ViewChunksModal
          jobId={jobId}
          documentId={selectedDocId}
          isOpen={selectedDocId != null}
          onClose={() => setSelectedDocId(null)}
        />
      )}
    </article>
  );
}

// ── Modal: Nhập văn bản trực tiếp ─────────────────────────────────────────────

interface CreateTextModalProps {
  jobId: number;
  isOpen: boolean;
  onClose: () => void;
  onSuccess: () => void;
}

function CreateTextModal({ jobId, isOpen, onClose, onSuccess }: CreateTextModalProps) {
  const [title, setTitle] = useState("");
  const [content, setContent] = useState("");

  const mutation = useMutation({
    mutationFn: () => knowledgeApi.createTextJobDocument(jobId, { title, content }),
    onSuccess: (newDoc) => {
      toast.success(`Đã lưu tài liệu tri thức: ${newDoc.title} (${newDoc.chunkCount} đoạn)`);
      onSuccess();
    },
    onError: (err) => {
      toast.error(getApiErrorMessage(err, "Không thể lưu tài liệu"));
    },
  });

  if (!isOpen) return null;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim() || !content.trim()) {
      toast.warning("Vui lòng điền đầy đủ tiêu đề và nội dung");
      return;
    }
    mutation.mutate();
  };

  return createPortal(
    <div className="fixed inset-0 z-[90] flex items-center justify-center overflow-y-auto bg-black/55 p-4 backdrop-blur-xs">
      <div className="w-full max-w-2xl rounded-2xl border border-[var(--color-border-default)] bg-[var(--color-surface)] p-6 shadow-2xl space-y-4 my-auto">
        <div className="flex items-center justify-between border-b border-[var(--color-border-default)] pb-3">
          <div className="flex items-center gap-2">
            <span className="grid size-8 place-items-center rounded-lg bg-indigo-50 text-indigo-600 dark:bg-indigo-950 dark:text-indigo-400">
              <FileText className="size-4" />
            </span>
            <h3 className="text-base font-bold text-[var(--color-on-surface)]">
              Nhập tài liệu định hướng phỏng vấn
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1 text-[var(--color-on-surface-variant)] hover:bg-[var(--color-surface-container)] cursor-pointer"
          >
            <X className="size-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="block text-xs font-semibold text-[var(--color-on-surface)] mb-1">
              Tiêu đề tài liệu <span className="text-red-500">*</span>
            </label>
            <input
              type="text"
              required
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="VD: Kịch bản tình huống thực tế &amp; Quy chuẩn kỹ thuật nội bộ"
              className="w-full rounded-xl border border-[var(--color-border-default)] bg-[var(--color-surface)] px-3.5 py-2 text-xs text-[var(--color-on-surface)] outline-hidden focus:border-[var(--color-primary)]"
            />
          </div>

          <div>
            <div className="flex items-center justify-between gap-2 mb-1">
              <label className="block text-xs font-semibold text-[var(--color-on-surface)]">
                Nội dung văn bản (Tình huống thực tế, quy chuẩn kỹ thuật) <span className="text-red-500">*</span>
              </label>
              <button
                type="button"
                onClick={() => {
                  if (!title.trim()) setTitle(RAG_TEMPLATE_TITLE);
                  setContent(RAG_TEMPLATE_CONTENT);
                  toast.info("Đã chèn nội dung mẫu, bạn hãy chỉnh sửa cho phù hợp với team");
                }}
                className="inline-flex items-center gap-1 rounded-lg bg-indigo-50 px-2.5 py-1 text-[11px] font-semibold text-indigo-700 hover:bg-indigo-100 dark:bg-indigo-950/60 dark:text-indigo-300 cursor-pointer"
              >
                <Sparkles className="size-3" />
                Chèn nội dung mẫu
              </button>
            </div>
            <textarea
              required
              rows={10}
              value={content}
              onChange={(e) => setContent(e.target.value)}
              placeholder="Dán các tình huống bài toán thực tế, quy tắc coding hoặc kiến trúc nội bộ của công ty vào đây..."
              className="w-full rounded-xl border border-[var(--color-border-default)] bg-[var(--color-surface)] p-3.5 text-xs text-[var(--color-on-surface)] outline-hidden focus:border-[var(--color-primary)] font-mono leading-relaxed"
            />
            <p className="mt-1 text-[11px] text-[var(--color-on-surface-variant)]">
              Hệ thống sẽ tự động bóc tách thành các đoạn (chunks ~400 từ) và lưu vector embedding để dùng khi sinh câu hỏi.
            </p>
          </div>

          <div className="flex items-center justify-end gap-2 pt-2 border-t border-[var(--color-border-default)]">
            <button
              type="button"
              onClick={onClose}
              disabled={mutation.isPending}
              className="rounded-xl border border-[var(--color-border-default)] px-4 py-2 text-xs font-semibold text-[var(--color-on-surface)] hover:bg-[var(--color-surface-container)] cursor-pointer"
            >
              Hủy
            </button>
            <button
              type="submit"
              disabled={mutation.isPending}
              className="inline-flex items-center gap-1.5 rounded-xl bg-[var(--color-primary)] px-4 py-2 text-xs font-semibold text-white shadow-xs hover:bg-[var(--color-primary-hover)] transition-colors cursor-pointer disabled:opacity-50"
            >
              {mutation.isPending ? <Loader2 className="size-4 animate-spin" /> : <Sparkles className="size-4" />}
              <span>{mutation.isPending ? "Đang xử lý & nạp RAG…" : "Lưu & Nạp vào RAG"}</span>
            </button>
          </div>
        </form>
      </div>
    </div>,
    document.body
  );
}

// ── Modal: Xem chi tiết Chunks ────────────────────────────────────────────────

interface ViewChunksModalProps {
  jobId: number;
  documentId: number;
  isOpen: boolean;
  onClose: () => void;
}

function ViewChunksModal({ jobId, documentId, isOpen, onClose }: ViewChunksModalProps) {
  const { data, isLoading } = useQuery<KnowledgeDocumentDetail>({
    queryKey: ["job-knowledge-detail", jobId, documentId],
    queryFn: () => knowledgeApi.getJobDocumentDetail(jobId, documentId),
    enabled: isOpen,
  });

  if (!isOpen) return null;

  return createPortal(
    <div className="fixed inset-0 z-[90] flex items-center justify-center overflow-y-auto bg-black/55 p-4 backdrop-blur-xs">
      <div className="flex flex-col max-h-[85vh] w-full max-w-2xl rounded-2xl border border-[var(--color-border-default)] bg-[var(--color-surface)] shadow-2xl">
        <div className="flex items-center justify-between border-b border-[var(--color-border-default)] p-4 sm:p-5">
          <div className="flex items-center gap-2.5">
            <span className="grid size-8 place-items-center rounded-lg bg-indigo-50 text-indigo-600 dark:bg-indigo-950 dark:text-indigo-400">
              <Layers className="size-4" />
            </span>
            <div>
              <h3 className="text-sm font-bold text-[var(--color-on-surface)]">
                {data?.document.title || "Chi tiết phân đoạn RAG"}
              </h3>
              <p className="text-[11px] text-[var(--color-on-surface-variant)]">
                Đã chia thành {data?.chunks.length ?? 0} đoạn (chunks) kèm vector embedding 768 chiều
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1 text-[var(--color-on-surface-variant)] hover:bg-[var(--color-surface-container)] cursor-pointer"
          >
            <X className="size-5" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-3">
          {isLoading ? (
            <div className="py-12 text-center text-xs text-[var(--color-on-surface-variant)]">
              <Loader2 className="mx-auto size-6 animate-spin mb-2 text-indigo-500" />
              Đang tải danh sách chunks…
            </div>
          ) : data?.chunks && data.chunks.length > 0 ? (
            data.chunks.map((chunk) => (
              <div
                key={chunk.id}
                className="rounded-xl border border-[var(--color-border-default)] bg-[var(--color-surface-container-low)] p-3.5 space-y-2 text-xs"
              >
                <div className="flex items-center justify-between text-[11px] text-[var(--color-on-surface-variant)] border-b border-[var(--color-border-default)]/60 pb-1.5">
                  <span className="font-bold text-indigo-600 dark:text-indigo-400">
                    Chunk #{chunk.chunkIndex + 1}
                  </span>
                  <div className="flex items-center gap-2">
                    {chunk.tokenCount && <span>~{chunk.tokenCount} tokens</span>}
                    {chunk.hasEmbedding && (
                      <span className="inline-flex items-center gap-1 rounded bg-emerald-50 text-emerald-700 px-1.5 py-0.5 text-[10px] font-medium border border-emerald-200 dark:bg-emerald-950 dark:text-emerald-300 dark:border-emerald-800">
                        <CheckCircle2 className="size-2.5" />
                        Vector 768d
                      </span>
                    )}
                  </div>
                </div>
                <p className="whitespace-pre-wrap font-mono text-[11px] text-[var(--color-on-surface)] leading-relaxed">
                  {chunk.chunkText}
                </p>
              </div>
            ))
          ) : (
            <p className="py-8 text-center text-xs text-[var(--color-on-surface-variant)]">
              Chưa có dữ liệu phân đoạn cho tài liệu này.
            </p>
          )}
        </div>

        <div className="border-t border-[var(--color-border-default)] p-4 text-right">
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl bg-[var(--color-surface-container-high)] px-4 py-2 text-xs font-semibold text-[var(--color-on-surface)] hover:bg-[var(--color-surface-container-highest)] cursor-pointer"
          >
            Đóng
          </button>
        </div>
      </div>
    </div>,
    document.body
  );
}
