import { useEffect, useRef, useState } from "react";
import { useParams, useSearchParams } from "react-router-dom";
import { AlertTriangle, Camera, CheckCircle2, Loader2, Mic, RefreshCw, ShieldCheck, VideoOff, X } from "lucide-react";
import { toast } from "@/stores/toastStore";
import { PROCTOR_ICE_CONFIG } from "@/features/tenant/shared/proctor/proctorIceConfig";

function playProctorNoteChime() {
  try {
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = "sine";
    osc.frequency.setValueAtTime(880, now);
    osc.frequency.exponentialRampToValueAtTime(1174.66, now + 0.12);
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.exponentialRampToValueAtTime(0.16, now + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.45);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.46);
    window.setTimeout(() => void ctx.close().catch(() => {}), 600);
  } catch {
    // Ignore audio context errors when browser blocks autoplay
  }
}

type PublicProctorInfo = {
  interviewId: number;
  jobTitle: string;
  candidateName: string;
  proctorApproved: boolean;
  proctorCandidateReady: boolean;
  finished?: boolean;
};

export function ProctorCameraPage() {
  const { id } = useParams();
  const [searchParams] = useSearchParams();
  const token = searchParams.get("token") ?? "";
  const interviewId = Number(id);

  const [info, setInfo] = useState<PublicProctorInfo | null>(null);
  const [infoError, setInfoError] = useState<string | null>(null);
  const [facingMode, setFacingMode] = useState<"environment" | "user">("environment");
  const [cameraState, setCameraState] = useState<"init" | "streaming" | "error">("init");
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [hasAudio, setHasAudio] = useState(false);
  const [viewerCount, setViewerCount] = useState(0);
  const [readySent, setReadySent] = useState(false);
  const [sendingReady, setSendingReady] = useState(false);
  const [proctorNote, setProctorNote] = useState<{ message: string; sentAt?: string } | null>(null);

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const wsRef = useRef<WebSocket | null>(null);
  const peersRef = useRef<Map<string, RTCPeerConnection>>(new Map());

  useEffect(() => {
    if (!interviewId || !token) {
      setInfoError("Liên kết camera giám sát không hợp lệ hoặc thiếu token.");
      return;
    }
    let cancelled = false;
    fetch(`/api/v1/public/proctor/${interviewId}/info?token=${encodeURIComponent(token)}`)
      .then(async (res) => {
        const json = await res.json();
        if (!res.ok || !json?.success) {
          throw new Error(json?.message || "Liên kết đã hết hạn hoặc không hợp lệ.");
        }
        if (!cancelled) {
          if (json.data?.finished) {
            setInfoError("Phiên phỏng vấn đã kết thúc hoặc đã bị chấm dứt.");
            return;
          }
          setInfo(json.data);
          if (json.data?.proctorCandidateReady) setReadySent(true);
        }
      })
      .catch((err: unknown) => {
        if (!cancelled) {
          setInfoError(err instanceof Error ? err.message : "Không thể tải thông tin phòng giám sát.");
        }
      });
    return () => {
      cancelled = true;
    };
  }, [interviewId, token]);

  useEffect(() => {
    if (!interviewId || !token || infoError) return;
    let cancelled = false;
    let pingTimer: number | undefined;
    let reconnectTimer: number | undefined;
    let terminalStop = false;
    const pendingIceMap = new Map<string, RTCIceCandidateInit[]>();
    const remoteDescMap = new Set<string>();

    const closeAllPeers = () => {
      peersRef.current.forEach((pc) => pc.close());
      peersRef.current.clear();
      pendingIceMap.clear();
      remoteDescMap.clear();
      setViewerCount(0);
    };

    const connectSignaling = (media: MediaStream) => {
      if (cancelled || terminalStop) return;
      const protocol = window.location.protocol === "https:" ? "wss:" : "ws:";
      const ws = new WebSocket(`${protocol}//${window.location.host}/ws/proctor?token=${encodeURIComponent(token)}`);
      wsRef.current = ws;

      const createPeerForViewer = async (viewerId: string) => {
        const existing = peersRef.current.get(viewerId);
        if (existing) existing.close();
        pendingIceMap.delete(viewerId);
        remoteDescMap.delete(viewerId);

        const pc = new RTCPeerConnection(PROCTOR_ICE_CONFIG);
        peersRef.current.set(viewerId, pc);
        setViewerCount(peersRef.current.size);

        media.getTracks().forEach((track) => pc.addTrack(track, media));

        pc.onicecandidate = (iceEvent) => {
          if (iceEvent.candidate && ws.readyState === WebSocket.OPEN) {
            ws.send(JSON.stringify({
              type: "ice-candidate",
              viewerId,
              candidate: iceEvent.candidate.toJSON(),
            }));
          }
        };

        const handlePeerFailure = () => {
          if (cancelled || terminalStop) return;
          if (peersRef.current.get(viewerId) !== pc) return;
          if (ws.readyState === WebSocket.OPEN) {
            void createPeerForViewer(viewerId);
          }
        };

        pc.onconnectionstatechange = () => {
          if (pc.connectionState === "failed") {
            handlePeerFailure();
          }
        };

        pc.oniceconnectionstatechange = () => {
          if (pc.iceConnectionState === "failed") {
            handlePeerFailure();
          }
        };

        try {
          const offer = await pc.createOffer();
          await pc.setLocalDescription(offer);
          if (ws.readyState === WebSocket.OPEN) {
            ws.send(JSON.stringify({ type: "offer", viewerId, sdp: offer }));
          }
        } catch {
          // Ignore transient offer failure when peer closes mid-setup
        }
      };

      ws.onopen = () => {
        if (pingTimer) window.clearInterval(pingTimer);
        pingTimer = window.setInterval(() => {
          if (ws.readyState === WebSocket.OPEN) {
            ws.send(JSON.stringify({ type: "ping" }));
          }
        }, 25000);
      };

      ws.onmessage = async (event) => {
        let msg: { type?: string; viewerId?: string; sdp?: RTCSessionDescriptionInit; candidate?: RTCIceCandidateInit };
        try {
          msg = JSON.parse(event.data);
        } catch {
          return;
        }

        if ((msg.type === "viewer-joined" || msg.type === "request-offer") && msg.viewerId) {
          await createPeerForViewer(msg.viewerId);
          return;
        }

        if (msg.type === "viewer-left" && msg.viewerId) {
          const pc = peersRef.current.get(msg.viewerId);
          if (pc) {
            pc.close();
            peersRef.current.delete(msg.viewerId);
            pendingIceMap.delete(msg.viewerId);
            remoteDescMap.delete(msg.viewerId);
            setViewerCount(peersRef.current.size);
          }
          return;
        }

        if (msg.type === "answer" && msg.viewerId && msg.sdp) {
          const pc = peersRef.current.get(msg.viewerId);
          if (pc) {
            try {
              await pc.setRemoteDescription(new RTCSessionDescription(msg.sdp));
              remoteDescMap.add(msg.viewerId);
              const queued = pendingIceMap.get(msg.viewerId) ?? [];
              pendingIceMap.delete(msg.viewerId);
              for (const candidate of queued) {
                try {
                  await pc.addIceCandidate(new RTCIceCandidate(candidate));
                } catch {
                  // Ignore stale ICE
                }
              }
            } catch {
              // Ignore stale/invalid SDP answer
            }
          }
          return;
        }

        if (msg.type === "ice-candidate" && msg.viewerId && msg.candidate) {
          const pc = peersRef.current.get(msg.viewerId);
          if (pc) {
            if (!remoteDescMap.has(msg.viewerId)) {
              const list = pendingIceMap.get(msg.viewerId) ?? [];
              list.push(msg.candidate);
              pendingIceMap.set(msg.viewerId, list);
              return;
            }
            try {
              await pc.addIceCandidate(new RTCIceCandidate(msg.candidate));
            } catch {
              // Ignore stale ICE
            }
          }
          return;
        }

        if (msg.type === "proctor-note" && typeof (msg as { message?: unknown }).message === "string") {
          const noteText = (msg as { message: string; sentAt?: string }).message.trim();
          if (noteText) {
            setProctorNote({
              message: noteText,
              sentAt: (msg as { sentAt?: string }).sentAt,
            });
            playProctorNoteChime();
            navigator.vibrate?.([140, 70, 140]);
          }
          return;
        }

        if (msg.type === "proctor-terminated") {
          terminalStop = true;
          if (pingTimer) window.clearInterval(pingTimer);
          closeAllPeers();
          streamRef.current?.getTracks().forEach((t) => t.stop());
          streamRef.current = null;
          try {
            ws.close();
          } catch {
            // ignore
          }
          setInfoError("Phiên làm bài đã bị chấm dứt.");
          return;
        }

        if (msg.type === "proctor-completed") {
          terminalStop = true;
          if (pingTimer) window.clearInterval(pingTimer);
          closeAllPeers();
          streamRef.current?.getTracks().forEach((t) => t.stop());
          streamRef.current = null;
          try {
            ws.close();
          } catch {
            // ignore
          }
          setInfoError("Phiên làm bài đã hoàn thành. Kết nối camera đã tự động đóng.");
          return;
        }
      };

      ws.onclose = () => {
        if (pingTimer) window.clearInterval(pingTimer);
        closeAllPeers();
        if (!cancelled && !terminalStop) {
          reconnectTimer = window.setTimeout(() => connectSignaling(media), 3000);
        }
      };
    };

    const startCameraAndSignaling = async () => {
      setCameraState("init");
      setCameraError(null);

      try {
        let media: MediaStream;
        try {
          media = await navigator.mediaDevices.getUserMedia({
            video: { facingMode, width: { ideal: 1280 }, height: { ideal: 720 } },
            audio: true,
          });
          setHasAudio(media.getAudioTracks().length > 0);
        } catch {
          media = await navigator.mediaDevices.getUserMedia({
            video: { facingMode },
            audio: false,
          });
          setHasAudio(false);
        }

        if (cancelled) {
          media.getTracks().forEach((t) => t.stop());
          return;
        }

        streamRef.current = media;
        if (videoRef.current) {
          videoRef.current.srcObject = media;
        }
        setCameraState("streaming");
        connectSignaling(media);
      } catch (err) {
        if (!cancelled) {
          setCameraState("error");
          setCameraError(
            err instanceof Error
              ? err.message
              : "Không thể bật camera điện thoại. Vui lòng cấp quyền Camera cho trình duyệt."
          );
        }
      }
    };

    void startCameraAndSignaling();

    return () => {
      cancelled = true;
      if (reconnectTimer) window.clearTimeout(reconnectTimer);
      if (pingTimer) window.clearInterval(pingTimer);
      if (wsRef.current) {
        wsRef.current.close();
        wsRef.current = null;
      }
      closeAllPeers();
      if (streamRef.current) {
        streamRef.current.getTracks().forEach((t) => t.stop());
        streamRef.current = null;
      }
    };
  }, [interviewId, token, facingMode, infoError]);

  const handleMarkReady = async () => {
    if (!interviewId || !token || readySent || sendingReady) return;
    setSendingReady(true);
    try {
      const res = await fetch(`/api/v1/public/proctor/${interviewId}/ready?token=${encodeURIComponent(token)}`, {
        method: "POST",
      });
      const json = await res.json();
      if (!res.ok || !json?.success) {
        throw new Error(json?.message || "Không thể gửi thông báo.");
      }
      setReadySent(true);
      toast.success("Đã báo sẵn sàng cho Giám sát viên!");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Không thể gửi thông báo.");
    } finally {
      setSendingReady(false);
    }
  };

  return (
    <div className="min-h-screen bg-slate-950 text-white flex flex-col justify-between p-4">
      <header className="flex items-center justify-between gap-3 rounded-2xl bg-slate-900/90 border border-slate-800 px-4 py-3">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <ShieldCheck className="size-4 text-emerald-400 shrink-0" />
            <span className="text-xs font-bold uppercase tracking-wider text-emerald-400">
              SmartHire Camera Giám Sát
            </span>
          </div>
          {info && (
            <p className="mt-0.5 text-xs text-slate-300 truncate">
              {info.candidateName} • {info.jobTitle}
            </p>
          )}
        </div>
        <button
          type="button"
          onClick={() => setFacingMode((prev) => (prev === "environment" ? "user" : "environment"))}
          className="inline-flex items-center gap-1.5 rounded-xl bg-slate-800 px-3 py-2 text-xs font-semibold text-slate-200 hover:bg-slate-700 cursor-pointer shrink-0"
        >
          <RefreshCw className="size-3.5" />
          Đổi camera
        </button>
      </header>

      <main className="my-4 flex-1 flex flex-col items-center justify-center gap-3">
        {proctorNote && (
          <div
            role="alert"
            className="w-full max-w-md rounded-2xl border-2 border-amber-400 bg-amber-950/90 px-4 py-3 text-amber-50 shadow-lg animate-in fade-in slide-in-from-top-2"
          >
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-start gap-2.5 min-w-0">
                <AlertTriangle className="size-5 shrink-0 text-amber-400 mt-0.5" />
                <div className="min-w-0">
                  <p className="text-[11px] font-bold uppercase tracking-wider text-amber-300">
                    Yêu cầu từ Giám sát viên
                  </p>
                  <p className="mt-0.5 text-sm font-semibold leading-snug text-white break-words">
                    {proctorNote.message}
                  </p>
                </div>
              </div>
              <button
                type="button"
                aria-label="Đóng thông báo"
                onClick={() => setProctorNote(null)}
                className="rounded-lg p-1 text-amber-200 hover:bg-amber-900/80 hover:text-white cursor-pointer shrink-0"
              >
                <X className="size-4" />
              </button>
            </div>
          </div>
        )}
        {infoError ? (
          <div className="max-w-sm rounded-2xl border border-rose-800 bg-rose-950/60 p-5 text-center space-y-2">
            <VideoOff className="mx-auto size-8 text-rose-400" />
            <p className="text-sm font-semibold text-rose-200">{infoError}</p>
          </div>
        ) : cameraState === "error" ? (
          <div className="max-w-sm rounded-2xl border border-rose-800 bg-rose-950/60 p-5 text-center space-y-2">
            <VideoOff className="mx-auto size-8 text-rose-400" />
            <p className="text-sm font-semibold text-rose-200">{cameraError}</p>
          </div>
        ) : (
          <div className="relative w-full max-w-md overflow-hidden rounded-2xl border border-slate-800 bg-black aspect-[3/4] sm:aspect-video">
            {/* Local preview MUST stay muted so phone speaker never outputs audio */}
            <video
              ref={videoRef}
              autoPlay
              playsInline
              muted
              className="size-full object-cover"
            />
            {cameraState === "init" && (
              <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 bg-slate-950/80">
                <Loader2 className="size-6 animate-spin text-blue-400" />
                <span className="text-xs text-slate-300">Đang bật camera điện thoại…</span>
              </div>
            )}
            <div className="absolute top-3 left-3 flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1.5 rounded-full bg-black/70 px-2.5 py-1 text-[11px] font-semibold text-emerald-300 backdrop-blur-xs">
                <Camera className="size-3.5" />
                {viewerCount > 0 ? `Giám sát viên đang xem (${viewerCount})` : "Đang chờ Giám sát viên xem"}
              </span>
              {hasAudio && (
                <span className="inline-flex items-center gap-1 rounded-full bg-black/70 px-2.5 py-1 text-[11px] text-slate-300 backdrop-blur-xs">
                  <Mic className="size-3" />
                  Thu âm 1 chiều
                </span>
              )}
            </div>
          </div>
        )}
      </main>

      <footer className="space-y-2.5 max-w-md w-full mx-auto">
        <p className="text-[11px] text-slate-400 text-center leading-relaxed">
          Đặt điện thoại ở góc 45° sao cho thấy rõ màn hình máy tính, tư thế ngồi và 2 bàn tay. Loa điện thoại luôn tắt hoàn toàn.
        </p>
        {!infoError && (
          readySent ? (
            <div className="flex items-center justify-center gap-2 rounded-xl border border-emerald-800 bg-emerald-950/70 px-4 py-3 text-xs font-semibold text-emerald-300">
              <CheckCircle2 className="size-4 shrink-0" />
              Đã báo sẵn sàng — giữ màn hình này mở suốt buổi phỏng vấn
            </div>
          ) : (
            <button
              type="button"
              disabled={sendingReady || cameraState !== "streaming"}
              onClick={handleMarkReady}
              className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-blue-600 px-4 py-3 text-xs font-bold text-white hover:bg-blue-700 disabled:opacity-50 cursor-pointer"
            >
              <CheckCircle2 className="size-4" />
              {sendingReady ? "Đang gửi thông báo…" : "Xác nhận đã đặt xong góc quay"}
            </button>
          )
        )}
      </footer>
    </div>
  );
}
