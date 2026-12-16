import { useEffect, useRef } from "react";
import { useLocation } from "react-router-dom";
import { Sparkles, Volume2, VolumeX, EyeOff, Eye } from "lucide-react";
import type { LandingThemeConfig } from "@/features/tenant/admin/landing/types/landing";
import { ATMOSPHERIC_PRESET_MAP, resolveEffectiveThemeConfig } from "./themePresets";
import {
  ThemeFxCanvas,
  triggerThemeRouteSweep,
  triggerThemeSkillBurst,
} from "./ThemeFxCanvas";
import { themeSoundEngine } from "./soundEngine";
import { useUserFxPreference } from "./useUserFxPreference";

interface ThemeAtmosphericOverlayProps {
  theme?: Partial<LandingThemeConfig> | null;
  workspace: "internal" | "career";
  showFloatingControl?: boolean;
}

const SUPPRESSED_PATHS = [
  /^\/assessments\/[^/]+\/take/,
  /^\/interviews\/[^/]+/,
  /^\/meet\//,
  /^\/proctor-camera\//,
  /^\/internal\/admin\/system\/theme/,
  /^\/internal\/admin\/landing-page/,
];

export function ThemeAtmosphericOverlay({
  theme,
  workspace,
  showFloatingControl = true,
}: ThemeAtmosphericOverlayProps) {
  const location = useLocation();
  const { pref, updatePref } = useUserFxPreference();
  const resolved = resolveEffectiveThemeConfig(theme);

  const isSuppressedRoute = SUPPRESSED_PATHS.some((re) => re.test(location.pathname));
  const isScopeAllowed = resolved.scope === "all" || workspace === "career";
  const isActive = resolved.preset !== "none" && isScopeAllowed && !isSuppressedRoute;
  const effectiveSound = isActive && resolved.soundEnabled && !pref.soundMuted && !pref.fxPaused;
  const lastPathRef = useRef(location.pathname);

  useEffect(() => {
    if (typeof document === "undefined") return;
    if (isActive && !pref.fxPaused) {
      document.documentElement.dataset.themePreset = resolved.preset;
    } else {
      delete document.documentElement.dataset.themePreset;
    }
    return () => {
      delete document.documentElement.dataset.themePreset;
    };
  }, [isActive, pref.fxPaused, resolved.preset]);

  useEffect(() => {
    if (lastPathRef.current === location.pathname) return;
    lastPathRef.current = location.pathname;
    if (isActive && !pref.fxPaused && resolved.interactions) {
      triggerThemeRouteSweep();
    }
  }, [location.pathname, isActive, pref.fxPaused, resolved.interactions]);

  useEffect(() => {
    themeSoundEngine.configure({
      preset: isActive && !pref.fxPaused ? resolved.preset : "none",
      enabled: effectiveSound,
      volumePercent: resolved.soundVolume,
      bgmTrack: resolved.bgmTrack,
    });
  }, [
    isActive,
    pref.fxPaused,
    resolved.preset,
    effectiveSound,
    resolved.soundVolume,
    resolved.bgmTrack,
  ]);

  // Auto-unlock Web Audio on the user's very first gesture anywhere on the page
  useEffect(() => {
    if (!effectiveSound) return;
    const handleFirstGesture = () => {
      themeSoundEngine.unlock();
    };
    window.addEventListener("pointerdown", handleFirstGesture, { passive: true });
    window.addEventListener("keydown", handleFirstGesture, { passive: true });
    window.addEventListener("touchstart", handleFirstGesture, { passive: true });
    return () => {
      window.removeEventListener("pointerdown", handleFirstGesture);
      window.removeEventListener("keydown", handleFirstGesture);
      window.removeEventListener("touchstart", handleFirstGesture);
    };
  }, [effectiveSound]);

  useEffect(() => {
    return () => {
      themeSoundEngine.configure({ preset: "none", enabled: false, volumePercent: 0 });
    };
  }, []);

  if (!isActive) return null;

  const meta = ATMOSPHERIC_PRESET_MAP[resolved.preset];

  return (
    <>
      {!pref.fxPaused && (
        <ThemeFxCanvas
          preset={resolved.preset}
          intensity={resolved.intensity}
          interactions={resolved.interactions}
          soundEnabled={effectiveSound}
          scope="viewport"
        />
      )}

      {showFloatingControl && (
        <div
          className="fixed bottom-4 left-4 z-50 flex items-center gap-1 rounded-full border border-[var(--color-border-default)] bg-white/90 px-2 py-1 text-xs shadow-md backdrop-blur-md"
          role="region"
          aria-label="Điều khiển hiệu ứng giao diện"
        >
          <button
            type="button"
            onClick={() => {
              themeSoundEngine.unlock();
              triggerThemeSkillBurst({ epic: true });
            }}
            title={meta.skillButtonLabel}
            className="inline-flex items-center gap-1.5 rounded-full px-2 py-1 font-medium text-[var(--color-text-primary)] transition-colors hover:bg-[var(--color-surface-container-low)]"
          >
            <Sparkles className="size-3.5 text-brand-primary" aria-hidden="true" />
            <span className="hidden sm:inline">{meta.badge}</span>
          </button>

          {resolved.soundEnabled && (
            <button
              type="button"
              onClick={() => {
                const nextMuted = !pref.soundMuted;
                updatePref({ soundMuted: nextMuted });
                if (!nextMuted) {
                  window.setTimeout(() => themeSoundEngine.unlock(), 10);
                }
              }}
              aria-label={pref.soundMuted ? "Bật âm thanh chủ đề" : "Tắt âm thanh chủ đề"}
              title={pref.soundMuted ? "Bật âm thanh chủ đề" : "Tắt âm thanh chủ đề"}
              className="grid size-6 place-items-center rounded-full text-[var(--color-text-secondary)] transition-colors hover:bg-[var(--color-surface-container-low)] hover:text-[var(--color-text-primary)]"
            >
              {pref.soundMuted ? (
                <VolumeX className="size-3.5" aria-hidden="true" />
              ) : (
                <Volume2 className="size-3.5 text-brand-primary" aria-hidden="true" />
              )}
            </button>
          )}

          <button
            type="button"
            onClick={() => updatePref({ fxPaused: !pref.fxPaused })}
            aria-label={pref.fxPaused ? "Bật lại hiệu ứng" : "Tạm tắt hiệu ứng"}
            title={pref.fxPaused ? "Bật lại hiệu ứng" : "Tạm tắt hiệu ứng"}
            className="grid size-6 place-items-center rounded-full text-[var(--color-text-secondary)] transition-colors hover:bg-[var(--color-surface-container-low)] hover:text-[var(--color-text-primary)]"
          >
            {pref.fxPaused ? (
              <Eye className="size-3.5" aria-hidden="true" />
            ) : (
              <EyeOff className="size-3.5" aria-hidden="true" />
            )}
          </button>
        </div>
      )}
    </>
  );
}
