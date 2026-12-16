import { useEffect, useRef } from "react";
import type { AtmosphericThemePreset, ThemeFxIntensity } from "@/features/tenant/admin/landing/types/landing";
import { themeSoundEngine } from "./soundEngine";

export const THEME_FX_BURST_EVENT = "smarthire:theme-fx-burst";
export const THEME_ROUTE_SWEEP_EVENT = "smarthire:theme-route-sweep";

export interface ThemeFxBurstDetail {
  x?: number;
  y?: number;
  epic?: boolean;
}

export function triggerThemeSkillBurst(detail: ThemeFxBurstDetail = {}) {
  if (typeof window === "undefined") return;
  window.dispatchEvent(new CustomEvent<ThemeFxBurstDetail>(THEME_FX_BURST_EVENT, { detail }));
}

export function triggerThemeRouteSweep() {
  if (typeof window === "undefined") return;
  window.dispatchEvent(new Event(THEME_ROUTE_SWEEP_EVENT));
}

interface ThemeFxCanvasProps {
  preset: AtmosphericThemePreset;
  intensity: ThemeFxIntensity;
  interactions: boolean;
  soundEnabled: boolean;
  scope?: "viewport" | "container";
  className?: string;
}

interface AmbientParticle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  rotation: number;
  vRot: number;
  swayPhase: number;
  swayAmp: number;
  alpha: number;
  variant: number;
  depth: number;
}

interface TrailMote {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  maxLife: number;
  size: number;
  color: string;
  kind: "spark" | "petal" | "leaf" | "frost" | "qi";
  rotation: number;
}

interface RippleEffect {
  x: number;
  y: number;
  radius: number;
  maxRadius: number;
  life: number;
  maxLife: number;
  color: string;
  kind: "ring" | "rune" | "frost";
  rotation: number;
}

interface FlyingSword {
  x: number;
  y: number;
  vx: number;
  vy: number;
  angle: number;
  speed: number;
  scale: number;
  life: number;
  maxLife: number;
  isSkill: boolean;
  hue: "jade" | "gold" | "violet";
  trail: Array<{ x: number; y: number }>;
}

interface WindStreak {
  x: number;
  y: number;
  vx: number;
  vy: number;
  length: number;
  life: number;
  maxLife: number;
  alpha: number;
}

const INTENSITY_FACTOR: Record<ThemeFxIntensity, number> = {
  subtle: 0.55,
  medium: 1,
  epic: 1.65,
};

function drawSakuraOrApricot(
  ctx: CanvasRenderingContext2D,
  p: AmbientParticle,
) {
  ctx.save();
  ctx.translate(p.x, p.y);
  ctx.rotate(p.rotation);
  const tilt = 0.65 + 0.35 * Math.cos(p.swayPhase * 1.4);
  ctx.scale(1, tilt);

  const isApricot = p.variant % 3 === 0;
  const petalFill = isApricot
    ? `rgba(251, 191, 36, ${p.alpha})`
    : p.variant % 2 === 0
      ? `rgba(251, 113, 133, ${p.alpha})`
      : `rgba(244, 114, 182, ${p.alpha})`;

  ctx.fillStyle = petalFill;
  const r = p.size;
  for (let i = 0; i < 5; i += 1) {
    ctx.save();
    ctx.rotate((i * Math.PI * 2) / 5);
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.bezierCurveTo(-r * 0.45, -r * 0.35, -r * 0.42, -r * 1.05, 0, -r * 1.1);
    ctx.bezierCurveTo(r * 0.42, -r * 1.05, r * 0.45, -r * 0.35, 0, 0);
    ctx.fill();
    ctx.restore();
  }

  ctx.beginPath();
  ctx.arc(0, 0, r * 0.2, 0, Math.PI * 2);
  ctx.fillStyle = isApricot ? `rgba(180, 83, 9, ${p.alpha})` : `rgba(253, 224, 71, ${p.alpha})`;
  ctx.fill();
  ctx.restore();
}

function drawAutumnLeaf(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  size: number,
  rotation: number,
  swayPhase: number,
  alpha: number,
  variant: number,
) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(rotation);
  ctx.scale(1, 0.72 + 0.28 * Math.sin(swayPhase * 1.6));

  const colors = [
    `rgba(220, 38, 38, ${alpha})`,
    `rgba(234, 88, 12, ${alpha})`,
    `rgba(217, 119, 6, ${alpha})`,
    `rgba(245, 158, 11, ${alpha})`,
  ];
  ctx.fillStyle = colors[variant % colors.length];

  const s = size;
  if (variant % 2 === 0) {
    // Maple-inspired leaf silhouette
    ctx.beginPath();
    ctx.moveTo(0, -s);
    ctx.lineTo(s * 0.28, -s * 0.45);
    ctx.lineTo(s * 0.9, -s * 0.45);
    ctx.lineTo(s * 0.45, -s * 0.05);
    ctx.lineTo(s * 0.72, s * 0.52);
    ctx.lineTo(s * 0.14, s * 0.36);
    ctx.lineTo(0, s * 0.85);
    ctx.lineTo(-s * 0.14, s * 0.36);
    ctx.lineTo(-s * 0.72, s * 0.52);
    ctx.lineTo(-s * 0.45, -s * 0.05);
    ctx.lineTo(-s * 0.9, -s * 0.45);
    ctx.lineTo(-s * 0.28, -s * 0.45);
    ctx.closePath();
    ctx.fill();
  } else {
    // Ginkgo fan leaf
    ctx.beginPath();
    ctx.moveTo(0, s * 0.7);
    ctx.quadraticCurveTo(-s * 0.95, s * 0.05, -s * 0.65, -s * 0.65);
    ctx.quadraticCurveTo(-s * 0.15, -s * 0.9, 0, -s * 0.42);
    ctx.quadraticCurveTo(s * 0.15, -s * 0.9, s * 0.65, -s * 0.65);
    ctx.quadraticCurveTo(s * 0.95, s * 0.05, 0, s * 0.7);
    ctx.fill();
  }
  ctx.restore();
}

