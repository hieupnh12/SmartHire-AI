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

const ECHO_COOLDOWN_MS = 650;

export function useConversationLiveVoice(
  interviewId: number,
  options?: UseConversationLiveVoiceOptions
) {
  const [state, setState] = useState<ConversationLiveState>("idle");
  const stateRef = useRef<ConversationLiveState>("idle");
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
  const aiTurnActiveRef = useRef(false);
  const turnCompleteReceivedRef = useRef(false);
  const lastPlaybackEndRef = useRef(0);
  const cooldownTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const unlockCleanupRef = useRef<(() => void) | null>(null);
  const initialGreetingTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const mountedRef = useRef(true);
  const sessionSeqRef = useRef(0);

  const updateState = useCallback((next: ConversationLiveState | ((prev: ConversationLiveState) => ConversationLiveState)) => {
    setState((prev) => {
      const resolved = typeof next === "function" ? next(prev) : next;
      stateRef.current = resolved;
      return resolved;
    });
  }, []);

  const syncMicTrackEnabled = useCallback(() => {
    const stream = mediaStreamRef.current;
    if (!stream) return;
    const aiBusy = aiTurnActiveRef.current || activeSourcesRef.current.size > 0;
    const enabled = !isMutedRef.current && !aiBusy;
    stream.getAudioTracks().forEach((track) => {
      if (track.enabled !== enabled) {
        track.enabled = enabled;
      }
    });
  }, []);

  const optionsRef = useRef(options);
  optionsRef.current = options;

  useEffect(() => {
    isMutedRef.current = isMuted;
    syncMicTrackEnabled();
  }, [isMuted, syncMicTrackEnabled]);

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
    lastPlaybackEndRef.current = Date.now();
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
    syncMicTrackEnabled();
    updateState("speaking");

    source.onended = () => {
      activeSourcesRef.current.delete(source);
      lastPlaybackEndRef.current = Date.now();
      if (activeSourcesRef.current.size === 0 && turnCompleteReceivedRef.current) {
        if (cooldownTimerRef.current) clearTimeout(cooldownTimerRef.current);
        cooldownTimerRef.current = setTimeout(() => {
          cooldownTimerRef.current = null;
          if (activeSourcesRef.current.size === 0 && turnCompleteReceivedRef.current) {
            aiTurnActiveRef.current = false;
            syncMicTrackEnabled();
            updateState((prev) => (prev === "speaking" ? "listening" : prev));
          }
        }, ECHO_COOLDOWN_MS);
      }
    };
  }, [syncMicTrackEnabled, updateState]);

  const teardownAudioAndSocket = useCallback(() => {
    if (initialGreetingTimerRef.current) {
      clearTimeout(initialGreetingTimerRef.current);
      initialGreetingTimerRef.current = null;
    }
    if (cooldownTimerRef.current) {
      clearTimeout(cooldownTimerRef.current);
      cooldownTimerRef.current = null;
    }
    if (unlockCleanupRef.current) {
      unlockCleanupRef.current();
      unlockCleanupRef.current = null;
    }
    aiTurnActiveRef.current = false;
    turnCompleteReceivedRef.current = false;
    lastPlaybackEndRef.current = 0;
    stopAllPlayback();

    if (workletNodeRef.current) {
      try {
        workletNodeRef.current.port.onmessage = null;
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
      ws.onopen = null;
      ws.onmessage = null;
      ws.onerror = null;
      ws.onclose = null;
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
    updateState("idle");
  }, [stopAllPlayback, updateState]);

  const stop = useCallback(() => {
    sessionSeqRef.current += 1;
    teardownAudioAndSocket();
  }, [teardownAudioAndSocket]);

  const start = useCallback(async () => {
    if (stateRef.current !== "idle") return;
    const seq = ++sessionSeqRef.current;
    setError(null);
    setLiveUserText("");
    setLiveAssistantText("");
    readyReceivedRef.current = false;
    updateState("connecting");

    try {
      // Pre-warm 24kHz playback AudioContext upfront so first AI audio chunk plays reliably
      if (!playbackCtxRef.current) {
        let pbCtx: AudioContext;
        try {
          pbCtx = new AudioContext({ sampleRate: 24000 });
        } catch {
          pbCtx = new AudioContext();
        }
        if (pbCtx.state === "suspended") {
          void pbCtx.resume().catch(() => {});
        }
        playbackCtxRef.current = pbCtx;
        nextPlayTimeRef.current = pbCtx.currentTime;
      }

      const ticketRes = await interviewConversationApi.liveTicket(interviewId);
      if (!mountedRef.current || seq !== sessionSeqRef.current) return;
      setModelName(ticketRes.modelName);

      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          channelCount: 1,
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
        },
      });
      if (!mountedRef.current || seq !== sessionSeqRef.current) {
        stream.getTracks().forEach((t) => t.stop());
        return;
      }
      mediaStreamRef.current = stream;

      const captureCtx = new AudioContext();
      captureCtxRef.current = captureCtx;
      if (captureCtx.state === "suspended") {
        void captureCtx.resume().catch(() => {});
      }

      // If browser autoplay policy suspended either AudioContext (e.g. auto-start on page load),
      // unlock on the very first user interaction so Live Voice audio is never lost.
      const attachGestureUnlock = () => {
        const resumeBoth = () => {
          if (playbackCtxRef.current?.state === "suspended") {
            void playbackCtxRef.current.resume().catch(() => {});
          }
          if (captureCtxRef.current?.state === "suspended") {
            void captureCtxRef.current.resume().catch(() => {});
          }
          if (
            playbackCtxRef.current?.state === "running" &&
            captureCtxRef.current?.state === "running"
          ) {
            cleanupUnlock();
          }
        };
        const cleanupUnlock = () => {
          window.removeEventListener("pointerdown", resumeBoth);
          window.removeEventListener("keydown", resumeBoth);
          unlockCleanupRef.current = null;
        };
        window.addEventListener("pointerdown", resumeBoth, { passive: true });
        window.addEventListener("keydown", resumeBoth, { passive: true });
        unlockCleanupRef.current = cleanupUnlock;
      };
      if (
        playbackCtxRef.current?.state === "suspended" ||
        captureCtx.state === "suspended"
      ) {
        attachGestureUnlock();
      }
      if (!mountedRef.current || seq !== sessionSeqRef.current) {
        teardownAudioAndSocket();
        return;
      }
      const workletUrl = createPcmWorkletUrl();
      workletUrlRef.current = workletUrl;
      await captureCtx.audioWorklet.addModule(workletUrl);
      if (!mountedRef.current || seq !== sessionSeqRef.current) {
        teardownAudioAndSocket();
        return;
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

      const silentGain = captureCtx.createGain();
      silentGain.gain.value = 0;
      source.connect(highPass);
      highPass.connect(lowPass);
      lowPass.connect(workletNode);
      workletNode.connect(silentGain);
      silentGain.connect(captureCtx.destination);

      const wsUrl = buildInterviewLiveWsUrl(ticketRes.ticket, ticketRes.wsPath);
      const ws = new WebSocket(wsUrl);
      ws.binaryType = "arraybuffer";
      wsRef.current = ws;

      workletNode.port.onmessage = (event: MessageEvent<{ pcm: ArrayBuffer; rms: number }>) => {
        const inEchoCooldown = Date.now() - lastPlaybackEndRef.current < ECHO_COOLDOWN_MS;
        const aiBusy = aiTurnActiveRef.current || activeSourcesRef.current.size > 0 || inEchoCooldown;
        const rms = event.data?.rms ?? 0;
        setMicLevel(isMutedRef.current || aiBusy ? 0 : Math.min(1, rms * 6));
        if (!isMutedRef.current && !aiBusy && ws.readyState === WebSocket.OPEN && event.data?.pcm) {
          ws.send(event.data.pcm);
        }
      };

      ws.onmessage = (event) => {
        if (event.data instanceof ArrayBuffer) {
          if (initialGreetingTimerRef.current) {
            clearTimeout(initialGreetingTimerRef.current);
            initialGreetingTimerRef.current = null;
          }
          if (cooldownTimerRef.current) {
            clearTimeout(cooldownTimerRef.current);
            cooldownTimerRef.current = null;
          }
          aiTurnActiveRef.current = true;
          turnCompleteReceivedRef.current = false;
          syncMicTrackEnabled();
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
            // Backend triggers the AI's opening question on ready; keep mic gated until AI finishes speaking.
            aiTurnActiveRef.current = true;
            turnCompleteReceivedRef.current = false;
            syncMicTrackEnabled();
            updateState("speaking");
            playSoftEarcon("ready");
            if (initialGreetingTimerRef.current) clearTimeout(initialGreetingTimerRef.current);
            initialGreetingTimerRef.current = setTimeout(() => {
              if (activeSourcesRef.current.size === 0 && aiTurnActiveRef.current) {
                aiTurnActiveRef.current = false;
                lastPlaybackEndRef.current = Date.now();
                syncMicTrackEnabled();
                updateState((prev) => (prev === "speaking" ? "listening" : prev));
              }
            }, 6000);
          } else if (msg.type === "interrupted") {
            stopAllPlayback();
            if (cooldownTimerRef.current) clearTimeout(cooldownTimerRef.current);
            cooldownTimerRef.current = setTimeout(() => {
              cooldownTimerRef.current = null;
              aiTurnActiveRef.current = false;
              turnCompleteReceivedRef.current = true;
              syncMicTrackEnabled();
              updateState("listening");
            }, ECHO_COOLDOWN_MS);
          } else if (msg.type === "transcript" && msg.text) {
            if (msg.role === "USER") {
              setLiveUserText((prev) => (prev ? `${prev} ${msg.text}` : msg.text!));
            } else if (msg.role === "ASSISTANT") {
              setLiveAssistantText((prev) => (prev ? `${prev} ${msg.text}` : msg.text!));
            }
          } else if (msg.type === "turn_complete") {
            turnCompleteReceivedRef.current = true;
            setLiveUserText("");
            setLiveAssistantText("");
            if (activeSourcesRef.current.size === 0) {
              if (cooldownTimerRef.current) clearTimeout(cooldownTimerRef.current);
              cooldownTimerRef.current = setTimeout(() => {
                cooldownTimerRef.current = null;
                if (activeSourcesRef.current.size === 0 && turnCompleteReceivedRef.current) {
                  aiTurnActiveRef.current = false;
                  syncMicTrackEnabled();
                  updateState("listening");
                }
              }, ECHO_COOLDOWN_MS);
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
      const apiMsg = getApiErrorMessage(err, "");
      const msg = apiMsg || (err instanceof Error ? err.message : "Lỗi không xác định");
      setError(msg);
      toast.warning(`Không thể bật Live Voice (${msg}). Chuyển về chế độ thu âm tiêu chuẩn.`);
      teardownAudioAndSocket();
      optionsRef.current?.onFallbackToLegacy?.();
    }
  }, [interviewId, schedulePcm24kPlayback, stopAllPlayback, syncMicTrackEnabled, teardownAudioAndSocket, updateState]);

  const toggleMute = useCallback(() => {
    setIsMuted((prev) => !prev);
  }, []);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      sessionSeqRef.current += 1;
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
