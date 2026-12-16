import { api } from "@/lib/axios";
import { parseContentDispositionFilename } from "@/lib/downloadBlob";
import type { ExportFormat } from "@/features/tenant/recruiter/analytics/types/recruiterAnalytics";

export type AdminExportSection =
  | "OVERVIEW"
  | "TRENDS"
  | "PIPELINE_BY_JOB"
  | "TALENT_QUALITY"
  | "TEAM_WORKLOAD";

export type AdminExportPayload = {
  from: string;
  to: string;
  granularity?: "DAY" | "WEEK" | "MONTH";
  format: ExportFormat;
  sections?: AdminExportSection[];
  anonymizePii?: boolean;
  locale?: string;
  labels?: Record<string, string>;
};

export const adminAnalyticsApi = {
  exportReport: async (payload: AdminExportPayload): Promise<{ blob: Blob; filename: string }> => {
    const response = await api.post<Blob>("/analytics/admin/export", payload, {
      responseType: "blob",
      timeout: 60_000,
    });
    const ext = payload.format.toLowerCase();
    const filename = parseContentDispositionFilename(
      response.headers["content-disposition"] as string | undefined,
      `smarthire-tenant-analytics.${ext}`,
    );
    return { blob: response.data, filename };
  },
};

