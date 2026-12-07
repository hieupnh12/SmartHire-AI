import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { Expand, TriangleAlert } from "lucide-react";
import { assessmentApi } from "@/api/tenant/assessmentApi";
import { Button } from "@/components/ux/Button";
import { useAuthStore } from "@/features/tenant/auth/stores/authStore";
import { useT } from "@/i18n";
import { toast } from "@/stores/toastStore";
import type { ProctorSession } from "@/features/tenant/candidate/interviews/utils/proctorDevices";
import { expandExamToScreen, examIsFullscreen } from "../utils/examFullscreen";
import { watchFacePresence, type FacePresenceStatus } from "../utils/facePresence";

const MAX_VIOLATIONS = 3;
const EXAM_ROOT_ID = "exam-room-root";
const TAB_EXIT_DEBOUNCE_MS = 800;

type KeyboardLockNavigator = Navigator & {
  keyboard?: {
    lock?: (keyCodes?: string[]) => Promise<void>;
    unlock?: () => void;
  };
};

async function acquireKeyboardLock() {
  const kb = (navigator as KeyboardLockNavigator).keyboard;
  if (!kb?.lock || !examIsFullscreen()) return;
  try {
    // Locks Escape, Tab, and browser tab-switching keys in Chromium fullscreen
    await kb.lock(["Escape", "Tab", "KeyT", "KeyW", "KeyN", "KeyL", "KeyR"]);
  } catch {
    // Unsupported browser or non-fullscreen context
  }
}

function releaseKeyboardLock() {
  try {
    (navigator as KeyboardLockNavigator).keyboard?.unlock?.();
  } catch {
    // Ignore
  }
}

export function clearAssessmentViolationStorage(submissionId: number) {
  try {
    sessionStorage.removeItem(`smarthire_assessment_violations_${submissionId}`);
  } catch {
    // Ignore
  }
}

const ProctorChromeContext = createContext<ReactNode>(null);
const ExpandContext = createContext<(() => Promise<void>) | null>(null);

/** Compact monitor chip. Render it in the exam header so it does not cover the editor. */
export function ExamMonitor() {
  return useContext(ProctorChromeContext);
}

export function ExamFullscreenButton() {
  const t = useT();
  const expand = useContext(ExpandContext);
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  return (
    <>
      {error && (
        <p className="mt-3 text-sm leading-6 text-[var(--color-on-surface-variant)]" role="status">
          {error}
        </p>
      )}
      <Button
        className="mt-5 w-full"
        disabled={pending || !expand}
        onClick={() => {
          if (!expand) return;
          setPending(true);
          setError(null);
          void expand()
            .catch((cause: unknown) => {
              setError(cause instanceof Error ? cause.message : t("candidate.assess.proctorGuard.fullscreenFallbackError"));
            })
            .finally(() => setPending(false));
        }}
      >
        <Expand className="size-4" aria-hidden="true" />
        {pending ? t("candidate.assess.proctorGuard.openingFullscreen") : t("candidate.assess.proctorGuard.openFullscreen")}
      </Button>
    </>
  );
}

type Props = {
  submissionId: number;
  session?: ProctorSession | null;
  children: ReactNode;
  onAutoSubmit: () => void;
  isRecordingScreen?: boolean;
};

