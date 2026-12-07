import { api } from "@/lib/axios";
import type { ApiResponse } from "@/types/api";
import type {
  AssistantActionLink,
  AssistantLiveTicketResponse,
  AssistantStatusResponse,
} from "@/api/master/masterAssistantApi";

export type { AssistantActionLink, AssistantLiveTicketResponse, AssistantStatusResponse };

export const candidateAssistantApi = {
  getStatus: async (): Promise<AssistantStatusResponse> => {
    const { data } = await api.get<ApiResponse<AssistantStatusResponse>>("/candidate/assistant/status");
    if (!data.success || !data.data) {
      throw new Error(data.message || "Không thể kiểm tra trạng thái Trợ lý AI");
    }
    return data.data;
  },

  issueLiveTicket: async (payload: {
    pagePath?: string;
    locale?: string;
  }): Promise<AssistantLiveTicketResponse> => {
    const { data } = await api.post<ApiResponse<AssistantLiveTicketResponse>>(
      "/candidate/assistant/live-ticket",
      payload
    );
    if (!data.success || !data.data) {
      throw new Error(data.message || "Không thể tạo phiên Trợ lý AI");
    }
    return data.data;
  },
};

export function buildCandidateAssistantWsUrl(wsPath: string, ticket: string): string {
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
