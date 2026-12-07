import { useCallback, useEffect, useRef, useState } from "react";
import {
  buildInterviewLiveWsUrl,
  interviewConversationApi,
  type Conversation,
} from "@/api/tenant/interviewConversationApi";
import {
  createPcmWorkletUrl,
  pcm16BytesToFloat32,
  playSoftEarcon,
} from "@/features/master/assistant/utils/pcmAudioWorklet";
import { getApiErrorMessage } from "@/lib/axios";
import { toast } from "@/stores/toastStore";

export type ConversationLiveState = "idle" | "connecting" | "listening" | "speaking";

export interface UseConversationLiveVoiceOptions {
  onConversationUpdate?: (conversation: Conversation) => void;
  onDialogueComplete?: () => void;
  onFallbackToLegacy?: () => void;
}

export function useConversationLiveVoice(
  interviewId: number,
  options?: UseConversationLiveVoiceOptions
) {
  const [state, setState] = useState<ConversationLiveState>("idle");
  const [isMuted, setIsMuted] = useState(false);
  const [micLevel, setMicLevel] = useState(0);
  const [modelName, setModelName] = useState<string | null>(null);
  const [liveUserText, setLiveUserText] = useState("");
  const [liveAssistantText, setLiveAssistantText] = useState("");
  const [error, setError] = useState<string | null>(null);

  const wsRef = useRef<WebSocket | null>(null);
  const captureCtxRef = useRef<AudioContext | null>(null);
  const playbackCtxRef = useRef<AudioContext | null>(null);
  const mediaStreamRef = useRef<MediaStream | null>(null);
  const workletNodeRef = useRef<AudioWorkletNode | null>(null);
  const workletUrlRef = useRef<string | null>(null);
  const isMutedRef = useRef(false);
  const nextPlayTimeRef = useRef(0);
  const activeSourcesRef = useRef<Set<AudioBufferSourceNode>>(new Set());
  const readyReceivedRef = useRef(false);

  const optionsRef = useRef(options);
  optionsRef.current = options;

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
    source.buffer = audioBuffer;
    source.playbackRate.value = 1.08;
    source.connect(ctx.destination);

    const now = ctx.currentTime;
    const startAt = Math.max(now + 0.02, nextPlayTimeRef.current);
    source.start(startAt);
    nextPlayTimeRef.current = startAt + audioBuffer.duration / 1.08;

    activeSourcesRef.current.add(source);
    setState("speaking");

    source.onended = () => {
      activeSourcesRef.current.delete(source);
      if (activeSourcesRef.current.size === 0) {
        setState((prev) => (prev === "speaking" ? "listening" : prev));
      }
    };
  }, []);

  const teardownAudioAndSocket = useCallback(() => {
    stopAllPlayback();

    if (workletNodeRef.current) {
      try {
        workletNodeRef.current.disconnect();
      } catch {}
      workletNodeRef.current = null;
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
        } catch {}
      }
      if (ws.readyState === WebSocket.OPEN || ws.readyState === WebSocket.CONNECTING) {
        ws.close(1000, "Candidate stopped live interview");
      }
    }
    setMicLevel(0);
    setState("idle");
  }, [stopAllPlayback]);

  const stop = useCallback(() => {
    teardownAudioAndSocket();
  }, [teardownAudioAndSocket]);

  const start = useCallback(async () => {
    if (state !== "idle") return;
    setError(null);
    setLiveUserText("");
    setLiveAssistantText("");
    readyReceivedRef.current = false;
    setState("connecting");

    try {
      const ticketRes = await interviewConversationApi.liveTicket(interviewId);
      setModelName(ticketRes.modelName);

      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          channelCount: 1,
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
        },
      });
      mediaStreamRef.current = stream;

      const captureCtx = new AudioContext();
      captureCtxRef.current = captureCtx;
      if (captureCtx.state === "suspended") {
        await captureCtx.resume();
      }
      const workletUrl = createPcmWorkletUrl();
      workletUrlRef.current = workletUrl;
      await captureCtx.audioWorklet.addModule(workletUrl);

      const source = captureCtx.createMediaStreamSource(stream);
      const workletNode = new AudioWorkletNode(captureCtx, "pcm16-downsampler");
      workletNodeRef.current = workletNode;

      const silentGain = captureCtx.createGain();
      silentGain.gain.value = 0;
      source.connect(workletNode);
      workletNode.connect(silentGain);
      silentGain.connect(captureCtx.destination);

      const wsUrl = buildInterviewLiveWsUrl(ticketRes.ticket, ticketRes.wsPath);
      const ws = new WebSocket(wsUrl);
      ws.binaryType = "arraybuffer";
      wsRef.current = ws;

      workletNode.port.onmessage = (event: MessageEvent<{ pcm: ArrayBuffer; rms: number }>) => {
        const rms = event.data?.rms ?? 0;
        setMicLevel(isMutedRef.current ? 0 : Math.min(1, rms * 6));
        if (!isMutedRef.current && ws.readyState === WebSocket.OPEN && event.data?.pcm) {
          ws.send(event.data.pcm);
        }
      };

      ws.onmessage = (event) => {
        if (event.data instanceof ArrayBuffer) {
          schedulePcm24kPlayback(event.data);
          return;
        }
        if (typeof event.data !== "string") return;
        try {
          const msg = JSON.parse(event.data) as {
            type?: string;
            model?: string;
            role?: "USER" | "ASSISTANT";
            text?: string;
            code?: string;
            message?: string;
            conversation?: Conversation;
          };
          if (msg.type === "ready") {
            readyReceivedRef.current = true;
            if (msg.model) setModelName(msg.model);
            setState("listening");
            playSoftEarcon("ready");
          } else if (msg.type === "interrupted") {
            stopAllPlayback();
            setState("listening");
          } else if (msg.type === "transcript" && msg.text) {
            if (msg.role === "USER") {
              setLiveUserText((prev) => (prev ? `${prev} ${msg.text}` : msg.text!));
            } else if (msg.role === "ASSISTANT") {
              setLiveAssistantText((prev) => (prev ? `${prev} ${msg.text}` : msg.text!));
            }
          } else if (msg.type === "turn_complete") {
            setLiveUserText("");
            setLiveAssistantText("");
            if (activeSourcesRef.current.size === 0) {
              setState("listening");
            }
          } else if (msg.type === "turn_persisted" && msg.conversation) {
            optionsRef.current?.onConversationUpdate?.(msg.conversation);
          } else if (msg.type === "dialogue_complete") {
            optionsRef.current?.onDialogueComplete?.();
          } else if (msg.type === "error") {
            const errMsg = msg.message || "Lỗi kết nối Live Voice AI";
            setError(errMsg);
            toast.error(errMsg);
            if (!readyReceivedRef.current) {
              teardownAudioAndSocket();
              optionsRef.current?.onFallbackToLegacy?.();
            }
          } else if (msg.type === "closed") {
            teardownAudioAndSocket();
          }
        } catch {
          // Ignore malformed JSON frames
        }
      };

      ws.onerror = () => {
        const msg = "Mất kết nối Live Voice AI, đang chuyển về chế độ dự phòng.";
        setError(msg);
        toast.warning(msg);
        const shouldFallback = !readyReceivedRef.current;
        teardownAudioAndSocket();
        if (shouldFallback) {
          optionsRef.current?.onFallbackToLegacy?.();
        }
      };

      ws.onclose = () => {
        if (wsRef.current === ws) {
          teardownAudioAndSocket();
        }
      };
    } catch (err) {
      const msg = err instanceof Error ? err.message : getApiErrorMessage(err);
      setError(msg);
      toast.warning(`Không thể bật Live Voice (${msg}). Chuyển về chế độ thu âm tiêu chuẩn.`);
      teardownAudioAndSocket();
      optionsRef.current?.onFallbackToLegacy?.();
    }
  }, [interviewId, state, schedulePcm24kPlayback, stopAllPlayback, teardownAudioAndSocket]);

  const toggleMute = useCallback(() => {
    setIsMuted((prev) => !prev);
  }, []);

  useEffect(() => {
    return () => {
      teardownAudioAndSocket();
    };
  }, [teardownAudioAndSocket]);

  return {
    state,
    isMuted,
    micLevel,
    modelName,
    liveUserText,
    liveAssistantText,
    error,
    start,
    stop,
    toggleMute,
  };
}