function drawSnowflake(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  size: number,
  rotation: number,
  alpha: number,
  crystal: boolean,
) {
  ctx.save();
  ctx.translate(x, y);
  if (!crystal) {
    const grad = ctx.createRadialGradient(0, 0, 0, 0, 0, size);
    grad.addColorStop(0, `rgba(255, 255, 255, ${alpha})`);
    grad.addColorStop(0.5, `rgba(191, 219, 254, ${alpha * 0.65})`);
    grad.addColorStop(1, "rgba(191, 219, 254, 0)");
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(0, 0, size, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
    return;
  }

  ctx.rotate(rotation);
  ctx.strokeStyle = `rgba(147, 197, 253, ${alpha})`;
  ctx.lineWidth = Math.max(1, size * 0.12);
  ctx.lineCap = "round";
  for (let i = 0; i < 6; i += 1) {
    ctx.save();
    ctx.rotate((i * Math.PI) / 3);
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(0, -size);
    ctx.moveTo(0, -size * 0.55);
    ctx.lineTo(-size * 0.26, -size * 0.78);
    ctx.moveTo(0, -size * 0.55);
    ctx.lineTo(size * 0.26, -size * 0.78);
    ctx.stroke();
    ctx.restore();
  }
  ctx.restore();
}

function drawFlyingSword(ctx: CanvasRenderingContext2D, sword: FlyingSword) {
  const fade =
    sword.isSkill
      ? Math.min(1, sword.life / 14) * Math.min(1, (sword.maxLife - sword.life + 10) / 10)
      : 0.9;
  const alpha = Math.max(0.05, Math.min(1, fade));

  const trailColor =
    sword.hue === "gold"
      ? `rgba(245, 158, 11, ${0.42 * alpha})`
      : sword.hue === "violet"
        ? `rgba(139, 92, 246, ${0.42 * alpha})`
        : `rgba(20, 184, 166, ${0.42 * alpha})`;
  const glowColor =
    sword.hue === "gold"
      ? "#f59e0b"
      : sword.hue === "violet"
        ? "#8b5cf6"
        : "#0d9488";

  // Draw sword qi trail
  if (sword.trail.length > 1) {
    for (let i = 1; i < sword.trail.length; i += 1) {
      const prev = sword.trail[i - 1];
      const curr = sword.trail[i];
      const progress = i / sword.trail.length;
      ctx.beginPath();
      ctx.moveTo(prev.x, prev.y);
      ctx.lineTo(curr.x, curr.y);
      ctx.strokeStyle = trailColor;
      ctx.globalAlpha = progress * 0.85 * alpha;
      ctx.lineWidth = (sword.isSkill ? 4.5 : 2.6) * progress * sword.scale;
      ctx.lineCap = "round";
      ctx.stroke();
    }
    ctx.globalAlpha = 1;
  }

  ctx.save();
  ctx.translate(sword.x, sword.y);
  ctx.rotate(sword.angle);
  ctx.scale(sword.scale, sword.scale);
  ctx.globalAlpha = alpha;

  // Aura glow around blade
  ctx.shadowColor = glowColor;
  ctx.shadowBlur = sword.isSkill ? 14 : 8;

  // Blade
  ctx.beginPath();
  ctx.moveTo(22, 0);
  ctx.lineTo(-6, -3.2);
  ctx.lineTo(-8, 0);
  ctx.lineTo(-6, 3.2);
  ctx.closePath();
  ctx.fillStyle = "#f0fdfa";
  ctx.fill();
  ctx.strokeStyle = glowColor;
  ctx.lineWidth = 1.1;
  ctx.stroke();

  // Center ridge
  ctx.beginPath();
  ctx.moveTo(19, 0);
  ctx.lineTo(-7, 0);
  ctx.strokeStyle = glowColor;
  ctx.lineWidth = 0.8;
  ctx.stroke();

  // Crossguard
  ctx.beginPath();
  ctx.moveTo(-7, -7);
  ctx.lineTo(-9, 0);
  ctx.lineTo(-7, 7);
  ctx.strokeStyle = "#d97706";
  ctx.lineWidth = 2.2;
  ctx.stroke();

  // Hilt & pommel
  ctx.beginPath();
  ctx.moveTo(-9, 0);
  ctx.lineTo(-17, 0);
  ctx.strokeStyle = "#0f172a";
  ctx.lineWidth = 2;
  ctx.stroke();

  ctx.beginPath();
  ctx.arc(-18.5, 0, 2, 0, Math.PI * 2);
  ctx.fillStyle = "#f59e0b";
  ctx.fill();

  ctx.restore();
}

function drawRuneCircle(ctx: CanvasRenderingContext2D, r: RippleEffect) {
  const t = r.life / r.maxLife;
  const alpha = (1 - t) * 0.78;
  ctx.save();
  ctx.translate(r.x, r.y);
  ctx.rotate(r.rotation);
  ctx.strokeStyle = `rgba(13, 148, 136, ${alpha})`;
  ctx.lineWidth = 1.6;

  // Outer circle
  ctx.beginPath();
  ctx.arc(0, 0, r.radius, 0, Math.PI * 2);
  ctx.stroke();

  // Inner circle
  ctx.beginPath();
  ctx.arc(0, 0, r.radius * 0.74, 0, Math.PI * 2);
  ctx.strokeStyle = `rgba(217, 119, 6, ${alpha * 0.9})`;
  ctx.stroke();

  // Bagua / Octagram star
  const sides = 8;
  ctx.beginPath();
  for (let i = 0; i <= sides; i += 1) {
    const a = (i * Math.PI * 2) / sides;
    const px = Math.cos(a) * r.radius * 0.92;
    const py = Math.sin(a) * r.radius * 0.92;
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
  ctx.strokeStyle = `rgba(20, 184, 166, ${alpha * 0.75})`;
  ctx.stroke();

  // Two rotated squares (spirit array)
  for (let sq = 0; sq < 2; sq += 1) {
    ctx.save();
    ctx.rotate((sq * Math.PI) / 4);
    const half = r.radius * 0.52;
    ctx.strokeStyle = `rgba(245, 158, 11, ${alpha * 0.8})`;
    ctx.strokeRect(-half, -half, half * 2, half * 2);
    ctx.restore();
  }

  ctx.restore();
}

export function ThemeFxCanvas({
  preset,
  intensity,
  interactions,
  soundEnabled,
  scope = "viewport",
  className = "",
}: ThemeFxCanvasProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const configRef = useRef({ preset, intensity, interactions, soundEnabled, scope });
  configRef.current = { preset, intensity, interactions, soundEnabled, scope };

  useEffect(() => {
    if (preset === "none") return;
    if (typeof window === "undefined") return;
    if (window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) return;

    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    let width = 0;
    let height = 0;
    let rafId = 0;
    let frameCount = 0;

    const pointer = {
      x: -9999,
      y: -9999,
      vx: 0,
      vy: 0,
      active: false,
      lastMoveAt: 0,
    };

    let globalWind = 0;
    let targetWind = 0;
    let scrollInertia = 0;
    let sweepLife = 0;
    const sweepMaxLife = 24;
    const holdState = {
      active: false,
      x: 0,
      y: 0,
      startedAt: 0,
      charge: 0,
    };
    const currentHour = new Date().getHours();
    const isEvening = currentHour >= 18 || currentHour < 6;

    const factor = INTENSITY_FACTOR[intensity];
    const isContainer = scope === "container";
    const baseCount = isContainer ? 22 : 42;
    const particleCount = Math.max(10, Math.round(baseCount * factor));

    const particles: AmbientParticle[] = [];
    const trails: TrailMote[] = [];
    const ripples: RippleEffect[] = [];
    const swords: FlyingSword[] = [];
    const windStreaks: WindStreak[] = [];

    const resize = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      if (isContainer && canvas.parentElement) {
        const rect = canvas.parentElement.getBoundingClientRect();
        width = Math.max(300, rect.width);
        height = Math.max(220, rect.height);
      } else {
        width = window.innerWidth;
        height = window.innerHeight;
      }
      canvas.width = Math.floor(width * dpr);
      canvas.height = Math.floor(height * dpr);
      canvas.style.width = `${width}px`;
      canvas.style.height = `${height}px`;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };

    const spawnAmbient = (randomY: boolean): AmbientParticle => {
      const depth = 0.5 + Math.random() * 0.9;
      if (preset === "cultivation") {
        // Rising spirit qi motes
        return {
          x: Math.random() * width,
          y: randomY ? Math.random() * height : height + 10,
          vx: (Math.random() - 0.5) * 0.4,
          vy: -(0.45 + Math.random() * 0.9) * depth,
          size: (1.8 + Math.random() * 2.8) * depth,
          rotation: 0,
          vRot: 0,
          swayPhase: Math.random() * Math.PI * 2,
          swayAmp: 0.4 + Math.random() * 0.6,
          alpha: 0.35 + Math.random() * 0.5,
          variant: Math.floor(Math.random() * 3),
          depth,
        };
      }
      if (preset === "summer") {
        // Floating sun dust & fireflies
        return {
          x: Math.random() * width,
          y: Math.random() * height,
          vx: (Math.random() - 0.5) * 0.35,
          vy: (Math.random() - 0.5) * 0.35,
          size: (2.5 + Math.random() * 4.5) * depth,
          rotation: 0,
          vRot: 0,
          swayPhase: Math.random() * Math.PI * 2,
          swayAmp: 0.3 + Math.random() * 0.5,
          alpha: 0.28 + Math.random() * 0.48,
          variant: Math.floor(Math.random() * 3),
          depth,
        };
      }

      return {
        x: Math.random() * width,
        y: randomY ? Math.random() * height : -20 - Math.random() * 40,
        vx: (Math.random() - 0.35) * 0.7,
        vy:
          preset === "winter"
            ? (0.65 + Math.random() * 1.1) * depth
            : preset === "autumn"
              ? (0.95 + Math.random() * 1.25) * depth
              : (0.75 + Math.random() * 0.95) * depth,
        size:
          preset === "winter"
            ? (2.5 + Math.random() * 5.2) * depth
            : preset === "autumn"
              ? (6.5 + Math.random() * 6.5) * depth
              : (5.2 + Math.random() * 5.2) * depth,
        rotation: Math.random() * Math.PI * 2,
        vRot: (Math.random() - 0.5) * 0.035,
        swayPhase: Math.random() * Math.PI * 2,
        swayAmp: preset === "autumn" ? 1.1 + Math.random() * 0.9 : 0.6 + Math.random() * 0.8,
        alpha: preset === "winter" ? 0.55 + Math.random() * 0.4 : 0.62 + Math.random() * 0.32,
        variant: Math.floor(Math.random() * 12),
        depth,
      };
    };

    const spawnAmbientSword = (): FlyingSword => {
      const fromLeft = Math.random() > 0.45;
      const startX = fromLeft ? -40 : width + 40;
      const startY = height * (0.12 + Math.random() * 0.75);
      const angle = fromLeft
        ? (Math.random() - 0.5) * 0.45
        : Math.PI + (Math.random() - 0.5) * 0.45;
      const speed = 2.6 + Math.random() * 2.2;
      const hues: Array<FlyingSword["hue"]> = ["jade", "gold", "violet"];
      return {
        x: startX,
        y: startY,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed,
        angle,
        speed,
        scale: isContainer ? 0.78 : 0.9 + Math.random() * 0.35,
        life: 0,
        maxLife: 9999,
        isSkill: false,
        hue: hues[Math.floor(Math.random() * 2)],
        trail: [],
      };
    };

    resize();
    for (let i = 0; i < particleCount; i += 1) {
      particles.push(spawnAmbient(true));
    }
    if (preset === "cultivation") {
      const swordCount = Math.max(2, Math.round((isContainer ? 3 : 4) * factor));
      for (let i = 0; i < swordCount; i += 1) {
        const s = spawnAmbientSword();
        s.x = Math.random() * width;
        s.y = Math.random() * height;
        swords.push(s);
      }
    }

    const emitBurst = (bx: number, by: number, epic: boolean) => {
      const count = epic ? 24 : 11;

      if (preset === "cultivation") {
        ripples.push({
          x: bx,
          y: by,
          radius: 10,
          maxRadius: epic ? 135 : 74,
          life: 0,
          maxLife: epic ? 46 : 30,
          color: "#0d9488",
          kind: "rune",
          rotation: Math.random() * Math.PI,
        });

        const swordBurstCount = epic ? 7 : 1;
        for (let i = 0; i < swordBurstCount; i += 1) {
          const baseAngle = epic
            ? -Math.PI * 0.85 + (i / Math.max(1, swordBurstCount - 1)) * Math.PI * 0.7
            : -Math.PI * 0.25 + (Math.random() - 0.5) * 0.9;
          const speed = epic ? 12 + Math.random() * 4 : 11;
          swords.push({
            x: bx,
            y: by,
            vx: Math.cos(baseAngle) * speed,
            vy: Math.sin(baseAngle) * speed,
            angle: baseAngle,
            speed,
            scale: epic ? 1.15 : 1.0,
            life: 0,
            maxLife: epic ? 54 : 38,
            isSkill: true,
            hue: i % 2 === 0 ? "jade" : "gold",
            trail: [],
          });
        }
        return;
      }

      ripples.push({
        x: bx,
        y: by,
        radius: 6,
        maxRadius: epic ? 110 : 56,
        life: 0,
        maxLife: 28,
        color:
          preset === "spring"
            ? "#f43f5e"
            : preset === "summer"
              ? "#eab308"
              : preset === "autumn"
                ? "#ea580c"
                : "#3b82f6",
        kind: preset === "winter" ? "frost" : "ring",
        rotation: Math.random() * Math.PI,
      });

      if (preset === "autumn") {
        targetWind = (Math.random() > 0.5 ? 1 : -1) * (epic ? 5.5 : 3.2);
        for (let i = 0; i < (epic ? 6 : 2); i += 1) {
          windStreaks.push({
            x: bx - 80 + Math.random() * 160,
            y: by - 60 + Math.random() * 120,
            vx: (targetWind >= 0 ? 1 : -1) * (8 + Math.random() * 6),
            vy: 1.5 + Math.random() * 2,
            length: 70 + Math.random() * 80,
            life: 0,
            maxLife: 28,
            alpha: 0.45,
          });
        }
      }

      for (let i = 0; i < count; i += 1) {
        const angle = (Math.PI * 2 * i) / count + Math.random() * 0.4;
        const speed = (epic ? 2.5 : 1.5) + Math.random() * (epic ? 4.5 : 2.8);
        trails.push({
          x: bx,
          y: by,
          vx: Math.cos(angle) * speed,
          vy: Math.sin(angle) * speed - (preset === "spring" || preset === "autumn" ? 1 : 0),
          life: 0,
          maxLife: 34 + Math.random() * 22,
          size: preset === "summer" ? 3 + Math.random() * 3 : 4.5 + Math.random() * 4.5,
          color:
            preset === "spring"
              ? i % 3 === 0
                ? "#fbbf24"
                : "#fb7185"
              : preset === "summer"
                ? "#facc15"
                : preset === "autumn"
                  ? i % 2 === 0
                    ? "#ea580c"
                    : "#f59e0b"
                  : "#93c5fd",
          kind:
            preset === "spring"
              ? "petal"
              : preset === "autumn"
                ? "leaf"
                : preset === "winter"
                  ? "frost"
                  : "spark",
          rotation: Math.random() * Math.PI * 2,
        });
      }
    };

    const getLocalCoords = (clientX: number, clientY: number) => {
      if (!isContainer) return { x: clientX, y: clientY, inside: true };
      const rect = canvas.getBoundingClientRect();
      const x = clientX - rect.left;
      const y = clientY - rect.top;
      return {
        x,
        y,
        inside: x >= 0 && y >= 0 && x <= rect.width && y <= rect.height,
      };
    };

    const onPointerMove = (e: MouseEvent) => {
      if (!configRef.current.interactions) return;
      const pos = getLocalCoords(e.clientX, e.clientY);
      if (!pos.inside) {
        pointer.active = false;
        return;
      }

      const dx = pointer.active ? pos.x - pointer.x : 0;
      const dy = pointer.active ? pos.y - pointer.y : 0;
      pointer.vx = Math.max(-18, Math.min(18, dx));
      pointer.vy = Math.max(-18, Math.min(18, dy));
      pointer.x = pos.x;
      pointer.y = pos.y;
      pointer.active = true;

      const now = performance.now();
      if (now - pointer.lastMoveAt < 28) return;
      pointer.lastMoveAt = now;

      const speed = Math.hypot(pointer.vx, pointer.vy);
      if (speed < 2.2) return;

      if (preset === "cultivation") {
        trails.push({
          x: pos.x,
          y: pos.y,
          vx: pointer.vx * 0.08,
          vy: pointer.vy * 0.08,
          life: 0,
          maxLife: 20,
          size: 3 + Math.min(4, speed * 0.25),
          color: Math.random() > 0.35 ? "#14b8a6" : "#f59e0b",
          kind: "qi",
          rotation: Math.atan2(pointer.vy, pointer.vx),
        });
      } else if (Math.random() < 0.65) {
        trails.push({
          x: pos.x + (Math.random() - 0.5) * 10,
          y: pos.y + (Math.random() - 0.5) * 10,
          vx: pointer.vx * 0.14 + (Math.random() - 0.5) * 0.8,
          vy: pointer.vy * 0.14 + (preset === "summer" ? -0.4 : 0.5),
          life: 0,
          maxLife: 24,
          size: preset === "spring" ? 4.2 : preset === "autumn" ? 5 : 2.8,
          color:
            preset === "spring"
              ? "#fda4af"
              : preset === "summer"
                ? "#fde047"
                : preset === "autumn"
                  ? "#fb923c"
                  : "#bae6fd",
          kind:
            preset === "spring"
              ? "petal"
              : preset === "autumn"
                ? "leaf"
                : preset === "winter"
                  ? "frost"
                  : "spark",
          rotation: Math.random() * Math.PI * 2,
        });
      }

      // Fast autumn swipe triggers a local wind streak
      if (preset === "autumn" && speed > 10 && Math.random() < 0.45) {
        windStreaks.push({
          x: pos.x,
          y: pos.y,
          vx: pointer.vx * 0.85,
          vy: pointer.vy * 0.55 + 1,
          length: 55 + Math.random() * 45,
          life: 0,
          maxLife: 18,
          alpha: 0.35,
        });
      }
    };

    const onClick = (e: MouseEvent) => {
      themeSoundEngine.unlock();
      if (!configRef.current.interactions) return;
      const pos = getLocalCoords(e.clientX, e.clientY);
      if (!pos.inside) return;
      emitBurst(pos.x, pos.y, false);
      if (configRef.current.soundEnabled) {
        themeSoundEngine.playClick(configRef.current.preset);
      }
    };

    const onDoubleClick = (e: MouseEvent) => {
      themeSoundEngine.unlock();
      if (!configRef.current.interactions) return;
      const pos = getLocalCoords(e.clientX, e.clientY);
      if (!pos.inside) return;
      emitBurst(pos.x, pos.y, true);
      if (configRef.current.soundEnabled) {
        themeSoundEngine.playSkill(configRef.current.preset);
      }
    };

    const onWheel = (e: WheelEvent) => {
      if (!configRef.current.interactions) return;
      if (isContainer) {
        const pos = getLocalCoords(e.clientX, e.clientY);
        if (!pos.inside) return;
      }
      const delta = Math.max(-6, Math.min(6, e.deltaY * 0.04));
      scrollInertia = Math.max(-8, Math.min(8, scrollInertia + delta));
      if (preset === "autumn" && Math.abs(delta) > 1.2) {
        targetWind = (delta > 0 ? 1 : -1) * 3.8;
        windStreaks.push({
          x: Math.random() * width,
          y: Math.random() * height,
          vx: targetWind * 3.2,
          vy: delta * 1.4,
          length: 90 + Math.random() * 80,
          life: 0,
          maxLife: 24,
          alpha: 0.35,
        });
      }
      if (configRef.current.soundEnabled && Math.abs(delta) > 1) {
        themeSoundEngine.pulseScroll(configRef.current.preset, Math.abs(delta) / 6);
      }
    };

    let lastWindowScrollY = window.scrollY;
    const onScroll = () => {
      if (isContainer || !configRef.current.interactions) return;
      const dy = window.scrollY - lastWindowScrollY;
      lastWindowScrollY = window.scrollY;
      if (Math.abs(dy) < 1) return;
      scrollInertia = Math.max(-8, Math.min(8, scrollInertia + dy * 0.06));
      if (configRef.current.soundEnabled && Math.abs(dy) > 18) {
        themeSoundEngine.pulseScroll(configRef.current.preset, Math.min(1, Math.abs(dy) / 80));
      }
    };

    const onCustomBurst = (ev: Event) => {
      const customEv = ev as CustomEvent<ThemeFxBurstDetail>;
      const bx = customEv.detail?.x ?? width * 0.5;
      const by = customEv.detail?.y ?? height * 0.45;
      emitBurst(bx, by, customEv.detail?.epic ?? true);
      if (configRef.current.soundEnabled) {
        themeSoundEngine.playSkill(configRef.current.preset);
      }
    };

    const onRouteSweep = () => {
      if (isContainer) return;
      sweepLife = 1;
      if (preset === "autumn") {
        targetWind = 4.2;
      }
    };

    const onMouseDown = (e: MouseEvent) => {
      if (e.button !== 0 || !configRef.current.interactions) return;
      const targetEl = e.target as HTMLElement | null;
      if (targetEl && /^(INPUT|TEXTAREA|SELECT)$/.test(targetEl.tagName)) return;
      const pos = getLocalCoords(e.clientX, e.clientY);
      if (!pos.inside) return;
      holdState.active = true;
      holdState.x = pos.x;
      holdState.y = pos.y;
      holdState.startedAt = performance.now();
      holdState.charge = 0;
    };

    const onMouseUp = () => {
      if (!holdState.active) return;
      const releasedCharge = holdState.charge;
      const hx = holdState.x;
      const hy = holdState.y;
      holdState.active = false;
      holdState.charge = 0;
      if (releasedCharge >= 0.35 && configRef.current.interactions) {
        emitBurst(hx, hy, true);
        if (configRef.current.soundEnabled) {
          themeSoundEngine.playSkill(configRef.current.preset);
        }
      }
    };

    const loop = () => {
      if (document.hidden) {
        rafId = window.requestAnimationFrame(loop);
        return;
      }

      frameCount += 1;
      ctx.clearRect(0, 0, width, height);

      if (holdState.active) {
        const heldMs = performance.now() - holdState.startedAt;
        if (heldMs > 220) {
          holdState.charge = Math.min(1, (heldMs - 220) / 700);
          if (pointer.active) {
            holdState.x = pointer.x;
            holdState.y = pointer.y;
          }
        }
      }

      // Autumn periodic wind gusts
      if (preset === "autumn") {
        if (frameCount % 220 === 0) {
          targetWind = (Math.random() - 0.35) * 4.2;
          if (Math.abs(targetWind) > 1.8) {
            for (let i = 0; i < 3; i += 1) {
              windStreaks.push({
                x: targetWind > 0 ? -100 : width + 100,
                y: Math.random() * height,
                vx: targetWind * 3.8,
                vy: 1.1 + Math.random() * 1.4,
                length: 110 + Math.random() * 90,
                life: 0,
                maxLife: 45,
                alpha: 0.28,
              });
            }
          }
        }
        globalWind += (targetWind - globalWind) * 0.025;
        targetWind *= 0.992;
      } else {
        globalWind = Math.sin(frameCount * 0.01) * 0.4;
      }

      scrollInertia *= 0.92;

      // Summer diagonal sunbeams (daytime) or subtle night atmosphere
      if (preset === "summer" && !isEvening) {
        ctx.save();
        const beamShift = Math.sin(frameCount * 0.008) * 35 + scrollInertia * 8;
        for (let b = 0; b < 3; b += 1) {
          const xStart = width * (0.55 + b * 0.16) + beamShift;
          const grad = ctx.createLinearGradient(xStart, 0, xStart - width * 0.35, height * 0.85);
          grad.addColorStop(0, "rgba(253, 224, 71, 0.11)");
          grad.addColorStop(0.6, "rgba(254, 240, 138, 0.04)");
          grad.addColorStop(1, "rgba(254, 240, 138, 0)");
          ctx.fillStyle = grad;
          ctx.beginPath();
          ctx.moveTo(xStart - 45, 0);
          ctx.lineTo(xStart + 65, 0);
          ctx.lineTo(xStart - width * 0.25 + 120, height);
          ctx.lineTo(xStart - width * 0.25 - 120, height);
          ctx.closePath();
          ctx.fill();
        }
        ctx.restore();
      }

      // Route transition sweep
      if (sweepLife > 0) {
        const p = sweepLife / sweepMaxLife;
        const sx = p * (width + 260) - 130;
        const alpha = Math.sin(p * Math.PI) * 0.55;
        const sweepColor =
          preset === "cultivation"
            ? `rgba(20, 184, 166, ${alpha})`
            : preset === "spring"
              ? `rgba(251, 113, 133, ${alpha})`
              : preset === "autumn"
                ? `rgba(249, 115, 22, ${alpha})`
                : preset === "winter"
                  ? `rgba(147, 197, 253, ${alpha})`
                  : `rgba(250, 204, 21, ${alpha})`;

        ctx.save();
        const grad = ctx.createLinearGradient(sx - 180, height * 0.28, sx, height * 0.12);
        grad.addColorStop(0, "rgba(255,255,255,0)");
        grad.addColorStop(0.7, sweepColor);
        grad.addColorStop(1, "rgba(255,255,255,0)");
        ctx.strokeStyle = grad;
        ctx.lineWidth = preset === "cultivation" ? 4 : 3;
        ctx.beginPath();
        ctx.moveTo(sx - 180, height * 0.28);
        ctx.quadraticCurveTo(sx - 80, height * 0.16, sx, height * 0.12);
        ctx.stroke();
        ctx.restore();

        sweepLife += 1;
        if (sweepLife > sweepMaxLife) {
          sweepLife = 0;
        }
      }

      // Wind streaks (Autumn)
      for (let i = windStreaks.length - 1; i >= 0; i -= 1) {
        const ws = windStreaks[i];
        ws.x += ws.vx;
        ws.y += ws.vy;
        ws.life += 1;
        const progress = ws.life / ws.maxLife;
        const alpha = Math.sin(progress * Math.PI) * ws.alpha;
        const angle = Math.atan2(ws.vy, ws.vx);

        ctx.save();
        ctx.translate(ws.x, ws.y);
        ctx.rotate(angle);
        const grad = ctx.createLinearGradient(-ws.length, 0, 0, 0);
        grad.addColorStop(0, "rgba(251, 146, 60, 0)");
        grad.addColorStop(0.5, `rgba(249, 115, 22, ${alpha})`);
        grad.addColorStop(1, "rgba(254, 215, 170, 0)");
        ctx.strokeStyle = grad;
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.moveTo(-ws.length, 0);
        ctx.quadraticCurveTo(-ws.length * 0.5, -6, 0, 0);
        ctx.stroke();
        ctx.restore();

        if (ws.life >= ws.maxLife) {
          windStreaks.splice(i, 1);
        }
      }

      // Ambient particles
      for (let i = 0; i < particles.length; i += 1) {
        const p = particles[i];
        p.swayPhase += 0.03;
        p.rotation += p.vRot;

        // Press & hold charge vortex attraction
        if (holdState.active && holdState.charge > 0.02) {
          const hdx = holdState.x - p.x;
          const hdy = holdState.y - p.y;
          const hdist = Math.hypot(hdx, hdy);
          if (hdist > 6 && hdist < 260) {
            const pull = (1 - hdist / 260) * (0.9 + holdState.charge * 1.6);
            // Tangential + inward spiral
            p.vx += (hdx / hdist) * pull - (hdy / hdist) * pull * 0.45;
            p.vy += (hdy / hdist) * pull + (hdx / hdist) * pull * 0.45;
          }
        }

        // Cursor physics interaction
        if (configRef.current.interactions && pointer.active) {
          const dx = p.x - pointer.x;
          const dy = p.y - pointer.y;
          const dist = Math.hypot(dx, dy);
          const radius = preset === "summer" ? 130 : 95;
          if (dist > 1 && dist < radius) {
            const force = (1 - dist / radius) * 0.45;
            if (preset === "summer") {
              // Fireflies gently drift toward cursor warmth
              p.vx -= (dx / dist) * force * 0.35;
              p.vy -= (dy / dist) * force * 0.35;
            } else {
              // Petals / leaves / snow swirl away in breeze
              p.vx += (dx / dist) * force + pointer.vx * 0.025;
              p.vy += (dy / dist) * force + pointer.vy * 0.025;
            }
          }
        }

        if (preset === "summer") {
          p.x += p.vx + Math.sin(p.swayPhase) * 0.25;
          p.y += p.vy + Math.cos(p.swayPhase * 0.8) * 0.25 - scrollInertia * 0.25;
          p.vx *= 0.98;
          p.vy *= 0.98;
          if (p.x < -20) p.x = width + 20;
          if (p.x > width + 20) p.x = -20;
          if (p.y < -20) p.y = height + 20;
          if (p.y > height + 20) p.y = -20;

          const glow = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, p.size * (isEvening ? 3.0 : 2.4));
          const pulse = 0.65 + 0.35 * Math.sin(p.swayPhase * 1.8);
          const coreColor = isEvening
            ? `rgba(163, 230, 53, ${p.alpha * pulse})`
            : `rgba(250, 204, 21, ${p.alpha * pulse})`;
          const haloColor = isEvening
            ? `rgba(250, 204, 21, ${p.alpha * 0.42 * pulse})`
            : `rgba(253, 224, 71, ${p.alpha * 0.35 * pulse})`;
          glow.addColorStop(0, coreColor);
          glow.addColorStop(0.5, haloColor);
          glow.addColorStop(1, "rgba(253, 224, 71, 0)");
          ctx.fillStyle = glow;
          ctx.beginPath();
          ctx.arc(p.x, p.y, p.size * 2.4, 0, Math.PI * 2);
          ctx.fill();
          continue;
        }

        if (preset === "cultivation") {
          p.x += p.vx + Math.sin(p.swayPhase) * p.swayAmp * 0.35;
          p.y += p.vy - scrollInertia * 0.55;
          p.vx *= 0.97;
          if (p.y < -15) {
            particles[i] = spawnAmbient(false);
          }
          if (p.x < -10) p.x = width + 10;
          if (p.x > width + 10) p.x = -10;

          const moteColor =
            p.variant === 0
              ? `rgba(245, 158, 11, ${p.alpha})`
              : `rgba(20, 184, 166, ${p.alpha})`;
          const glow = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, p.size * 2.5);
          glow.addColorStop(0, moteColor);
          glow.addColorStop(1, "rgba(20, 184, 166, 0)");
          ctx.fillStyle = glow;
          ctx.beginPath();
          ctx.arc(p.x, p.y, p.size * 2.5, 0, Math.PI * 2);
          ctx.fill();
          continue;
        }

        // Falling particles: spring, autumn, winter
        p.x += p.vx + globalWind * p.depth + Math.sin(p.swayPhase) * p.swayAmp + scrollInertia * 0.35;
        p.y += p.vy + Math.abs(scrollInertia) * 0.45 * p.depth;
        p.vx *= 0.96;

        if (p.y > height + 30 || p.x < -60 || p.x > width + 60) {
          particles[i] = spawnAmbient(false);
          if (p.x < -60) particles[i].x = width + 15;
          if (p.x > width + 60) particles[i].x = -15;
        }

        if (preset === "spring") {
          drawSakuraOrApricot(ctx, p);
        } else if (preset === "autumn") {
          drawAutumnLeaf(ctx, p.x, p.y, p.size, p.rotation, p.swayPhase, p.alpha, p.variant);
        } else if (preset === "winter") {
          drawSnowflake(ctx, p.x, p.y, p.size, p.rotation, p.alpha, p.variant % 4 === 0);
        }
      }

      // Flying swords (Cultivation)
      if (preset === "cultivation") {
        for (let i = swords.length - 1; i >= 0; i -= 1) {
          const s = swords[i];
          s.life += 1;

          if (!s.isSkill) {
            // Subtle steering toward cursor if active, otherwise graceful wave
            if (configRef.current.interactions && pointer.active) {
              const targetAngle = Math.atan2(pointer.y - s.y, pointer.x - s.x);
              let diff = targetAngle - s.angle;
              while (diff > Math.PI) diff -= Math.PI * 2;
              while (diff < -Math.PI) diff += Math.PI * 2;
              s.angle += diff * 0.025;
            } else {
              s.angle += Math.sin(frameCount * 0.02 + i * 2) * 0.015;
            }
            const boost = 1 + Math.min(1.8, Math.abs(scrollInertia) * 0.25);
            s.vx = Math.cos(s.angle) * s.speed * boost;
            s.vy = Math.sin(s.angle) * s.speed * boost + scrollInertia * 0.35;
            s.x += s.vx;
            s.y += s.vy;

            if (s.x < -60) s.x = width + 50;
            if (s.x > width + 60) s.x = -50;
            if (s.y < -60) s.y = height + 50;
            if (s.y > height + 60) s.y = -50;
          } else {
            s.x += s.vx;
            s.y += s.vy;
            s.vx *= 0.985;
            s.vy *= 0.985;
          }

          s.trail.push({ x: s.x, y: s.y });
          if (s.trail.length > (s.isSkill ? 14 : 10)) {
            s.trail.shift();
          }

          drawFlyingSword(ctx, s);

          if (s.isSkill && s.life >= s.maxLife) {
            swords.splice(i, 1);
          }
        }
      }

      // Ripples & Runes
      for (let i = ripples.length - 1; i >= 0; i -= 1) {
        const r = ripples[i];
        r.life += 1;
        const progress = r.life / r.maxLife;
        r.radius = 8 + (r.maxRadius - 8) * (1 - Math.pow(1 - progress, 2));
        r.rotation += 0.025;

        if (r.kind === "rune") {
          drawRuneCircle(ctx, r);
        } else if (r.kind === "frost") {
          const alpha = (1 - progress) * 0.7;
          drawSnowflake(ctx, r.x, r.y, r.radius * 0.5, r.rotation, alpha, true);
        } else {
          ctx.save();
          ctx.beginPath();
          ctx.arc(r.x, r.y, r.radius, 0, Math.PI * 2);
          ctx.strokeStyle = r.color;
          ctx.globalAlpha = (1 - progress) * 0.45;
          ctx.lineWidth = 2;
          ctx.stroke();
          ctx.restore();
        }

        if (r.life >= r.maxLife) {
          ripples.splice(i, 1);
        }
      }

      // Interactive trail motes
      for (let i = trails.length - 1; i >= 0; i -= 1) {
        const m = trails[i];
        m.life += 1;
        m.x += m.vx;
        m.y += m.vy;
        if (m.kind === "petal" || m.kind === "leaf") {
          m.vy += 0.04;
          m.rotation += 0.08;
        } else {
          m.vx *= 0.95;
          m.vy *= 0.95;
        }
        const alpha = Math.max(0, 1 - m.life / m.maxLife);

        ctx.save();
        ctx.globalAlpha = alpha;
        if (m.kind === "qi") {
          ctx.translate(m.x, m.y);
          ctx.rotate(m.rotation);
          ctx.fillStyle = m.color;
          ctx.beginPath();
          ctx.ellipse(0, 0, m.size * 1.9, m.size * 0.55, 0, 0, Math.PI * 2);
          ctx.fill();
        } else if (m.kind === "leaf") {
          drawAutumnLeaf(ctx, m.x, m.y, m.size, m.rotation, m.life * 0.1, alpha, i);
        } else {
          ctx.fillStyle = m.color;
          ctx.beginPath();
          ctx.arc(m.x, m.y, m.size * 0.65, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.restore();

        if (m.life >= m.maxLife) {
          trails.splice(i, 1);
        }
      }

      // Press & hold charge ring visual
      if (holdState.active && holdState.charge > 0.05) {
        const ringRadius = 18 + holdState.charge * 34;
        const chargeColor =
          preset === "cultivation"
            ? "#14b8a6"
            : preset === "spring"
              ? "#fb7185"
              : preset === "autumn"
                ? "#f97316"
                : preset === "winter"
                  ? "#60a5fa"
                  : "#facc15";
        ctx.save();
        ctx.translate(holdState.x, holdState.y);
        ctx.rotate(frameCount * 0.08);
        ctx.strokeStyle = chargeColor;
        ctx.globalAlpha = 0.35 + holdState.charge * 0.55;
        ctx.lineWidth = 2 + holdState.charge * 1.5;
        ctx.setLineDash([8, 6]);
        ctx.beginPath();
        ctx.arc(0, 0, ringRadius, 0, Math.PI * 2 * holdState.charge);
        ctx.stroke();
        ctx.restore();
      }

      rafId = window.requestAnimationFrame(loop);
    };

    window.addEventListener("resize", resize);
    window.addEventListener("mousemove", onPointerMove, { passive: true });
    window.addEventListener("mousedown", onMouseDown, { passive: true });
    window.addEventListener("mouseup", onMouseUp, { passive: true });
    window.addEventListener("click", onClick, { passive: true });
    window.addEventListener("dblclick", onDoubleClick, { passive: true });
    window.addEventListener("wheel", onWheel, { passive: true });
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener(THEME_FX_BURST_EVENT, onCustomBurst);
    window.addEventListener(THEME_ROUTE_SWEEP_EVENT, onRouteSweep);

    rafId = window.requestAnimationFrame(loop);

    return () => {
      window.cancelAnimationFrame(rafId);
      window.removeEventListener("resize", resize);
      window.removeEventListener("mousemove", onPointerMove);
      window.removeEventListener("mousedown", onMouseDown);
      window.removeEventListener("mouseup", onMouseUp);
      window.removeEventListener("click", onClick);
      window.removeEventListener("dblclick", onDoubleClick);
      window.removeEventListener("wheel", onWheel);
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener(THEME_FX_BURST_EVENT, onCustomBurst);
      window.removeEventListener(THEME_ROUTE_SWEEP_EVENT, onRouteSweep);
    };
  }, [preset, intensity, scope]);

  if (preset === "none") return null;

  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      className={
        scope === "container"
          ? `pointer-events-none absolute inset-0 z-20 ${className}`
          : `pointer-events-none fixed inset-0 z-40 ${className}`
      }
    />
  );
}

