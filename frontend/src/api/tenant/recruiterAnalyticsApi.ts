import { api } from "@/lib/axios";
import { parseContentDispositionFilename } from "@/lib/downloadBlob";
import type { ApiResponse } from "@/types/api";
import type {
  AnalyticsFilter,
  JobInsightsData,
  JobOverviewData,
  PerformanceData,
  PipelineCandidatesData,
  PipelineData,
  QualityData,
  RecruiterExportPayload,
  WorkloadData,
} from "@/features/tenant/recruiter/analytics/types/recruiterAnalytics";

const get = <T>(path: string, params: Record<string, unknown>) =>
  api.get<ApiResponse<T>>(`/analytics/recruiter/${path}`, { params }).then((response) => response.data.data);

export const recruiterAnalyticsApi = {
  jobOverview: (filter: AnalyticsFilter & { jobId: number }) =>
    get<JobOverviewData>("job-overview", filter),
  workload: (filter: AnalyticsFilter) => get<WorkloadData>("workload", filter),
  pipeline: (filter: AnalyticsFilter) => get<PipelineData>("pipeline", filter),
  pipelineCandidates: (
    params: AnalyticsFilter & { stageCode: string; mode?: "STAGE" | "SLA" },
  ) => get<PipelineCandidatesData>("pipeline/candidates", params),
  quality: (filter: AnalyticsFilter) => get<QualityData>("quality", filter),
  performance: (filter: AnalyticsFilter) => get<PerformanceData>("performance", filter),
  jobInsights: (filter: AnalyticsFilter & { jobId: number }) =>
    get<JobInsightsData>("job-insights", filter),
  exportReport: async (payload: RecruiterExportPayload): Promise<{ blob: Blob; filename: string }> => {
    const response = await api.post<Blob>("/analytics/recruiter/export", payload, {
      responseType: "blob",
      timeout: 60_000,
    });
    const ext = payload.format.toLowerCase();
    const fallback = payload.jobId != null
      ? `smarthire-job-${payload.jobId}-analytics.${ext}`
      : `smarthire-recruiter-analytics.${ext}`;
    const filename = parseContentDispositionFilename(
      response.headers["content-disposition"] as string | undefined,
      fallback,
    );
    return { blob: response.data, filename };
  },
};
