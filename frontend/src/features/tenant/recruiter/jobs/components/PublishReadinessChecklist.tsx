import { AlertTriangle, CheckCircle2, ChevronRight, ShieldAlert, XCircle } from "lucide-react";
import { Link } from "react-router-dom";
import type { PublishReadiness, PublishReadinessItem } from "@/api/types/job";
import { cn } from "@/lib/utils";

type Props = {
  readiness: PublishReadiness;
  title?: string;
  subtitle?: string;
  actionLabelMap?: Record<string, string>;
  onNavigate?: () => void;
};

export function PublishReadinessChecklist({
  readiness,
  title = "Kiểm tra điều kiện trước khi đăng tuyển",
  subtitle,
  actionLabelMap,
  onNavigate,
}: Props) {
  if (!readiness || readiness.items.length === 0) return null;

  const badgeTone = readiness.hasBlockers
    ? "bg-red-50 text-red-700 border-red-200"
    : readiness.hasWarnings
      ? "bg-amber-50 text-amber-700 border-amber-200"
      : "bg-emerald-50 text-emerald-700 border-emerald-200";

  const badgeText = readiness.hasBlockers
    ? "Chưa đủ điều kiện xuất bản"
    : readiness.hasWarnings
      ? "Có lưu ý tùy chỉnh"
      : "Sẵn sàng xuất bản";

  return (
    <section className="rounded-[var(--radius-xl)] border border-[var(--color-border-default)] bg-[var(--color-surface-card)] p-5 shadow-[0_12px_30px_rgba(59,130,246,0.05)]">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-start gap-3">
          <span
            className={cn(
              "grid size-10 shrink-0 place-items-center rounded-full",
              readiness.hasBlockers
                ? "bg-red-50 text-red-600"
                : readiness.hasWarnings
                  ? "bg-amber-50 text-amber-600"
                  : "bg-emerald-50 text-emerald-600",
            )}
          >
            {readiness.hasBlockers ? (
              <ShieldAlert className="size-5" aria-hidden="true" />
            ) : readiness.hasWarnings ? (
              <AlertTriangle className="size-5" aria-hidden="true" />
            ) : (
              <CheckCircle2 className="size-5" aria-hidden="true" />
            )}
          </span>
          <div>
            <h3 className="text-sm font-semibold text-[var(--color-on-surface)]">{title}</h3>
            {subtitle && (
              <p className="mt-0.5 text-xs text-[var(--color-on-surface-variant)]">{subtitle}</p>
            )}
          </div>
        </div>
        <span className={cn("rounded-full border px-2.5 py-1 text-xs font-semibold", badgeTone)}>
          {badgeText}
        </span>
      </div>

      <ul className="mt-4 space-y-2.5">
        {readiness.items.map((item) => (
          <ChecklistRow
            key={item.code}
            item={item}
            actionLabel={actionLabelMap?.[item.code]}
            onNavigate={onNavigate}
          />
        ))}
      </ul>
    </section>
  );
}

function ChecklistRow({
  item,
  actionLabel,
  onNavigate,
}: {
  item: PublishReadinessItem;
  actionLabel?: string;
  onNavigate?: () => void;
}) {
  const isBlocker = !item.ready && item.severity === "BLOCKER";
  const isWarning = !item.ready && item.severity === "WARNING";

  return (
    <li
      className={cn(
        "flex flex-wrap items-center justify-between gap-3 rounded-xl border px-3.5 py-2.5 text-sm",
        item.ready && "border-emerald-200/70 bg-emerald-50/40",
        isBlocker && "border-red-200 bg-red-50/60",
        isWarning && "border-amber-200 bg-amber-50/60",
      )}
    >
      <div className="flex min-w-0 flex-1 items-start gap-2.5">
        {item.ready ? (
          <CheckCircle2 className="mt-0.5 size-4 shrink-0 text-emerald-600" aria-hidden="true" />
        ) : isBlocker ? (
          <XCircle className="mt-0.5 size-4 shrink-0 text-red-600" aria-hidden="true" />
        ) : (
          <AlertTriangle className="mt-0.5 size-4 shrink-0 text-amber-600" aria-hidden="true" />
        )}
        <div className="min-w-0">
          <p className="text-sm font-medium text-[var(--color-on-surface)]">{item.message}</p>
          {!item.ready && (
            <p className="mt-0.5 text-xs text-[var(--color-on-surface-variant)]">
              {isBlocker
                ? "Bắt buộc hoàn tất trước khi đăng tuyển."
                : "Khuyến nghị kiểm tra trước khi đăng tuyển."}
            </p>
          )}
        </div>
      </div>

      {!item.ready && item.actionPath && (
        <Link
          to={item.actionPath}
          onClick={onNavigate}
          className={cn(
            "inline-flex shrink-0 items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-semibold transition-colors",
            isBlocker
              ? "bg-red-600 text-white hover:bg-red-700"
              : "border border-amber-300 bg-white text-amber-800 hover:bg-amber-50",
          )}
        >
          <span>{actionLabel ?? "Thiết lập ngay"}</span>
          <ChevronRight className="size-3.5" aria-hidden="true" />
        </Link>
      )}
    </li>
  );
}

