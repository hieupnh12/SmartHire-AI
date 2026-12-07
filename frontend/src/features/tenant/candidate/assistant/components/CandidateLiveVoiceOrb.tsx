import { useCallback, useEffect } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { ArrowUpRight, Loader2, Mic, MicOff, Sparkles } from "lucide-react";
import { SmartHireLogo } from "@/components/shared/SmartHireLogo";
import { useAuthStore } from "@/features/tenant/auth/stores/authStore";
import { workspaceOf } from "@/features/tenant/auth/workspace";
import { useLocale } from "@/i18n";
import { getTenantIdFromWindow } from "@/lib/tenant";
import { cn } from "@/lib/utils";
import { useCandidateAssistantLive } from "../hooks/useCandidateAssistantLive";

function isRestrictedExamOrInterviewRoute(pathname: string): boolean {
  return (
    /^\/assessments\/[^/]+\/take(?:\/|$)/.test(pathname) ||
    /^\/interviews\/\d+(?:\/|$)/.test(pathname) ||
    /^\/meet\/human\//.test(pathname) ||
    /^\/proctor-camera\//.test(pathname) ||
    /^\/(login|register|internal|recruiter|admin|invite\/accept)(?:\/|$)/.test(pathname)
  );
}

/**
 * Floating bottom-right AI Voice Assistant orb for authenticated Candidates.
 * Supports voice Q&A, personal read-only lookups, and automatic page navigation.
 * Automatically hides and disconnects inside proctored exam / interview rooms.
 */
export function CandidateLiveVoiceOrb() {
  const location = useLocation();
  const navigate = useNavigate();
  const locale = useLocale();
  const accessToken = useAuthStore((s) => s.accessToken);
  const user = useAuthStore((s) => s.user);

  const hasTenant = Boolean(getTenantIdFromWindow());
  const isCandidate = Boolean(hasTenant && accessToken && user && workspaceOf(user.role) === "CANDIDATE");
  const isRestricted = isRestrictedExamOrInterviewRoute(location.pathname);

  const handleAutoNavigate = useCallback(
    (path: string) => {
      if (!path.startsWith("/") || isRestrictedExamOrInterviewRoute(path)) return;
      navigate(path);
    },
    [navigate]
  );

  const {
    state,
    isMuted,
    micLevel,
    activeToolLabel,
    liveCaption,
    actions,
    startSession,
    stopSession,
    toggleMute,
  } = useCandidateAssistantLive(location.pathname, locale, handleAutoNavigate);

  useEffect(() => {
    if ((!isCandidate || isRestricted) && state !== "idle") {
      stopSession();
    }
  }, [isCandidate, isRestricted, state, stopSession]);

  if (!isCandidate || isRestricted) {
    return null;
  }

  const isActive = state !== "idle";

  const handleOrbClick = () => {
    if (state === "idle") {
      void startSession();
    } else {
      stopSession();
    }
  };

  const statusLabel = {
    idle: "Trợ lý AI Ứng viên",
    connecting: "Đang kết nối...",
    listening: isMuted ? "Micro đang tắt" : "Đang nghe bạn nói...",
    thinking: activeToolLabel || "Đang xử lý...",
    speaking: "Trợ lý đang trả lời...",
  }[state];

  const ringScale =
    state === "listening" && !isMuted
      ? 1 + Math.min(0.35, micLevel * 0.45)
      : state === "speaking"
        ? 1.24
        : 1.12;

  return (
    <div className="fixed bottom-5 right-6 z-50 flex flex-col items-end gap-2 pointer-events-none">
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

      {/* Live subtitle bubble when AI is speaking */}
      {isActive && liveCaption.trim().length > 0 && (
        <div className="pointer-events-auto max-w-xs rounded-2xl border border-slate-200/80 bg-white/95 px-3.5 py-2 text-xs leading-relaxed text-slate-700 shadow-md backdrop-blur-sm line-clamp-2">
          {liveCaption.trim()}
        </div>
      )}

      {/* Compact live status pill when active */}
      {isActive && (
        <div className="pointer-events-auto inline-flex items-center gap-2 rounded-full border border-slate-200/90 bg-white/95 px-3 py-1.5 text-xs font-semibold text-slate-700 shadow-md backdrop-blur-sm">
          <Sparkles className="size-3.5 text-blue-600" />
          <span>{statusLabel}</span>
          <button
            type="button"
            onClick={toggleMute}
            title={isMuted ? "Bật micro" : "Tắt micro"}
            className={cn(
              "ml-1 grid size-6 place-items-center rounded-full transition-colors",
              isMuted
                ? "bg-rose-100 text-rose-600 hover:bg-rose-200"
                : "bg-slate-100 text-slate-600 hover:bg-slate-200"
            )}
          >
            {isMuted ? <MicOff className="size-3.5" /> : <Mic className="size-3.5" />}
          </button>
        </div>
      )}

      {/* Floating Round SmartHire AI Orb */}
      <div className="group relative flex size-16 items-center justify-center pointer-events-auto">
        {!isActive && (
          <div className="pointer-events-none absolute bottom-1/2 right-[4.5rem] translate-y-1/2 whitespace-nowrap rounded-xl border border-slate-200/90 bg-white/95 px-3 py-1.5 text-xs font-medium text-slate-700 opacity-0 shadow-md backdrop-blur-sm transition-all duration-200 group-hover:opacity-100">
            Thử nói: &ldquo;Gợi ý việc Java&rdquo; • &ldquo;Mở việc đã lưu&rdquo;
          </div>
        )}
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
                      ? "bg-slate-400"
                      : "bg-emerald-400"
              )}
              style={{ transform: `scale(${ringScale})` }}
            />
          </>
        )}

        <button
          type="button"
          onClick={handleOrbClick}
          title={isActive ? "Bấm để kết thúc trò chuyện" : "Trợ lý AI Ứng viên — Bấm để nói chuyện & điều hướng"}
          aria-label={statusLabel}
          className={cn(
            "relative flex size-14 items-center justify-center rounded-full border-2 shadow-lg transition-all duration-200 hover:scale-105 active:scale-95",
            isActive
              ? "border-blue-500 bg-white ring-4 ring-blue-500/20"
              : "border-white/90 bg-white hover:border-blue-300 hover:shadow-xl"
          )}
        >
          {state === "connecting" ? (
            <Loader2 className="size-6 animate-spin text-blue-600" />
          ) : (
            <SmartHireLogo variant="icon" className="h-8 w-8 rounded-full object-contain" />
          )}
          <span
            className={cn(
              "absolute -bottom-0.5 -right-0.5 flex size-4 items-center justify-center rounded-full border-2 border-white",
              isActive
                ? isMuted
                  ? "bg-rose-500"
                  : "bg-emerald-500"
                : "bg-blue-600"
            )}
          >
            <Mic className="size-2.5 text-white" />
          </span>
        </button>
      </div>
    </div>
  );
}
