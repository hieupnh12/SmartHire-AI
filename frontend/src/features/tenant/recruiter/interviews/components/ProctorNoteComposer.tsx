import { useState, type FormEvent } from "react";
import { MessageSquareShare, Send } from "lucide-react";
import { toast } from "@/stores/toastStore";
import { cn } from "@/lib/utils";

const QUICK_PROCTOR_NOTES = [
  "Chỉnh góc máy thấy rõ 2 tay & màn hình",
  "Camera bị ngược sáng / mờ",
  "Giữ khoảng cách xa hơn",
  "Kiểm tra lại micro",
] as const;

type Props = {
  disabled: boolean;
  onSend: (message: string) => boolean;
  compact?: boolean;
};

/**
 * Quick-note bar for proctors to send real-time angle/setup reminders
 * to the candidate's secondary camera screen via WebSocket.
 */
export function ProctorNoteComposer({ disabled, onSend, compact = false }: Props) {
  const [text, setText] = useState("");
  const [lastSent, setLastSent] = useState<string | null>(null);

  const dispatchNote = (message: string) => {
    const trimmed = message.trim();
    if (!trimmed) return;
    if (disabled) {
      toast.warning("Ứng viên chưa mở camera để nhận nhắc nhở.");
      return;
    }
    const ok = onSend(trimmed);
    if (!ok) {
      toast.error("Không thể gửi nhắc nhở. Vui lòng kiểm tra kết nối.");
      return;
    }
    setLastSent(trimmed);
    setText("");
    toast.success("Đã gửi nhắc nhở tới màn hình camera ứng viên.");
  };

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    dispatchNote(text);
  };

  return (
    <div
      className={cn(
        "rounded-xl border border-slate-200/80 bg-slate-50/70 dark:border-slate-800 dark:bg-slate-800/40",
        compact ? "p-2.5 space-y-2" : "p-3 space-y-2.5",
      )}
    >
      <div className="flex items-center justify-between gap-2">
        <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-slate-700 dark:text-slate-300">
          <MessageSquareShare className="size-3.5 text-[var(--color-primary)]" />
          Nhắc nhở góc quay / thiết bị
        </span>
        {disabled && (
          <span className="text-[10px] text-slate-400">Chờ camera kết nối</span>
        )}
      </div>

      <div className="flex flex-wrap gap-1.5">
        {QUICK_PROCTOR_NOTES.map((preset) => (
          <button
            key={preset}
            type="button"
            disabled={disabled}
            onClick={() => dispatchNote(preset)}
            className={cn(
              "rounded-lg border px-2 py-1 text-[10px] font-medium transition-colors text-left",
              disabled
                ? "border-slate-200 bg-white/50 text-slate-400 cursor-not-allowed dark:border-slate-700 dark:bg-slate-900/40"
                : "border-slate-200 bg-white text-slate-700 hover:border-[var(--color-primary)]/40 hover:bg-[var(--color-primary-subtle)] hover:text-[var(--color-primary-hover)] cursor-pointer dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200",
            )}
          >
            {preset}
          </button>
        ))}
      </div>

      <form onSubmit={handleSubmit} className="flex items-center gap-1.5">
        <input
          type="text"
          maxLength={200}
          disabled={disabled}
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder="Nhập lời nhắn nhanh cho ứng viên…"
          className="h-8 flex-1 rounded-lg border border-slate-200 bg-white px-2.5 text-xs text-slate-800 placeholder:text-slate-400 focus:border-[var(--color-primary)] focus:outline-none disabled:cursor-not-allowed disabled:opacity-60 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
        />
        <button
          type="submit"
          disabled={disabled || !text.trim()}
          aria-label="Gửi nhắc nhở"
          className="inline-flex h-8 items-center gap-1 rounded-lg bg-[var(--color-primary)] px-2.5 text-xs font-semibold text-white hover:opacity-95 disabled:cursor-not-allowed disabled:opacity-50 cursor-pointer shrink-0"
        >
          <Send className="size-3.5" />
          {!compact && <span>Gửi</span>}
        </button>
      </form>

      {lastSent && (
        <p className="text-[10px] text-emerald-700 dark:text-emerald-400 truncate">
          Đã gửi gần nhất: “{lastSent}”
        </p>
      )}
    </div>
  );
}
