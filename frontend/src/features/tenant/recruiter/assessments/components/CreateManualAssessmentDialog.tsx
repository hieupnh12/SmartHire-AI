import { useState, useMemo, useEffect } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "react-router-dom";
import {
  Check,
  Clock,
  ClipboardList,
  FileQuestion,
  Loader2,
  Search,
  Target,
  X,
} from "lucide-react";
import { assessmentApi } from "@/api/tenant/assessmentApi";
import { questionBankApi } from "@/api/tenant/questionBankApi";
import { queryKeys } from "@/lib/query-keys";
import { cn } from "@/lib/utils";
import { toast } from "@/stores/toastStore";

type Props = {
  open: boolean;
  onClose: () => void;
  job: {
    id: number;
    title: string;
    skills?: Array<{ name: string }>;
  };
  initialSelectedQuestionIds?: number[];
};

export function CreateManualAssessmentDialog({
  open,
  onClose,
  job,
  initialSelectedQuestionIds = [],
}: Props) {
  const navigate = useNavigate();
  const client = useQueryClient();

  const [title, setTitle] = useState(`${job.title} - Bài đánh giá chuyên môn`);
  const [durationMinutes, setDurationMinutes] = useState(45);
  const [passingScore, setPassingScore] = useState<number | "">(70);
  const [description, setDescription] = useState("");
  const [selectedIds, setSelectedIds] = useState<Set<number>>(new Set(initialSelectedQuestionIds));
  const [tabFilter, setTabFilter] = useState<"all" | "ready" | "pending">("all");
  const [searchQuery, setSearchQuery] = useState("");

  // Sync initial pre-selected questions when dialog opens
  useEffect(() => {
    if (open) {
      setSelectedIds(new Set(initialSelectedQuestionIds));
    }
  }, [open, initialSelectedQuestionIds]);

  // Query all bank questions for this job
  const { data: bankData, isLoading: isLoadingQuestions } = useQuery({
    queryKey: [...queryKeys.assessments.all(), "job-bank-questions-all", job.id],
    queryFn: () => questionBankApi.list({ jobId: job.id, page: 0, size: 200 }),
    enabled: open,
  });

  const allQuestions = useMemo(() => bankData?.items ?? [], [bankData]);

  const counts = useMemo(() => {
    const ready = allQuestions.filter((q) => q.testStatus === "PUBLISHED").length;
    const pending = allQuestions.filter((q) => q.testStatus === "DRAFT" || !q.testStatus).length;
    return { all: allQuestions.length, ready, pending };
  }, [allQuestions]);

  const filteredQuestions = useMemo(() => {
    return allQuestions.filter((q) => {
      if (tabFilter === "ready" && q.testStatus !== "PUBLISHED") return false;
      if (tabFilter === "pending" && q.testStatus === "PUBLISHED") return false;
      if (searchQuery.trim()) {
        const query = searchQuery.trim().toLowerCase();
        const textMatch = q.question.questionText?.toLowerCase().includes(query);
        const skillMatch = q.question.skill?.toLowerCase().includes(query);
        const idMatch = String(q.question.id).includes(query);
        if (!textMatch && !skillMatch && !idMatch) return false;
      }
      return true;
    });
  }, [allQuestions, tabFilter, searchQuery]);

  const totalPoints = useMemo(() => {
    return allQuestions
      .filter((q) => selectedIds.has(q.question.id))
      .reduce((sum, q) => sum + (q.question.points || 1), 0);
  }, [allQuestions, selectedIds]);

  const toggleSelect = (id: number) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const toggleSelectAllFiltered = () => {
    const visibleIds = filteredQuestions.map((q) => q.question.id);
    const allVisibleSelected = visibleIds.length > 0 && visibleIds.every((id) => selectedIds.has(id));

    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (allVisibleSelected) {
        visibleIds.forEach((id) => next.delete(id));
      } else {
        visibleIds.forEach((id) => next.add(id));
      }
      return next;
    });
  };

  const createMutation = useMutation({
    mutationFn: async () => {
      if (!title.trim()) throw new Error("Vui lòng nhập tên bài đánh giá");
      if (durationMinutes <= 0) throw new Error("Thời lượng phải lớn hơn 0");
      if (selectedIds.size === 0) throw new Error("Vui lòng chọn ít nhất 1 câu hỏi từ ngân hàng");

      return assessmentApi.createManual({
        jobId: job.id,
        title: title.trim(),
        description: description.trim() || undefined,
        durationMinutes,
        passingScore: passingScore === "" ? null : Number(passingScore),
        questionIds: Array.from(selectedIds),
      });
    },
    onSuccess: async (createdTest) => {
      toast.success(
        "Tạo bài đánh giá thành công",
        `Đã tạo bài đánh giá "${createdTest.title}" với ${selectedIds.size} câu hỏi.`
      );
      await client.invalidateQueries({ queryKey: queryKeys.assessments.all() });
      onClose();
      navigate(`/recruiter/jobs/${job.id}/assessments/${createdTest.id}`);
    },
    onError: (err: unknown) => {
      const msg = err instanceof Error ? err.message : "Không thể tạo bài đánh giá";
      toast.error("Lỗi tạo bài đánh giá", msg);
    },
  });

  if (!open) return null;

  const allVisibleSelected =
    filteredQuestions.length > 0 && filteredQuestions.every((q) => selectedIds.has(q.question.id));

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-slate-900/60 backdrop-blur-xs animate-in fade-in-50">
      <div className="flex flex-col w-full max-w-3xl max-h-[92vh] rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-2xl overflow-hidden">
        {/* Header */}
        <header className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 px-5 py-4 bg-slate-50/70 dark:bg-slate-800/40">
          <div className="flex items-center gap-3">
            <div className="grid size-9 place-items-center rounded-xl bg-indigo-50 text-indigo-600 dark:bg-indigo-950/60 dark:text-indigo-400">
              <ClipboardList className="size-5" />
            </div>
            <div>
              <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">
                Tạo bài đánh giá thủ công (Manual Assessment)
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Chọn câu hỏi từ Ngân hàng (kể cả câu chờ duyệt) cho vị trí <span className="font-semibold text-slate-700 dark:text-slate-300">{job.title}</span>
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="grid size-8 place-items-center rounded-lg text-slate-400 hover:bg-slate-200/60 dark:hover:bg-slate-800 transition-colors"
          >
            <X className="size-4" />
          </button>
        </header>

        {/* Form Body */}
        <div className="flex-1 overflow-y-auto p-5 space-y-4 text-xs sm:text-sm">
          {/* Thông tin cơ bản */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="sm:col-span-2 space-y-1">
              <label className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                Tên bài đánh giá <span className="text-rose-500">*</span>
              </label>
              <input
                type="text"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="Nhập tên bài đánh giá..."
                className="w-full h-9 rounded-xl border border-slate-200 bg-white dark:border-slate-700 dark:bg-slate-800 px-3 text-xs outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500"
              />
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div className="space-y-1">
                <label className="text-xs font-semibold text-slate-700 dark:text-slate-300 flex items-center gap-1">
                  <Clock className="size-3 text-slate-400" /> Thời lượng (phút)
                </label>
                <input
                  type="number"
                  min={1}
                  max={300}
                  value={durationMinutes}
                  onChange={(e) => setDurationMinutes(Math.max(1, Number(e.target.value)))}
                  className="w-full h-9 rounded-xl border border-slate-200 bg-white dark:border-slate-700 dark:bg-slate-800 px-3 text-xs outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500"
                />
              </div>

              <div className="space-y-1">
                <label className="text-xs font-semibold text-slate-700 dark:text-slate-300 flex items-center gap-1">
                  <Target className="size-3 text-slate-400" /> Điểm đạt
                </label>
                <input
                  type="number"
                  min={0}
                  value={passingScore}
                  onChange={(e) => setPassingScore(e.target.value === "" ? "" : Number(e.target.value))}
                  placeholder="Không bắt buộc"
                  className="w-full h-9 rounded-xl border border-slate-200 bg-white dark:border-slate-700 dark:bg-slate-800 px-3 text-xs outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500"
                />
              </div>
            </div>
          </div>

          <div className="space-y-1">
            <label className="text-xs font-semibold text-slate-700 dark:text-slate-300">
              Mô tả / Hướng dẫn làm bài
            </label>
            <input
              type="text"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Nhập ghi chú hoặc hướng dẫn cho ứng viên (tùy chọn)..."
              className="w-full h-9 rounded-xl border border-slate-200 bg-white dark:border-slate-700 dark:bg-slate-800 px-3 text-xs outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500"
            />
          </div>

          {/* Ngân hàng câu hỏi selector */}
          <div className="border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden bg-slate-50/50 dark:bg-slate-900/40">
            {/* Filter toolbar */}
            <div className="flex flex-wrap items-center justify-between gap-2 p-3 border-b border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
              <div className="flex items-center gap-1.5">
                <span className="text-xs font-bold text-slate-800 dark:text-slate-200">
                  Câu hỏi trong ngân hàng
                </span>
                <span className="rounded-full bg-indigo-50 text-indigo-700 dark:bg-indigo-950/60 dark:text-indigo-300 px-2 py-0.5 text-[11px] font-bold">
                  {selectedIds.size} đã chọn
                </span>
              </div>

              {/* Filter tabs: Tất cả / Chờ phê duyệt / Sẵn sàng */}
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => setTabFilter("all")}
                  className={cn(
                    "px-2.5 py-1 rounded-lg text-xs font-semibold transition-colors cursor-pointer",
                    tabFilter === "all"
                      ? "bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900"
                      : "text-slate-600 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-slate-800"
                  )}
                >
                  Tất cả ({counts.all})
                </button>
                <button
                  type="button"
                  onClick={() => setTabFilter("pending")}
                  className={cn(
                    "px-2.5 py-1 rounded-lg text-xs font-semibold transition-colors cursor-pointer",
                    tabFilter === "pending"
                      ? "bg-amber-600 text-white"
                      : "text-amber-700 dark:text-amber-400 hover:bg-amber-50 dark:hover:bg-amber-950/40"
                  )}
                >
                  Chờ duyệt ({counts.pending})
                </button>
                <button
                  type="button"
                  onClick={() => setTabFilter("ready")}
                  className={cn(
                    "px-2.5 py-1 rounded-lg text-xs font-semibold transition-colors cursor-pointer",
                    tabFilter === "ready"
                      ? "bg-emerald-600 text-white"
                      : "text-emerald-700 dark:text-emerald-400 hover:bg-emerald-50 dark:hover:bg-emerald-950/40"
                  )}
                >
                  Sẵn sàng ({counts.ready})
                </button>
              </div>
            </div>

            {/* Search and Select all controls */}
            <div className="flex items-center justify-between gap-2 px-3 py-2 bg-slate-100/70 dark:bg-slate-800/50 border-b border-slate-200 dark:border-slate-800 text-xs">
              <div className="relative flex-1 max-w-xs">
                <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 size-3.5 text-slate-400" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Tìm câu hỏi, kỹ năng..."
                  className="w-full h-7 pl-8 pr-2 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-xs outline-none"
                />
              </div>

              <button
                type="button"
                onClick={toggleSelectAllFiltered}
                className="text-xs font-medium text-indigo-600 dark:text-indigo-400 hover:underline cursor-pointer"
              >
                {allVisibleSelected ? "Bỏ chọn tất cả hiển thị" : "Chọn tất cả hiển thị"} ({filteredQuestions.length})
              </button>
            </div>

            {/* List */}
            <div className="max-h-64 sm:max-h-72 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800/60">
              {isLoadingQuestions ? (
                <div className="flex items-center justify-center p-8 text-xs text-slate-400 gap-2">
                  <Loader2 className="size-4 animate-spin" /> Đang tải câu hỏi từ ngân hàng...
                </div>
              ) : filteredQuestions.length === 0 ? (
                <div className="p-8 text-center text-xs text-slate-500">
                  <FileQuestion className="size-7 mx-auto mb-1.5 text-slate-300 dark:text-slate-600" />
                  Không tìm thấy câu hỏi nào phù hợp với bộ lọc.
                </div>
              ) : (
                filteredQuestions.map((q) => {
                  const isChecked = selectedIds.has(q.question.id);
                  const isReady = q.testStatus === "PUBLISHED";
                  return (
                    <div
                      key={q.question.id}
                      onClick={() => toggleSelect(q.question.id)}
                      className={cn(
                        "flex items-start gap-3 p-3 transition-colors cursor-pointer select-none",
                        isChecked
                          ? "bg-indigo-50/60 dark:bg-indigo-950/20"
                          : "hover:bg-slate-100/60 dark:hover:bg-slate-800/30"
                      )}
                    >
                      <input
                        type="checkbox"
                        checked={isChecked}
                        onChange={() => {}}
                        className="mt-0.5 size-4 rounded text-indigo-600 focus:ring-indigo-500"
                      />
                      <div className="flex-1 min-w-0">
                        <div className="flex flex-wrap items-center gap-1.5 mb-1">
                          <span className="font-mono text-[10px] font-bold px-1.5 py-0.5 rounded bg-slate-200/70 dark:bg-slate-800 text-slate-700 dark:text-slate-300">
                            #QB-{q.question.id}
                          </span>
                          <span className="px-1.5 py-0.5 rounded text-[10px] font-semibold bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300">
                            {q.question.skill || "General"}
                          </span>
                          <span className="px-1.5 py-0.5 rounded text-[10px] font-semibold bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300">
                            {q.question.difficulty || "Easy"}
                          </span>
                          <span className="px-1.5 py-0.5 rounded text-[10px] font-semibold bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300">
                            {q.question.questionType}
                          </span>
                          {/* Status Badge */}
                          {isReady ? (
                            <span className="inline-flex items-center gap-0.5 rounded-full px-2 py-0.5 text-[10px] font-bold bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300">
                              <span className="size-1 rounded-full bg-emerald-500" /> Sẵn sàng
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-0.5 rounded-full px-2 py-0.5 text-[10px] font-bold bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300">
                              <span className="size-1 rounded-full bg-amber-500" /> Chờ phê duyệt
                            </span>
                          )}
                          <span className="ml-auto text-xs font-semibold text-slate-500">
                            {q.question.points || 1} đ
                          </span>
                        </div>
                        <p className="text-xs text-slate-800 dark:text-slate-200 line-clamp-2 leading-relaxed">
                          {q.question.questionText}
                        </p>
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </div>
        </div>

        {/* Footer */}
        <footer className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 dark:border-slate-800 px-5 py-3.5 bg-slate-50/70 dark:bg-slate-800/40">
          <div className="text-xs text-slate-500">
            Tổng điểm bài thi: <span className="font-bold text-indigo-600 dark:text-indigo-400">{totalPoints} điểm</span> ({selectedIds.size} câu hỏi)
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              disabled={createMutation.isPending}
              className="px-3.5 py-2 rounded-xl text-xs font-semibold text-slate-600 hover:bg-slate-200/60 dark:text-slate-300 dark:hover:bg-slate-800 transition-colors"
            >
              Hủy
            </button>
            <button
              type="button"
              disabled={createMutation.isPending || selectedIds.size === 0 || !title.trim()}
              onClick={() => createMutation.mutate()}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-xs font-bold text-white shadow-sm transition-all cursor-pointer"
            >
              {createMutation.isPending ? (
                <>
                  <Loader2 className="size-3.5 animate-spin" /> Đang tạo bài thi...
                </>
              ) : (
                <>
                  <Check className="size-3.5" /> Tạo bài đánh giá ({selectedIds.size} câu)
                </>
              )}
            </button>
          </div>
        </footer>
      </div>
    </div>
  );
}
