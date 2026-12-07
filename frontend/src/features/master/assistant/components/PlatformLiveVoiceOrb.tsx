import { useLocation, useNavigate } from "react-router-dom";
import { Loader2, Mic, MicOff, ArrowUpRight } from "lucide-react";
import { SmartHireLogo } from "@/components/shared/SmartHireLogo";
import { useLocale } from "@/i18n";
import { cn } from "@/lib/utils";
import { usePlatformAssistantLive } from "../hooks/usePlatformAssistantLive";

/**
 * Floating bottom-right SmartHire logo orb for instant 1-click Live Voice conversation.
 * - Click while idle: immediately starts Gemini Live Voice session.
 * - While active: displays pulsing rings + bouncing audio equalizer bars so the admin
 *   knows the conversation is live.
 * - Click again while active: ends the conversation.
 */
export function PlatformLiveVoiceOrb() {
  const location = useLocation();
  const navigate = useNavigate();
  const locale = useLocale();

  const {
    state,
    isMuted,
    micLevel,
    activeToolLabel,
    actions,
    startSession,
    stopSession,
    toggleMute,
  } = usePlatformAssistantLive(location.pathname, locale);

  const isActive = state !== "idle";

  const handleOrbClick = () => {
    if (state === "idle") {
      void startSession();
    } else {
      stopSession();
    }
  };

  const statusLabel = {
    idle: "Trò chuyện với Trợ lý AI",
    connecting: "Đang kết nối...",
    listening: isMuted ? "Micro đang tắt" : "Đang nghe...",
    thinking: activeToolLabel || "Đang tra cứu...",
    speaking: "Trợ lý đang nói...",
  }[state];

  const ringScale =
    state === "listening" && !isMuted
      ? 1 + Math.min(0.35, micLevel * 0.45)
      : state === "speaking"
        ? 1.24
        : 1.12;

  return (
    <div className="fixed bottom-4 right-6 z-50 flex flex-col items-end gap-2 pointer-events-none">
      {/* Quick navigation chips surfaced by AI tools during active call */}
      {isActive && actions.length > 0 && (
        <div className="flex flex-wrap justify-end gap-1.5 max-w-xs pointer-events-auto animate-in fade-in slide-in-from-bottom-2 duration-200">
          {actions.slice(0, 3).map((action) => (
            <button
              key={action.path}
              type="button"
              onClick={() => navigate(action.path)}
              className="inline-flex items-center gap-1 rounded-full border border-blue-200 bg-white/95 px-3 py-1 text-xs font-semibold text-blue-700 shadow-md backdrop-blur-sm transition-all hover:-translate-y-0.5 hover:bg-blue-50"
            >
              <span>{action.label}</span>
              <ArrowUpRight className="size-3.5" />
            </button>
          ))}
        </div>
      )}

      {/* Floating Round Logo Orb */}
      <div className="relative flex size-16 items-center justify-center pointer-events-auto">
        {/* Outer pulsing halo when active */}
        {isActive && (
          <>
            <span
              className={cn(
                "absolute inset-0 rounded-full opacity-35 animate-ping",
                state === "speaking"
                  ? "bg-indigo-500"
                  : state === "thinking"
                    ? "bg-blue-500"
                    : state === "connecting"
                      ? "bg-amber-400"
                      : isMuted
                        ? "bg-slate-400"
                        : "bg-emerald-500"
              )}
            />
            <span
              className={cn(
                "absolute inset-0 rounded-full opacity-30 transition-transform duration-150",
                state === "speaking"
                  ? "bg-indigo-400"
                  : state === "thinking"
                    ? "bg-blue-400"
                    : isMuted
                      ? "bg-slate-300"
                      : "bg-emerald-400"
              )}
              style={{ transform: `scale(${ringScale})` }}
            />
          </>
        )}

        <button
          type="button"
          onClick={handleOrbClick}
          aria-label={isActive ? "Dừng trò chuyện với Mimi" : "Bấm để trò chuyện với Mimi"}
          title={
            isActive
              ? `${statusLabel} — Bấm để kết thúc`
              : "Bấm để trò chuyện trực tiếp với Mimi"
          }
          className={cn(
            "group relative z-10 flex size-14 items-center justify-center rounded-full bg-white shadow-[0_10px_28px_-4px_rgba(37,99,235,0.35),0_4px_12px_-2px_rgba(15,23,42,0.12)] ring-2 transition-all duration-200 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-blue-300",
            !isActive && "ring-blue-500/30 hover:-translate-y-1 hover:scale-105 hover:ring-blue-500/70 hover:shadow-[0_16px_32px_-4px_rgba(37,99,235,0.45)]",
            isActive && state === "listening" && !isMuted && "ring-emerald-500 animate-bounce [animation-duration:1.6s]",
            isActive && state === "speaking" && "ring-indigo-600 animate-bounce [animation-duration:0.9s]",
            isActive && state === "thinking" && "ring-blue-500 animate-pulse",
            isActive && state === "connecting" && "ring-amber-400",
            isActive && state === "listening" && isMuted && "ring-slate-400"
          )}
        >
          {state === "connecting" ? (
            <Loader2 className="size-7 animate-spin text-amber-500" />
          ) : (
            <SmartHireLogo variant="icon" className="h-8 w-8 rounded-full object-contain" />
          )}

          {/* Small live status dot on corner of orb */}
          <span
            className={cn(
              "absolute -bottom-0.5 -right-0.5 flex size-4 items-center justify-center rounded-full border-2 border-white shadow-xs",
              !isActive && "bg-blue-600",
              isActive && state === "listening" && !isMuted && "bg-emerald-500",
              isActive && state === "speaking" && "bg-indigo-600",
              isActive && state === "thinking" && "bg-blue-500",
              isActive && state === "connecting" && "bg-amber-400",
              isActive && state === "listening" && isMuted && "bg-slate-400"
            )}
          />
        </button>
      </div>

      {/* Compact live status pill + mute toggle below the orb when conversing */}
      {isActive && (
        <div className="flex items-center gap-2 rounded-full border border-slate-200/90 bg-white/95 pl-3 pr-1.5 py-1 shadow-lg backdrop-blur-md pointer-events-auto animate-in fade-in zoom-in-95 duration-200">
          {/* Bouncing equalizer bars */}
          <div className="flex items-end gap-[3px] h-3.5" aria-hidden="true">
            <span
              className={cn(
                "w-[3px] rounded-full transition-all",
                state === "speaking"
                  ? "bg-indigo-600 animate-bounce [animation-duration:0.55s] h-3.5"
                  : state === "thinking"
                    ? "bg-blue-500 animate-bounce [animation-duration:0.8s] h-2.5"
                    : isMuted
                      ? "bg-slate-300 h-1.5"
                      : "bg-emerald-500 animate-bounce [animation-duration:0.65s] h-3"
              )}
            />
            <span
              className={cn(
                "w-[3px] rounded-full transition-all",
                state === "speaking"
                  ? "bg-indigo-500 animate-bounce [animation-delay:0.12s] [animation-duration:0.5s] h-3.5"
                  : state === "thinking"
                    ? "bg-blue-400 animate-bounce [animation-delay:0.15s] [animation-duration:0.8s] h-3.5"
                    : isMuted
                      ? "bg-slate-300 h-1.5"
                      : "bg-emerald-400 animate-bounce [animation-delay:0.15s] [animation-duration:0.6s] h-3.5"
              )}
            />
            <span
              className={cn(
                "w-[3px] rounded-full transition-all",
                state === "speaking"
                  ? "bg-violet-500 animate-bounce [animation-delay:0.24s] [animation-duration:0.58s] h-3"
                  : state === "thinking"
                    ? "bg-cyan-500 animate-bounce [animation-delay:0.3s] [animation-duration:0.8s] h-2.5"
                    : isMuted
                      ? "bg-slate-300 h-1.5"
                      : "bg-teal-500 animate-bounce [animation-delay:0.28s] [animation-duration:0.7s] h-2.5"
              )}
            />
          </div>

          <span className="max-w-[180px] truncate text-xs font-semibold text-slate-700">
            {statusLabel}
          </span>

          {state !== "connecting" && (
            <button
              type="button"
              onClick={toggleMute}
              title={isMuted ? "Bật micro" : "Tắt tiếng micro"}
              className={cn(
                "flex size-6 items-center justify-center rounded-full transition-colors",
                isMuted
                  ? "bg-amber-100 text-amber-700 hover:bg-amber-200"
                  : "bg-slate-100 text-slate-600 hover:bg-slate-200"
              )}
            >
              {isMuted ? <MicOff className="size-3.5" /> : <Mic className="size-3.5" />}
            </button>
          )}
        </div>
      )}
    </div>
  );
}
