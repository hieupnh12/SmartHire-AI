import { api } from "@/lib/axios";
import type { ApiResponse } from "@/types/api";

export interface KnowledgeDocument {
  id: number;
  jobId: number | null;
  jobTitle: string | null;
  title: string;
  fileName: string | null;
  fileType: string | null;
  fileSizeBytes: number | null;
  storageUrl: string | null;
  status: "PROCESSING" | "PROCESSED" | "ERROR";
  errorMessage: string | null;
  chunkCount: number;
  createdById: number | null;
  createdByName: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface KnowledgeChunk {
  id: number;
  documentId: number;
  jobId: number | null;
  chunkIndex: number;
  chunkText: string;
  tokenCount: number | null;
  hasEmbedding: boolean;
  createdAt: string;
}

export interface KnowledgeDocumentDetail {
  document: KnowledgeDocument;
  rawText: string;
  chunks: KnowledgeChunk[];
}

export interface CreateTextDocumentRequest {
  title: string;
  content: string;
}

export interface KnowledgeChunkMatch {
  chunkId: number;
  documentId: number;
  documentTitle: string;
  chunkIndex: number;
  snippet: string;
  similarity: number;
}

export const knowledgeApi = {
  // Job-level Knowledge Base
  listJobKnowledge: (jobId: number) =>
    api.get<ApiResponse<KnowledgeDocument[]>>(`/jobs/${jobId}/knowledge`).then((r) => r.data.data),

  uploadJobDocument: (jobId: number, file: File, title?: string) => {
    const formData = new FormData();
    formData.append("file", file);
    if (title && title.trim()) {
      formData.append("title", title.trim());
    }
    return api
      .post<ApiResponse<KnowledgeDocument>>(`/jobs/${jobId}/knowledge/upload`, formData, {
        headers: { "Content-Type": "multipart/form-data" },
      })
      .then((r) => r.data.data);
  },

  createTextJobDocument: (jobId: number, body: CreateTextDocumentRequest) =>
    api
      .post<ApiResponse<KnowledgeDocument>>(`/jobs/${jobId}/knowledge/text`, body)
      .then((r) => r.data.data),

  getJobDocumentDetail: (jobId: number, documentId: number) =>
    api
      .get<ApiResponse<KnowledgeDocumentDetail>>(`/jobs/${jobId}/knowledge/${documentId}`)
      .then((r) => r.data.data),

  deleteJobDocument: (jobId: number, documentId: number) =>
    api.delete<ApiResponse<void>>(`/jobs/${jobId}/knowledge/${documentId}`).then((r) => r.data.data),

  searchJobKnowledge: (jobId: number, query: string, topK = 5, threshold = 0.55) =>
    api
      .get<ApiResponse<KnowledgeChunkMatch[]>>(`/jobs/${jobId}/knowledge/search`, {
        params: { query, topK, threshold },
      })
      .then((r) => r.data.data),

  downloadJobTemplate: (jobId: number) =>
    api
      .get<Blob>(`/jobs/${jobId}/knowledge/template`, {
        responseType: "blob",
      })
      .then((r) => r.data),

  // Company-wide Knowledge Base
  listCompanyKnowledge: () =>
    api.get<ApiResponse<KnowledgeDocument[]>>("/company/knowledge").then((r) => r.data.data),

  uploadCompanyDocument: (file: File, title?: string) => {
    const formData = new FormData();
    formData.append("file", file);
    if (title && title.trim()) {
      formData.append("title", title.trim());
    }
    return api
      .post<ApiResponse<KnowledgeDocument>>("/company/knowledge/upload", formData, {
        headers: { "Content-Type": "multipart/form-data" },
      })
      .then((r) => r.data.data);
  },

  createTextCompanyDocument: (body: CreateTextDocumentRequest) =>
    api
      .post<ApiResponse<KnowledgeDocument>>("/company/knowledge/text", body)
      .then((r) => r.data.data),

  getCompanyDocumentDetail: (documentId: number) =>
    api
      .get<ApiResponse<KnowledgeDocumentDetail>>(`/company/knowledge/${documentId}`)
      .then((r) => r.data.data),

  deleteCompanyDocument: (documentId: number) =>
    api.delete<ApiResponse<void>>(`/company/knowledge/${documentId}`).then((r) => r.data.data),
};