/** Client-side exam proctoring (fullscreen, tab, copy/paste, device tracks). */
export function AssessmentProctorGuard({ submissionId, session = null, children, onAutoSubmit, isRecordingScreen = false }: Props) {
  const t = useT();
  const user = useAuthStore((state) => state.user);
  const videoRef = useRef<HTMLVideoElement>(null);
  const hiddenAt = useRef<number | null>(null);
  const lastTabExitViolationAt = useRef<number>(0);
  const autoSubmitted = useRef(false);
  const autoSubmitRef = useRef(onAutoSubmit);
  const violationStorageKey = `smarthire_assessment_violations_${submissionId}`;
  const initialViolations = (() => {
    try {
      const raw = sessionStorage.getItem(violationStorageKey);
      const parsed = raw ? Number.parseInt(raw, 10) : 0;
      return Number.isFinite(parsed) && parsed > 0 ? parsed : 0;
    } catch {
      return 0;
    }
  })();
  const violationCount = useRef(initialViolations);
  const ignoreTransient = useRef(false);
  const onScreenEnded = useRef(() => {});
  const warningOpen = useRef(initialViolations >= MAX_VIOLATIONS);
  const [violations, setViolations] = useState(initialViolations);
  const [warning, setWarning] = useState<string | null>(
    initialViolations >= MAX_VIOLATIONS
      ? t("candidate.assess.proctorGuard.violationWillAutoSubmit", {
          message: "Phiên thi đã vượt quá giới hạn vi phạm.",
          count: initialViolations,
          max: MAX_VIOLATIONS,
        })
      : null,
  );
  const [faceStatus, setFaceStatus] = useState<FacePresenceStatus>("loading");

  useEffect(() => {
    autoSubmitRef.current = onAutoSubmit;
  }, [onAutoSubmit]);

  useEffect(() => {
    if (initialViolations >= MAX_VIOLATIONS && !autoSubmitted.current) {
      autoSubmitted.current = true;
      window.setTimeout(() => autoSubmitRef.current(), 500);
    }
  }, [initialViolations]);

  const report = useCallback((event: string, detail?: string) => {
    void assessmentApi.proctorEvent(submissionId, event, detail).catch(() => undefined);
  }, [submissionId]);

  const violate = useCallback((message: string, event?: string) => {
    if (event) report(event, message);
    const next = violationCount.current + 1;
    violationCount.current = next;
    setViolations(next);
    try {
      sessionStorage.setItem(violationStorageKey, String(next));
    } catch {
      // Ignore storage errors
    }
    warningOpen.current = true;
    setWarning(
      next >= MAX_VIOLATIONS
        ? t("candidate.assess.proctorGuard.violationWillAutoSubmit", { message, count: next, max: MAX_VIOLATIONS })
        : t("candidate.assess.proctorGuard.violationWarning", { message, count: next, max: MAX_VIOLATIONS }),
    );

    if (next >= MAX_VIOLATIONS && !autoSubmitted.current) {
      autoSubmitted.current = true;
      window.setTimeout(() => autoSubmitRef.current(), 800);
    }
  }, [report, t, violationStorageKey]);

  useEffect(() => {
    if (!session) return;
    const track = session.camera.getVideoTracks().find((item) => item.readyState === "live");
    if (!track) {
      setFaceStatus("unavailable");
      return;
    }
    let active = true;
    let handle: { stop: () => void } | null = null;
    void watchFacePresence({
      stream: session.camera,
      onStatus: (status) => {
        if (active) setFaceStatus(status);
      },
      onViolation: (reason) => {
        if (!active || ignoreTransient.current || warningOpen.current) return;
        if (reason === "multi") {
          violate(t("candidate.assess.proctorGuard.violations.multiFace"), "MULTI_FACE");
          return;
        }
        violate(t("candidate.assess.proctorGuard.violations.lostFace"), "LOST_FACE");
      },
    }).then((watcher) => {
      if (!active) {
        watcher.stop();
        return;
      }
      handle = watcher;
    });
    return () => {
      active = false;
      handle?.stop();
    };
  }, [session, violate, t]);

  const bindVideo = (node: HTMLVideoElement | null) => {
    videoRef.current = node;
    if (node && session) node.srcObject = session.camera;
  };

  useEffect(() => {
    const previousTitle = document.title;
    document.title = t("candidate.assess.proctorGuard.examRoomTitle");
    const root = document.documentElement;
    const previousOverflow = root.style.overflow;
    root.style.overflow = "hidden";
    return () => {
      document.title = previousTitle;
      root.style.overflow = previousOverflow;
    };
  }, [t]);

  useEffect(() => {
    if (!session) return;
    const microphoneTrack = session.camera.getAudioTracks()[0];
    const cameraTrack = session.camera.getVideoTracks()[0];
    const screenTrack = session.screen?.getVideoTracks()[0];
    const microphoneLost = () => violate(t("candidate.assess.proctorGuard.violations.microphoneLost"), "MICROPHONE_LOST");
    const cameraLost = () => violate(t("candidate.assess.proctorGuard.violations.cameraLost"), "CAMERA_LOST");
    const screenLost = () => onScreenEnded.current();
    microphoneTrack?.addEventListener("ended", microphoneLost);
    cameraTrack?.addEventListener("ended", cameraLost);
    screenTrack?.addEventListener("ended", screenLost);
    return () => {
      microphoneTrack?.removeEventListener("ended", microphoneLost);
      cameraTrack?.removeEventListener("ended", cameraLost);
      screenTrack?.removeEventListener("ended", screenLost);
    };
  }, [session, violate, t]);

  useEffect(() => {
    void acquireKeyboardLock();

    const recordTabOrFocusExit = (message: string, code: string) => {
      const now = Date.now();
      if (now - lastTabExitViolationAt.current < TAB_EXIT_DEBOUNCE_MS) return;
      lastTabExitViolationAt.current = now;
      window.focus();
      violate(message, code);
    };

    const fullscreen = () => {
      if (ignoreTransient.current) return;
      if (examIsFullscreen()) {
        void acquireKeyboardLock();
        return;
      }
      recordTabOrFocusExit(t("candidate.assess.proctorGuard.violations.fullscreenExit"), "FULLSCREEN_EXIT");
    };
    const visibility = () => {
      if (ignoreTransient.current) return;
      if (document.hidden) {
        hiddenAt.current = Date.now();
        recordTabOrFocusExit(t("candidate.assess.proctorGuard.violations.pageHidden"), "PAGE_HIDDEN");
      } else {
        window.focus();
        if (examIsFullscreen()) void acquireKeyboardLock();
        hiddenAt.current = null;
      }
    };
    const blur = () => {
      if (ignoreTransient.current) return;
      if (!document.hidden) {
        recordTabOrFocusExit(t("candidate.assess.proctorGuard.violations.windowBlur"), "WINDOW_BLUR");
      }
    };
    const block = (event: Event, message: string, code: string) => {
      event.preventDefault();
      event.stopPropagation();
      violate(message, code);
    };
    const contextmenu = (event: MouseEvent) => block(event, t("candidate.assess.proctorGuard.violations.contextMenu"), "CONTEXT_MENU");
    const copy = (event: ClipboardEvent) => block(event, t("candidate.assess.proctorGuard.violations.copyAttempt"), "COPY_ATTEMPT");
    const cut = (event: ClipboardEvent) => block(event, t("candidate.assess.proctorGuard.violations.copyAttempt"), "COPY_ATTEMPT");
    const paste = (event: ClipboardEvent) => block(event, t("candidate.assess.proctorGuard.violations.pasteAttempt"), "PASTE_ATTEMPT");
    const keydown = (event: KeyboardEvent) => {
      const key = event.key.toLowerCase();
      const isCmdOrCtrl = event.ctrlKey || event.metaKey;
      const isTabSwitchShortcut =
        (isCmdOrCtrl && ["t", "w", "n", "l", "r", "tab"].includes(key)) ||
        (isCmdOrCtrl && /^[1-9]$/.test(key)) ||
        (event.altKey && key === "tab") ||
        event.key === "F5";
      const isEscapeInFullscreen = event.key === "Escape" && examIsFullscreen();
      const isDevOrClipboardBlocked =
        event.key === "F12" ||
        (isCmdOrCtrl && ["c", "v", "x", "a", "p", "u"].includes(key)) ||
        (isCmdOrCtrl && event.shiftKey && ["i", "j", "c", "t", "n"].includes(key)) ||
        (isCmdOrCtrl && event.altKey && ["i", "j", "c"].includes(key));

      if (isEscapeInFullscreen) {
        event.preventDefault();
        event.stopPropagation();
        return;
      }
      if (isTabSwitchShortcut || isDevOrClipboardBlocked) {
        block(event, t("candidate.assess.proctorGuard.violations.blockedShortcut", { key: event.key }), "BLOCKED_SHORTCUT");
      }
    };
    document.addEventListener("fullscreenchange", fullscreen);
    document.addEventListener("webkitfullscreenchange", fullscreen as EventListener);
    document.addEventListener("visibilitychange", visibility);
    window.addEventListener("blur", blur);
    document.addEventListener("contextmenu", contextmenu, true);
    document.addEventListener("copy", copy, true);
    document.addEventListener("cut", cut, true);
    document.addEventListener("paste", paste, true);
    document.addEventListener("keydown", keydown, true);
    return () => {
      releaseKeyboardLock();
      document.removeEventListener("fullscreenchange", fullscreen);
      document.removeEventListener("webkitfullscreenchange", fullscreen as EventListener);
      document.removeEventListener("visibilitychange", visibility);
      window.removeEventListener("blur", blur);
      document.removeEventListener("contextmenu", contextmenu, true);
      document.removeEventListener("copy", copy, true);
      document.removeEventListener("cut", cut, true);
      document.removeEventListener("paste", paste, true);
      document.removeEventListener("keydown", keydown, true);
    };
  }, [violate, t]);

  onScreenEnded.current = () => {
    if (ignoreTransient.current) return;
    violate(t("candidate.assess.proctorGuard.violations.screenShareStopped"), "SCREEN_SHARE_STOPPED");
  };
  const expand = useCallback(() => {
    ignoreTransient.current = true;
    return expandExamToScreen(session ?? null).finally(() => {
      window.setTimeout(() => {
        ignoreTransient.current = false;
      }, 700);
    });
  }, [session]);

  const watermark = `${user?.fullName ?? t("candidate.assess.proctorGuard.defaultCandidate")} · ${user?.email ?? "SmartHire"} · ASM-${submissionId}`;
  const hasCamera = !!session && session.camera.getVideoTracks().length > 0;
  const faceDot =
    faceStatus === "present"
      ? "bg-emerald-400"
      : faceStatus === "absent" || faceStatus === "multi"
        ? "bg-amber-400"
        : faceStatus === "unavailable"
          ? "bg-slate-400"
          : "bg-sky-400 animate-pulse";
  const monitor = (
    <div className="flex shrink-0 items-center gap-2 rounded-lg bg-slate-950 px-2.5 py-1 text-[11px] text-white">
      {hasCamera && (
        <video ref={bindVideo} autoPlay muted playsInline className="h-8 w-12 rounded bg-slate-900 object-cover" />
      )}
      <span className="inline-flex items-center gap-1.5 whitespace-nowrap">
        <span className={`size-2 rounded-full ${hasCamera ? faceDot : "bg-emerald-400"}`} />
        {hasCamera ? t(`candidate.assess.proctorGuard.face.${faceStatus}`) : t("candidate.assess.proctorGuard.fullscreenLabel")}
      </span>
      {isRecordingScreen && (
        <span className="inline-flex items-center gap-1 rounded bg-rose-500/20 px-1.5 py-0.5 text-[10px] font-bold text-rose-300">
          <span className="size-1.5 animate-pulse rounded-full bg-rose-400" />
          REC
        </span>
      )}
      <span className="tabular-nums">
        {t("candidate.assess.proctorGuard.violationsPrefix")} <strong className="font-semibold text-rose-300">{violations}</strong>/{MAX_VIOLATIONS}
      </span>
    </div>
  );

  return createPortal(
    <div id={EXAM_ROOT_ID} className="fixed inset-0 z-[65] flex h-[100dvh] w-[100vw] flex-col overflow-hidden bg-[var(--color-surface-alt)] text-[var(--color-on-surface)] select-none">
      <div className="pointer-events-none absolute inset-0 z-0 overflow-hidden opacity-[0.035]" aria-hidden="true">
        <div className="grid h-full -rotate-12 grid-cols-3 content-around gap-24 text-center text-xs font-semibold text-slate-900">
          {Array.from({ length: 12 }, (_, index) => (
            <span key={index}>{watermark}</span>
          ))}
        </div>
      </div>
      <ExpandContext.Provider value={expand}>
      <ProctorChromeContext.Provider value={monitor}>
        <div className="relative z-10 flex min-h-0 flex-1 flex-col">{children}</div>
      </ProctorChromeContext.Provider>
      </ExpandContext.Provider>
      {warning && (
        <div
          className="fixed inset-0 z-[70] grid place-items-center bg-slate-950/85 p-4 backdrop-blur-md"
          role="alertdialog"
          aria-modal="true"
          aria-labelledby="assessment-proctor-warning-title"
        >
          <div className="w-full max-w-md rounded-2xl border border-rose-200 bg-white p-6 shadow-2xl">
            <TriangleAlert className="size-10 text-rose-600" aria-hidden="true" />
            <h2 id="assessment-proctor-warning-title" className="mt-3 text-xl font-bold text-rose-900">
              {t("candidate.assess.proctorGuard.warningTitle")}
            </h2>
            <p className="mt-2 text-sm leading-6 text-slate-700">{warning}</p>
            <div className="mt-3 rounded-lg bg-rose-50 p-3 text-xs text-rose-800">
              ⚠️ <strong>Cảnh báo nghiêm ngặt:</strong> Hệ thống cấm chuyển tab, thoát toàn màn hình hoặc dùng phím tắt rời khỏi phòng thi. Vi phạm quá {MAX_VIOLATIONS} lần bài làm sẽ tự động nộp ngay lập tức.
            </div>
            {violations < MAX_VIOLATIONS && (
              <Button
                variant="danger"
                className="mt-5 w-full"
                onClick={async () => {
                  try {
                    if (!examIsFullscreen()) {
                      await expand();
                    }
                    if (examIsFullscreen()) {
                      await acquireKeyboardLock();
                      window.focus();
                      warningOpen.current = false;
                      setWarning(null);
                    } else {
                      toast.error("Bắt buộc bật lại chế độ toàn màn hình để tiếp tục làm bài.");
                    }
                  } catch {
                    toast.error("Không thể mở lại chế độ toàn màn hình. Vui lòng thử lại.");
                  }
                }}
              >
                <Expand className="size-4" aria-hidden="true" />
                {t("candidate.assess.proctorGuard.returnToExam")}
              </Button>
            )}
          </div>
        </div>
      )}
    </div>,
    document.body,
  );
}
