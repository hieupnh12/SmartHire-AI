import type {
  AtmosphericThemePreset,
  ThemeBgmTrack,
} from "@/features/tenant/admin/landing/types/landing";
import { resolveBgmTrackForPreset } from "./themePresets";

type ResolvedBgmTrack = Exclude<ThemeBgmTrack, "auto">;

/**
 * Pure Web Audio API synthesizer for atmospheric themes + built-in procedural BGM.
 * Avoids external MP3 dependencies while obeying browser autoplay policies.
 */
class ThemeSoundEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private ambientGain: GainNode | null = null;
  private bgmGain: GainNode | null = null;
  private ambientStopper: (() => void) | null = null;
  private bgmTimer: number | null = null;
  private bgmStep = 0;
  private currentPreset: AtmosphericThemePreset = "none";
  private currentBgm: ResolvedBgmTrack = "none";
  private enabled = false;
  private volume = 0.25;
  private lastScrollAudioAt = 0;

  private ensureContext(): AudioContext | null {
    if (typeof window === "undefined") return null;
    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return null;
      this.ctx = new AudioCtx();
      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.value = this.enabled ? this.volume : 0;
      this.masterGain.connect(this.ctx.destination);

      this.ambientGain = this.ctx.createGain();
      this.ambientGain.gain.value = 0.35;
      this.ambientGain.connect(this.masterGain);

      this.bgmGain = this.ctx.createGain();
      this.bgmGain.gain.value = 0.55;
      this.bgmGain.connect(this.masterGain);
    }
    if (this.ctx.state === "suspended") {
      void this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  public unlock() {
    if (!this.enabled || this.currentPreset === "none") return;
    const ctx = this.ensureContext();
    if (!ctx) return;
    if (!this.ambientStopper) {
      this.startAmbient(this.currentPreset);
    }
    if (this.currentBgm !== "none" && this.bgmTimer === null) {
      this.startBgm(this.currentBgm);
    }
  }

  public configure(opts: {
    preset: AtmosphericThemePreset;
    enabled: boolean;
    volumePercent: number;
    bgmTrack?: ThemeBgmTrack;
  }) {
    const nextVolume = Math.max(0, Math.min(1, opts.volumePercent / 100));
    const nextBgm =
      opts.preset === "none"
        ? "none"
        : resolveBgmTrackForPreset(opts.bgmTrack ?? "auto", opts.preset);

    const presetChanged = this.currentPreset !== opts.preset;
    const bgmChanged = this.currentBgm !== nextBgm;
    const enabledChanged = this.enabled !== opts.enabled;

    this.currentPreset = opts.preset;
    this.currentBgm = nextBgm;
    this.enabled = opts.enabled;
    this.volume = nextVolume;

    if (!this.enabled || this.currentPreset === "none") {
      if (this.masterGain && this.ctx) {
        this.masterGain.gain.setTargetAtTime(0, this.ctx.currentTime, 0.08);
      }
      this.stopAmbient();
      this.stopBgm();
      return;
    }

    const ctx = this.ensureContext();
    if (!ctx || !this.masterGain) return;
    this.masterGain.gain.setTargetAtTime(this.volume, ctx.currentTime, 0.12);

    if (presetChanged || enabledChanged || !this.ambientStopper) {
      this.startAmbient(this.currentPreset);
    }
    if (bgmChanged || enabledChanged || this.bgmTimer === null) {
      this.startBgm(this.currentBgm);
    }
  }

  private createNoiseBuffer(ctx: AudioContext, seconds = 3): AudioBuffer {
    const sampleRate = ctx.sampleRate;
    const length = sampleRate * seconds;
    const buffer = ctx.createBuffer(1, length, sampleRate);
    const data = buffer.getChannelData(0);
    let b0 = 0;
    let b1 = 0;
    let b2 = 0;
    for (let i = 0; i < length; i += 1) {
      const white = Math.random() * 2 - 1;
      b0 = 0.99765 * b0 + white * 0.099046;
      b1 = 0.963 * b1 + white * 0.2965164;
      b2 = 0.57 * b2 + white * 1.0526913;
      data[i] = (b0 + b1 + b2 + white * 0.1848) * 0.06;
    }
    return buffer;
  }

  private startAmbient(preset: AtmosphericThemePreset) {
    this.stopAmbient();
    if (preset === "none") return;
    const ctx = this.ctx;
    const target = this.ambientGain;
    if (!ctx || !target) return;

    const cleanupFns: Array<() => void> = [];

    if (preset === "cultivation") {
      // Ethereal fifth-interval meditative drone
      const freqs = [146.83, 220.0, 293.66]; // D3, A3, D4
      const filter = ctx.createBiquadFilter();
      filter.type = "lowpass";
      filter.frequency.value = 520;
      filter.connect(target);

      const lfo = ctx.createOscillator();
      const lfoGain = ctx.createGain();
      lfo.frequency.value = 0.14;
      lfoGain.gain.value = 180;
      lfo.connect(lfoGain);
      lfoGain.connect(filter.frequency);
      lfo.start();
      cleanupFns.push(() => {
        try {
          lfo.stop();
          lfo.disconnect();
          filter.disconnect();
        } catch {
          // ignore
        }
      });

      freqs.forEach((f, idx) => {
        const osc = ctx.createOscillator();
        const g = ctx.createGain();
        osc.type = idx === 1 ? "triangle" : "sine";
        osc.frequency.value = f;
        g.gain.value = idx === 0 ? 0.06 : 0.032;
        osc.connect(g);
        g.connect(filter);
        osc.start();
        cleanupFns.push(() => {
          try {
            osc.stop();
            osc.disconnect();
            g.disconnect();
          } catch {
            // ignore
          }
        });
      });
    } else {
      // Filtered pink-noise wind / stream ambient
      const src = ctx.createBufferSource();
      src.buffer = this.createNoiseBuffer(ctx, 4);
      src.loop = true;

      const filter = ctx.createBiquadFilter();
      filter.type = preset === "summer" ? "lowpass" : "bandpass";
      filter.frequency.value =
        preset === "autumn" ? 420 : preset === "winter" ? 310 : preset === "spring" ? 540 : 620;
      filter.Q.value = preset === "autumn" ? 2.2 : preset === "winter" ? 2.8 : 1.1;

      const lfo = ctx.createOscillator();
      const lfoGain = ctx.createGain();
      lfo.frequency.value = preset === "autumn" ? 0.22 : 0.12;
      lfoGain.gain.value = preset === "autumn" ? 240 : 120;
      lfo.connect(lfoGain);
      lfoGain.connect(filter.frequency);

      const baseGain = ctx.createGain();
      baseGain.gain.value = preset === "autumn" ? 0.42 : 0.26;

      src.connect(filter);
      filter.connect(baseGain);
      baseGain.connect(target);

      src.start();
      lfo.start();

      cleanupFns.push(() => {
        try {
          src.stop();
          lfo.stop();
          src.disconnect();
          lfo.disconnect();
          filter.disconnect();
          baseGain.disconnect();
        } catch {
          // ignore
        }
      });
    }

    this.ambientStopper = () => {
      cleanupFns.forEach((fn) => fn());
    };
  }

  private stopAmbient() {
    if (this.ambientStopper) {
      this.ambientStopper();
      this.ambientStopper = null;
    }
  }

  private playBgmVoice(
    ctx: AudioContext,
    dest: AudioNode,
    freq: number,
    durationSec: number,
    peak: number,
    wave: OscillatorType,
    vibrato = false,
  ) {
    const now = ctx.currentTime + 0.02;
    const osc = ctx.createOscillator();
    const filter = ctx.createBiquadFilter();
    const gain = ctx.createGain();

    osc.type = wave;
    osc.frequency.setValueAtTime(freq, now);

    if (vibrato) {
      const lfo = ctx.createOscillator();
      const lfoGain = ctx.createGain();
      lfo.frequency.value = 4.8;
      lfoGain.gain.value = 3.5;
      lfo.connect(lfoGain);
      lfoGain.connect(osc.frequency);
      lfo.start(now);
      lfo.stop(now + durationSec + 0.05);
    }

    filter.type = "lowpass";
    filter.frequency.setValueAtTime(Math.min(3400, freq * 4.2), now);
    filter.frequency.exponentialRampToValueAtTime(Math.max(400, freq * 1.6), now + durationSec);

    gain.gain.setValueAtTime(0.0008, now);
    gain.gain.linearRampToValueAtTime(peak, now + 0.03);
    gain.gain.exponentialRampToValueAtTime(0.0008, now + durationSec);

    osc.connect(filter);
    filter.connect(gain);
    gain.connect(dest);

    osc.start(now);
    osc.stop(now + durationSec + 0.05);
  }

  private startBgm(track: ResolvedBgmTrack) {
    this.stopBgm();
    if (track === "none" || !this.ctx || !this.bgmGain) return;

    this.bgmStep = 0;

    // Curated musical sequences (Hz) per track
    const sequences: Record<
      Exclude<ResolvedBgmTrack, "none">,
      {
        stepMs: number;
        melody: Array<number | null>;
        bass: Array<number | null>;
        wave: OscillatorType;
        decaySec: number;
        vibrato?: boolean;
      }
    > = {
      // Xuân Hoa Khúc — F major pentatonic harp
      spring_blossom: {
        stepMs: 390,
        melody: [349.23, 440.0, 523.25, 587.33, 698.46, 587.33, 523.25, null, 440.0, 523.25, 698.46, 587.33, 523.25, 440.0, 392.0, null],
        bass: [174.61, null, null, null, 196.0, null, null, null, 220.0, null, null, null, 174.61, null, null, null],
        wave: "triangle",
        decaySec: 1.45,
      },
      // Hạ Nhật Thanh Phong — Warm Cmaj7 / Fmaj7 kalimba
      summer_breeze: {
        stepMs: 350,
        melody: [523.25, 659.25, 783.99, 987.77, 783.99, 659.25, 587.33, null, 698.46, 880.0, 783.99, 659.25, 523.25, null, 587.33, null],
        bass: [130.81, null, null, null, 196.0, null, null, null, 174.61, null, null, null, 196.0, null, null, null],
        wave: "sine",
        decaySec: 1.25,
      },
      // Thu Phong Điệu — Nostalgic A minor pentatonic
      autumn_melody: {
        stepMs: 440,
        melody: [440.0, 392.0, 329.63, null, 293.66, 329.63, 392.0, null, 523.25, 440.0, 392.0, 329.63, 293.66, null, 220.0, null],
        bass: [110.0, null, null, null, 146.83, null, null, null, 130.81, null, null, null, 110.0, null, null, null],
        wave: "triangle",
        decaySec: 1.65,
      },
      // Đông Tuyết Ca — Delicate crystal music box
      winter_crystal: {
        stepMs: 410,
        melody: [587.33, 698.46, 880.0, null, 1046.5, 880.0, 698.46, null, 659.25, 783.99, 880.0, null, 698.46, 587.33, null, null],
        bass: [146.83, null, null, null, 174.61, null, null, null, 130.81, null, null, null, 146.83, null, null, null],
        wave: "sine",
        decaySec: 1.5,
      },
      // Kiếm Đạo Cổ Phong — Expressive D pentatonic guzheng + vibrato
      cultivation_guzheng: {
        stepMs: 430,
        melody: [293.66, 440.0, 587.33, null, 659.25, 587.33, 493.88, 440.0, 392.0, 440.0, 587.33, null, 783.99, 659.25, 587.33, null],
        bass: [146.83, null, null, null, 196.0, null, null, null, 164.81, null, null, null, 146.83, null, null, null],
        wave: "sawtooth",
        decaySec: 1.85,
        vibrato: true,
      },
    };

    const seq = sequences[track];

    const tick = () => {
      if (!this.enabled || !this.ctx || !this.bgmGain || this.ctx.state === "suspended") return;
      const idx = this.bgmStep % seq.melody.length;
      const mFreq = seq.melody[idx];
      const bFreq = seq.bass[idx];

      if (mFreq) {
        this.playBgmVoice(
          this.ctx,
          this.bgmGain,
          mFreq,
          seq.decaySec,
          seq.wave === "sawtooth" ? 0.08 : 0.14,
          seq.wave,
          Boolean(seq.vibrato && idx % 4 === 2),
        );
      }
      if (bFreq) {
        this.playBgmVoice(this.ctx, this.bgmGain, bFreq, seq.decaySec * 1.4, 0.11, "sine", false);
      }

      this.bgmStep += 1;
    };

    tick();
    this.bgmTimer = window.setInterval(tick, seq.stepMs);
  }

  private stopBgm() {
    if (this.bgmTimer !== null) {
      window.clearInterval(this.bgmTimer);
      this.bgmTimer = null;
    }
  }

  public playClick(preset: AtmosphericThemePreset) {
    if (!this.enabled || preset === "none") return;
    const ctx = this.ensureContext();
    if (!ctx || !this.masterGain) return;
    const now = ctx.currentTime;

    if (preset === "cultivation") {
      this.playSwordWhoosh(ctx, this.masterGain, now, false);
      return;
    }

    if (preset === "autumn") {
      // Crisp leaf rustle + warm wooden tone
      this.playWindGust(ctx, this.masterGain, now, 0.35);
      this.playBellNote(ctx, this.masterGain, now, 392, 0.14, "triangle");
      return;
    }

    if (preset === "winter") {
      const notes = [1046.5, 1318.5, 1567.98];
      const note = notes[Math.floor(Math.random() * notes.length)];
      this.playBellNote(ctx, this.masterGain, now, note, 0.16, "sine");
      return;
    }

    if (preset === "summer") {
      // Water drop plink
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = "sine";
      osc.frequency.setValueAtTime(520, now);
      osc.frequency.exponentialRampToValueAtTime(980, now + 0.09);
      gain.gain.setValueAtTime(0.001, now);
      gain.gain.linearRampToValueAtTime(0.18, now + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.22);
      osc.connect(gain);
      gain.connect(this.masterGain);
      osc.start(now);
      osc.stop(now + 0.24);
      return;
    }

    // Spring: pentatonic wind chime
    const pentatonic = [523.25, 587.33, 659.25, 783.99, 880.0];
    const freq = pentatonic[Math.floor(Math.random() * pentatonic.length)];
    this.playBellNote(ctx, this.masterGain, now, freq, 0.16, "sine");
  }

  public playSkill(preset: AtmosphericThemePreset) {
    if (!this.enabled || preset === "none") return;
    const ctx = this.ensureContext();
    if (!ctx || !this.masterGain) return;
    const now = ctx.currentTime;

    if (preset === "cultivation") {
      // Multi-sword sweep + jade bell resonance
      this.playSwordWhoosh(ctx, this.masterGain, now, true);
      this.playBellNote(ctx, this.masterGain, now + 0.06, 587.33, 0.22, "sine");
      this.playBellNote(ctx, this.masterGain, now + 0.14, 880.0, 0.18, "sine");
      return;
    }

    if (preset === "autumn") {
      this.playWindGust(ctx, this.masterGain, now, 0.75);
      return;
    }

    if (preset === "spring") {
      [523.25, 659.25, 783.99, 1046.5].forEach((freq, idx) => {
        this.playBellNote(ctx, this.masterGain!, now + idx * 0.07, freq, 0.14, "sine");
      });
      return;
    }

    if (preset === "winter") {
      [987.77, 1318.51, 1567.98].forEach((freq, idx) => {
        this.playBellNote(ctx, this.masterGain!, now + idx * 0.08, freq, 0.14, "sine");
      });
      return;
    }

    if (preset === "summer") {
      this.playWindGust(ctx, this.masterGain, now, 0.45);
      this.playBellNote(ctx, this.masterGain, now + 0.05, 783.99, 0.16, "sine");
    }
  }

  public pulseScroll(preset: AtmosphericThemePreset, intensity: number) {
    if (!this.enabled || preset === "none") return;
    const nowMs = performance.now();
    if (nowMs - this.lastScrollAudioAt < 380) return;
    this.lastScrollAudioAt = nowMs;

    const ctx = this.ensureContext();
    if (!ctx || !this.masterGain) return;
    const now = ctx.currentTime;
    const normalized = Math.min(1, Math.max(0.15, intensity));

    if (preset === "cultivation") {
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = "sine";
      osc.frequency.setValueAtTime(280, now);
      osc.frequency.exponentialRampToValueAtTime(640, now + 0.14);
      g.gain.setValueAtTime(0.001, now);
      g.gain.linearRampToValueAtTime(0.08 * normalized, now + 0.03);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.16);
      osc.connect(g);
      g.connect(this.masterGain);
      osc.start(now);
      osc.stop(now + 0.18);
      return;
    }

    if (preset === "autumn" || preset === "winter" || preset === "spring") {
      this.playWindGust(ctx, this.masterGain, now, 0.25 * normalized);
    }
  }

  private playBellNote(
    ctx: AudioContext,
    dest: AudioNode,
    when: number,
    freq: number,
    peak: number,
    type: OscillatorType,
  ) {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, when);
    gain.gain.setValueAtTime(0.001, when);
    gain.gain.linearRampToValueAtTime(peak, when + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.0008, when + 0.65);
    osc.connect(gain);
    gain.connect(dest);
    osc.start(when);
    osc.stop(when + 0.68);
  }

  private playSwordWhoosh(ctx: AudioContext, dest: AudioNode, when: number, epic: boolean) {
    // High-velocity air slice + metallic shimmer
    const src = ctx.createBufferSource();
    src.buffer = this.createNoiseBuffer(ctx, 1);
    const filter = ctx.createBiquadFilter();
    filter.type = "bandpass";
    filter.Q.value = 4.5;
    filter.frequency.setValueAtTime(1600, when);
    filter.frequency.exponentialRampToValueAtTime(380, when + (epic ? 0.38 : 0.22));

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.001, when);
    gain.gain.linearRampToValueAtTime(epic ? 0.65 : 0.42, when + 0.03);
    gain.gain.exponentialRampToValueAtTime(0.001, when + (epic ? 0.4 : 0.24));

    src.connect(filter);
    filter.connect(gain);
    gain.connect(dest);
    src.start(when);
    src.stop(when + 0.45);

    const ring = ctx.createOscillator();
    const ringGain = ctx.createGain();
    ring.type = "sine";
    ring.frequency.setValueAtTime(1320, when);
    ring.frequency.exponentialRampToValueAtTime(880, when + 0.3);
    ringGain.gain.setValueAtTime(0.001, when);
    ringGain.gain.linearRampToValueAtTime(epic ? 0.14 : 0.08, when + 0.015);
    ringGain.gain.exponentialRampToValueAtTime(0.001, when + 0.34);
    ring.connect(ringGain);
    ringGain.connect(dest);
    ring.start(when);
    ring.stop(when + 0.36);
  }

  private playWindGust(ctx: AudioContext, dest: AudioNode, when: number, level: number) {
    const src = ctx.createBufferSource();
    src.buffer = this.createNoiseBuffer(ctx, 1.5);
    const filter = ctx.createBiquadFilter();
    filter.type = "bandpass";
    filter.Q.value = 1.8;
    filter.frequency.setValueAtTime(280, when);
    filter.frequency.linearRampToValueAtTime(780, when + 0.28);
    filter.frequency.exponentialRampToValueAtTime(260, when + 0.95);

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.001, when);
    gain.gain.linearRampToValueAtTime(level, when + 0.22);
    gain.gain.exponentialRampToValueAtTime(0.001, when + 0.98);

    src.connect(filter);
    filter.connect(gain);
    gain.connect(dest);
    src.start(when);
    src.stop(when + 1.02);
  }

  public dispose() {
    this.stopAmbient();
    this.stopBgm();
    if (this.ctx) {
      void this.ctx.close().catch(() => {});
      this.ctx = null;
      this.masterGain = null;
      this.ambientGain = null;
      this.bgmGain = null;
    }
  }
}

export const themeSoundEngine = new ThemeSoundEngine();

