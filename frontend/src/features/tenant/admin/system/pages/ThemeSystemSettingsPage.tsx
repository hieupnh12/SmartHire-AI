import { useEffect, useMemo, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Check,
  Flower2,
  Globe,
  Leaf,
  Loader2,
  MousePointerClick,
  Palette,
  RotateCcw,
  Save,
  Snowflake,
  Sparkles,
  Sun,
  Swords,
  Volume2,
  VolumeX,
  Wind,
} from "lucide-react";
import { landingApi } from "@/api/tenant/landingApi";
import type {
  AtmosphericThemePreset,
  LandingPageConfig,
  LandingThemeConfig,
  ThemeFxIntensity,
  ThemeFxScope,
} from "@/features/tenant/admin/landing/types/landing";
import { Button } from "@/components/ux/Button";
import { Card } from "@/components/ux/Card";
import { PageSkeleton } from "@/components/ux/Skeleton";
import { ThemeFxCanvas, triggerThemeSkillBurst } from "@/features/theme-fx/ThemeFxCanvas";
import { themeSoundEngine } from "@/features/theme-fx/soundEngine";
import { notifyThemeUpdated } from "@/features/theme-fx/themeSync";
import {
  ATMOSPHERIC_PRESET_MAP,
  ATMOSPHERIC_PRESETS,
  BGM_TRACKS,
  normalizeAtmosphericPreset,
  normalizeBgmTrack,
  normalizeFxIntensity,
  normalizeFxScope,
} from "@/features/theme-fx/themePresets";
import { getApiErrorMessage } from "@/lib/axios";
import { getTenantIdFromWindow } from "@/lib/tenant";
import { getTenantTheme } from "@/lib/tenantTheme";
import { cn } from "@/lib/utils";
import { toast } from "@/stores/toastStore";

const PRESET_ICON: Record<AtmosphericThemePreset, typeof Sparkles> = {
  none: Palette,
  spring: Flower2,
  summer: Sun,
  autumn: Leaf,
  winter: Snowflake,
  cultivation: Swords,
};

const INTENSITY_OPTIONS: Array<{ value: ThemeFxIntensity; label: string; desc: string }> = [
  { value: "subtle", label: "Nhẹ nhàng", desc: "Ít hạt, tối ưu tập trung" },
  { value: "medium", label: "Cân bằng", desc: "Hài hòa cho làm việc & tuyển dụng" },
  { value: "epic", label: "Sống động", desc: "Nhiều hạt, gió & chiêu thức nổi bật" },
];

const SCOPE_OPTIONS: Array<{ value: ThemeFxScope; label: string; desc: string }> = [
  {
    value: "all",
    label: "Toàn bộ doanh nghiệp",
    desc: "Áp dụng cho Trang tuyển dụng, Ứng viên, Recruiter và Admin (tự tắt ở phòng thi/phỏng vấn).",
  },
  {
    value: "career_only",
    label: "Chỉ Trang Tuyển Dụng & Ứng viên",
    desc: "Recruiter và Admin giữ giao diện sạch; ứng viên trải nghiệm chủ đề khi xem job.",
  },
];

const DEFAULT_THEME: LandingThemeConfig = {
  primaryColor: "#0058be",
  primaryHover: "#004395",
  secondaryColor: "#505f76",
  fontFamily: "Inter",
  darkModeHero: true,
  borderRadius: "rounded-2xl",
  atmosphericPreset: "none",
  fxIntensity: "medium",
  fxInteractions: true,
  soundEnabled: false,
  soundVolume: 25,
  bgmTrack: "auto",
  fxScope: "all",
};

