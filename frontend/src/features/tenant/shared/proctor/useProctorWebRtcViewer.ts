import { useCallback, useEffect, useRef, useState } from "react";
import { aiInterviewApi } from "@/api/tenant/aiInterviewApi";
import { assessmentApi } from "@/api/tenant/assessmentApi";
import { PROCTOR_ICE_CONFIG } from "./proctorIceConfig";

export type ProctorViewerStatus = "waiting" | "connecting" | "connected" | "disconnected" | "error";

export function useProctorWebRtcViewer(
  entityId: number,
  enabled: boolean,
  mode: "ai-interview" | "assessment" = "ai-interview",
) {
  const [stream, setStream] = useState<MediaStream | null>(null);
  const [status, setStatus] = useState<ProctorViewerStatus>("waiting");
  const [error, setError] = useState<string | null>(null);

  const pcRef = useRef<RTCPeerConnection | null>(null);
  const wsRef = useRef<WebSocket | null>(null);

  useEffect(() => {
    if (!enabled || !entityId) {
      setStream(null);
      setStatus("disconnected");
      return;
    }

    let cancelled = false;
    let terminalStop = false;
    let reconnectTimer: number | undefined;
    let pingTimer: number | undefined;
    let offerRetryTimer: number | undefined;
    let pendingIce: RTCIceCandidateInit[] = [];
    let remoteDescSet = false;

    const clearOfferRetry = () => {
      if (offerRetryTimer) {
        window.clearTimeout(offerRetryTimer);
        offerRetryTimer = undefined;
      }
    };

    const scheduleOfferRetry = (ws: WebSocket, attempt = 0) => {
      clearOfferRetry();
      if (cancelled || terminalStop || attempt >= 4) return;
      offerRetryTimer = window.setTimeout(() => {
        if (cancelled || terminalStop || ws.readyState !== WebSocket.OPEN) return;
        const state = pcRef.current?.connectionState;
        if (state === "connected") return;
        ws.send(JSON.stringify({ type: "request-offer" }));
        scheduleOfferRetry(ws, attempt + 1);
      }, 4000);
    };

    const cleanupPeer = () => {
      clearOfferRetry();
      pendingIce = [];
      remoteDescSet = false;
      if (pcRef.current) {
        pcRef.current.close();
        pcRef.current = null;
      }
      setStream(null);
    };

    const flushIce = async (pc: RTCPeerConnection) => {
      const queued = pendingIce;
      pendingIce = [];
      for (const candidate of queued) {
        try {
          await pc.addIceCandidate(new RTCIceCandidate(candidate));
        } catch {
          // Ignore stale ICE
        }
      }
    };

    const connect = async () => {
      if (cancelled) return;
      try {
        setError(null);
        const { token } =
          mode === "assessment"
            ? await assessmentApi.proctorViewerToken(entityId)
            : await aiInterviewApi.proctorViewerToken(entityId);
        if (cancelled) return;

        const protocol = window.location.protocol === "https:" ? "wss:" : "ws:";
        const ws = new WebSocket(`${protocol}//${window.location.host}/ws/proctor?token=${encodeURIComponent(token)}`);
        wsRef.current = ws;

        ws.onopen = () => {
          if (cancelled) return;
          setStatus("waiting");
          pingTimer = window.setInterval(() => {
            if (ws.readyState === WebSocket.OPEN) {
              ws.send(JSON.stringify({ type: "ping" }));
            }
          }, 25000);
        };

        ws.onmessage = async (event) => {
          if (cancelled) return;
          let msg: { type?: string; sdp?: RTCSessionDescriptionInit; candidate?: RTCIceCandidateInit };
          try {
            msg = JSON.parse(event.data);
          } catch {
            return;
          }

          if (msg.type === "proctor-completed" || msg.type === "proctor-terminated") {
            terminalStop = true;
            if (pingTimer) window.clearInterval(pingTimer);
            cleanupPeer();
            setStatus("disconnected");
            try {
              ws.close();
            } catch {
              // ignore
            }
            return;
          }

          if (msg.type === "candidate-waiting" || msg.type === "candidate-left") {
            cleanupPeer();
            setStatus("waiting");
            return;
          }

          if (msg.type === "candidate-joined") {
            setStatus("connecting");
            scheduleOfferRetry(ws, 0);
            return;
          }

          if (msg.type === "offer" && msg.sdp) {
            cleanupPeer();
            setStatus("connecting");
            const pc = new RTCPeerConnection(PROCTOR_ICE_CONFIG);
            pcRef.current = pc;

            pc.ontrack = (trackEvent) => {
              if (cancelled) return;
              clearOfferRetry();
              const remoteStream = trackEvent.streams[0];
              if (remoteStream) {
                setStream(remoteStream);
                setStatus("connected");
              } else if (trackEvent.track) {
                setStream((prev) => {
                  const next = prev ? new MediaStream(prev.getTracks()) : new MediaStream();
                  if (!next.getTracks().some((t) => t.id === trackEvent.track.id)) {
                    next.addTrack(trackEvent.track);
                  }
                  return next;
                });
                setStatus("connected");
              }
            };

            pc.onicecandidate = (iceEvent) => {
              if (iceEvent.candidate && ws.readyState === WebSocket.OPEN) {
                ws.send(JSON.stringify({ type: "ice-candidate", candidate: iceEvent.candidate.toJSON() }));
              }
            };

            const handleFailure = () => {
              if (cancelled) return;
              setStatus("connecting");
              if (ws.readyState === WebSocket.OPEN) {
                ws.send(JSON.stringify({ type: "request-offer" }));
                scheduleOfferRetry(ws, 1);
              }
            };

            pc.onconnectionstatechange = () => {
              if (cancelled) return;
              if (pc.connectionState === "connected") {
                clearOfferRetry();
                setStatus("connected");
              } else if (pc.connectionState === "failed") {
                handleFailure();
              } else if (pc.connectionState === "closed") {
                setStatus("waiting");
              } else if (pc.connectionState === "disconnected") {
                setStatus("connecting");
              }
            };

            pc.oniceconnectionstatechange = () => {
              if (cancelled) return;
              if (pc.iceConnectionState === "connected" || pc.iceConnectionState === "completed") {
                clearOfferRetry();
                setStatus("connected");
              } else if (pc.iceConnectionState === "failed") {
                handleFailure();
              }
            };

            try {
              await pc.setRemoteDescription(new RTCSessionDescription(msg.sdp));
              remoteDescSet = true;
              await flushIce(pc);
              const answer = await pc.createAnswer();
              await pc.setLocalDescription(answer);
              if (ws.readyState === WebSocket.OPEN) {
                ws.send(JSON.stringify({ type: "answer", sdp: answer }));
              }
              scheduleOfferRetry(ws, 1);
            } catch {
              handleFailure();
            }
            return;
          }

          if (msg.type === "ice-candidate" && msg.candidate && pcRef.current) {
            if (!remoteDescSet) {
              pendingIce.push(msg.candidate);
              return;
            }
            try {
              await pcRef.current.addIceCandidate(new RTCIceCandidate(msg.candidate));
            } catch {
              // Ignore late ICE candidates after peer reset
            }
          }
        };

        ws.onerror = () => {
          if (!cancelled) {
            setError("Không thể kết nối tín hiệu camera");
          }
        };

        ws.onclose = () => {
          if (pingTimer) window.clearInterval(pingTimer);
          cleanupPeer();
          if (!cancelled && !terminalStop) {
            setStatus("waiting");
            reconnectTimer = window.setTimeout(() => void connect(), 3000);
          } else if (terminalStop && !cancelled) {
            setStatus("disconnected");
          }
        };
      } catch (err) {
        if (!cancelled) {
          setStatus("error");
          setError(err instanceof Error ? err.message : "Không thể khởi tạo phiên xem camera");
          reconnectTimer = window.setTimeout(() => void connect(), 5000);
        }
      }
    };

    void connect();

    return () => {
      cancelled = true;
      if (reconnectTimer) window.clearTimeout(reconnectTimer);
      if (pingTimer) window.clearInterval(pingTimer);
      if (wsRef.current) {
        wsRef.current.close();
        wsRef.current = null;
      }
      cleanupPeer();
    };
  }, [entityId, enabled, mode]);

  const sendNote = useCallback((message: string): boolean => {
    const trimmed = message.trim();
    const ws = wsRef.current;
    if (!trimmed || !ws || ws.readyState !== WebSocket.OPEN) {
      return false;
    }
    ws.send(
      JSON.stringify({
        type: "proctor-note",
        message: trimmed,
        sentAt: new Date().toISOString(),
      }),
    );
    return true;
  }, []);

  return { stream, status, error, sendNote };
}
