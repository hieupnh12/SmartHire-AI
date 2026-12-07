package com.smarthire.tenant.knowledge.dto;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;
import java.time.Instant;
import java.util.List;

public class JobKnowledgeDto {

    public record CreateTextDocumentRequest(
            @NotBlank(message = "Tiêu đề tài liệu không được để trống")
            @Size(max = 255, message = "Tiêu đề không vượt quá 255 ký tự")
            String title,

            @NotBlank(message = "Nội dung tài liệu không được để trống")
            String content
    ) {}

    public record DocumentResponse(
            Long id,
            Long jobId,
            String jobTitle,
            String title,
            String fileName,
            String fileType,
            Long fileSizeBytes,
            String storageUrl,
            String status,
            String errorMessage,
            int chunkCount,
            Long createdById,
            String createdByName,
            Instant createdAt,
            Instant updatedAt
    ) {}

    public record DocumentDetailResponse(
            DocumentResponse document,
            String rawText,
            List<ChunkResponse> chunks
    ) {}

    public record ChunkResponse(
            Long id,
            Long documentId,
            Long jobId,
            int chunkIndex,
            String chunkText,
            Integer tokenCount,
            boolean hasEmbedding,
            Instant createdAt
    ) {}

    public record KnowledgeChunkMatch(
            Long chunkId,
            Long documentId,
            String documentTitle,
            int chunkIndex,
            String snippet,
            double similarity
    ) {}
}
