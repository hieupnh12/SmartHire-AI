import { masterClient } from "./client";
import type { ApiResponse } from "@/types/api";

export interface AssistantActionLink {
  label: string;
  path: string;
}

export interface AssistantStatusResponse {
  liveVoiceAvailable: boolean;
  provider: string;
  modelName: string;
  message: string;
}

export interface AssistantLiveTicketResponse {
  ticket: string;
  wsPath: string;
  modelName: string;
  expiresInSeconds: number;
}

export const masterAssistantApi = {
  getStatus: async (): Promise<AssistantStatusResponse> => {
    const { data } = await masterClient.get<ApiResponse<AssistantStatusResponse>>("/master/assistant/status");
    if (!data.success || !data.data) {
      throw new Error(data.message || "Không thể kiểm tra trạng thái Trợ lý AI");
    }
    return data.data;
  },

  issueLiveTicket: async (payload: { pagePath?: string; locale?: string }): Promise<AssistantLiveTicketResponse> => {
    const { data } = await masterClient.post<ApiResponse<AssistantLiveTicketResponse>>(
      "/master/assistant/live-ticket",
      payload
    );
    if (!data.success || !data.data) {
      throw new Error(data.message || "Không thể tạo phiên Live Voice");
    }
    return data.data;
  },
};

export function buildMasterAssistantWsUrl(wsPath: string, ticket: string): string {
  const apiBase = import.meta.env.VITE_API_BASE_URL as string | undefined;
  let origin: string;

  if (apiBase && /^https?:\/\//i.test(apiBase)) {
    const parsed = new URL(apiBase);
    const wsProtocol = parsed.protocol === "https:" ? "wss:" : "ws:";
    origin = `${wsProtocol}//${parsed.host}`;
  } else {
    const wsProtocol = window.location.protocol === "https:" ? "wss:" : "ws:";
    origin = `${wsProtocol}//${window.location.host}`;
  }

  const normalizedPath = wsPath.startsWith("/") ? wsPath : `/${wsPath}`;
  return `${origin}${normalizedPath}?ticket=${encodeURIComponent(ticket)}`;
}
