import { useEffect, useRef, useState } from "react";
import Peer, { type DataConnection, type MediaConnection } from "peerjs";
import { t as globalT, useT } from "@/i18n";
import { getTenantIdFromWindow } from "@/lib/tenant";
import { toast } from "@/stores/toastStore";

export type MeetingRemote = {
  peerId: string;
  stream: MediaStream;
  name: string;
  micOn: boolean;
  camOn: boolean;
};

type Options = {
  interviewId: number;
  displayName: string;
  enabled: boolean;
};

type Signal =
  | { type: "join"; from: string; name: string; micOn: boolean; camOn: boolean }
  | { type: "roster"; peers: { id: string; name: string; micOn?: boolean; camOn?: boolean }[] }
  | { type: "media-state"; from: string; name: string; micOn: boolean; camOn: boolean };

type MeetingStatusKey =
  | "preparing"
  | "enablingDevices"
  | "joining"
  | "openedHost"
  | "connectedGuest"
  | "deviceError";

function hostPeerId(interviewId: number) {
  const tenant = (getTenantIdFromWindow() ?? "t").replace(/[^a-zA-Z0-9]/g, "").slice(0, 12);
  return `shi${tenant}i${interviewId}`.slice(0, 60);
}

/**
 * Creates a live placeholder video track so the initial WebRTC SDP offer/answer
 * negotiates an active video transceiver even if the physical camera is busy or failed.
 * Keeping enabled=true ensures sender.replaceTrack(realTrack) upgrades without SDP renegotiation.
 */
function createPlaceholderVideoTrack(width = 320, height = 240): MediaStreamTrack | null {
  try {
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext("2d");
    if (ctx) {
      ctx.fillStyle = "#0f172a";
      ctx.fillRect(0, 0, width, height);
    }
    const stream = typeof (canvas as HTMLCanvasElement & { captureStream?: (fps?: number) => MediaStream }).captureStream === "function"
      ? (canvas as HTMLCanvasElement & { captureStream: (fps?: number) => MediaStream }).captureStream(1)
      : null;
    const track = stream?.getVideoTracks()[0] ?? null;
    if (track) {
      track.enabled = true;
    }
    return track;
  } catch {
    return null;
  }
}

/**
 * Creates a live silent audio track (gain 0) so the WebRTC SDP negotiates an audio transceiver
 * even if the user has no microphone or microphone access is denied.
 */
