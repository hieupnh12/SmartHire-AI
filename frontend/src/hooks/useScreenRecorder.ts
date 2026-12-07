import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  uploadBlobToCloudinary,
  type SaveScreenRecordingPayload,
  type SignedVideoUpload,
} from "@/lib/screenRecording";

export type ScreenUploadState = "idle" | "recording" | "uploading" | "saved" | "error";

export type CapturedScreenVideo = {
  blob: Blob;
  durationSeconds: number;
};

type RecorderInstance = {
  recorder: MediaRecorder;
  audioCtx: AudioContext | null;
  chunks: Blob[];
  startedAt: number;
  mimeType: string;
  aborted: boolean;
};

const MIME_CANDIDATES = [
  "video/webm;codecs=vp8,opus",
  "video/webm;codecs=vp9,opus",
  "video/webm;codecs=vp8",
  "video/webm",
] as const;

function pickSupportedMimeType(): string | undefined {
  if (typeof MediaRecorder === "undefined" || typeof MediaRecorder.isTypeSupported !== "function") {
    return undefined;
  }
  return MIME_CANDIDATES.find((mime) => MediaRecorder.isTypeSupported(mime));
}

function closeAudioContext(ctx: AudioContext | null) {
  if (ctx && ctx.state !== "closed") {
    void ctx.close().catch(() => undefined);
  }
}

/**
 * Records the candidate's shared screen (+ optional microphone/system audio) into a lightweight
 * WebM video in memory and uploads it directly to Cloudinary using a backend-issued signature.
 */
