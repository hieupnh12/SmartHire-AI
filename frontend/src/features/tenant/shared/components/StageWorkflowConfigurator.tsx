import { useMemo, useState } from "react";
import { ArrowDown, ArrowUp, Eye, EyeOff, GripVertical, Lock, Sparkles } from "lucide-react";
import type { RecruitmentStageCode, StageItemInput } from "@/api/types/job";
import { useT } from "@/i18n";
import { cn } from "@/lib/utils";

export const STAGE_CATALOG: Array<{
  stageCode: RecruitmentStageCode;
  defaultLabel: string;
  description: string;
  locked: boolean;
  terminal: boolean;
}> = [
  {
    stageCode: "APPLIED",
    defaultLabel: "Nộp hồ sơ (New)",
    description: "Ứng viên nộp đơn và dừng ở trạng thái Mới.",
    locked: true,
    terminal: false,
  },
  {
    stageCode: "SCREENING",
    defaultLabel: "Sàng lọc CV",
    description: "Bắt buộc ở mọi vị trí: AI chấm điểm khớp JD hoặc nhà tuyển dụng duyệt hồ sơ.",
    locked: true,
    terminal: false,
  },
  {
    stageCode: "ASSESSMENT",
    defaultLabel: "Bài kiểm tra kỹ thuật (Test)",
    description: "Bài thi trắc nghiệm, tự luận hoặc lập trình.",
    locked: false,
    terminal: false,
  },
  {
    stageCode: "INTERVIEW",
    defaultLabel: "Phỏng vấn AI",
    description: "Ứng viên phỏng vấn hội thoại tự động cùng AI.",
    locked: false,
    terminal: false,
  },
  {
    stageCode: "HUMAN_INTERVIEW",
    defaultLabel: "Phỏng vấn trực tiếp",
    description: "Lên lịch và đánh giá cùng hội đồng tuyển dụng.",
    locked: false,
    terminal: false,
  },
  {
    stageCode: "OFFER",
    defaultLabel: "Gửi Offer",
    description: "Nhà tuyển dụng gửi thư mời nhận việc để ứng viên phản hồi.",
    locked: true,
    terminal: false,
  },
  {
    stageCode: "HIRED",
    defaultLabel: "Trúng tuyển (Hired)",
    description: "Ứng viên chấp nhận Offer và hoàn tất tuyển dụng.",
    locked: true,
    terminal: true,
  },
];

const MIDDLE_CODES = new Set<RecruitmentStageCode>([
  "ASSESSMENT",
  "INTERVIEW",
  "HUMAN_INTERVIEW",
]);

export function normalizeStageInputs(raw?: StageItemInput[] | null): StageItemInput[] {
  const byCode = new Map((raw ?? []).map((item) => [item.stageCode, item]));
  const middle = STAGE_CATALOG.filter((def) => MIDDLE_CODES.has(def.stageCode))
    .map((def, idx) => ({
      stageCode: def.stageCode,
      sortOrder: byCode.get(def.stageCode)?.sortOrder ?? idx + 2,
      active: byCode.get(def.stageCode)?.active ?? true,
    }))
    .sort((a, b) => a.sortOrder - b.sortOrder);

  return [
    { stageCode: "APPLIED", sortOrder: 0, active: true },
    { stageCode: "SCREENING", sortOrder: 1, active: true },
    ...middle.map((item, idx) => ({ stageCode: item.stageCode, sortOrder: idx + 2, active: item.active })),
    { stageCode: "OFFER", sortOrder: middle.length + 2, active: true },
    { stageCode: "HIRED", sortOrder: middle.length + 3, active: true },
  ];
}

export function stageLabel(stageCode: RecruitmentStageCode, t: ReturnType<typeof useT>): string {
  const key = `recruiter.ops.jobs.stagesPanel.stageNames.${stageCode}`;
  const label = t(key);
  if (label !== key) return label;
  return STAGE_CATALOG.find((item) => item.stageCode === stageCode)?.defaultLabel ?? stageCode;
}