function createSilentAudioTrack(): { track: MediaStreamTrack | null; ctx: AudioContext | null } {
  try {
    const AudioContextClass =
      window.AudioContext || (window as Window & { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioContextClass) return { track: null, ctx: null };
    const ctx = new AudioContextClass();
    if (ctx.state === "suspended") {
      void ctx.resume().catch(() => undefined);
    }
    const osc = ctx.createOscillator();
    const dst = ctx.createMediaStreamDestination();
    const gain = ctx.createGain();
    gain.gain.value = 0;
    osc.connect(gain);
    gain.connect(dst);
    osc.start();
    const track = dst.stream.getAudioTracks()[0] ?? null;
    if (track) {
      track.enabled = true;
    }
    return { track, ctx };
  } catch {
    return { track: null, ctx: null };
  }
}

const DEFAULT_ICE_SERVERS: RTCIceServer[] = [
  { urls: "stun:stun.l.google.com:19302" },
  { urls: "stun:stun1.l.google.com:19302" },
  { urls: "stun:stun2.l.google.com:19302" },
  { urls: "stun:stun.cloudflare.com:3478" },
  { urls: "stun:stun.stunprotocol.org:3478" },
];

function resolveIceServers(): RTCIceServer[] {
  const raw = import.meta.env.VITE_ICE_SERVERS_JSON as string | undefined;
  if (!raw?.trim()) return DEFAULT_ICE_SERVERS;
  try {
    const parsed = JSON.parse(raw) as RTCIceServer[];
    if (Array.isArray(parsed) && parsed.length > 0) return parsed;
  } catch {
    // Fallback to defaults if env JSON is malformed
  }
  return DEFAULT_ICE_SERVERS;
}

function buildPeerConfig() {
  return {
    debug: 0,
    config: {
      iceServers: resolveIceServers(),
      iceCandidatePoolSize: 10,
    },
  };
}

/**
 * Translates low-level browser DOMException / WebRTC errors into actionable localized messages.
 */
export function formatDeviceErrorMessage(err: unknown): string {
  if (!err) return globalT("candidate.assess.humanMeeting.devicePermissionError");
  const name = err instanceof DOMException ? err.name : (err as { name?: string })?.name || "";
  const msg = err instanceof Error ? err.message : String(err);

  if (
    name === "NotReadableError" ||
    msg.includes("Could not start video source") ||
    msg.includes("in use") ||
    msg.includes("busy")
  ) {
    return globalT("candidate.assess.humanMeeting.deviceBusyError");
  }
  if (
    name === "NotAllowedError" ||
    name === "PermissionDeniedError" ||
    msg.includes("Permission denied") ||
    msg.includes("denied")
  ) {
    return globalT("candidate.assess.humanMeeting.devicePermissionDenied");
  }
  if (
    name === "NotFoundError" ||
    name === "DevicesNotFoundError" ||
    msg.includes("Requested device not found")
  ) {
    return globalT("candidate.assess.humanMeeting.deviceNotFound");
  }
  if (name === "OverconstrainedError") {
    return globalT("candidate.assess.humanMeeting.deviceOverconstrained");
  }
  return msg || globalT("candidate.assess.humanMeeting.devicePermissionError");
}

/**
 * WebRTC room via PeerJS (no Jitsi moderator gate).
 * First successful claimant of the host peer id opens the room; others join as guests.
 * Uses deterministic caller ownership (guest -> host, or higher peerId) to prevent call glare.
 */
export function useSmartHireMeeting({ interviewId, displayName, enabled }: Options) {
  const t = useT();
  const [localStream, setLocalStream] = useState<MediaStream | null>(null);
  const [remotes, setRemotes] = useState<MeetingRemote[]>([]);
  const [statusKey, setStatusKey] = useState<MeetingStatusKey>("preparing");
  const [error, setError] = useState<string | null>(null);
  const [deviceWarning, setDeviceWarning] = useState<string | null>(null);
  const [networkWarning, setNetworkWarning] = useState<string | null>(null);
  const [micOn, setMicOn] = useState(true);
  const [camOn, setCamOn] = useState(true);
  const [isHost, setIsHost] = useState(false);
  const [retryCount, setRetryCount] = useState(0);

  const peerRef = useRef<Peer | null>(null);
  const localRef = useRef<MediaStream | null>(null);
  const silentAudioCtxRef = useRef<AudioContext | null>(null);
  const isPlaceholderVideoRef = useRef(false);
  const isSilentAudioRef = useRef(false);
  const callsRef = useRef<Map<string, MediaConnection>>(new Map());
  const dataRef = useRef<Map<string, DataConnection>>(new Map());
  const namesRef = useRef<Map<string, string>>(new Map());
  const mediaStateRef = useRef<Map<string, { micOn: boolean; camOn: boolean }>>(new Map());
  const rosterRef = useRef<Map<string, string>>(new Map());
  const timersRef = useRef<Set<number>>(new Set());

  const displayNameRef = useRef(displayName);
  displayNameRef.current = displayName;
  const micOnRef = useRef(micOn);
  micOnRef.current = micOn;
  const camOnRef = useRef(camOn);
  camOnRef.current = camOn;

  const broadcastMediaState = (nextMicOn: boolean, nextCamOn: boolean, nextName = displayNameRef.current) => {
    const peerId = peerRef.current?.id;
    if (!peerId) return;
    const payload: Signal = {
      type: "media-state",
      from: peerId,
      name: nextName,
      micOn: nextMicOn,
      camOn: nextCamOn,
    };
    for (const conn of dataRef.current.values()) {
      if (conn.open) {
        try {
          conn.send(payload);
        } catch {
          // Ignore transient send errors
        }
      }
    }
  };

  useEffect(() => {
    broadcastMediaState(micOnRef.current, camOnRef.current, displayName);
  }, [displayName]);

  useEffect(() => {
    if (!enabled || !Number.isFinite(interviewId)) return;
    let cancelled = false;

    const scheduleTimer = (fn: () => void, ms: number) => {
      const id = window.setTimeout(() => {
        timersRef.current.delete(id);
        fn();
      }, ms);
      timersRef.current.add(id);
      return id;
    };

    const upsertRemote = (peerId: string, stream: MediaStream) => {
      const name = namesRef.current.get(peerId) ?? globalT("candidate.assess.humanMeeting.participantFallback");
      const state = mediaStateRef.current.get(peerId) ?? { micOn: true, camOn: true };
      setRemotes((prev) => {
        const rest = prev.filter((r) => r.peerId !== peerId);
        return [...rest, { peerId, stream, name, micOn: state.micOn, camOn: state.camOn }];
      });
    };

    const updateRemoteMetadata = (peerId: string) => {
      const name = namesRef.current.get(peerId) ?? globalT("candidate.assess.humanMeeting.participantFallback");
      const state = mediaStateRef.current.get(peerId);
      setRemotes((prev) =>
        prev.map((r) =>
          r.peerId === peerId
            ? {
                ...r,
                name,
                micOn: state?.micOn ?? r.micOn,
                camOn: state?.camOn ?? r.camOn,
              }
            : r,
        ),
      );
    };

    const dropRemote = (peerId: string) => {
      callsRef.current.get(peerId)?.close();
      callsRef.current.delete(peerId);
      dataRef.current.get(peerId)?.close();
      dataRef.current.delete(peerId);
      rosterRef.current.delete(peerId);
      mediaStateRef.current.delete(peerId);
      setRemotes((prev) => prev.filter((r) => r.peerId !== peerId));
    };

    const monitorCallIce = (call: MediaConnection) => {
      const pc = (call as MediaConnection & { peerConnection?: RTCPeerConnection }).peerConnection;
      if (!pc) return;
      const syncIceState = () => {
        if (cancelled) return;
        const state = pc.iceConnectionState;
        if (state === "connected" || state === "completed") {
          setNetworkWarning(null);
        } else if (state === "failed") {
          setNetworkWarning(globalT("candidate.assess.humanMeeting.networkIceFailedWarning"));
          try {
            if (typeof pc.restartIce === "function") pc.restartIce();
          } catch {
            // Ignore restart errors
          }
        }
      };
      pc.addEventListener("iceconnectionstatechange", syncIceState);
    };

    const bindCallEvents = (peerId: string, call: MediaConnection) => {
      callsRef.current.set(peerId, call);
      monitorCallIce(call);
      call.on("stream", (remote) => {
        if (callsRef.current.get(peerId) !== call) return;
        upsertRemote(peerId, remote);
      });
      call.on("close", () => {
        if (callsRef.current.get(peerId) !== call) return;
        callsRef.current.delete(peerId);
        setRemotes((prev) => prev.filter((r) => r.peerId !== peerId));
      });
      call.on("error", () => {
        if (callsRef.current.get(peerId) !== call) return;
        callsRef.current.delete(peerId);
        setRemotes((prev) => prev.filter((r) => r.peerId !== peerId));
      });
    };

    const mediaCall = (peer: Peer, targetId: string, stream: MediaStream, replaceExisting = false) => {
      if (!targetId || targetId === peer.id) return;
      const existing = callsRef.current.get(targetId);
      if (existing) {
        if (!replaceExisting) return;
        existing.close();
        callsRef.current.delete(targetId);
      }
      const call = peer.call(targetId, stream, {
        metadata: {
          name: displayNameRef.current,
          micOn: micOnRef.current,
          camOn: camOnRef.current,
        },
      });
      bindCallEvents(targetId, call);
    };

    const broadcastRoster = (peer: Peer) => {
      const peers = [...rosterRef.current.entries()].map(([id, name]) => ({
        id,
        name,
        micOn: mediaStateRef.current.get(id)?.micOn ?? true,
        camOn: mediaStateRef.current.get(id)?.camOn ?? true,
      }));
      if (peer.id) {
        peers.push({
          id: peer.id,
          name: displayNameRef.current,
          micOn: micOnRef.current,
          camOn: camOnRef.current,
        });
      }
      const payload: Signal = { type: "roster", peers };
      for (const conn of dataRef.current.values()) {
        if (conn.open) {
          try {
            conn.send(payload);
          } catch {
            // Ignore transient send error
          }
        }
      }
    };

    const acceptData = (peer: Peer, stream: MediaStream, conn: DataConnection) => {
      dataRef.current.set(conn.peer, conn);
      conn.on("data", (raw) => {
        const msg = raw as Signal;
        const currentStream = localRef.current ?? stream;
        if (msg?.type === "join") {
          namesRef.current.set(msg.from, msg.name);
          rosterRef.current.set(msg.from, msg.name);
          mediaStateRef.current.set(msg.from, { micOn: msg.micOn, camOn: msg.camOn });
          updateRemoteMetadata(msg.from);
          // Guest initiates mediaCall to Host cleanly on conn.open to avoid bidirectional call glare.
          broadcastRoster(peer);
        }
        if (msg?.type === "roster") {
          for (const item of msg.peers) {
            if (item.id === peer.id) continue;
            namesRef.current.set(item.id, item.name);
            rosterRef.current.set(item.id, item.name);
            if (item.micOn !== undefined && item.camOn !== undefined) {
              mediaStateRef.current.set(item.id, { micOn: item.micOn, camOn: item.camOn });
            }
            updateRemoteMetadata(item.id);
            // Deterministic tie-breaker for guest-to-guest calls (host call is already initiated by guest)
            if (item.id !== hostPeerId(interviewId) && (peer.id ?? "") > item.id) {
              mediaCall(peer, item.id, currentStream);
            }
          }
        }
        if (msg?.type === "media-state") {
          if (msg.name) {
            namesRef.current.set(msg.from, msg.name);
            rosterRef.current.set(msg.from, msg.name);
          }
          mediaStateRef.current.set(msg.from, { micOn: msg.micOn, camOn: msg.camOn });
          updateRemoteMetadata(msg.from);
        }
      });
      conn.on("close", () => {
        if (dataRef.current.get(conn.peer) !== conn) return;
        dropRemote(conn.peer);
      });
    };

    const attachPeerHandlers = (peer: Peer, stream: MediaStream) => {
      peer.on("call", (call) => {
        const from = call.peer;
        const meta = call.metadata as { name?: string; micOn?: boolean; camOn?: boolean } | undefined;
        if (meta?.name) {
          namesRef.current.set(from, meta.name);
          rosterRef.current.set(from, meta.name);
        }
        if (meta?.micOn !== undefined && meta?.camOn !== undefined) {
          mediaStateRef.current.set(from, { micOn: meta.micOn, camOn: meta.camOn });
        }
        const existing = callsRef.current.get(from);
        if (existing && existing !== call) {
          existing.close();
          callsRef.current.delete(from);
        }
        const currentStream = localRef.current ?? stream;
        call.answer(currentStream);
        bindCallEvents(from, call);
      });
      peer.on("connection", (conn) => acceptData(peer, stream, conn));
      peer.on("disconnected", () => {
        if (cancelled || peer.destroyed) return;
        scheduleTimer(() => {
          if (!cancelled && !peer.destroyed && peer.disconnected) {
            try {
              peer.reconnect();
            } catch {
              // Ignore reconnect failures
            }
          }
        }, 1000);
      });
    };

    const startAsHost = () =>
      new Promise<Peer>((resolve, reject) => {
        const hostId = hostPeerId(interviewId);
        const host = new Peer(hostId, buildPeerConfig());
        const onOpen = () => {
          cleanup();
          resolve(host);
        };
        const onError = (err: Error) => {
          cleanup();
          host.destroy();
          reject(err);
        };
        const cleanup = () => {
          host.off("open", onOpen);
          host.off("error", onError);
        };
        host.on("open", onOpen);
        host.on("error", onError);
      });

    const startAsGuest = (stream: MediaStream) =>
      new Promise<Peer>((resolve, reject) => {
        const guest = new Peer(buildPeerConfig());
        const onOpen = () => {
          cleanup();
          resolve(guest);
        };
        const onError = (err: Error) => {
          cleanup();
          guest.destroy();
          reject(err);
        };
        const cleanup = () => {
          guest.off("open", onOpen);
          guest.off("error", onError);
        };
        guest.on("open", onOpen);
        guest.on("error", onError);
      }).then((guest) => {
        const hostId = hostPeerId(interviewId);
        attachPeerHandlers(guest, stream);

        const connectToHost = () => {
          if (cancelled || guest.destroyed) return;
          const conn = guest.connect(hostId, { reliable: true });
          acceptData(guest, stream, conn);
          conn.on("open", () => {
            const join: Signal = {
              type: "join",
              from: guest.id!,
              name: displayNameRef.current,
              micOn: micOnRef.current,
              camOn: camOnRef.current,
            };
            conn.send(join);
            mediaCall(guest, hostId, localRef.current ?? stream, true);
          });
          conn.on("close", () => {
            if (cancelled || guest.destroyed) return;
            scheduleTimer(() => {
              connectToHost();
            }, 3000);
          });
        };

        connectToHost();
        return guest;
      });

    (async () => {
      try {
        setError(null);
        setNetworkWarning(null);
        setStatusKey("enablingDevices");

        let stream: MediaStream;
        try {
          stream = await navigator.mediaDevices.getUserMedia({ audio: true, video: true });
          isPlaceholderVideoRef.current = false;
          isSilentAudioRef.current = false;
          setCamOn(true);
          setMicOn(true);
          setDeviceWarning(null);
        } catch {
          try {
            stream = await navigator.mediaDevices.getUserMedia({ audio: true, video: false });
            const placeholder = createPlaceholderVideoTrack();
            if (placeholder) {
              stream.addTrack(placeholder);
              isPlaceholderVideoRef.current = true;
            } else {
              isPlaceholderVideoRef.current = false;
            }
            isSilentAudioRef.current = false;
            setCamOn(false);
            setMicOn(true);
            setDeviceWarning(globalT("candidate.assess.humanMeeting.cameraBusyFallback"));
          } catch {
            try {
              stream = await navigator.mediaDevices.getUserMedia({ audio: false, video: true });
              const silent = createSilentAudioTrack();
              if (silent.track) {
                stream.addTrack(silent.track);
                silentAudioCtxRef.current = silent.ctx;
                isSilentAudioRef.current = true;
              } else {
                isSilentAudioRef.current = false;
              }
              isPlaceholderVideoRef.current = false;
              setCamOn(true);
              setMicOn(false);
              setDeviceWarning(globalT("candidate.assess.humanMeeting.micBusyFallback"));
            } catch {
              const placeholder = createPlaceholderVideoTrack();
              const silent = createSilentAudioTrack();
              const dummy = new MediaStream();
              if (placeholder) dummy.addTrack(placeholder);
              if (silent.track) {
                dummy.addTrack(silent.track);
                silentAudioCtxRef.current = silent.ctx;
              }
              stream = dummy;
              isPlaceholderVideoRef.current = true;
              isSilentAudioRef.current = true;
              setCamOn(false);
              setMicOn(false);
              setDeviceWarning(globalT("candidate.assess.humanMeeting.listenOnlyFallback"));
            }
          }
        }

        if (cancelled) {
          stream.getTracks().forEach((tr) => tr.stop());
          return;
        }
        localRef.current = stream;
        setLocalStream(stream);

        setStatusKey("joining");
        let peer: Peer;
        try {
          peer = await startAsHost();
          if (cancelled) {
            peer.destroy();
            return;
          }
          peerRef.current = peer;
          setIsHost(true);
          setStatusKey("openedHost");
          attachPeerHandlers(peer, stream);
        } catch {
          if (cancelled) return;
          peer = await startAsGuest(stream);
          if (cancelled) {
            peer.destroy();
            return;
          }
          peerRef.current = peer;
          setIsHost(false);
          setStatusKey("connectedGuest");
        }
      } catch (e) {
        if (!cancelled) {
          const errorMsg = formatDeviceErrorMessage(e);
          setError(errorMsg);
          setStatusKey("deviceError");
        }
      }
    })();

    return () => {
      cancelled = true;
      for (const timerId of timersRef.current) window.clearTimeout(timerId);
      timersRef.current.clear();
      for (const call of callsRef.current.values()) call.close();
      for (const conn of dataRef.current.values()) conn.close();
      callsRef.current.clear();
      dataRef.current.clear();
      peerRef.current?.destroy();
      peerRef.current = null;
      localRef.current?.getTracks().forEach((tr) => tr.stop());
      localRef.current = null;
      if (silentAudioCtxRef.current) {
        void silentAudioCtxRef.current.close().catch(() => undefined);
        silentAudioCtxRef.current = null;
      }
    };
  }, [interviewId, enabled, retryCount]);

  const replaceOrRenegotiateTrack = async (kind: "audio" | "video", newTrack: MediaStreamTrack) => {
    const peer = peerRef.current;
    const stream = localRef.current;
    if (!peer || !stream) return;

    for (const [remoteId, call] of [...callsRef.current.entries()]) {
      const pc = (call as MediaConnection & { peerConnection?: RTCPeerConnection }).peerConnection;
      const sender = pc?.getSenders().find((s) => s.track?.kind === kind);
      if (sender) {
        await sender.replaceTrack(newTrack);
      } else {
        // No transceiver for this media kind existed; re-call peer so SDP negotiates the new track
        call.close();
        callsRef.current.delete(remoteId);
        const recalled = peer.call(remoteId, stream, {
          metadata: {
            name: displayNameRef.current,
            micOn: kind === "audio" ? true : micOnRef.current,
            camOn: kind === "video" ? true : camOnRef.current,
          },
        });
        callsRef.current.set(remoteId, recalled);
        recalled.on("stream", (remote) => {
          const name = namesRef.current.get(remoteId) ?? globalT("candidate.assess.humanMeeting.participantFallback");
          const state = mediaStateRef.current.get(remoteId) ?? { micOn: true, camOn: true };
          setRemotes((prev) => [...prev.filter((r) => r.peerId !== remoteId), { peerId: remoteId, stream: remote, name, ...state }]);
        });
      }
    }
  };

  const toggleMic = async () => {
    const currentAudioTracks = localRef.current?.getAudioTracks() ?? [];
    const needsAcquisition = isSilentAudioRef.current || currentAudioTracks.length === 0;

    if (needsAcquisition) {
      try {
        const aStream = await navigator.mediaDevices.getUserMedia({ audio: true });
        const newTrack = aStream.getAudioTracks()[0];
        if (!newTrack) return;

        if (localRef.current) {
          currentAudioTracks.forEach((tr) => {
            localRef.current?.removeTrack(tr);
            tr.stop();
          });
          localRef.current.addTrack(newTrack);
          setLocalStream(new MediaStream(localRef.current.getTracks()));
        }

        if (silentAudioCtxRef.current) {
          void silentAudioCtxRef.current.close().catch(() => undefined);
          silentAudioCtxRef.current = null;
        }

        await replaceOrRenegotiateTrack("audio", newTrack);
        isSilentAudioRef.current = false;
        setMicOn(true);
        if (!isPlaceholderVideoRef.current) setDeviceWarning(null);
        broadcastMediaState(true, camOnRef.current);
        toast.success(globalT("candidate.assess.humanMeeting.micEnabledSuccess"));
      } catch (err) {
        toast.error(formatDeviceErrorMessage(err));
      }
    } else {
      const next = !micOn;
      localRef.current?.getAudioTracks().forEach((tr) => {
        tr.enabled = next;
      });
      setMicOn(next);
      broadcastMediaState(next, camOnRef.current);
    }
  };

  const toggleCam = async () => {
    const currentVideoTracks = localRef.current?.getVideoTracks() ?? [];
    const needsAcquisition = isPlaceholderVideoRef.current || currentVideoTracks.length === 0;

    if (needsAcquisition) {
      try {
        const vStream = await navigator.mediaDevices.getUserMedia({ video: true });
        const newTrack = vStream.getVideoTracks()[0];
        if (!newTrack) return;

        if (localRef.current) {
          currentVideoTracks.forEach((tr) => {
            localRef.current?.removeTrack(tr);
            tr.stop();
          });
          localRef.current.addTrack(newTrack);
          setLocalStream(new MediaStream(localRef.current.getTracks()));
        }

        await replaceOrRenegotiateTrack("video", newTrack);
        isPlaceholderVideoRef.current = false;
        setCamOn(true);
        if (!isSilentAudioRef.current) setDeviceWarning(null);
        broadcastMediaState(micOnRef.current, true);
        toast.success(globalT("candidate.assess.humanMeeting.camEnabledSuccess"));
      } catch (err) {
        toast.error(formatDeviceErrorMessage(err));
      }
    } else {
      const next = !camOn;
      localRef.current?.getVideoTracks().forEach((tr) => {
        tr.enabled = next;
      });
      setCamOn(next);
      broadcastMediaState(micOnRef.current, next);
    }
  };

  const retry = () => {
    setError(null);
    setDeviceWarning(null);
    setNetworkWarning(null);
    setStatusKey("preparing");
    setRetryCount((c) => c + 1);
  };

  return {
    localStream,
    remotes,
    status: t(`candidate.assess.humanMeeting.status.${statusKey}`),
    error,
    deviceWarning,
    networkWarning,
    micOn,
    camOn,
    isHost,
    toggleMic,
    toggleCam,
    retry,
  };
}
