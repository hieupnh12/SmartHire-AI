import { useState, useRef, useCallback, useEffect } from "react";
import {
  candidateAssistantApi,
  buildCandidateAssistantWsUrl,
  type AssistantActionLink,
} from "@/api/tenant/candidateAssistantApi";
import {
  createPcmWorkletUrl,
  pcm16BytesToFloat32,
  playSoftEarcon,
} from "@/features/master/assistant/utils/pcmAudioWorklet";
import { toast } from "@/stores/toastStore";

export type CandidateVoiceState = "idle" | "connecting" | "listening" | "thinking" | "speaking";

const IDLE_TIMEOUT_MS = 35_000;
const HIDDEN_TAB_TIMEOUT_MS = 15_000;
const VOICE_RMS_THRESHOLD = 0.008;
const VOICE_HANGOVER_MS = 700;

const TOOL_LABELS_VI: Record<string, string> = {
  navigate_to_page: "Đang chuyển trang...",
  list_open_jobs: "Đang tìm việc làm đang tuyển...",
  get_my_saved_jobs: "Đang xem việc làm đã lưu...",
  get_my_applications: "Đang kiểm tra đơn ứng tuyển...",
  get_my_interviews_and_schedules: "Đang kiểm tra lịch phỏng vấn...",
  get_my_cvs: "Đang xem danh sách CV của bạn...",
  get_my_notifications: "Đang kiểm tra thông báo...",
};