type Props = {
  value: StageItemInput[];
  onChange: (next: StageItemInput[]) => void;
  editable: boolean;
  readOnlyNotice?: string;
  aiInterviewQuotaAvailable?: boolean;
};

export function StageWorkflowConfigurator({
  value,
  onChange,
  editable,
  readOnlyNotice,
  aiInterviewQuotaAvailable = true,
}: Props) {
  const t = useT();
  const [dragIndex, setDragIndex] = useState<number | null>(null);

  const normalized = useMemo(() => normalizeStageInputs(value), [value]);
  const middleRows = useMemo(
    () => normalized.filter((item) => MIDDLE_CODES.has(item.stageCode)),
    [normalized],
  );

  const commitMiddle = (nextMiddle: StageItemInput[]) => {
    onChange([
      { stageCode: "APPLIED", sortOrder: 0, active: true },
      { stageCode: "SCREENING", sortOrder: 1, active: true },
      ...nextMiddle.map((item, idx) => ({ stageCode: item.stageCode, sortOrder: idx + 2, active: item.active })),
      { stageCode: "OFFER", sortOrder: nextMiddle.length + 2, active: true },
      { stageCode: "HIRED", sortOrder: nextMiddle.length + 3, active: true },
    ]);
  };

  const toggleActive = (code: RecruitmentStageCode) => {
    commitMiddle(middleRows.map((item) => (item.stageCode === code ? { ...item, active: !item.active } : item)));
  };

  const moveMiddle = (from: number, to: number) => {
    if (from === to || to < 0 || to >= middleRows.length) return;
    const next = [...middleRows];
    const [moved] = next.splice(from, 1);
    next.splice(to, 0, moved);
    commitMiddle(next);
  };

  if (!editable) {
    return (
      <div className="space-y-3">
        {readOnlyNotice && (
          <p className="text-xs text-[var(--color-on-surface-variant)]">{readOnlyNotice}</p>
        )}
        <ol className="flex flex-wrap items-center gap-2 text-xs">
          {normalized.map((stage, index) => (
            <li
              key={stage.stageCode}
              className={cn(
                "inline-flex items-center gap-1.5 rounded-lg border border-[var(--color-border-default)] bg-[var(--color-surface-card)] px-3 py-1.5 font-medium",
                !stage.active && "opacity-45 line-through",
              )}
            >
              <span className="font-bold text-brand-primary">{index + 1}.</span>
              <span>{stageLabel(stage.stageCode, t)}</span>
            </li>
          ))}
        </ol>
      </div>
    );
  }

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-1.5 rounded-xl border border-[var(--color-border-default)] bg-[var(--color-surface-alt)] px-3 py-2 text-xs">
        <span className="font-semibold text-[var(--color-on-surface-variant)]">Luồng áp dụng:</span>
        {normalized
          .filter((item) => item.active)
          .map((item, idx, arr) => (
            <span key={item.stageCode} className="inline-flex items-center gap-1.5 font-medium text-[var(--color-on-surface)]">
              <span className="rounded-md bg-white px-2 py-0.5 shadow-2xs border border-[var(--color-border-default)]">
                {stageLabel(item.stageCode, t)}
              </span>
              {idx < arr.length - 1 && <span className="text-slate-400">→</span>}
            </span>
          ))}
      </div>

      <ul className="space-y-2">
        {normalized.map((row, index) => {
          const meta = STAGE_CATALOG.find((c) => c.stageCode === row.stageCode)!;
          const isMiddle = MIDDLE_CODES.has(row.stageCode);
          const middleIndex = isMiddle ? middleRows.findIndex((m) => m.stageCode === row.stageCode) : -1;

          return (
            <li
              key={row.stageCode}
              draggable={isMiddle}
              onDragStart={() => isMiddle && setDragIndex(middleIndex)}
              onDragOver={(event) => {
                if (!isMiddle || dragIndex === null) return;
                event.preventDefault();
              }}
              onDrop={(event) => {
                event.preventDefault();
                if (!isMiddle || dragIndex === null || middleIndex < 0) return;
                moveMiddle(dragIndex, middleIndex);
                setDragIndex(null);
              }}
              onDragEnd={() => setDragIndex(null)}
              className={cn(
                "flex flex-wrap items-center gap-3 rounded-xl border border-[var(--color-border-default)] bg-[var(--color-surface-card)] p-3 transition-opacity",
                !row.active && "opacity-60 bg-[var(--color-surface-alt)]",
                isMiddle && "cursor-grab active:cursor-grabbing",
              )}
            >
              <span className="grid size-8 shrink-0 place-items-center rounded-lg bg-[var(--color-primary-soft)] text-xs font-bold text-brand-primary">
                {index + 1}
              </span>
              {isMiddle ? (
                <GripVertical className="size-4 shrink-0 text-[var(--color-on-surface-variant)]" aria-hidden="true" />
              ) : (
                <Lock className="size-4 shrink-0 text-[var(--color-outline)]" aria-hidden="true" />
              )}
              <div className="min-w-[12rem] flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-sm font-semibold text-[var(--color-on-surface)]">
                    {stageLabel(row.stageCode, t)}
                  </span>
                  {row.stageCode === "INTERVIEW" && row.active && !aiInterviewQuotaAvailable && (
                    <span className="inline-flex items-center gap-1 rounded-full bg-amber-50 px-2 py-0.5 text-[11px] font-medium text-amber-800 border border-amber-200">
                      <Sparkles className="size-3" aria-hidden="true" />
                      Gói cước hiện tại chưa mở hạn mức AI Interview
                    </span>
                  )}
                </div>
                <p className="text-xs text-[var(--color-on-surface-variant)]">{meta.description}</p>
              </div>

              {meta.locked ? (
                <span className="rounded-full bg-[var(--color-primary-soft)] px-2.5 py-1 text-xs font-semibold text-brand-primary">
                  {meta.terminal ? "Cố định (Kết thúc)" : "Cố định (Bắt buộc)"}
                </span>
              ) : (
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    disabled={middleIndex <= 0}
                    onClick={() => moveMiddle(middleIndex, middleIndex - 1)}
                    aria-label="Di chuyển lên"
                    className="grid size-8 place-items-center rounded-lg border border-[var(--color-border-default)] text-slate-600 hover:bg-slate-50 disabled:opacity-35"
                  >
                    <ArrowUp className="size-3.5" aria-hidden="true" />
                  </button>
                  <button
                    type="button"
                    disabled={middleIndex < 0 || middleIndex >= middleRows.length - 1}
                    onClick={() => moveMiddle(middleIndex, middleIndex + 1)}
                    aria-label="Di chuyển xuống"
                    className="grid size-8 place-items-center rounded-lg border border-[var(--color-border-default)] text-slate-600 hover:bg-slate-50 disabled:opacity-35"
                  >
                    <ArrowDown className="size-3.5" aria-hidden="true" />
                  </button>
                  <button
                    type="button"
                    onClick={() => toggleActive(row.stageCode)}
                    aria-pressed={row.active}
                    className={cn(
                      "inline-flex min-h-8 items-center gap-1.5 rounded-lg border px-2.5 text-xs font-semibold transition-colors",
                      row.active
                        ? "border-emerald-200 bg-emerald-50 text-emerald-700 hover:bg-emerald-100"
                        : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50",
                    )}
                  >
                    {row.active ? (
                      <>
                        <Eye className="size-3.5" aria-hidden="true" />
                        Đang bật
                      </>
                    ) : (
                      <>
                        <EyeOff className="size-3.5" aria-hidden="true" />
                        Đã tắt
                      </>
                    )}
                  </button>
                </div>
              )}
            </li>
          );
        })}
      </ul>
    </div>
  );
}

