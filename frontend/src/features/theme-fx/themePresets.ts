import type {
  AtmosphericThemePreset,
  LandingThemeConfig,
  ThemeBgmTrack,
  ThemeFxIntensity,
  ThemeFxScope,
} from "@/features/tenant/admin/landing/types/landing";

export interface AtmosphericPresetMeta {
  id: AtmosphericThemePreset;
  name: string;
  subtitle: string;
  badge: string;
  primaryColor: string;
  primaryHover: string;
  secondaryColor: string;
  previewGradient: string;
  ambientDesc: string;
  interactionDesc: string;
  soundDesc: string;
  skillButtonLabel: string;
}

export const ATMOSPHERIC_PRESETS: AtmosphericPresetMeta[] = [
  {
    id: "none",
    name: "Luminous Chuẩn",
    subtitle: "Giao diện doanh nghiệp tối giản, không hiệu ứng hạt.",
    badge: "Mặc định",
    primaryColor: "#0058be",
    primaryHover: "#004395",
    secondaryColor: "#505f76",
    previewGradient: "from-slate-100 via-blue-50 to-white",
    ambientDesc: "Tắt hiệu ứng nền để tập trung tối đa.",
    interactionDesc: "Không thêm hiệu ứng chuột hoặc cuộn.",
    soundDesc: "Im lặng hoàn toàn.",
    skillButtonLabel: "Xem mặc định",
  },
  {
    id: "spring",
    name: "Xuân — Hoa Đào & Hoa Mai",
    subtitle: "Cánh hoa đào hồng & mai vàng rơi nhẹ theo gió xuân.",
    badge: "Mùa Xuân",
    primaryColor: "#e11d48",
    primaryHover: "#be123c",
    secondaryColor: "#d97706",
    previewGradient: "from-rose-100 via-amber-50 to-pink-50",
    ambientDesc: "Cánh hoa đào 5 cánh & hoa mai vàng bay lượn xoay nhẹ.",
    interactionDesc: "Lướt chuột đẩy hoa bay, click bung hoa, cuộn trang tạo làn gió xuân.",
    soundDesc: "Gió xuân nhẹ kết hợp tiếng chuông gió ngũ cung.",
    skillButtonLabel: "Tung cơn mưa hoa",
  },
  {
    id: "summer",
    name: "Hạ — Nắng Vàng & Đom Đóm",
    subtitle: "Tia nắng ấm xuyên màn hình cùng hạt sáng bồng bềnh.",
    badge: "Mùa Hạ",
    primaryColor: "#0284c7",
    primaryHover: "#0369a1",
    secondaryColor: "#eab308",
    previewGradient: "from-sky-100 via-amber-50 to-cyan-50",
    ambientDesc: "Vệt nắng dịu từ góc trên cùng các hạt ánh sáng vàng trôi lơ lửng.",
    interactionDesc: "Lướt chuột kéo hạt sáng theo ánh nắng, click tạo gợn sóng nước.",
    soundDesc: "Tiếng gió biển / suối mát nhẹ và giọt nước trong trẻo.",
    skillButtonLabel: "Tỏa tia nắng hạ",
  },
  {
    id: "autumn",
    name: "Thu — Gió Thổi & Lá Rơi",
    subtitle: "Lá phong đỏ, lá ngân hạnh vàng bay theo từng cơn gió thu.",
    badge: "Mùa Thu",
    primaryColor: "#c2410c",
    primaryHover: "#9a3412",
    secondaryColor: "#b45309",
    previewGradient: "from-orange-100 via-amber-50 to-red-50",
    ambientDesc: "Lá phong rơi xoay 3D kết hợp từng đợt gió thu thổi vệt sáng mảnh.",
    interactionDesc: "Lướt chuột thổi bạt lá, click tạo xoáy gió lá rơi, cuộn kích hoạt gió thu.",
    soundDesc: "Âm thanh gió thu xào xạc tăng giảm theo từng cơn gió.",
    skillButtonLabel: "Thổi cơn gió thu",
  },
  {
    id: "winter",
    name: "Đông — Tuyết Rơi & Tinh Thể",
    subtitle: "Bông tuyết đa tầng chiều sâu cùng tinh thể băng lấp lánh.",
    badge: "Mùa Đông",
    primaryColor: "#2563eb",
    primaryHover: "#1d4ed8",
    secondaryColor: "#64748b",
    previewGradient: "from-blue-100 via-slate-50 to-indigo-50",
    ambientDesc: "Tuyết rơi 2 lớp xa gần dịu mắt trong không gian lạnh trong.",
    interactionDesc: "Lướt chuột để lại bụi sương băng, click nở tinh thể tuyết 6 cánh.",
    soundDesc: "Gió đông êm dịu và tiếng pha lê băng ngân nhẹ.",
    skillButtonLabel: "Gọi bão tuyết nhẹ",
  },
  {
    id: "cultivation",
    name: "Tu Tiên — Ngự Kiếm Phi Thiên",
    subtitle: "Phi kiếm bay lượn, linh khí tụ hội và trận pháp chiêu thức.",
    badge: "Đặc biệt",
    primaryColor: "#0f766e",
    primaryHover: "#115e59",
    secondaryColor: "#b45309",
    previewGradient: "from-teal-950 via-slate-900 to-emerald-950",
    ambientDesc: "Phi kiếm phát quang đuôi kiếm khí bay lượn cùng hạt linh khí bay lên.",
    interactionDesc: "Lướt chuột để lại kiếm khí, click mở Trận Pháp & phóng kiếm, double-click Vạn Kiếm Quy Tông, cuộn thúc kiếm trận.",
    soundDesc: "Âm hưởng cổ phong trầm nhẹ cùng tiếng kiếm khí vút & chuông đạo.",
    skillButtonLabel: "Vạn Kiếm Quy Tông",
  },
];