export function useScreenRecorder() {
  const [uploadState, setUploadState] = useState<ScreenUploadState>("idle");
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [pendingCapture, setPendingCapture] = useState<CapturedScreenVideo | null>(null);

  const activeInstanceRef = useRef<RecorderInstance | null>(null);
  const stopPromiseRef = useRef<Promise<CapturedScreenVideo | null> | null>(null);
  const latestCaptureRef = useRef<CapturedScreenVideo | null>(null);

  useEffect(() => {
    return () => {
      const instance = activeInstanceRef.current;
      activeInstanceRef.current = null;
      if (instance) {
        instance.aborted = true;
        if (instance.recorder.state !== "inactive") {
          try {
            instance.recorder.stop();
          } catch {
            // ignore
          }
        }
        closeAudioContext(instance.audioCtx);
      }
    };
  }, []);

  useEffect(() => {
    if (uploadState !== "uploading") return;
    const onBeforeUnload = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = "";
    };
    window.addEventListener("beforeunload", onBeforeUnload);
    return () => window.removeEventListener("beforeunload", onBeforeUnload);
  }, [uploadState]);

  const startRecording = useCallback(
    (screenStream: MediaStream | undefined | null, extraAudioTracks: MediaStreamTrack[] = []) => {
      if (typeof MediaRecorder === "undefined" || !screenStream) return false;
      const existing = activeInstanceRef.current;
      if (existing && !existing.aborted && existing.recorder.state === "recording") return true;

      const videoTracks = screenStream.getVideoTracks().filter((t) => t.readyState === "live");
      if (videoTracks.length === 0) return false;

      const combined = new MediaStream();
      videoTracks.forEach((track) => combined.addTrack(track));

      const liveAudioTracks = [
        ...screenStream.getAudioTracks(),
        ...extraAudioTracks,
      ].filter((track) => track.readyState === "live");

      let audioCtx: AudioContext | null = null;
      if (liveAudioTracks.length === 1) {
        combined.addTrack(liveAudioTracks[0]);
      } else if (liveAudioTracks.length > 1) {
        try {
          const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
          const ctx = new AudioCtx();
          const dest = ctx.createMediaStreamDestination();
          liveAudioTracks.forEach((track) => {
            const src = ctx.createMediaStreamSource(new MediaStream([track]));
            src.connect(dest);
          });
          dest.stream.getAudioTracks().forEach((track) => combined.addTrack(track));
          audioCtx = ctx;
        } catch {
          combined.addTrack(liveAudioTracks[0]);
        }
      }

      const mimeType = pickSupportedMimeType();
      const options: MediaRecorderOptions = {
        videoBitsPerSecond: 400_000,
        audioBitsPerSecond: 48_000,
        ...(mimeType ? { mimeType } : {}),
      };

      let recorder: MediaRecorder;
      try {
        recorder = new MediaRecorder(combined, options);
      } catch {
        try {
          recorder = new MediaRecorder(combined);
        } catch {
          closeAudioContext(audioCtx);
          return false;
        }
      }

      const instance: RecorderInstance = {
        recorder,
        audioCtx,
        chunks: [],
        startedAt: Date.now(),
        mimeType: mimeType ?? "video/webm",
        aborted: false,
      };

      latestCaptureRef.current = null;
      stopPromiseRef.current = null;
      activeInstanceRef.current = instance;

      recorder.ondataavailable = (event: BlobEvent) => {
        if (!instance.aborted && event.data && event.data.size > 0) {
          instance.chunks.push(event.data);
        }
      };

      recorder.onstop = () => {
        closeAudioContext(instance.audioCtx);
        instance.audioCtx = null;
        if (activeInstanceRef.current === instance) {
          activeInstanceRef.current = null;
        }
        if (instance.aborted) {
          return;
        }
        const blobType = recorder.mimeType || instance.mimeType;
        const blob = new Blob(instance.chunks, { type: blobType });
        const durationSeconds = Math.max(1, Math.round((Date.now() - instance.startedAt) / 1000));
        if (blob.size > 0) {
          const capture = { blob, durationSeconds };
          latestCaptureRef.current = capture;
          setPendingCapture(capture);
        }
      };

      try {
        recorder.start(2000);
        setUploadState("recording");
        setUploadError(null);
        return true;
      } catch {
        instance.aborted = true;
        closeAudioContext(audioCtx);
        if (activeInstanceRef.current === instance) {
          activeInstanceRef.current = null;
        }
        return false;
      }
    },
    [],
  );

  const stopRecording = useCallback((): Promise<CapturedScreenVideo | null> => {
    const instance = activeInstanceRef.current;
    if (!instance || instance.aborted || instance.recorder.state === "inactive") {
      return Promise.resolve(latestCaptureRef.current);
    }
    if (stopPromiseRef.current) return stopPromiseRef.current;

    const promise = new Promise<CapturedScreenVideo | null>((resolve) => {
      const { recorder } = instance;
      const prevOnStop = recorder.onstop;
      recorder.onstop = (ev: Event) => {
        if (typeof prevOnStop === "function") {
          prevOnStop.call(recorder, ev);
        }
        resolve(latestCaptureRef.current);
      };
      try {
        recorder.stop();
      } catch {
        resolve(latestCaptureRef.current);
      }
    });
    stopPromiseRef.current = promise;
    return promise;
  }, []);

  const uploadRecording = useCallback(
    async (params: {
      capture: CapturedScreenVideo;
      getSignature: () => Promise<SignedVideoUpload>;
      saveRecording: (payload: SaveScreenRecordingPayload) => Promise<unknown>;
      filename?: string;
    }): Promise<boolean> => {
      const { capture, getSignature, saveRecording, filename } = params;
      if (!capture.blob || capture.blob.size === 0) return false;
      setUploadState("uploading");
      setUploadError(null);
      setPendingCapture(capture);
      try {
        const signed = await getSignature();
        const uploaded = await uploadBlobToCloudinary(signed, capture.blob, filename);
        await saveRecording({
          videoUrl: uploaded.videoUrl,
          publicId: uploaded.publicId,
          durationSeconds: capture.durationSeconds,
        });
        setPendingCapture(null);
        latestCaptureRef.current = null;
        setUploadState("saved");
        return true;
      } catch (err) {
        const message = err instanceof Error ? err.message : "Không thể tải lên video quay màn hình.";
        setUploadError(message);
        setUploadState("error");
        return false;
      }
    },
    [],
  );

  const resetUploadState = useCallback(() => {
    setUploadState("idle");
    setUploadError(null);
    setPendingCapture(null);
    latestCaptureRef.current = null;
  }, []);

  return useMemo(
    () => ({
      uploadState,
      uploadError,
      pendingCapture,
      startRecording,
      stopRecording,
      uploadRecording,
      resetUploadState,
    }),
    [
      uploadState,
      uploadError,
      pendingCapture,
      startRecording,
      stopRecording,
      uploadRecording,
      resetUploadState,
    ],
  );
}
