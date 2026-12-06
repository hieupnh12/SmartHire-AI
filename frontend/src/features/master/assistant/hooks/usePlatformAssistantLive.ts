import { useState, useRef, useCallback, useEffect } from "react";
import {
  masterAssistantApi,
  buildMasterAssistantWsUrl,
  type AssistantActionLink,
} from "@/api/master/masterAssistantApi";
import { createPcmWorkletUrl, pcm16BytesToFloat32, playSoftEarcon } from "../utils/pcmAudioWorklet";
import { toast } from "@/stores/toastStore";

export type LiveVoiceState = "idle" | "connecting" | "listening" | "thinking" | "speaking";

export interface LiveTranscriptItem {
  id: string;
  role: "USER" | "ASSISTANT";
  text: string;
  timestamp: number;
}

const TOOL_LABELS_VI: Record<string, string> = {
  get_platform_revenue_summary: "Đang tra cứu doanh thu & MRR...",
  list_tenants: "Đang kiểm tra danh sách Tenant...",
  get_tenant_detail: "Đang tra cứu hồ sơ chi tiết Tenant...",
  list_invoices: "Đang tra cứu hóa đơn B2B...",
  list_sales_leads: "Đang xem danh sách Sales Leads...",
  list_b2b_contracts: "Đang kiểm tra hợp đồng B2B...",
  get_ai_usage_and_quotas: "Đang đo lượng token & chi phí AI...",
  get_ai_engine_config: "Đang kiểm tra kho API Key & AI Engine...",
  list_subscription_plans: "Đang kiểm tra danh sách gói cước...",
  list_platform_admins: "Đang xem tài khoản quản trị nền tảng...",
  get_recent_audit_logs: "Đang đọc Audit Logs hệ thống...",
};

