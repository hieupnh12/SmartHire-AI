import { useState, useMemo, useEffect } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  ArrowLeft,
  Check,
  ClipboardList,
  Clock,
  FileQuestion,
  Loader2,
  Search,
  Sparkles,
  Target,
} from "lucide-react";
import { assessmentApi } from "@/api/tenant/assessmentApi";
import { questionBankApi } from "@/api/tenant/questionBankApi";
import { queryKeys } from "@/lib/query-keys";
import { cn } from "@/lib/utils";
import { toast } from "@/stores/toastStore";
import { useRecruitmentJob } from "../../jobs/components/JobRecruitmentWorkspace";

export function ManualAssessmentCreationPage() {
  const navigate = useNavigate();
  const location = useLocation();
  const client = useQueryClient();
  const job = useRecruitmentJob();

  const locationState = location.state as { selectedQuestionIds?: number[] } | undefined;
  const initialIds = locationState?.selectedQuestionIds ?? [];

  const [title, setTitle] = useState(`${job.title} - Bài đánh giá chuyên môn`);
  const [durationMinutes, setDurationMinutes] = useState(45);
  const [passingScore, setPassingScore] = useState<number | "">(70);
  const [description, setDescription] = useState("");
  const [selectedIds, setSelectedIds] = useState<Set<number>>(new Set(initialIds));
  const [tabFilter, setTabFilter] = useState<"all" | "ready" | "pending">("all");
  const [searchQuery, setSearchQuery] = useState("");

  useEffect(() => {
    if (initialIds.length > 0) {
      setSelectedIds(new Set(initialIds));
    }
  }, [initialIds.length]);

  // Query all bank questions for this job
  const { data: bankData, isLoading: isLoadingQuestions } = useQuery({
    queryKey: [...queryKeys.assessments.all(), "job-bank-questions-all", job.id],
    queryFn: () => questionBankApi.list({ jobId: job.id, page: 0, size: 200 }),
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

  const allVisibleSelected =
    filteredQuestions.length > 0 && filteredQuestions.every((q) => selectedIds.has(q.question.id));

  const toggleSelectAllFiltered = () => {
    const visibleIds = filteredQuestions.map((q) => q.question.id);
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
      navigate(`/recruiter/jobs/${job.id}/assessments/${createdTest.id}`);
    },
    onError: (err: unknown) => {
      const msg = err instanceof Error ? err.message : "Không thể tạo bài đánh giá";
      toast.error("Lỗi tạo bài đánh giá", msg);
    },
  });

  const backUrl = `/recruiter/jobs/${job.id}/assessments/question-bank`;

  return (
    <div className="mx-auto flex w-full max-w-[1440px] flex-col gap-5 pb-16">
      {/* Breadcrumb Trail */}
      <nav aria-label="Breadcrumb" className="flex items-center gap-2 text-xs text-slate-500">
        <Link to={backUrl} className="hover:text-brand-primary transition-colors font-medium flex items-center gap-1.5">
          <ArrowLeft className="size-3.5" />
          <span>Ngân hàng câu hỏi</span>
        </Link>
        <span aria-hidden="true" className="text-slate-300">/</span>
        <span className="font-semibold text-slate-800 dark:text-slate-200">
          Tạo bài đánh giá thủ công
        </span>
      </nav>

      {/* Header Banner */}
      <div className="flex flex-col gap-4 rounded-2xl border border-slate-200/80 bg-white p-5 shadow-2xs dark:border-slate-800 dark:bg-slate-900 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-start gap-3.5">
          <div className="grid size-11 shrink-0 place-items-center rounded-2xl bg-indigo-50 text-indigo-600 dark:bg-indigo-950/60 dark:text-indigo-400">
            <ClipboardList className="size-6" />
          </div>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-lg font-bold text-slate-900 dark:text-white sm:text-xl">
                Tạo bài đánh giá thủ công (Manual Assessment)
              </h1>
              <span className="rounded-full bg-indigo-50 border border-indigo-200 px-2.5 py-0.5 text-xs font-semibold text-indigo-700 dark:bg-indigo-950 dark:text-indigo-300">
                {selectedIds.size} câu đã chọn · {totalPoints} điểm
              </span>
            </div>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              Chọn câu hỏi từ Ngân hàng (kể cả câu chờ duyệt) cho vị trí <strong className="text-slate-700 dark:text-slate-200">{job.title}</strong>
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2.5">
          <Link
            to={backUrl}
            className="inline-flex h-9 items-center justify-center rounded-xl border border-slate-200 bg-white px-4 text-xs font-semibold text-slate-700 hover:bg-slate-50 transition-colors dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
          >
            Hủy
          </Link>
          <button
            type="button"
            disabled={createMutation.isPending || selectedIds.size === 0}
            onClick={() => createMutation.mutate()}
            className={cn(
              "inline-flex h-9 items-center justify-center gap-2 rounded-xl px-5 text-xs font-bold text-white shadow-sm transition-all cursor-pointer",
              selectedIds.size > 0
                ? "bg-indigo-600 hover:bg-indigo-500 hover:shadow"
                : "bg-slate-300 cursor-not-allowed dark:bg-slate-700"
            )}
          >
            {createMutation.isPending ? (
              <>
                <Loader2 className="size-3.5 animate-spin" />
                <span>Đang tạo bài đánh giá...</span>
              </>
            ) : (
              <>
                <Sparkles className="size-3.5" />
                <span>Tạo bài đánh giá ({selectedIds.size} câu)</span>
              </>
            )}
          </button>
        </div>
      </div>

      {/* Main 2-Column Form Layout */}
      <div className="grid gap-6 lg:grid-cols-[380px_minmax(0,1fr)] items-start">
        {/* Left Column: Test Configuration Settings */}
        <div className="space-y-4 rounded-2xl border border-slate-200/80 bg-white p-5 shadow-2xs dark:border-slate-800 dark:bg-slate-900">
          <div className="border-b border-slate-100 pb-3 dark:border-slate-800">
            <h2 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
              <ClipboardList className="size-4 text-indigo-600" />
              <span>Thông tin bài đánh giá</span>
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Thiết lập tên bài thi, thời lượng và tiêu chuẩn đạt
            </p>
          </div>

          <div className="space-y-3.5 text-xs">
            <div>
              <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
                Tên bài đánh giá *
              </label>
              <input
                type="text"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="VD: Bài đánh giá chuyên môn Backend"
                className="w-full rounded-xl border border-slate-200 bg-slate-50/60 p-2.5 text-xs outline-none focus:border-indigo-500 focus:bg-white focus:ring-1 focus:ring-indigo-500 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1 flex items-center gap-1">
                  <Clock className="size-3 text-slate-400" />
                  <span>Thời lượng (phút)</span>
                </label>
                <input
                  type="number"
                  min={5}
                  max={240}
                  value={durationMinutes}
                  onChange={(e) => setDurationMinutes(Number(e.target.value) || 0)}
                  className="w-full rounded-xl border border-slate-200 bg-slate-50/60 p-2.5 text-xs outline-none focus:border-indigo-500 focus:bg-white focus:ring-1 focus:ring-indigo-500 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1 flex items-center gap-1">
                  <Target className="size-3 text-slate-400" />
                  <span>Điểm đạt</span>
                </label>
                <input
                  type="number"
                  min={0}
                  max={100}
                  value={passingScore}
                  onChange={(e) => setPassingScore(e.target.value === "" ? "" : Number(e.target.value))}
                  placeholder="70"
                  className="w-full rounded-xl border border-slate-200 bg-slate-50/60 p-2.5 text-xs outline-none focus:border-indigo-500 focus:bg-white focus:ring-1 focus:ring-indigo-500 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                />
              </div>
            </div>

            <div>
              <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
                Mô tả / Hướng dẫn làm bài
              </label>
              <textarea
                rows={3}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Nhập ghi chú hoặc hướng dẫn cho ứng viên (tùy chọn)..."
                className="w-full rounded-xl border border-slate-200 bg-slate-50/60 p-2.5 text-xs outline-none focus:border-indigo-500 focus:bg-white focus:ring-1 focus:ring-indigo-500 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
              />
            </div>

            <div className="rounded-xl border border-indigo-100 bg-indigo-50/50 p-3.5 space-y-1.5 dark:border-indigo-900/40 dark:bg-indigo-950/20">
              <p className="text-[11px] font-bold text-indigo-900 dark:text-indigo-200 uppercase tracking-wider">
                Tóm tắt đề thi đã chọn
              </p>
              <div className="flex items-center justify-between text-xs">
                <span className="text-slate-600 dark:text-slate-400">Số lượng câu hỏi:</span>
                <strong className="font-extrabold text-indigo-700 dark:text-indigo-300">{selectedIds.size} câu</strong>
              </div>
              <div className="flex items-center justify-between text-xs">
                <span className="text-slate-600 dark:text-slate-400">Tổng điểm bài làm:</span>
                <strong className="font-extrabold text-indigo-700 dark:text-indigo-300">{totalPoints} điểm</strong>
              </div>
            </div>
          </div>
        </div>

        {/* Right Column: Bank Questions Selection */}
        <div className="space-y-4 rounded-2xl border border-slate-200/80 bg-white p-5 shadow-2xs dark:border-slate-800 dark:bg-slate-900">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between border-b border-slate-100 pb-3 dark:border-slate-800">
            <div>
              <h2 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
                <FileQuestion className="size-4 text-indigo-600" />
                <span>Chọn câu hỏi từ Ngân hàng</span>
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                Đánh dấu các câu hỏi muốn đưa vào bài đánh giá này
              </p>
            </div>

            {/* Filter Tabs */}
            <div className="flex items-center rounded-xl bg-slate-100 p-1 dark:bg-slate-800">
              <button
                type="button"
                onClick={() => setTabFilter("all")}
                className={cn(
                  "rounded-lg px-3 py-1 text-xs font-semibold transition-all cursor-pointer",
                  tabFilter === "all"
                    ? "bg-white text-slate-900 shadow-2xs dark:bg-slate-700 dark:text-white"
                    : "text-slate-500 hover:text-slate-800 dark:text-slate-400"
                )}
              >
                Tất cả ({counts.all})
              </button>
              <button
                type="button"
                onClick={() => setTabFilter("ready")}
                className={cn(
                  "rounded-lg px-3 py-1 text-xs font-semibold transition-all cursor-pointer",
                  tabFilter === "ready"
                    ? "bg-white text-emerald-700 shadow-2xs dark:bg-slate-700 dark:text-emerald-300"
                    : "text-slate-500 hover:text-slate-800 dark:text-slate-400"
                )}
              >
                Sẵn sàng ({counts.ready})
              </button>
              <button
                type="button"
                onClick={() => setTabFilter("pending")}
                className={cn(
                  "rounded-lg px-3 py-1 text-xs font-semibold transition-all cursor-pointer",
                  tabFilter === "pending"
                    ? "bg-white text-amber-700 shadow-2xs dark:bg-slate-700 dark:text-amber-300"
                    : "text-slate-500 hover:text-slate-800 dark:text-slate-400"
                )}
              >
                Chờ duyệt ({counts.pending})
              </button>
            </div>
          </div>

          {/* Search bar & batch select */}
          <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between">
            <div className="relative flex-1">
              <Search className="pointer-events-none absolute left-3 top-1/2 size-3.5 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Tìm câu hỏi, kỹ năng..."
                className="w-full rounded-xl border border-slate-200 bg-slate-50/60 pl-9 pr-3 py-2 text-xs outline-none focus:border-indigo-500 focus:bg-white focus:ring-1 focus:ring-indigo-500 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
              />
            </div>

            {filteredQuestions.length > 0 && (
              <button
                type="button"
                onClick={toggleSelectAllFiltered}
                className="inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 transition-colors cursor-pointer shrink-0"
              >
                <span
                  className={cn(
                    "grid size-4 place-items-center rounded border transition-colors",
                    allVisibleSelected ? "border-indigo-600 bg-indigo-600 text-white" : "border-slate-300 bg-white"
                  )}
                >
                  {allVisibleSelected && <Check className="size-3" strokeWidth={3} />}
                </span>
                <span>{allVisibleSelected ? "Bỏ chọn tất cả" : `Chọn tất cả (${filteredQuestions.length})`}</span>
              </button>
            )}
          </div>

          {/* Questions list */}
          {isLoadingQuestions ? (
            <div className="flex items-center justify-center p-12 text-slate-400">
              <Loader2 className="size-6 animate-spin" />
            </div>
          ) : filteredQuestions.length === 0 ? (
            <div className="rounded-xl border border-dashed border-slate-200 p-8 text-center text-xs text-slate-500 dark:border-slate-800">
              Không tìm thấy câu hỏi phù hợp với bộ lọc hiện tại.
            </div>
          ) : (
            <div className="space-y-2.5 max-h-[620px] overflow-y-auto pr-1">
              {filteredQuestions.map((q) => {
                const id = q.question.id;
                const selected = selectedIds.has(id);
                const isReady = q.testStatus === "PUBLISHED";
                return (
                  <div
                    key={id}
                    onClick={() => toggleSelect(id)}
                    className={cn(
                      "flex items-start gap-3 rounded-xl border p-3.5 transition-all cursor-pointer text-xs",
                      selected
                        ? "border-indigo-500/60 bg-indigo-50/40 dark:border-indigo-500/40 dark:bg-indigo-950/20 shadow-2xs"
                        : "border-slate-200/80 bg-white hover:border-slate-300 hover:bg-slate-50/60 dark:border-slate-800 dark:bg-slate-800/60"
                    )}
                  >
                    <div className="mt-0.5">
                      <span
                        className={cn(
                          "grid size-4 place-items-center rounded border transition-colors",
                          selected ? "border-indigo-600 bg-indigo-600 text-white" : "border-slate-300 bg-white"
                        )}
                      >
                        {selected && <Check className="size-3" strokeWidth={3} />}
                      </span>
                    </div>

                    <div className="flex-1 min-w-0 space-y-1.5">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="font-mono text-[10px] font-bold text-slate-500">#{id}</span>
                        {q.question.skill && (
                          <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-semibold text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                            {q.question.skill}
                          </span>
                        )}
                        <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-medium text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                          {q.question.difficulty || "Medium"}
                        </span>
                        <span className="rounded bg-indigo-50 px-1.5 py-0.5 text-[10px] font-bold text-indigo-700 dark:bg-indigo-950 dark:text-indigo-300">
                          {q.question.questionType || "MCQ"}
                        </span>
                        <span
                          className={cn(
                            "rounded px-1.5 py-0.5 text-[10px] font-bold",
                            isReady
                              ? "bg-emerald-50 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300"
                              : "bg-amber-50 text-amber-700 dark:bg-amber-950 dark:text-amber-300"
                          )}
                        >
                          {isReady ? "Sẵn sàng" : "Chờ duyệt"}
                        </span>
                      </div>

                      <p className="line-clamp-2 text-slate-800 dark:text-slate-200 leading-relaxed font-medium">
                        {q.question.questionText}
                      </p>
                    </div>

                    <div className="shrink-0 text-right">
                      <span className="font-bold text-indigo-600 dark:text-indigo-400">
                        {q.question.points || 1} đ
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