export function ThemeSystemSettingsPage() {
  const queryClient = useQueryClient();
  const rawTenantCode = getTenantIdFromWindow() || "acme";
  const previewContainerRef = useRef<HTMLDivElement | null>(null);

  const landingQuery = useQuery({
    queryKey: ["tenant-landing-page"],
    queryFn: landingApi.getAdminLandingPage,
  });

  const savedTheme = useMemo<LandingThemeConfig>(() => {
    const t = landingQuery.data?.data?.config?.theme;
    return {
      ...DEFAULT_THEME,
      ...t,
      atmosphericPreset: normalizeAtmosphericPreset(t?.atmosphericPreset),
      fxIntensity: normalizeFxIntensity(t?.fxIntensity),
      fxInteractions: t?.fxInteractions ?? true,
      soundEnabled: t?.soundEnabled ?? false,
      soundVolume: t?.soundVolume ?? 25,
      bgmTrack: normalizeBgmTrack(t?.bgmTrack),
      fxScope: normalizeFxScope(t?.fxScope),
    };
  }, [landingQuery.data]);

  const [draft, setDraft] = useState<LandingThemeConfig>(DEFAULT_THEME);
  const [syncPaletteOnSelect, setSyncPaletteOnSelect] = useState(true);
  const [isTestingSound, setIsTestingSound] = useState(false);

  useEffect(() => {
    if (landingQuery.data?.data?.config?.theme) {
      setDraft(savedTheme);
    }
  }, [landingQuery.data, savedTheme]);

  // Allow live sound preview inside this configuration screen when user toggles "Nghe thử"
  useEffect(() => {
    if (!isTestingSound) return;
    themeSoundEngine.configure({
      preset: draft.atmosphericPreset ?? "none",
      enabled: (draft.atmosphericPreset ?? "none") !== "none",
      volumePercent: draft.soundVolume ?? 25,
      bgmTrack: draft.bgmTrack ?? "auto",
    });
    return () => {
      themeSoundEngine.configure({ preset: "none", enabled: false, volumePercent: 0 });
    };
  }, [isTestingSound, draft.atmosphericPreset, draft.soundVolume, draft.bgmTrack]);

  const saveMutation = useMutation({
    mutationFn: async (nextTheme: LandingThemeConfig) => {
      const currentRes = landingQuery.data?.data ?? (await landingApi.getAdminLandingPage()).data;
      const nextConfig: LandingPageConfig = {
        ...currentRes.config,
        theme: nextTheme,
      };
      return landingApi.updateLandingPage({
        config: nextConfig,
        publish: currentRes.published ?? true,
      });
    },
    onSuccess: (res) => {
      queryClient.setQueryData(["tenant-landing-page"], res);
      if (res.data?.config) {
        queryClient.setQueryData(["public-landing", rawTenantCode], res.data.config);
      }
      void queryClient.invalidateQueries({ queryKey: ["public-landing", rawTenantCode] });
      notifyThemeUpdated(rawTenantCode, res.data?.config?.theme);
      toast.success("Đã lưu cấu hình chủ đề giao diện và hiệu ứng.");
    },
    onError: (err) => toast.danger(getApiErrorMessage(err, "Không thể lưu cấu hình giao diện.")),
  });

  if (landingQuery.isLoading) return <PageSkeleton />;

  const activePreset = normalizeAtmosphericPreset(draft.atmosphericPreset);
  const activeMeta = ATMOSPHERIC_PRESET_MAP[activePreset];
  const isDirty = JSON.stringify(draft) !== JSON.stringify(savedTheme);

  const handleSelectPreset = (presetId: AtmosphericThemePreset) => {
    const meta = ATMOSPHERIC_PRESET_MAP[presetId];
    setDraft((prev) => ({
      ...prev,
      atmosphericPreset: presetId,
      soundEnabled:
        presetId === "none"
          ? false
          : prev.atmosphericPreset === "none"
            ? true
            : prev.soundEnabled,
      ...(syncPaletteOnSelect
        ? {
            primaryColor: meta.primaryColor,
            primaryHover: meta.primaryHover,
            secondaryColor: meta.secondaryColor,
          }
        : {}),
    }));
  };

  const handleResetDefault = () => {
    const fallback = getTenantTheme(rawTenantCode);
    setDraft({
      ...DEFAULT_THEME,
      primaryColor: fallback.primary,
      primaryHover: fallback.primaryHover,
    });
  };

  const handleTriggerPreviewSkill = () => {
    const rect = previewContainerRef.current?.getBoundingClientRect();
    if (rect) {
      triggerThemeSkillBurst({
        x: rect.width * 0.5,
        y: rect.height * 0.45,
        epic: true,
      });
    } else {
      triggerThemeSkillBurst({ epic: true });
    }
    if (draft.soundEnabled || isTestingSound) {
      themeSoundEngine.configure({
        preset: activePreset,
        enabled: activePreset !== "none",
        volumePercent: draft.soundVolume ?? 25,
        bgmTrack: draft.bgmTrack ?? "auto",
      });
      themeSoundEngine.unlock();
      themeSoundEngine.playSkill(activePreset);
    }
  };

  return (
    <section className="space-y-6">
      {/* Header */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="font-display text-2xl sm:text-3xl font-bold text-[var(--color-text-primary)]">
            Cấu hình Chủ đề & Hiệu ứng
          </h1>
          <p className="mt-1 text-sm text-[var(--color-text-secondary)]">
            Chọn bộ chủ đề Xuân – Hạ – Thu – Đông hoặc Tu Tiên kèm hiệu ứng tương tác chuột, cuộn trang và âm thanh.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 self-start sm:self-auto">
          <Button type="button" variant="secondary" onClick={handleResetDefault} className="gap-1.5">
            <RotateCcw className="size-4" />
            Mặc định
          </Button>
          <Button
            type="button"
            variant="primary"
            disabled={!isDirty || saveMutation.isPending}
            onClick={() => saveMutation.mutate(draft)}
            className="gap-2"
          >
            {saveMutation.isPending ? (
              <Loader2 className="size-4 animate-spin" />
            ) : (
              <Save className="size-4" />
            )}
            {saveMutation.isPending ? "Đang lưu..." : "Lưu cấu hình"}
          </Button>
        </div>
      </div>

      <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_25rem]">
        {/* Left: Configuration */}
        <div className="space-y-5">
          {/* 1. Theme Presets */}
          <Card className="p-6 space-y-4">
            <div className="flex flex-col gap-2 border-b border-[var(--color-border-default)] pb-3 sm:flex-row sm:items-center sm:justify-between">
              <div className="flex items-center gap-2">
                <Sparkles className="size-5 text-brand-primary" />
                <div>
                  <h2 className="text-sm font-bold uppercase tracking-wider text-brand-primary">
                    Bộ Chủ Đề Khí Quyển
                  </h2>
                  <p className="text-xs text-[var(--color-text-secondary)]">
                    Mỗi chủ đề kết hợp màu sắc, hiệu ứng hạt, phản hồi chuột/cuộn và âm thanh riêng.
                  </p>
                </div>
              </div>

              <label className="inline-flex cursor-pointer items-center gap-2 text-xs text-[var(--color-text-secondary)]">
                <input
                  type="checkbox"
                  checked={syncPaletteOnSelect}
                  onChange={(e) => setSyncPaletteOnSelect(e.target.checked)}
                  className="size-4 rounded border-slate-300 text-brand-primary focus:ring-brand-primary"
                />
                <span>Đồng bộ màu theo chủ đề</span>
              </label>
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              {ATMOSPHERIC_PRESETS.map((preset) => {
                const Icon = PRESET_ICON[preset.id];
                const isSelected = activePreset === preset.id;
                const isCultivation = preset.id === "cultivation";
                return (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() => handleSelectPreset(preset.id)}
                    className={cn(
                      "group relative flex flex-col justify-between rounded-xl border p-4 text-left transition-all",
                      isSelected
                        ? "border-brand-primary bg-[var(--color-primary-subtle)] ring-2 ring-[var(--color-primary-soft)]"
                        : "border-[var(--color-border-default)] bg-white hover:border-slate-300 hover:bg-[var(--color-surface-alt)]",
                    )}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex items-center gap-2.5">
                        <span
                          className={cn(
                            "grid size-9 shrink-0 place-items-center rounded-lg bg-gradient-to-br text-white shadow-sm",
                          )}
                          style={{
                            backgroundImage: `linear-gradient(135deg, ${preset.primaryColor}, ${preset.secondaryColor})`,
                          }}
                        >
                          <Icon className="size-4" aria-hidden="true" />
                        </span>
                        <div>
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="text-sm font-semibold text-[var(--color-text-primary)]">
                              {preset.name}
                            </span>
                            {isCultivation && (
                              <span className="rounded-full bg-teal-600/10 px-2 py-0.5 text-[10px] font-semibold text-teal-700">
                                Chiêu thức
                              </span>
                            )}
                          </div>
                          <span className="text-[11px] font-medium text-[var(--color-text-secondary)]">
                            {preset.badge}
                          </span>
                        </div>
                      </div>

                      {isSelected && (
                        <span className="grid size-5 shrink-0 place-items-center rounded-full bg-brand-primary text-white">
                          <Check className="size-3" />
                        </span>
                      )}
                    </div>

                    <p className="mt-2.5 text-xs leading-relaxed text-[var(--color-text-secondary)]">
                      {preset.subtitle}
                    </p>

                    <div className="mt-3 flex items-center gap-2 border-t border-[var(--color-border-default)]/70 pt-2.5 text-[11px] text-[var(--color-text-secondary)]">
                      <span
                        className="size-3 rounded-full border border-black/10"
                        style={{ backgroundColor: preset.primaryColor }}
                      />
                      <span
                        className="size-3 rounded-full border border-black/10"
                        style={{ backgroundColor: preset.secondaryColor }}
                      />
                      <span className="truncate">{preset.interactionDesc}</span>
                    </div>
                  </button>
                );
              })}
            </div>
          </Card>

          {/* 2. Intensity & Interactions */}
          <Card className="p-6 space-y-5">
            <div className="flex items-center gap-2 border-b border-[var(--color-border-default)] pb-3">
              <MousePointerClick className="size-5 text-brand-primary" />
              <div>
                <h2 className="text-sm font-bold uppercase tracking-wider text-brand-primary">
                  Tương tác Sự kiện & Cường độ
                </h2>
                <p className="text-xs text-[var(--color-text-secondary)]">
                  Tùy chỉnh phản ứng khi click, lướt chuột, cuộn trang và mật độ hiệu ứng.
                </p>
              </div>
            </div>

            <div className="space-y-2">
              <span className="block text-xs font-semibold text-[var(--color-text-primary)]">
                Mật độ hiệu ứng
              </span>
              <div className="grid gap-2.5 sm:grid-cols-3">
                {INTENSITY_OPTIONS.map((opt) => {
                  const selected = draft.fxIntensity === opt.value;
                  return (
                    <button
                      key={opt.value}
                      type="button"
                      onClick={() => setDraft((prev) => ({ ...prev, fxIntensity: opt.value }))}
                      className={cn(
                        "rounded-xl border p-3 text-left transition-colors",
                        selected
                          ? "border-brand-primary bg-[var(--color-primary-subtle)]"
                          : "border-[var(--color-border-default)] bg-white hover:bg-[var(--color-surface-alt)]",
                      )}
                    >
                      <div className="text-xs font-semibold text-[var(--color-text-primary)]">
                        {opt.label}
                      </div>
                      <div className="mt-0.5 text-[11px] text-[var(--color-text-secondary)]">
                        {opt.desc}
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="flex items-start justify-between gap-4 rounded-xl border border-[var(--color-border-default)] bg-[var(--color-surface-alt)] p-4">
              <div className="space-y-1">
                <div className="text-xs font-semibold text-[var(--color-text-primary)]">
                  Bật tương tác Click / Lướt chuột / Cuộn trang
                </div>
                <p className="text-xs text-[var(--color-text-secondary)]">
                  Lướt chuột tạo luồng gió hoặc kiếm khí; click bung hoa / mở Trận Pháp phóng kiếm; double-click tung tuyệt kỹ; cuộn chuột tăng tốc gió và phi kiếm.
                </p>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={draft.fxInteractions ?? true}
                onClick={() =>
                  setDraft((prev) => ({ ...prev, fxInteractions: !(prev.fxInteractions ?? true) }))
                }
                className={cn(
                  "relative inline-flex h-6 w-11 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors",
                  (draft.fxInteractions ?? true) ? "bg-brand-primary" : "bg-slate-300",
                )}
              >
                <span
                  className={cn(
                    "pointer-events-none inline-block size-5 rounded-full bg-white shadow transition-transform",
                    (draft.fxInteractions ?? true) ? "translate-x-5" : "translate-x-0",
                  )}
                />
              </button>
            </div>
          </Card>

          {/* 3. Soundscape & Scope & Colors */}
          <Card className="p-6 space-y-5">
            <div className="flex items-center gap-2 border-b border-[var(--color-border-default)] pb-3">
              <Volume2 className="size-5 text-brand-primary" />
              <div>
                <h2 className="text-sm font-bold uppercase tracking-wider text-brand-primary">
                  Âm thanh, Màu sắc & Phạm vi
                </h2>
                <p className="text-xs text-[var(--color-text-secondary)]">
                  Âm thanh tổng hợp nhẹ qua Web Audio API, tự tắt ở phòng thi và phỏng vấn AI.
                </p>
              </div>
            </div>

            <div className="space-y-3 rounded-xl border border-[var(--color-border-default)] bg-[var(--color-surface-alt)] p-4">
              <div className="flex items-center justify-between gap-4">
                <div>
                  <div className="text-xs font-semibold text-[var(--color-text-primary)]">
                    Âm thanh nền & hiệu ứng click/gió/kiếm
                  </div>
                  <p className="text-xs text-[var(--color-text-secondary)]">
                    {activeMeta.soundDesc}
                  </p>
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={Boolean(draft.soundEnabled)}
                  onClick={() =>
                    setDraft((prev) => ({ ...prev, soundEnabled: !prev.soundEnabled }))
                  }
                  className={cn(
                    "relative inline-flex h-6 w-11 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors",
                    draft.soundEnabled ? "bg-brand-primary" : "bg-slate-300",
                  )}
                >
                  <span
                    className={cn(
                      "pointer-events-none inline-block size-5 rounded-full bg-white shadow transition-transform",
                      draft.soundEnabled ? "translate-x-5" : "translate-x-0",
                    )}
                  />
                </button>
              </div>

              <div className="flex flex-wrap items-center gap-3 pt-1">
                <label className="flex flex-1 items-center gap-3 text-xs text-[var(--color-text-secondary)]">
                  <span className="shrink-0 font-medium">Âm lượng ({draft.soundVolume ?? 25}%)</span>
                  <input
                    type="range"
                    min={0}
                    max={100}
                    value={draft.soundVolume ?? 25}
                    onChange={(e) =>
                      setDraft((prev) => ({ ...prev, soundVolume: Number(e.target.value) }))
                    }
                    className="w-full accent-brand-primary"
                  />
                </label>

                <Button
                  type="button"
                  variant="secondary"
                  disabled={activePreset === "none"}
                  onClick={() => {
                    const next = !isTestingSound;
                    setIsTestingSound(next);
                    if (next) {
                      themeSoundEngine.configure({
                        preset: activePreset,
                        enabled: true,
                        volumePercent: draft.soundVolume ?? 25,
                        bgmTrack: draft.bgmTrack ?? "auto",
                      });
                      themeSoundEngine.unlock();
                      themeSoundEngine.playSkill(activePreset);
                    }
                  }}
                  className="gap-1.5 text-xs"
                >
                  {isTestingSound ? (
                    <>
                      <VolumeX className="size-3.5" />
                      Dừng nghe thử
                    </>
                  ) : (
                    <>
                      <Volume2 className="size-3.5" />
                      Nghe thử âm thanh
                    </>
                  )}
                </Button>
              </div>

              <div className="space-y-2 border-t border-[var(--color-border-default)]/70 pt-3">
                <span className="block text-xs font-semibold text-[var(--color-text-primary)]">
                  Nhạc nền tích hợp (tự phát khi người dùng tương tác trang)
                </span>
                <div className="grid gap-2 sm:grid-cols-2">
                  {BGM_TRACKS.map((track) => {
                    const selected = (draft.bgmTrack ?? "auto") === track.id;
                    return (
                      <button
                        key={track.id}
                        type="button"
                        onClick={() => setDraft((prev) => ({ ...prev, bgmTrack: track.id }))}
                        className={cn(
                          "rounded-lg border px-3 py-2 text-left transition-colors",
                          selected
                            ? "border-brand-primary bg-white ring-1 ring-[var(--color-primary-soft)]"
                            : "border-[var(--color-border-default)] bg-white/70 hover:bg-white",
                        )}
                      >
                        <div className="text-xs font-semibold text-[var(--color-text-primary)]">
                          {track.name}
                        </div>
                        <div className="mt-0.5 text-[11px] text-[var(--color-text-secondary)]">
                          {track.desc}
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>

            {/* Scope */}
            <div className="space-y-2">
              <div className="flex items-center gap-1.5 text-xs font-semibold text-[var(--color-text-primary)]">
                <Globe className="size-3.5 text-brand-primary" />
                <span>Phạm vi áp dụng</span>
              </div>
              <div className="grid gap-2.5 sm:grid-cols-2">
                {SCOPE_OPTIONS.map((opt) => {
                  const selected = draft.fxScope === opt.value;
                  return (
                    <button
                      key={opt.value}
                      type="button"
                      onClick={() => setDraft((prev) => ({ ...prev, fxScope: opt.value }))}
                      className={cn(
                        "rounded-xl border p-3 text-left transition-colors",
                        selected
                          ? "border-brand-primary bg-[var(--color-primary-subtle)]"
                          : "border-[var(--color-border-default)] bg-white hover:bg-[var(--color-surface-alt)]",
                      )}
                    >
                      <div className="text-xs font-semibold text-[var(--color-text-primary)]">
                        {opt.label}
                      </div>
                      <div className="mt-0.5 text-[11px] leading-relaxed text-[var(--color-text-secondary)]">
                        {opt.desc}
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Custom Brand Colors */}
            <div className="grid gap-3 sm:grid-cols-2">
              <label className="space-y-1 text-xs">
                <span className="font-semibold text-[var(--color-text-primary)]">
                  Màu chủ đạo (Primary)
                </span>
                <div className="flex items-center gap-2">
                  <input
                    type="color"
                    value={draft.primaryColor}
                    onChange={(e) =>
                      setDraft((prev) => ({
                        ...prev,
                        primaryColor: e.target.value,
                        primaryHover: e.target.value,
                      }))
                    }
                    className="size-9 cursor-pointer rounded-lg border border-[var(--color-border-default)] p-1"
                  />
                  <input
                    type="text"
                    value={draft.primaryColor}
                    onChange={(e) =>
                      setDraft((prev) => ({ ...prev, primaryColor: e.target.value }))
                    }
                    className="w-full rounded-lg border border-[var(--color-border-default)] bg-white px-3 py-2 font-mono text-xs text-[var(--color-text-primary)]"
                  />
                </div>
              </label>

              <label className="space-y-1 text-xs">
                <span className="font-semibold text-[var(--color-text-primary)]">
                  Màu nhấn phụ (Secondary)
                </span>
                <div className="flex items-center gap-2">
                  <input
                    type="color"
                    value={draft.secondaryColor}
                    onChange={(e) =>
                      setDraft((prev) => ({ ...prev, secondaryColor: e.target.value }))
                    }
                    className="size-9 cursor-pointer rounded-lg border border-[var(--color-border-default)] p-1"
                  />
                  <input
                    type="text"
                    value={draft.secondaryColor}
                    onChange={(e) =>
                      setDraft((prev) => ({ ...prev, secondaryColor: e.target.value }))
                    }
                    className="w-full rounded-lg border border-[var(--color-border-default)] bg-white px-3 py-2 font-mono text-xs text-[var(--color-text-primary)]"
                  />
                </div>
              </label>
            </div>
          </Card>
        </div>

        {/* Right: Sticky Live Interactive Preview Stage */}
        <Card className="overflow-hidden p-0 lg:sticky lg:top-20">
          <div className="flex items-center justify-between gap-2 border-b border-[var(--color-border-default)] px-5 py-3.5">
            <div>
              <h2 className="text-sm font-semibold text-[var(--color-text-primary)]">
                Sân khấu Xem trước Trực tiếp
              </h2>
              <p className="text-[11px] text-[var(--color-text-secondary)]">
                Di chuột, click, double-click hoặc cuộn trong khung này để thử hiệu ứng.
              </p>
            </div>
            <Wind className="size-4 text-brand-primary" aria-hidden="true" />
          </div>

          <div
            ref={previewContainerRef}
            className={cn(
              "relative h-[340px] w-full overflow-hidden bg-gradient-to-br p-5 transition-colors",
              activeMeta.previewGradient,
            )}
          >
            <ThemeFxCanvas
              preset={activePreset}
              intensity={draft.fxIntensity ?? "medium"}
              interactions={draft.fxInteractions ?? true}
              soundEnabled={Boolean(draft.soundEnabled || isTestingSound)}
              scope="container"
            />

            <div className="relative z-10 flex h-full flex-col justify-between">
              <div className="flex items-center justify-between">
                <span
                  className="inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-[11px] font-semibold text-white shadow-sm"
                  style={{ backgroundColor: draft.primaryColor }}
                >
                  <Sparkles className="size-3" />
                  {activeMeta.badge}
                </span>

                <span
                  className={cn(
                    "rounded-full px-2.5 py-0.5 text-[11px] font-medium backdrop-blur-sm",
                    activePreset === "cultivation"
                      ? "bg-white/10 text-teal-100"
                      : "bg-white/80 text-slate-700",
                  )}
                >
                  {draft.fxIntensity === "epic"
                    ? "Sống động"
                    : draft.fxIntensity === "subtle"
                      ? "Nhẹ nhàng"
                      : "Cân bằng"}
                </span>
              </div>

              <div
                className={cn(
                  "rounded-2xl border p-4 backdrop-blur-md shadow-sm",
                  activePreset === "cultivation"
                    ? "border-teal-400/25 bg-slate-950/60 text-white"
                    : "border-white/70 bg-white/85 text-slate-800",
                )}
              >
                <div className="text-sm font-semibold">{activeMeta.name}</div>
                <p
                  className={cn(
                    "mt-1 text-xs leading-relaxed",
                    activePreset === "cultivation" ? "text-slate-300" : "text-slate-600",
                  )}
                >
                  {activeMeta.ambientDesc}
                </p>
                <div className="mt-3 flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={handleTriggerPreviewSkill}
                    disabled={activePreset === "none"}
                    className="inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold text-white shadow-sm transition-transform active:scale-95 disabled:opacity-40"
                    style={{ backgroundColor: draft.primaryColor }}
                  >
                    <Sparkles className="size-3.5" />
                    {activeMeta.skillButtonLabel}
                  </button>
                  <span
                    className={cn(
                      "text-[11px]",
                      activePreset === "cultivation" ? "text-teal-200/80" : "text-slate-500",
                    )}
                  >
                    Double-click vùng trống để xuất chiêu!
                  </span>
                </div>
              </div>
            </div>
          </div>

          <div className="border-t border-[var(--color-border-default)] bg-white px-5 py-3 text-[11px] text-[var(--color-text-secondary)]">
            Mẹo: Người dùng vẫn có nút nhỏ ở góc dưới bên trái để tự bật/tắt tiếng hoặc tạm ẩn hiệu ứng trên máy cá nhân.
          </div>
        </Card>
      </div>
    </section>
  );
}

