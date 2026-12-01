import { Clock3, ExternalLink, MonitorPlay, VideoOff } from "lucide-react";
import { formatDateTime, useLocale } from "@/i18n";

type Props = {
  url?: string | null;
  durationSeconds?: number | null;
  uploadedAt?: string | null;
  title?: string;
  emptyMessage?: string;
};

function formatDuration(seconds: number | null | undefined): string | null {
  if (seconds == null || seconds <= 0) return null;
  const mins = Math.floor(seconds / 60);
  const secs = seconds % 60;
  return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
}

export function ScreenRecordingPlayer({
  url,
  durationSeconds,
  uploadedAt,
  title = "Video quay màn hình ứng viên",
  emptyMessage = "Chưa có video quay màn hình cho phiên này.",
}: Props) {
  const locale = useLocale();
  const formattedDuration = formatDuration(durationSeconds);

  if (!url) {
    return (
      <section className="rounded-2xl border border-dashed border-slate-200 bg-slate-50/60 p-5 text-center dark:border-slate-800 dark:bg-slate-900/40">
        <VideoOff className="mx-auto size-6 text-slate-400" aria-hidden="true" />
        <p className="mt-2 text-xs font-medium text-slate-500 dark:text-slate-400">{emptyMessage}</p>
      </section>
    );
  }

  return (
    <section className="space-y-3 rounded-2xl border border-slate-200/80 bg-white p-4 shadow-2xs dark:border-slate-800 dark:bg-slate-900">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3 dark:border-slate-800">
        <div className="flex items-center gap-2.5">
          <span className="grid size-8 place-items-center rounded-xl bg-blue-50 text-[var(--color-primary)] border border-blue-100 dark:bg-blue-950/50 dark:border-blue-900/50">
            <MonitorPlay className="size-4" aria-hidden="true" />
          </span>
          <div>
            <h3 className="text-xs font-bold text-slate-900 dark:text-slate-100">{title}</h3>
            {uploadedAt && (
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                Lưu lúc {formatDateTime(uploadedAt, undefined, locale)}
              </p>
            )}
          </div>
        </div>

        <div className="flex items-center gap-2">
          {formattedDuration && (
            <span className="inline-flex items-center gap-1 rounded-full bg-slate-100 px-2.5 py-0.5 text-[11px] font-semibold tabular-nums text-slate-700 dark:bg-slate-800 dark:text-slate-300">
              <Clock3 className="size-3 text-slate-500" aria-hidden="true" />
              {formattedDuration}
            </span>
          )}
          <a
            href={url}
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 transition-colors"
          >
            <ExternalLink className="size-3" aria-hidden="true" />
            Mở tab mới
          </a>
        </div>
      </div>

      <video
        controls
        preload="metadata"
        playsInline
        src={url}
        className="max-h-[480px] w-full rounded-xl border border-slate-200/80 bg-slate-950 dark:border-slate-800"
      >
        Trình duyệt của bạn không hỗ trợ phát video trực tiếp.
      </video>
    </section>
  );
}
