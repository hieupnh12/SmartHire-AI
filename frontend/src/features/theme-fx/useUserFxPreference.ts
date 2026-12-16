import { useCallback, useEffect, useState } from "react";

const STORAGE_KEY = "smarthire_user_fx_pref";
const PREF_EVENT = "smarthire:user-fx-pref";

export interface UserFxPreference {
  fxPaused: boolean;
  soundMuted: boolean;
}

function readStoredPref(): UserFxPreference {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return { fxPaused: false, soundMuted: false };
    const parsed = JSON.parse(raw) as Partial<UserFxPreference>;
    return {
      fxPaused: Boolean(parsed.fxPaused),
      soundMuted: Boolean(parsed.soundMuted),
    };
  } catch {
    return { fxPaused: false, soundMuted: false };
  }
}

export function useUserFxPreference() {
  const [pref, setPref] = useState<UserFxPreference>(() => readStoredPref());

  useEffect(() => {
    const onSync = () => setPref(readStoredPref());
    window.addEventListener(PREF_EVENT, onSync);
    window.addEventListener("storage", onSync);
    return () => {
      window.removeEventListener(PREF_EVENT, onSync);
      window.removeEventListener("storage", onSync);
    };
  }, []);

  const updatePref = useCallback((patch: Partial<UserFxPreference>) => {
    const next = { ...readStoredPref(), ...patch };
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
    } catch {
      // ignore storage errors
    }
    setPref(next);
    window.dispatchEvent(new Event(PREF_EVENT));
  }, []);

  return { pref, updatePref };
}

