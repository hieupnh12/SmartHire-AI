import { useEffect, useState } from "react";
import type { LandingThemeConfig } from "@/features/tenant/admin/landing/types/landing";

export const THEME_UPDATED_EVENT = "smarthire:theme-updated";

export function getThemeCacheKey(tenantCode: string) {
  return `smarthire_theme_${tenantCode}`;
}

export function readCachedTheme(tenantCode: string): Partial<LandingThemeConfig> | null {
  try {
    const raw = localStorage.getItem(getThemeCacheKey(tenantCode));
    return raw ? (JSON.parse(raw) as Partial<LandingThemeConfig>) : null;
  } catch {
    return null;
  }
}

export function notifyThemeUpdated(tenantCode: string, theme?: Partial<LandingThemeConfig> | null) {
  if (!theme) return;
  const key = getThemeCacheKey(tenantCode);
  try {
    localStorage.setItem(key, JSON.stringify(theme));
  } catch {
    // ignore storage quota errors
  }
  if (typeof window !== "undefined") {
    window.dispatchEvent(
      new CustomEvent<{ tenantCode: string; theme: Partial<LandingThemeConfig> }>(
        THEME_UPDATED_EVENT,
        { detail: { tenantCode, theme } },
      ),
    );
  }
}

export function useSyncedCachedTheme(tenantCode: string) {
  const [cachedTheme, setCachedTheme] = useState<Partial<LandingThemeConfig> | null>(() =>
    readCachedTheme(tenantCode),
  );

  useEffect(() => {
    setCachedTheme(readCachedTheme(tenantCode));

    const key = getThemeCacheKey(tenantCode);
    const onThemeUpdated = (ev: Event) => {
      const customEv = ev as CustomEvent<{
        tenantCode?: string;
        theme?: Partial<LandingThemeConfig>;
      }>;
      if (!customEv.detail?.tenantCode || customEv.detail.tenantCode === tenantCode) {
        setCachedTheme(customEv.detail?.theme ?? readCachedTheme(tenantCode));
      }
    };

    const onStorage = (ev: StorageEvent) => {
      if (ev.key === key) {
        setCachedTheme(readCachedTheme(tenantCode));
      }
    };

    window.addEventListener(THEME_UPDATED_EVENT, onThemeUpdated);
    window.addEventListener("storage", onStorage);
    return () => {
      window.removeEventListener(THEME_UPDATED_EVENT, onThemeUpdated);
      window.removeEventListener("storage", onStorage);
    };
  }, [tenantCode]);

  return cachedTheme;
}

