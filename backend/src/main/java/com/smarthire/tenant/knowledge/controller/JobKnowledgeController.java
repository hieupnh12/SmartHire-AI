package com.smarthire.tenant.knowledge.controller;

import com.smarthire.common.api.ApiResponse;
import com.smarthire.tenant.knowledge.dto.JobKnowledgeDto;
import com.smarthire.tenant.knowledge.service.JobKnowledgeService;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.Valid;
import java.util.List;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.multipart.MultipartFile;

@RestController
@RequestMapping("/api/v1")
@RequiredArgsConstructor
@Tag(name = "Job & Company Knowledge Base (RAG)", description = "APIs quản lý tài liệu định hướng phỏng vấn và tri thức nội bộ cho AI RAG")
public class JobKnowledgeController {

    private final JobKnowledgeService knowledgeService;

    // ── Job-level Knowledge Base Endpoints ─────────────────────────────────────

    @GetMapping("/jobs/{jobId}/knowledge/template")
    @Operation(summary = "Tải file Word mẫu (.docx) tài liệu định hướng RAG cho Job")
    public ResponseEntity<byte[]> downloadJobKnowledgeTemplate(@PathVariable Long jobId) {
        byte[] docx = knowledgeService.generateWordTemplate(jobId);
        return ResponseEntity.ok()
                .header(HttpHeaders.CONTENT_DISPOSITION, "attachment; filename=\"Mau_Tai_Lieu_Dinh_Huong_RAG.docx\"")
                .contentType(MediaType.parseMediaType("application/vnd.openxmlformats-officedocument.wordprocessingml.document"))
                .body(docx);
    }

    @GetMapping("/jobs/{jobId}/knowledge")
    @Operation(summary = "Danh sách tài liệu tri thức cho Job", description = "Bao gồm cả tài liệu riêng của Job và tài liệu dùng chung toàn công ty")
    public ApiResponse<List<JobKnowledgeDto.DocumentResponse>> listJobKnowledge(@PathVariable Long jobId) {
        return ApiResponse.ok(knowledgeService.listDocuments(jobId));
    }

    @PostMapping(value = "/jobs/{jobId}/knowledge/upload", consumes = MediaType.MULTIPART_FORM_DATA_VALUE)
    @ResponseStatus(HttpStatus.CREATED)
    @Operation(summary = "Tải lên file tài liệu cho Job (PDF, DOCX, TXT, MD)", description = "Hệ thống sẽ tự động trích xuất nội dung, chunking và embedding vào Vector Store của Tenant")
    public ApiResponse<JobKnowledgeDto.DocumentResponse> uploadJobDocument(
            @PathVariable Long jobId,
            @RequestParam("file") MultipartFile file,
            @RequestParam(value = "title", required = false) String title) {
        return ApiResponse.ok(knowledgeService.uploadDocument(jobId, file, title));
    }

    @PostMapping("/jobs/{jobId}/knowledge/text")
    @ResponseStatus(HttpStatus.CREATED)
    @Operation(summary = "Tạo tài liệu định hướng bằng văn bản trực tiếp cho Job")
    public ApiResponse<JobKnowledgeDto.DocumentResponse> createJobTextDocument(
            @PathVariable Long jobId,
            @Valid @RequestBody JobKnowledgeDto.CreateTextDocumentRequest request) {
        return ApiResponse.ok(knowledgeService.createTextDocument(jobId, request));
    }

    @GetMapping("/jobs/{jobId}/knowledge/{documentId}")
    @Operation(summary = "Xem chi tiết tài liệu và các chunks đã phân đoạn")
    public ApiResponse<JobKnowledgeDto.DocumentDetailResponse> getJobDocumentDetail(
            @PathVariable Long jobId,
            @PathVariable Long documentId) {
        return ApiResponse.ok(knowledgeService.getDocumentDetail(documentId, jobId));
    }

    @DeleteMapping("/jobs/{jobId}/knowledge/{documentId}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    @Operation(summary = "Xóa tài liệu tri thức của Job")
    public ApiResponse<Void> deleteJobDocument(
            @PathVariable Long jobId,
            @PathVariable Long documentId) {
        knowledgeService.deleteDocument(documentId, jobId);
        return ApiResponse.ok(null);
    }

    @GetMapping("/jobs/{jobId}/knowledge/search")
    @Operation(summary = "Tìm kiếm ngữ nghĩa (Semantic Vector Search) trong kho tri thức của Job")
    public ApiResponse<List<JobKnowledgeDto.KnowledgeChunkMatch>> searchJobKnowledge(
            @PathVariable Long jobId,
            @RequestParam("query") String query,
            @RequestParam(value = "topK", defaultValue = "5") int topK,
            @RequestParam(value = "threshold", defaultValue = "0.55") double threshold) {
        return ApiResponse.ok(knowledgeService.searchRelevantChunks(jobId, query, topK, threshold));
    }

    // ── Company-wide Knowledge Base Endpoints ──────────────────────────────────

    @GetMapping("/company/knowledge")
    @Operation(summary = "Danh sách tài liệu tri thức dùng chung toàn công ty")
    public ApiResponse<List<JobKnowledgeDto.DocumentResponse>> listCompanyKnowledge() {
        return ApiResponse.ok(knowledgeService.listDocuments(null));
    }

    @PostMapping(value = "/company/knowledge/upload", consumes = MediaType.MULTIPART_FORM_DATA_VALUE)
    @ResponseStatus(HttpStatus.CREATED)
    @Operation(summary = "Tải lên file tài liệu dùng chung toàn công ty (PDF, DOCX, TXT, MD)")
    public ApiResponse<JobKnowledgeDto.DocumentResponse> uploadCompanyDocument(
            @RequestParam("file") MultipartFile file,
            @RequestParam(value = "title", required = false) String title) {
        return ApiResponse.ok(knowledgeService.uploadDocument(null, file, title));
    }

    @PostMapping("/company/knowledge/text")
    @ResponseStatus(HttpStatus.CREATED)
    @Operation(summary = "Tạo tài liệu tri thức dùng chung bằng văn bản trực tiếp")
    public ApiResponse<JobKnowledgeDto.DocumentResponse> createCompanyTextDocument(
            @Valid @RequestBody JobKnowledgeDto.CreateTextDocumentRequest request) {
        return ApiResponse.ok(knowledgeService.createTextDocument(null, request));
    }

    @GetMapping("/company/knowledge/{documentId}")
    @Operation(summary = "Xem chi tiết tài liệu dùng chung và các chunks")
    public ApiResponse<JobKnowledgeDto.DocumentDetailResponse> getCompanyDocumentDetail(
            @PathVariable Long documentId) {
        return ApiResponse.ok(knowledgeService.getDocumentDetail(documentId, null));
    }

    @DeleteMapping("/company/knowledge/{documentId}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    @Operation(summary = "Xóa tài liệu tri thức dùng chung")
    public ApiResponse<Void> deleteCompanyDocument(@PathVariable Long documentId) {
        knowledgeService.deleteDocument(documentId, null);
        return ApiResponse.ok(null);
    }
}