export const ATMOSPHERIC_PRESET_MAP: Record<AtmosphericThemePreset, AtmosphericPresetMeta> =
  ATMOSPHERIC_PRESETS.reduce(
    (acc, item) => {
      acc[item.id] = item;
      return acc;
    },
    {} as Record<AtmosphericThemePreset, AtmosphericPresetMeta>,
  );

export function normalizeAtmosphericPreset(value?: string | null): AtmosphericThemePreset {
  if (
    value === "spring" ||
    value === "summer" ||
    value === "autumn" ||
    value === "winter" ||
    value === "cultivation"
  ) {
    return value;
  }
  return "none";
}

export function normalizeFxIntensity(value?: string | null): ThemeFxIntensity {
  if (value === "subtle" || value === "epic") return value;
  return "medium";
}

export function normalizeFxScope(value?: string | null): ThemeFxScope {
  if (value === "career_only") return "career_only";
  return "all";
}

export interface BgmTrackMeta {
  id: ThemeBgmTrack;
  name: string;
  desc: string;
}

export const BGM_TRACKS: BgmTrackMeta[] = [
  {
    id: "auto",
    name: "Tự động theo chủ đề",
    desc: "Phát đúng bản nhạc riêng của chủ đề đang chọn.",
  },
  {
    id: "spring_blossom",
    name: "Xuân Hoa Khúc",
    desc: "Giai điệu ngũ cung nhẹ nhàng như đàn hạc mùa xuân.",
  },
  {
    id: "summer_breeze",
    name: "Hạ Nhật Thanh Phong",
    desc: "Hợp âm lo-fi ấm áp và nốt kalimba trong trẻo.",
  },
  {
    id: "autumn_melody",
    name: "Thu Phong Điệu",
    desc: "Nốt đàn dây trầm lắng mang sắc thái mùa thu.",
  },
  {
    id: "winter_crystal",
    name: "Đông Tuyết Ca",
    desc: "Âm sắc hộp nhạc pha lê êm dịu giữa trời tuyết.",
  },
  {
    id: "cultivation_guzheng",
    name: "Kiếm Đạo Cổ Phong",
    desc: "Tiếng cổ cầm & sáo trúc du dương phong cách tu tiên.",
  },
  {
    id: "none",
    name: "Không nhạc nền",
    desc: "Chỉ giữ âm thanh gió/chiêu thức khi tương tác.",
  },
];

export function normalizeBgmTrack(value?: string | null): ThemeBgmTrack {
  if (
    value === "none" ||
    value === "spring_blossom" ||
    value === "summer_breeze" ||
    value === "autumn_melody" ||
    value === "winter_crystal" ||
    value === "cultivation_guzheng"
  ) {
    return value;
  }
  return "auto";
}

export function resolveBgmTrackForPreset(
  track: ThemeBgmTrack,
  preset: AtmosphericThemePreset,
): Exclude<ThemeBgmTrack, "auto"> {
  if (track !== "auto") return track;
  switch (preset) {
    case "spring":
      return "spring_blossom";
    case "summer":
      return "summer_breeze";
    case "autumn":
      return "autumn_melody";
    case "winter":
      return "winter_crystal";
    case "cultivation":
      return "cultivation_guzheng";
    default:
      return "none";
  }
}

export function resolveEffectiveThemeConfig(theme?: Partial<LandingThemeConfig> | null) {
  const preset = normalizeAtmosphericPreset(theme?.atmosphericPreset);
  const bgmTrack = normalizeBgmTrack(theme?.bgmTrack);
  return {
    preset,
    intensity: normalizeFxIntensity(theme?.fxIntensity),
    interactions: theme?.fxInteractions ?? true,
    soundEnabled: theme?.soundEnabled ?? false,
    soundVolume: Math.max(0, Math.min(100, theme?.soundVolume ?? 25)),
    bgmTrack,
    resolvedBgmTrack: resolveBgmTrackForPreset(bgmTrack, preset),
    scope: normalizeFxScope(theme?.fxScope),
  };
}