export function useCandidateAssistantLive(
  pagePath: string,
  locale: string,
  onNavigate?: (path: string, label: string) => void
) {
  const [state, setState] = useState<CandidateVoiceState>("idle");
  const [isMuted, setIsMuted] = useState(false);
  const [micLevel, setMicLevel] = useState(0);
  const [activeToolLabel, setActiveToolLabel] = useState<string | null>(null);
  const [liveCaption, setLiveCaption] = useState<string>("");
  const [actions, setActions] = useState<AssistantActionLink[]>([]);

  const wsRef = useRef<WebSocket | null>(null);
  const captureCtxRef = useRef<AudioContext | null>(null);
  const playbackCtxRef = useRef<AudioContext | null>(null);
  const mediaStreamRef = useRef<MediaStream | null>(null);
  const workletNodeRef = useRef<AudioWorkletNode | null>(null);
  const workletUrlRef = useRef<string | null>(null);
  const isMutedRef = useRef(false);
  const onNavigateRef = useRef(onNavigate);

  const nextPlayTimeRef = useRef(0);
  const activeSourcesRef = useRef<Set<AudioBufferSourceNode>>(new Set());
  const lastPlaybackEndRef = useRef(0);
  const lastActivityRef = useRef(Date.now());
  const lastSpeechRef = useRef(0);
  const hiddenSinceRef = useRef<number | null>(null);

  useEffect(() => {
    isMutedRef.current = isMuted;
  }, [isMuted]);

  useEffect(() => {
    onNavigateRef.current = onNavigate;
  }, [onNavigate]);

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
    const playbackRate = 1.06;
    source.buffer = audioBuffer;
    source.playbackRate.value = playbackRate;
    source.connect(ctx.destination);

    const now = ctx.currentTime;
    const leadIn = activeSourcesRef.current.size === 0 ? 0.07 : 0.02;
    const startAt = Math.max(now + leadIn, nextPlayTimeRef.current);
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

  const cleanupResources = useCallback(() => {
    stopAllPlayback();
    if (wsRef.current) {
      try {
        if (wsRef.current.readyState === WebSocket.OPEN) {
          wsRef.current.send(JSON.stringify({ type: "stop" }));
        }
        wsRef.current.close();
      } catch {
        // Ignore
      }
      wsRef.current = null;
    }
    if (workletNodeRef.current) {
      try {
        workletNodeRef.current.port.onmessage = null;
        workletNodeRef.current.disconnect();
      } catch {
        // Ignore
      }
      workletNodeRef.current = null;
    }
    if (workletUrlRef.current) {
      URL.revokeObjectURL(workletUrlRef.current);
      workletUrlRef.current = null;
    }
    if (mediaStreamRef.current) {
      mediaStreamRef.current.getTracks().forEach((t) => t.stop());
      mediaStreamRef.current = null;
    }
    if (captureCtxRef.current) {
      void captureCtxRef.current.close().catch(() => {});
      captureCtxRef.current = null;
    }
    if (playbackCtxRef.current) {
      void playbackCtxRef.current.close().catch(() => {});
      playbackCtxRef.current = null;
    }
    setMicLevel(0);
    setActiveToolLabel(null);
    setLiveCaption("");
    setState("idle");
    lastSpeechRef.current = 0;
    hiddenSinceRef.current = null;
  }, [stopAllPlayback]);

  const startSession = useCallback(async () => {
    if (state !== "idle") return;
    setState("connecting");
    setActions([]);
    setActiveToolLabel(null);
    setLiveCaption("");
    lastActivityRef.current = Date.now();
    lastSpeechRef.current = 0;
    hiddenSinceRef.current = null;

    try {
      // Run mic permission, WS ticket request, and AudioWorklet prep in parallel to minimize startup latency
      const captureCtx = new AudioContext();
      captureCtxRef.current = captureCtx;
      const workletUrl = createPcmWorkletUrl();
      workletUrlRef.current = workletUrl;

      const [stream, ticketResp] = await Promise.all([
        navigator.mediaDevices.getUserMedia({
          audio: {
            channelCount: 1,
            echoCancellation: true,
            noiseSuppression: true,
            autoGainControl: true,
          },
        }),
        candidateAssistantApi.issueLiveTicket({ pagePath, locale }),
        captureCtx.audioWorklet.addModule(workletUrl),
      ]);
      mediaStreamRef.current = stream;

      const wsUrl = buildCandidateAssistantWsUrl(ticketResp.wsPath, ticketResp.ticket);
      const ws = new WebSocket(wsUrl);
      ws.binaryType = "arraybuffer";
      wsRef.current = ws;

      ws.onopen = async () => {
        try {
          if (captureCtx.state === "suspended") {
            await captureCtx.resume();
          }

          const source = captureCtx.createMediaStreamSource(stream);
          const highPass = captureCtx.createBiquadFilter();
          highPass.type = "highpass";
          highPass.frequency.value = 120;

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
            const nowMs = Date.now();
            const isAiSpeaking =
              activeSourcesRef.current.size > 0 || nowMs - lastPlaybackEndRef.current < 250;
            if (isAiSpeaking && ev.data.rms < 0.045) {
              setMicLevel(0);
              return;
            }
            // Client-side Silence Gate (VAD): skip sending pure silence frames to save 40-60% audio tokens
            if (ev.data.rms >= VOICE_RMS_THRESHOLD) {
              lastSpeechRef.current = nowMs;
              lastActivityRef.current = nowMs;
            }
            const withinHangover = nowMs - lastSpeechRef.current < VOICE_HANGOVER_MS;
            if (!withinHangover) {
              setMicLevel(0);
              return;
            }
            setMicLevel(Math.min(1, ev.data.rms * 6));
            if (ws.readyState === WebSocket.OPEN) {
              ws.send(ev.data.pcm);
            }
          };

          source.connect(highPass);
          highPass.connect(lowPass);
          lowPass.connect(workletNode);
          const silentGain = captureCtx.createGain();
          silentGain.gain.value = 0;
          workletNode.connect(silentGain);
          silentGain.connect(captureCtx.destination);
        } catch {
          toast.error("Không thể khởi tạo micro trên trình duyệt.");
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
            path?: string;
            label?: string;
            actions?: AssistantActionLink[];
            message?: string;
          };

          switch (msg.type) {
            case "ready":
              lastActivityRef.current = Date.now();
              setState("listening");
              playSoftEarcon("ready");
              break;
            case "transcript":
              if (msg.role === "ASSISTANT" && msg.text) {
                setLiveCaption((prev) => `${prev}${msg.text}`.slice(-180));
              } else if (msg.role === "USER" && msg.text) {
                setLiveCaption("");
              }
              break;
            case "tool_call":
              lastActivityRef.current = Date.now();
              setState("thinking");
              playSoftEarcon("lookup");
              setActiveToolLabel(
                (msg.name && TOOL_LABELS_VI[msg.name]) || "Đang xử lý yêu cầu..."
              );
              if (msg.actions && msg.actions.length > 0) {
                setActions((prev) => {
                  const merged = [...msg.actions!, ...prev];
                  const seen = new Set<string>();
                  return merged
                    .filter((a) => {
                      if (seen.has(a.path)) return false;
                      seen.add(a.path);
                      return true;
                    })
                    .slice(0, 4);
                });
              }
              break;
            case "navigate":
              if (msg.path && onNavigateRef.current) {
                onNavigateRef.current(msg.path, msg.label || msg.path);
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
              toast.error(msg.message || "Phiên Trợ lý AI gặp lỗi.");
              cleanupResources();
              break;
            case "closed":
              cleanupResources();
              break;
          }
        } catch {
          // Ignore malformed frames
        }
      };

      ws.onerror = () => {
        toast.error("Mất kết nối tới Trợ lý AI.");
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
          ? "Vui lòng cấp quyền Microphone để trò chuyện với Trợ lý AI."
          : err instanceof Error
            ? err.message
            : "Không thể kết nối Trợ lý AI.";
      toast.error(msg);
      cleanupResources();
    }
  }, [state, pagePath, locale, cleanupResources, schedulePcm24kPlayback, stopAllPlayback]);

  const stopSession = useCallback(() => {
    cleanupResources();
  }, [cleanupResources]);

  const toggleMute = useCallback(() => {
    setIsMuted((prev) => !prev);
  }, []);

  // Push page context when candidate navigates while connected
  useEffect(() => {
    if (wsRef.current?.readyState === WebSocket.OPEN) {
      wsRef.current.send(JSON.stringify({ type: "update_context", pagePath }));
    }
  }, [pagePath]);

  // Auto-disconnect after 35s of inactivity or 15s in background tab to conserve quota
  useEffect(() => {
    if (state === "idle") return;
    const onVisibility = () => {
      hiddenSinceRef.current = document.hidden ? Date.now() : null;
    };
    document.addEventListener("visibilitychange", onVisibility);
    const interval = window.setInterval(() => {
      const nowMs = Date.now();
      if (hiddenSinceRef.current && nowMs - hiddenSinceRef.current > HIDDEN_TAB_TIMEOUT_MS) {
        cleanupResources();
        return;
      }
      if (nowMs - lastActivityRef.current > IDLE_TIMEOUT_MS) {
        cleanupResources();
      }
    }, 3_000);
    return () => {
      document.removeEventListener("visibilitychange", onVisibility);
      window.clearInterval(interval);
    };
  }, [state, cleanupResources]);

  useEffect(() => {
    return () => cleanupResources();
  }, [cleanupResources]);

  return {
    state,
    isMuted,
    micLevel,
    activeToolLabel,
    liveCaption,
    actions,
    startSession,
    stopSession,
    toggleMute,
  };
}
