import { useCallback, useEffect, useRef, useState } from "react";
import { aiInterviewApi } from "@/api/tenant/aiInterviewApi";

export type ProctorViewerStatus = "waiting" | "connecting" | "connected" | "disconnected" | "error";

const ICE_CONFIG: RTCConfiguration = {
  iceServers: [{ urls: "stun:stun.l.google.com:19302" }],
};

export function useProctorWebRtcViewer(interviewId: number, enabled: boolean) {
  const [stream, setStream] = useState<MediaStream | null>(null);
  const [status, setStatus] = useState<ProctorViewerStatus>("waiting");
  const [error, setError] = useState<string | null>(null);

  const pcRef = useRef<RTCPeerConnection | null>(null);
  const wsRef = useRef<WebSocket | null>(null);

  useEffect(() => {
    if (!enabled || !interviewId) {
      setStream(null);
      setStatus("disconnected");
      return;
    }

    let cancelled = false;
    let reconnectTimer: number | undefined;
    let pingTimer: number | undefined;

    const cleanupPeer = () => {
      if (pcRef.current) {
        pcRef.current.close();
        pcRef.current = null;
      }
      setStream(null);
    };

    const connect = async () => {
      if (cancelled) return;
      try {
        setError(null);
        const { token } = await aiInterviewApi.proctorViewerToken(interviewId);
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

          if (msg.type === "candidate-waiting" || msg.type === "candidate-left") {
            cleanupPeer();
            setStatus("waiting");
            return;
          }

          if (msg.type === "candidate-joined") {
            setStatus("connecting");
            return;
          }

          if (msg.type === "offer" && msg.sdp) {
            cleanupPeer();
            setStatus("connecting");
            const pc = new RTCPeerConnection(ICE_CONFIG);
            pcRef.current = pc;

            pc.ontrack = (trackEvent) => {
              if (cancelled) return;
              const remoteStream = trackEvent.streams[0];
              if (remoteStream) {
                setStream(remoteStream);
                setStatus("connected");
              }
            };

            pc.onicecandidate = (iceEvent) => {
              if (iceEvent.candidate && ws.readyState === WebSocket.OPEN) {
                ws.send(JSON.stringify({ type: "ice-candidate", candidate: iceEvent.candidate.toJSON() }));
              }
            };

            pc.onconnectionstatechange = () => {
              if (cancelled) return;
              if (pc.connectionState === "connected") {
                setStatus("connected");
              } else if (pc.connectionState === "failed" || pc.connectionState === "disconnected") {
                setStatus("waiting");
              }
            };

            await pc.setRemoteDescription(new RTCSessionDescription(msg.sdp));
            const answer = await pc.createAnswer();
            await pc.setLocalDescription(answer);
            if (ws.readyState === WebSocket.OPEN) {
              ws.send(JSON.stringify({ type: "answer", sdp: answer }));
            }
            return;
          }

          if (msg.type === "ice-candidate" && msg.candidate && pcRef.current) {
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
          if (!cancelled) {
            setStatus("waiting");
            reconnectTimer = window.setTimeout(() => void connect(), 3000);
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
  }, [interviewId, enabled]);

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
