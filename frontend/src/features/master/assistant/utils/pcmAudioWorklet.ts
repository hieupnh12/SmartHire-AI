/**
 * Creates a Blob URL for an AudioWorkletProcessor that downsamples the browser's
 * microphone stream to 16kHz 16-bit signed little-endian PCM (mono) for Gemini Live API.
 */
const PCM_CAPTURE_PROCESSOR_CODE = `
class Pcm16kCaptureProcessor extends AudioWorkletProcessor {
  constructor() {
    super();
    this._targetRate = 16000;
    this._chunkSize = 1280; // 80ms at 16kHz (balanced latency & WS overhead)
    this._buffer = new Int16Array(this._chunkSize);
    this._offset = 0;
    this._ratio = sampleRate / this._targetRate;
    this._fractionalPos = 0;
  }

  process(inputs) {
    const input = inputs[0];
    if (!input || !input[0] || input[0].length === 0) {
      return true;
    }

    const channel = input[0];
    let sumSq = 0;

    while (this._fractionalPos < channel.length) {
      const idx = Math.floor(this._fractionalPos);
      const sample = Math.max(-1, Math.min(1, channel[idx]));
      sumSq += sample * sample;
      this._buffer[this._offset++] = sample < 0 ? sample * 0x8000 : sample * 0x7fff;
      this._fractionalPos += this._ratio;

      if (this._offset >= this._chunkSize) {
        const rms = Math.sqrt(sumSq / this._chunkSize);
        const out = this._buffer.slice(0);
        this.port.postMessage({ pcm: out.buffer, rms }, [out.buffer]);
        this._offset = 0;
        sumSq = 0;
      }
    }

    this._fractionalPos -= channel.length;
    return true;
  }
}

registerProcessor("pcm-16k-capture-processor", Pcm16kCaptureProcessor);
`;

export function createPcmWorkletUrl(): string {
  const blob = new Blob([PCM_CAPTURE_PROCESSOR_CODE], { type: "application/javascript" });
  return URL.createObjectURL(blob);
}

/**
 * Converts little-endian 16-bit signed PCM bytes (24kHz mono from Gemini Live)
 * into a Float32Array suitable for Web Audio API AudioBuffer playback.
 */
export function pcm16BytesToFloat32(bytes: ArrayBuffer): Float32Array<ArrayBuffer> {
  const view = new DataView(bytes);
  const sampleCount = Math.floor(bytes.byteLength / 2);
  const float32 = new Float32Array(new ArrayBuffer(sampleCount * 4));
  for (let i = 0; i < sampleCount; i++) {
    const int16 = view.getInt16(i * 2, true);
    float32[i] = int16 / 32768;
  }
  return float32;
}

/**
 * Plays a very soft synthesized earcon (no external audio assets needed)
 * to give instant tactile audio feedback when Live Voice connects or queries Master DB.
 */
export function playSoftEarcon(type: "ready" | "lookup"): void {
  try {
    const ctx = new AudioContext();
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = "sine";

    if (type === "ready") {
      osc.frequency.setValueAtTime(520, now);
      osc.frequency.exponentialRampToValueAtTime(780, now + 0.11);
      gain.gain.setValueAtTime(0.001, now);
      gain.gain.linearRampToValueAtTime(0.045, now + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.15);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now);
      osc.stop(now + 0.16);
      setTimeout(() => void ctx.close(), 250);
    } else {
      osc.frequency.setValueAtTime(640, now);
      gain.gain.setValueAtTime(0.001, now);
      gain.gain.linearRampToValueAtTime(0.03, now + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.08);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now);
      osc.stop(now + 0.09);
      setTimeout(() => void ctx.close(), 160);
    }
  } catch {
    // Ignore if browser blocks audio context
  }
}
