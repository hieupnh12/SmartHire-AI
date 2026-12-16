import { api } from "@/lib/axios";
import type { ApiResponse } from "@/types/api";
import type { AiAnswer, AiInterview, SpeechCapture, SpeechMetrics } from "@/api/types/aiInterview";
import type { SaveScreenRecordingPayload, SignedVideoUpload } from "@/lib/screenRecording";

export type CandidateInterview = AiInterview & { jobTitle: string | null };
export type ProctorEvent = {
  event: "FULLSCREEN_EXIT" | "PAGE_HIDDEN" | "WINDOW_BLUR" | "COPY_ATTEMPT" | "PASTE_ATTEMPT" | "CONTEXT_MENU" | "BLOCKED_SHORTCUT" | "CAMERA_LOST" | "MICROPHONE_LOST" | "SCREEN_SHARE_STOPPED" | "MULTI_FACE" | "LOST_FACE" | "HEARTBEAT" | "DEVICE_TOUCH_ATTEMPT" | "MOUSE_TOUCH" | "KEYBOARD_TOUCH" | "PROCTOR_EARLY_EXIT";
  detail?: string;
  durationSeconds?: number;
};

export const candidateInterviewApi = {
  mine: () => api.get<ApiResponse<CandidateInterview[]>>("/ai-interviews/me").then(r => r.data.data),
  get: (id: number) => api.get<ApiResponse<CandidateInterview>>(`/ai-interviews/${id}`).then(r => r.data.data),
  start: (id: number) => api.post<ApiResponse<CandidateInterview>>(`/ai-interviews/${id}/start`, null, { timeout: 120000 }).then(r => r.data.data),
  complete: (id: number) => api.post<ApiResponse<CandidateInterview>>(`/ai-interviews/${id}/complete`).then(r => r.data.data),
  proctorEvent: (id: number, body: ProctorEvent) =>
    api.post<ApiResponse<void>>(`/ai-interviews/${id}/proctor-events`, body).then(r => r.data.data),
  signalProctorReady: (id: number) =>
    api.post<ApiResponse<void>>(`/ai-interviews/${id}/proctor/ready`).then(r => r.data.data),
  proctorCameraToken: (id: number) =>
    api.get<ApiResponse<{ interviewId: number; token: string }>>(`/ai-interviews/${id}/proctor/camera-token`).then(r => r.data.data),
  proctorRoomToken: (id: number) =>
    api.get<ApiResponse<{ interviewId: number; token: string }>>(`/ai-interviews/${id}/proctor/room-token`).then(r => r.data.data),
  requestStart: (applicationId: number) =>
    api.post<ApiResponse<CandidateInterview>>(`/ai-interviews/applications/${applicationId}/start`, null, { timeout: 180000 }).then(r => r.data.data),
  consent: (id: number) => api.post(`/ai-interviews/${id}/voice/consent`, { accepted: true, policyVersion: "communication-voice-v1", userAgent: navigator.userAgent }),
  audioAnswer: (id: number, questionId: number, answerText: string, answerDuration: number, capture: SpeechCapture) => {
    const data = new FormData(); data.append("file", capture.blob, "answer.webm");
    data.append("answer", new Blob([JSON.stringify({ answerText, answerDuration, speechMetrics: capture.metrics })], { type: "application/json" }));
    return api.post<ApiResponse<AiAnswer>>(`/ai-interviews/${id}/questions/${questionId}/audio-answer`, data, { timeout: 180000 }).then(r => r.data.data);
  },
  answer: (id: number, questionId: number, answerText: string, answerDuration: number, speechMetrics?: SpeechMetrics) =>
    api.put<ApiResponse<AiAnswer>>(`/ai-interviews/${id}/questions/${questionId}/answer`, { answerText, answerDuration, speechMetrics }, { timeout: 180000 }).then(r => r.data.data),
  screenRecordingUploadSignature: (id: number) =>
    api.post<ApiResponse<SignedVideoUpload>>(`/ai-interviews/${id}/screen-recording/upload-signature`).then(r => r.data.data),
  saveScreenRecording: (id: number, body: SaveScreenRecordingPayload) =>
    api.post<ApiResponse<CandidateInterview>>(`/ai-interviews/${id}/screen-recording`, body).then(r => r.data.data),
};
