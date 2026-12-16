import { useState } from "react";
import { ChevronLeft, ChevronRight, ChevronsLeft, ChevronsRight, Loader2 } from "lucide-react";
import { useT } from "@/i18n";
import { cn } from "@/lib/utils";

export const SUBMISSIONS_PAGE_SIZE_OPTIONS = [10, 20, 50, 100] as const;

function getPaginationItems(current: number, total: number): (number | "ellipsis-start" | "ellipsis-end")[] {
  if (total <= 7) {
    return Array.from({ length: total }, (_, i) => i + 1);
  }
  const showStartEllipsis = current > 4;
  const showEndEllipsis = current < total - 3;
  if (!showStartEllipsis && showEndEllipsis) {
    return [1, 2, 3, 4, 5, "ellipsis-end", total];
  }
  if (showStartEllipsis && !showEndEllipsis) {
    return [1, "ellipsis-start", total - 4, total - 3, total - 2, total - 1, total];
  }
  return [1, "ellipsis-start", current - 1, current, current + 1, "ellipsis-end", total];
}

export function AssessmentSubmissionsPagination({
  totalItems,
  startIndex,
  pageSize,
  safePage,
  pageCount,
  isFetching,
  isTransitioning,
  onGoToPage,
}: {
  totalItems: number;
  startIndex: number;
  pageSize: number;
  safePage: number;
  pageCount: number;
  isFetching: boolean;
  isTransitioning: boolean;
  onGoToPage: (nextPage: number, nextSize?: number) => void;
}) {
  const t = useT();
  const [jumpVal, setJumpVal] = useState("");
  const pageItems = getPaginationItems(safePage, pageCount);

  return (
    <div
      className={cn(
        "flex flex-col gap-3 border-t border-slate-100 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-900/40 px-4 py-3 sm:px-6 lg:flex-row lg:items-center lg:justify-between transition-opacity",
        isTransitioning && "opacity-50 pointer-events-none",
      )}
    >
      {/* Nhóm 1: Thông tin Dữ liệu */}
      <div className="flex items-center gap-2 text-xs sm:text-[13px] text-slate-600 dark:text-slate-400">
        <p>
          {t("recruiter.assessments.common.pagination.showing")}{" "}
          <strong className="font-semibold text-slate-900 dark:text-slate-100">
            {totalItems > 0 ? startIndex + 1 : 0}–{Math.min(startIndex + pageSize, totalItems)}
          </strong>{" "}
          {t("recruiter.assessments.common.pagination.of")}{" "}
          <strong className="font-semibold text-slate-900 dark:text-slate-100">{totalItems}</strong>{" "}
          {t("recruiter.assessments.submissions.attemptsCountUnit")}
        </p>
        <span className="text-slate-300 dark:text-slate-700">·</span>
        <span className="tabular-nums">
          {t("recruiter.assessments.common.pagination.pageOf", { current: safePage, total: pageCount })}
        </span>
        {isFetching && (
          <span className="inline-flex items-center gap-1 text-[11px] font-medium text-brand-primary ml-1" role="status">
            <Loader2 className="size-3.5 animate-spin" aria-hidden="true" />
            <span className="hidden sm:inline">{t("recruiter.assessments.common.loadingEllipsis")}</span>
          </span>
        )}
      </div>

      {/* Nhóm 2: Chọn số bản ghi / trang */}
      <div className="flex items-center justify-start lg:justify-center">
        <label className="flex items-center gap-1.5 text-xs sm:text-[13px] text-slate-600 dark:text-slate-400">
          <span>{t("recruiter.assessments.common.pagination.showing")}</span>
          <select
            aria-label={t("recruiter.assessments.submissions.perPageAria")}
            value={pageSize}
            onChange={(e) => onGoToPage(1, Number(e.target.value))}
            className="h-8 rounded-lg border border-slate-200 bg-white px-2 text-xs sm:text-[13px] font-semibold text-slate-800 shadow-2xs outline-none transition-colors hover:border-brand-primary focus:border-brand-primary focus:ring-2 focus:ring-brand-primary/20 cursor-pointer dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
          >
            {SUBMISSIONS_PAGE_SIZE_OPTIONS.map((size) => (
              <option key={size} value={size}>
                {t("recruiter.assessments.common.pagination.perPage", { size })}
              </option>
            ))}
          </select>
        </label>
      </div>

      {/* Nhóm 3 & 4: Điều hướng & Nhảy trang */}
      <div className="flex flex-wrap items-center gap-2 lg:justify-end">
        <nav className="flex items-center gap-1" aria-label={t("recruiter.assessments.submissions.paginationAria")}>
          <button
            type="button"
            aria-label={t("recruiter.assessments.common.pagination.firstPage")}
            title={t("recruiter.assessments.common.pagination.firstPageTitle")}
            disabled={safePage === 1}
            onClick={() => onGoToPage(1)}
            className="grid size-8 place-items-center rounded-lg border border-slate-200 bg-white text-slate-600 shadow-2xs transition-colors hover:border-brand-primary hover:bg-brand-primary/5 hover:text-brand-primary disabled:cursor-not-allowed disabled:opacity-40 cursor-pointer dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300"
          >
            <ChevronsLeft className="size-4" aria-hidden="true" />
          </button>
          <button
            type="button"
            aria-label={t("recruiter.assessments.common.pagination.prevPage")}
            title={t("recruiter.assessments.common.pagination.prevPage")}
            disabled={safePage === 1}
            onClick={() => onGoToPage(safePage - 1)}
            className="grid size-8 place-items-center rounded-lg border border-slate-200 bg-white text-slate-600 shadow-2xs transition-colors hover:border-brand-primary hover:bg-brand-primary/5 hover:text-brand-primary disabled:cursor-not-allowed disabled:opacity-40 cursor-pointer dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300"
          >
            <ChevronLeft className="size-4" aria-hidden="true" />
          </button>

          {pageItems.map((item, idx) => {
            if (typeof item === "string") {
              return (
                <span
                  key={`${item}-${idx}`}
                  className="grid size-8 place-items-center text-xs text-slate-400 select-none dark:text-slate-500"
                  aria-hidden="true"
                >
                  …
                </span>
              );
            }
            const isActive = item === safePage;
            return (
              <button
                key={item}
                type="button"
                aria-label={t("recruiter.assessments.common.pagination.pageNumberAria", { page: item })}
                aria-current={isActive ? "page" : undefined}
                onClick={() => onGoToPage(item)}
                className={cn(
                  "grid size-8 place-items-center rounded-lg text-xs font-semibold transition-all cursor-pointer",
                  isActive
                    ? "bg-brand-primary text-white shadow-xs font-bold"
                    : "border border-slate-200 bg-white text-slate-700 hover:border-brand-primary hover:bg-brand-primary/5 hover:text-brand-primary dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300 dark:hover:border-brand-primary",
                )}
              >
                {item}
              </button>
            );
          })}

          <button
            type="button"
            aria-label={t("recruiter.assessments.common.pagination.nextPage")}
            title={t("recruiter.assessments.common.pagination.nextPage")}
            disabled={safePage >= pageCount}
            onClick={() => onGoToPage(safePage + 1)}
            className="grid size-8 place-items-center rounded-lg border border-slate-200 bg-white text-slate-600 shadow-2xs transition-colors hover:border-brand-primary hover:bg-brand-primary/5 hover:text-brand-primary disabled:cursor-not-allowed disabled:opacity-40 cursor-pointer dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300"
          >
            <ChevronRight className="size-4" aria-hidden="true" />
          </button>
          <button
            type="button"
            aria-label={t("recruiter.assessments.common.pagination.lastPage")}
            title={t("recruiter.assessments.common.pagination.lastPageTitle", { total: pageCount })}
            disabled={safePage >= pageCount}
            onClick={() => onGoToPage(pageCount)}
            className="grid size-8 place-items-center rounded-lg border border-slate-200 bg-white text-slate-600 shadow-2xs transition-colors hover:border-brand-primary hover:bg-brand-primary/5 hover:text-brand-primary disabled:cursor-not-allowed disabled:opacity-40 cursor-pointer dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300"
          >
            <ChevronsRight className="size-4" aria-hidden="true" />
          </button>
        </nav>

        <div className="hidden h-4 w-px bg-slate-300 sm:block dark:bg-slate-700" />

        <form
          onSubmit={(e) => {
            e.preventDefault();
            const target = parseInt(jumpVal, 10);
            if (!Number.isNaN(target)) {
              onGoToPage(target);
              setJumpVal("");
            }
          }}
          className="flex items-center gap-1.5 text-xs sm:text-[13px] text-slate-600 dark:text-slate-400"
        >
          <label htmlFor="submission-jump-page" className="whitespace-nowrap">
            {t("recruiter.assessments.common.pagination.goTo")}
          </label>
          <input
            id="submission-jump-page"
            type="number"
            min={1}
            max={pageCount}
            value={jumpVal}
            onChange={(e) => setJumpVal(e.target.value)}
            placeholder={String(safePage)}
            aria-label={t("recruiter.assessments.common.pagination.jumpInputAria")}
            className="h-8 w-14 rounded-lg border border-slate-200 bg-white px-2 text-center text-xs sm:text-[13px] font-semibold text-slate-800 shadow-2xs outline-none transition-colors hover:border-brand-primary focus:border-brand-primary focus:ring-2 focus:ring-brand-primary/20 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
          />
          <span>{t("recruiter.assessments.common.pagination.pageWord")}</span>
          <button
            type="submit"
            disabled={!jumpVal || Number(jumpVal) < 1 || Number(jumpVal) > pageCount}
            className="h-8 rounded-lg border border-slate-200 bg-white px-2.5 text-xs sm:text-[13px] font-semibold text-slate-700 shadow-2xs transition-colors hover:border-brand-primary hover:bg-brand-primary/5 hover:text-brand-primary disabled:cursor-not-allowed disabled:opacity-40 cursor-pointer dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300"
          >
            {t("recruiter.assessments.common.pagination.goBtn")}
          </button>
        </form>
      </div>
    </div>
  );
}