export function usePlatformAssistantLive(pagePath: string, locale: string) {
  const [state, setState] = useState<LiveVoiceState>("idle");
  const [isMuted, setIsMuted] = useState(false);
  const [micLevel, setMicLevel] = useState(0);
  const [activeToolLabel, setActiveToolLabel] = useState<string | null>(null);
  const [modelName, setModelName] = useState<string | null>(null);
  const [transcripts, setTranscripts] = useState<LiveTranscriptItem[]>([]);
  const [actions, setActions] = useState<AssistantActionLink[]>([]);

  const wsRef = useRef<WebSocket | null>(null);
  const captureCtxRef = useRef<AudioContext | null>(null);
  const playbackCtxRef = useRef<AudioContext | null>(null);
  const mediaStreamRef = useRef<MediaStream | null>(null);
  const workletNodeRef = useRef<AudioWorkletNode | null>(null);
  const workletUrlRef = useRef<string | null>(null);
  const isMutedRef = useRef(false);

  const nextPlayTimeRef = useRef(0);
  const activeSourcesRef = useRef<Set<AudioBufferSourceNode>>(new Set());
  const lastPlaybackEndRef = useRef(0);
  const lastActivityRef = useRef(Date.now());

  useEffect(() => {
    isMutedRef.current = isMuted;
  }, [isMuted]);

  const stopAllPlayback = useCallback(() => {
    activeSourcesRef.current.forEach((src) => {
      try {
        src.stop();
        src.disconnect();
      } catch {
        // Ignore already-stopped nodes
      }
    });
    activeSourcesRef.current.clear();
    if (playbackCtxRef.current) {
      nextPlayTimeRef.current = playbackCtxRef.current.currentTime;
    } else {
      nextPlayTimeRef.current = 0;
    }
  }, []);

  const schedulePcm24kPlayback = useCallback((pcmBuffer: ArrayBuffer) => {
    let ctx = playbackCtxRef.current;
    if (!ctx) {
      ctx = new AudioContext({ sampleRate: 24000 });
      playbackCtxRef.current = ctx;
      nextPlayTimeRef.current = ctx.currentTime;
    }
    if (ctx.state === "suspended") {
      void ctx.resume();
    }

    const float32 = pcm16BytesToFloat32(pcmBuffer);
    if (float32.length === 0) return;

    const audioBuffer = ctx.createBuffer(1, float32.length, 24000);
    audioBuffer.copyToChannel(float32, 0);

    const source = ctx.createBufferSource();
    const playbackRate = 1.08;
    source.buffer = audioBuffer;
    source.playbackRate.value = playbackRate;
    source.connect(ctx.destination);

    const now = ctx.currentTime;
    const startAt = Math.max(now + 0.02, nextPlayTimeRef.current);
    source.start(startAt);
    nextPlayTimeRef.current = startAt + audioBuffer.duration / playbackRate;

    activeSourcesRef.current.add(source);
    lastActivityRef.current = Date.now();
    setState("speaking");

    source.onended = () => {
      activeSourcesRef.current.delete(source);
      lastPlaybackEndRef.current = Date.now();
      lastActivityRef.current = Date.now();
      if (activeSourcesRef.current.size === 0 && wsRef.current?.readyState === WebSocket.OPEN) {
        setState((prev) => (prev === "speaking" ? "listening" : prev));
      }
    };
  }, []);

  const appendTranscript = useCallback((role: "USER" | "ASSISTANT", chunk: string) => {
    const cleaned = chunk;
    if (!cleaned) return;
    setTranscripts((prev) => {
      const last = prev[prev.length - 1];
      if (last && last.role === role && Date.now() - last.timestamp < 8000) {
        const updated = [...prev];
        updated[updated.length - 1] = {
          ...last,
          text: `${last.text}${cleaned}`,
          timestamp: Date.now(),
        };
        return updated;
      }
      return [
        ...prev.slice(-30),
        {
          id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
          role,
          text: cleaned.trimStart(),
          timestamp: Date.now(),
        },
      ];
    });
  }, []);

  const cleanupResources = useCallback(() => {
    stopAllPlayback();

    if (workletNodeRef.current) {
      try {
        workletNodeRef.current.disconnect();
      } catch {
        // ignore
      }
      workletNodeRef.current = null;
    }

    if (mediaStreamRef.current) {
      mediaStreamRef.current.getTracks().forEach((t) => t.stop());
      mediaStreamRef.current = null;
    }

    if (captureCtxRef.current) {
      void captureCtxRef.current.close();
      captureCtxRef.current = null;
    }

    if (playbackCtxRef.current) {
      void playbackCtxRef.current.close();
      playbackCtxRef.current = null;
    }

    if (workletUrlRef.current) {
      URL.revokeObjectURL(workletUrlRef.current);
      workletUrlRef.current = null;
    }

    if (wsRef.current) {
      const ws = wsRef.current;
      wsRef.current = null;
      if (ws.readyState === WebSocket.OPEN) {
        try {
          ws.send(JSON.stringify({ type: "stop" }));
        } catch {
          // ignore
        }
      }
      ws.close();
    }

    setMicLevel(0);
    setActiveToolLabel(null);
    setState("idle");
  }, [stopAllPlayback]);

  const startSession = useCallback(async () => {
    if (state !== "idle") return;
    setState("connecting");
    setActiveToolLabel(null);

    try {
      // 1. Pre-warm playback AudioContext inside user gesture + request microphone permission
      if (!playbackCtxRef.current) {
        const pbCtx = new AudioContext({ sampleRate: 24000 });
        if (pbCtx.state === "suspended") {
          void pbCtx.resume();
        }
        playbackCtxRef.current = pbCtx;
        nextPlayTimeRef.current = pbCtx.currentTime;
      }

      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          channelCount: 1,
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
        },
      });
      mediaStreamRef.current = stream;

      // 2. Request one-time Redis ticket from Master Backend
      const ticketRes = await masterAssistantApi.issueLiveTicket({ pagePath, locale });
      setModelName(ticketRes.modelName);

      // 3. Open WebSocket to backend Gemini Live proxy
      const wsUrl = buildMasterAssistantWsUrl(ticketRes.wsPath, ticketRes.ticket);
      const ws = new WebSocket(wsUrl);
      ws.binaryType = "arraybuffer";
      wsRef.current = ws;

      ws.onopen = async () => {
        try {
          const captureCtx = new AudioContext();
          if (captureCtx.state === "suspended") {
            await captureCtx.resume();
          }
          captureCtxRef.current = captureCtx;
          const workletUrl = createPcmWorkletUrl();
          workletUrlRef.current = workletUrl;
          await captureCtx.audioWorklet.addModule(workletUrl);

          const source = captureCtx.createMediaStreamSource(stream);
          // Voice band-pass filter (100Hz - 3800Hz) to attenuate AC/fan hum and high-frequency hiss
          const highPass = captureCtx.createBiquadFilter();
          highPass.type = "highpass";
          highPass.frequency.value = 100;
          const lowPass = captureCtx.createBiquadFilter();
          lowPass.type = "lowpass";
          lowPass.frequency.value = 3800;

          const workletNode = new AudioWorkletNode(captureCtx, "pcm-16k-capture-processor");
          workletNodeRef.current = workletNode;

          workletNode.port.onmessage = (ev: MessageEvent<{ pcm: ArrayBuffer; rms: number }>) => {
            if (isMutedRef.current) {
              setMicLevel(0);
              return;
            }
            // Prevent laptop speaker echo from triggering false self-interruption while Mimi is speaking.
            // Still allow deliberate barge-in if the admin speaks clearly above echo level (rms >= 0.045).
            const isAiSpeaking =
              activeSourcesRef.current.size > 0 || Date.now() - lastPlaybackEndRef.current < 250;
            if (isAiSpeaking && ev.data.rms < 0.045) {
              setMicLevel(0);
              return;
            }
            if (ev.data.rms > 0.012) {
              lastActivityRef.current = Date.now();
            }
            setMicLevel(Math.min(1, ev.data.rms * 6));
            if (ws.readyState === WebSocket.OPEN) {
              ws.send(ev.data.pcm);
            }
          };

          source.connect(highPass);
          highPass.connect(lowPass);
          lowPass.connect(workletNode);
          // Connect to a silent gain node so AudioWorklet keeps ticking without echo
          const silentGain = captureCtx.createGain();
          silentGain.gain.value = 0;
          workletNode.connect(silentGain);
          silentGain.connect(captureCtx.destination);
        } catch (audioErr) {
          toast.error("Không thể khởi tạo bộ thu âm trình duyệt.");
          console.error("AudioWorklet setup error", audioErr);
          cleanupResources();
        }
      };

      ws.onmessage = (event: MessageEvent) => {
        if (event.data instanceof ArrayBuffer) {
          setActiveToolLabel(null);
          schedulePcm24kPlayback(event.data);
          return;
        }
        if (typeof event.data !== "string") return;

        try {
          const msg = JSON.parse(event.data) as {
            type?: string;
            role?: "USER" | "ASSISTANT";
            text?: string;
            name?: string;
            actions?: AssistantActionLink[];
            message?: string;
            model?: string;
          };

          switch (msg.type) {
            case "ready":
              if (msg.model) setModelName(msg.model);
              lastActivityRef.current = Date.now();
              setState("listening");
              playSoftEarcon("ready");
              break;
            case "transcript":
              if (msg.role && msg.text) {
                appendTranscript(msg.role, msg.text);
              }
              break;
            case "tool_call":
              lastActivityRef.current = Date.now();
              setState("thinking");
              playSoftEarcon("lookup");
              setActiveToolLabel(
                (msg.name && TOOL_LABELS_VI[msg.name]) || "Đang tra cứu dữ liệu nền tảng..."
              );
              if (msg.actions && msg.actions.length > 0) {
                setActions((prev) => {
                  const merged = [...msg.actions!, ...prev];
                  const seen = new Set<string>();
                  return merged.filter((a) => {
                    if (seen.has(a.path)) return false;
                    seen.add(a.path);
                    return true;
                  }).slice(0, 4);
                });
              }
              break;
            case "interrupted":
              stopAllPlayback();
              setState("listening");
              break;
            case "turn_complete":
              lastActivityRef.current = Date.now();
              setActiveToolLabel(null);
              if (activeSourcesRef.current.size === 0) {
                setState("listening");
              }
              break;
            case "error":
              toast.error(msg.message || "Phiên Live Voice gặp lỗi.");
              cleanupResources();
              break;
            case "closed":
              cleanupResources();
              break;
          }
        } catch {
          // Ignore non-JSON frames
        }
      };

      ws.onerror = () => {
        toast.error("Mất kết nối WebSocket tới Trợ lý Live Voice.");
        cleanupResources();
      };

      ws.onclose = () => {
        if (wsRef.current === ws) {
          cleanupResources();
        }
      };
    } catch (err: unknown) {
      const msg =
        err instanceof DOMException && err.name === "NotAllowedError"
          ? "Bạn cần cấp quyền Microphone trên trình duyệt để dùng Live Voice."
          : err instanceof Error
            ? err.message
            : "Không thể bắt đầu phiên Live Voice.";
      toast.error(msg);
      cleanupResources();
    }
  }, [state, pagePath, locale, cleanupResources, schedulePcm24kPlayback, appendTranscript, stopAllPlayback]);

  // Sync admin page navigation context mid-call
  useEffect(() => {
    if (state !== "idle" && wsRef.current?.readyState === WebSocket.OPEN) {
      wsRef.current.send(JSON.stringify({ type: "update_context", pagePath }));
    }
  }, [pagePath, state]);

  // Auto-disconnect after 15s of silence while listening to save tokens
  useEffect(() => {
    if (state !== "listening") return;
    const timer = window.setInterval(() => {
      if (Date.now() - lastActivityRef.current >= 15_000) {
        cleanupResources();
      }
    }, 1_000);
    return () => window.clearInterval(timer);
  }, [state, cleanupResources]);

  // Cleanup on unmount
  useEffect(() => {
    return () => {
      cleanupResources();
    };
  }, [cleanupResources]);

  const toggleMute = useCallback(() => {
    setIsMuted((prev) => !prev);
  }, []);

  const clearTranscripts = useCallback(() => {
    setTranscripts([]);
    setActions([]);
  }, []);

  return {
    state,
    isMuted,
    micLevel,
    activeToolLabel,
    modelName,
    transcripts,
    actions,
    startSession,
    stopSession: cleanupResources,
    toggleMute,
    clearTranscripts,
  };
}
