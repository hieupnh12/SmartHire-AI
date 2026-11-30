package com.smarthire.tenant.knowledge.service;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.smarthire.common.exception.BusinessException;
import com.smarthire.common.storage.FileStorageService;
import com.smarthire.domain.tenant.entity.Job;
import com.smarthire.domain.tenant.entity.JobKnowledgeChunk;
import com.smarthire.domain.tenant.entity.JobKnowledgeDocument;
import com.smarthire.domain.tenant.entity.User;
import com.smarthire.domain.tenant.repository.JobKnowledgeChunkRepository;
import com.smarthire.domain.tenant.repository.JobKnowledgeDocumentRepository;
import com.smarthire.domain.tenant.repository.JobRepository;
import com.smarthire.multitenancy.context.TenantContext;
import com.smarthire.tenant.aiInterview.service.InterviewRagService;
import com.smarthire.tenant.cv.parse.CvDocumentParser;
import com.smarthire.tenant.cv.service.CvAccess;
import com.smarthire.tenant.job.service.JobAccess;
import com.smarthire.tenant.knowledge.dto.JobKnowledgeDto;
import java.io.ByteArrayOutputStream;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.List;
import java.util.Locale;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.apache.poi.xwpf.usermodel.XWPFDocument;
import org.apache.poi.xwpf.usermodel.XWPFParagraph;
import org.apache.poi.xwpf.usermodel.XWPFRun;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.multipart.MultipartFile;

@Service
@Slf4j
@RequiredArgsConstructor
public class JobKnowledgeService {

    private final JobKnowledgeDocumentRepository documentRepository;
    private final JobKnowledgeChunkRepository chunkRepository;
    private final JobRepository jobRepository;
    private final CvDocumentParser documentParser;
    private final InterviewRagService ragService;
    private final TextChunker textChunker;
    private final CvAccess cvAccess;
    private final JobAccess jobAccess;
    private final FileStorageService fileStorageService;
    private final ObjectMapper mapper;

    @Transactional
    public JobKnowledgeDto.DocumentResponse uploadDocument(Long jobId, MultipartFile file, String titleOverride) {
        cvAccess.staff();
        User currentUser = cvAccess.actor();

        Job job = null;
        if (jobId != null) {
            job = jobRepository.findById(jobId)
                    .orElseThrow(() -> new BusinessException("Job not found", HttpStatus.NOT_FOUND, "JOB_NOT_FOUND"));
            jobAccess.requireEditJob(jobId);
        }

        if (file == null || file.isEmpty()) {
            throw new BusinessException("File không được để trống", HttpStatus.BAD_REQUEST, "FILE_EMPTY");
        }

        String originalFilename = file.getOriginalFilename();
        String title = (titleOverride != null && !titleOverride.isBlank())
                ? titleOverride.trim()
                : (originalFilename != null ? originalFilename : "Tài liệu kiến thức");

        String mimeType = file.getContentType();
        long sizeBytes = file.getSize();

        // 1. Extract text content
        String extractedText;
        try {
            byte[] bytes = file.getBytes();
            String nameLower = originalFilename != null ? originalFilename.toLowerCase(Locale.ROOT) : "";
            if (nameLower.endsWith(".txt") || nameLower.endsWith(".md") || "text/plain".equalsIgnoreCase(mimeType) || "text/markdown".equalsIgnoreCase(mimeType)) {
                extractedText = new String(bytes, StandardCharsets.UTF_8).trim();
            } else {
                var parseResult = documentParser.parse(bytes, originalFilename, mimeType);
                extractedText = parseResult.text() != null ? parseResult.text().trim() : "";
            }
        } catch (Exception ex) {
            log.error("Failed to parse knowledge file: {}", ex.getMessage(), ex);
            throw new BusinessException("Không thể đọc nội dung file: " + ex.getMessage(), HttpStatus.BAD_REQUEST, "PARSE_FAILED");
        }

        if (extractedText.isBlank()) {
            throw new BusinessException("Không tìm thấy nội dung văn bản nào trong file đã tải lên", HttpStatus.BAD_REQUEST, "NO_TEXT_FOUND");
        }

        // 2. Upload file to Cloudinary if available (best effort)
        String storageUrl = null;
        try {
            String tenantId = TenantContext.getCurrentTenant();
            var stored = fileStorageService.store(tenantId != null ? tenantId : "common",
                    "kb_" + System.currentTimeMillis(), originalFilename, file.getBytes());
            storageUrl = stored.url();
        } catch (Exception ex) {
            log.warn("Could not upload knowledge file to Cloudinary (ignoring): {}", ex.getMessage());
        }

        // 3. Save Document Entity
        JobKnowledgeDocument document = JobKnowledgeDocument.builder()
                .job(job)
                .title(title)
                .fileName(originalFilename)
                .fileType(mimeType)
                .fileSizeBytes(sizeBytes)
                .storageUrl(storageUrl)
                .rawText(extractedText)
                .status("PROCESSING")
                .createdBy(currentUser)
                .build();
        document = documentRepository.save(document);

        // 4. Chunking & Embedding
        processChunkingAndEmbedding(document, extractedText);

        return toDocumentResponse(document);
    }

    @Transactional
    public JobKnowledgeDto.DocumentResponse createTextDocument(Long jobId, JobKnowledgeDto.CreateTextDocumentRequest request) {
        cvAccess.staff();
        User currentUser = cvAccess.actor();

        Job job = null;
        if (jobId != null) {
            job = jobRepository.findById(jobId)
                    .orElseThrow(() -> new BusinessException("Job not found", HttpStatus.NOT_FOUND, "JOB_NOT_FOUND"));
            jobAccess.requireEditJob(jobId);
        }

        String content = request.content() != null ? request.content().trim() : "";
        if (content.isBlank()) {
            throw new BusinessException("Nội dung tài liệu không được để trống", HttpStatus.BAD_REQUEST, "CONTENT_EMPTY");
        }

        JobKnowledgeDocument document = JobKnowledgeDocument.builder()
                .job(job)
                .title(request.title().trim())
                .fileType("text/plain")
                .fileSizeBytes((long) content.getBytes(StandardCharsets.UTF_8).length)
                .rawText(content)
                .status("PROCESSING")
                .createdBy(currentUser)
                .build();
        document = documentRepository.save(document);

        processChunkingAndEmbedding(document, content);

        return toDocumentResponse(document);
    }

    private void processChunkingAndEmbedding(JobKnowledgeDocument document, String text) {
        try {
            List<TextChunker.Chunk> chunks = textChunker.split(text);
            List<JobKnowledgeChunk> entities = new ArrayList<>();

            for (TextChunker.Chunk chunk : chunks) {
                float[] vector = ragService.embed(chunk.text());
                String vectorJson = null;
                if (vector != null && vector.length > 0) {
                    vectorJson = mapper.writeValueAsString(vector);
                }

                JobKnowledgeChunk chunkEntity = JobKnowledgeChunk.builder()
                        .document(document)
                        .job(document.getJob())
                        .chunkIndex(chunk.index())
                        .chunkText(chunk.text())
                        .tokenCount(chunk.tokenCount())
                        .embeddingJson(vectorJson)
                        .build();
                entities.add(chunkEntity);
            }

            chunkRepository.saveAll(entities);

            document.setChunkCount(entities.size());
            document.setStatus("PROCESSED");
            document.setErrorMessage(null);
            documentRepository.save(document);
            log.info("Knowledge document #{} '{}' successfully indexed with {} chunks",
                    document.getId(), document.getTitle(), entities.size());
        } catch (Exception ex) {
            log.error("Failed to chunk and embed knowledge document #{}: {}", document.getId(), ex.getMessage(), ex);
            document.setStatus("ERROR");
            document.setErrorMessage(ex.getMessage());
            documentRepository.save(document);
        }
    }

    @Transactional(readOnly = true)
    public List<JobKnowledgeDto.DocumentResponse> listDocuments(Long jobId) {
        cvAccess.staff();
        List<JobKnowledgeDocument> docs;
        if (jobId != null) {
            Job job = jobRepository.findById(jobId)
                    .orElseThrow(() -> new BusinessException("Job not found", HttpStatus.NOT_FOUND, "JOB_NOT_FOUND"));
            jobAccess.requireViewJob(jobId);
            docs = documentRepository.findApplicableForJob(jobId);
        } else {
            docs = documentRepository.findByJobIsNullOrderByIdDesc();
        }
        return docs.stream().map(this::toDocumentResponse).toList();
    }

    @Transactional(readOnly = true)
    public JobKnowledgeDto.DocumentDetailResponse getDocumentDetail(Long documentId, Long jobId) {
        cvAccess.staff();
        JobKnowledgeDocument doc = documentRepository.findById(documentId)
                .orElseThrow(() -> new BusinessException("Document not found", HttpStatus.NOT_FOUND, "DOC_NOT_FOUND"));

        if (doc.getJob() != null) {
            jobAccess.requireViewJob(doc.getJob().getId());
        }

        var chunks = chunkRepository.findByDocument_IdOrderByChunkIndexAsc(documentId).stream()
                .map(this::toChunkResponse)
                .toList();

        return new JobKnowledgeDto.DocumentDetailResponse(toDocumentResponse(doc), doc.getRawText(), chunks);
    }

    @Transactional
    public void deleteDocument(Long documentId, Long jobId) {
        cvAccess.staff();
        JobKnowledgeDocument doc = documentRepository.findById(documentId)
                .orElseThrow(() -> new BusinessException("Document not found", HttpStatus.NOT_FOUND, "DOC_NOT_FOUND"));

        if (doc.getJob() != null) {
            jobAccess.requireEditJob(doc.getJob().getId());
        }

        chunkRepository.deleteByDocument_Id(documentId);
        documentRepository.delete(doc);
        log.info("Deleted knowledge document #{} '{}'", documentId, doc.getTitle());
    }

    /**
     * Semantic Search: Retrieve top-K relevant knowledge chunks for a given query text.
     */
    @Transactional(readOnly = true)
    public List<JobKnowledgeDto.KnowledgeChunkMatch> searchRelevantChunks(Long jobId, String queryText, int topK, double minThreshold) {
        if (queryText == null || queryText.isBlank()) {
            return List.of();
        }

        float[] queryVector = ragService.embed(queryText);
        if (queryVector == null || queryVector.length == 0) {
            log.warn("Query vector is empty, cannot perform semantic search");
            return List.of();
        }

        List<JobKnowledgeChunk> candidates = (jobId != null)
                ? chunkRepository.findApplicableChunksWithEmbedding(jobId)
                : chunkRepository.findCompanyWideChunksWithEmbedding();

        if (candidates.isEmpty()) {
            return List.of();
        }

        List<JobKnowledgeDto.KnowledgeChunkMatch> matches = new ArrayList<>();
        for (JobKnowledgeChunk chunk : candidates) {
            if (chunk.getEmbeddingJson() == null || chunk.getEmbeddingJson().isBlank()) {
                continue;
            }
            try {
                float[] chunkVector = mapper.readValue(chunk.getEmbeddingJson(), float[].class);
                double sim = InterviewRagService.cosineSimilarity(queryVector, chunkVector);
                if (sim >= minThreshold) {
                    String title = chunk.getDocument() != null ? chunk.getDocument().getTitle() : "Tài liệu nội bộ";
                    matches.add(new JobKnowledgeDto.KnowledgeChunkMatch(
                            chunk.getId(),
                            chunk.getDocument() != null ? chunk.getDocument().getId() : null,
                            title,
                            chunk.getChunkIndex(),
                            chunk.getChunkText(),
                            sim
                    ));
                }
            } catch (Exception ex) {
                log.warn("Failed to parse vector for chunk #{}: {}", chunk.getId(), ex.getMessage());
            }
        }

        matches.sort(Comparator.comparingDouble(JobKnowledgeDto.KnowledgeChunkMatch::similarity).reversed());
        return matches.stream().limit(Math.max(1, topK)).toList();
    }

    private JobKnowledgeDto.DocumentResponse toDocumentResponse(JobKnowledgeDocument doc) {
        return new JobKnowledgeDto.DocumentResponse(
                doc.getId(),
                doc.getJob() != null ? doc.getJob().getId() : null,
                doc.getJob() != null ? doc.getJob().getTitle() : "Tài liệu chung công ty",
                doc.getTitle(),
                doc.getFileName(),
                doc.getFileType(),
                doc.getFileSizeBytes(),
                doc.getStorageUrl(),
                doc.getStatus(),
                doc.getErrorMessage(),
                doc.getChunkCount(),
                doc.getCreatedBy() != null ? doc.getCreatedBy().getId() : null,
                doc.getCreatedBy() != null ? doc.getCreatedBy().getFullName() : null,
                doc.getCreatedAt(),
                doc.getUpdatedAt()
        );
    }

    private JobKnowledgeDto.ChunkResponse toChunkResponse(JobKnowledgeChunk chunk) {
        return new JobKnowledgeDto.ChunkResponse(
                chunk.getId(),
                chunk.getDocument() != null ? chunk.getDocument().getId() : null,
                chunk.getJob() != null ? chunk.getJob().getId() : null,
                chunk.getChunkIndex(),
                chunk.getChunkText(),
                chunk.getTokenCount(),
                chunk.getEmbeddingJson() != null && !chunk.getEmbeddingJson().isBlank(),
                chunk.getCreatedAt()
        );
    }

    /**
     * Generate a clean Microsoft Word (.docx) template pre-filled with the Job's title
     * so recruiters can fill in internal case studies and upload it directly.
     */
    @Transactional(readOnly = true)
    public byte[] generateWordTemplate(Long jobId) {
        String jobTitle = "Vị trí tuyển dụng";
        if (jobId != null) {
            jobAccess.requireViewJob(jobId);
            Job job = jobRepository.findById(jobId).orElse(null);
            if (job != null && job.getTitle() != null && !job.getTitle().isBlank()) {
                jobTitle = job.getTitle();
            }
        }

        try (XWPFDocument doc = new XWPFDocument(); ByteArrayOutputStream out = new ByteArrayOutputStream()) {
            addHeading(doc, "TÀI LIỆU ĐỊNH HƯỚNG PHỎNG VẤN & TRI THỨC NỘI BỘ (RAG)", 16, "1E3A8A");
            addParagraph(doc, "Vị trí áp dụng: " + jobTitle, true, "334155");
            addParagraph(doc,
                    "Lưu ý: Thông tin mô tả công việc (JD), cấp bậc và danh sách kỹ năng của Job đã được hệ thống tự động kế thừa. "
                            + "Bạn KHÔNG cần nhập lại JD. Hãy tập trung điền các quy chuẩn kỹ thuật ngầm và kịch bản tình huống thực tế của team vào bên dưới.",
                    false, "475569");

            addHeading(doc, "1. QUY CHUẨN KỸ THUẬT & RÀNG BUỘC HỆ THỐNG NỘI BỘ", 13, "1E40AF");
            addBullet(doc, "Kiến trúc hệ thống đang vận hành: [Ví dụ: Microservices / Multi-Tenant Database per Tenant / Clean Architecture...]");
            addBullet(doc, "Tiêu chuẩn bắt buộc trong code: [Ví dụ: Mọi truy vấn DB phải có Index, xử lý Exception tập trung, tránh N+1 query...]");
            addBullet(doc, "Quy chuẩn bảo mật & Dữ liệu: [Ví dụ: Không log thông tin nhạy cảm PII/Token, bắt buộc validate đầu vào, phân quyền theo Tenant...]");

            addHeading(doc, "2. KỊCH BẢN TÌNH HUỐNG THỰC TẾ (CASE STUDIES)", 13, "1E40AF");

            addParagraph(doc, "Tình huống 1: Bài toán xử lý đồng thời (Concurrency & Race Condition)", true, "0F172A");
            addBullet(doc, "Bối cảnh thực tế: [Mô tả bài toán, ví dụ: Hai ứng viên cùng bấm chọn cùng 1 khung giờ phỏng vấn tại cùng một thời điểm.]");
            addBullet(doc, "Hướng giải quyết kỳ vọng: [Ví dụ: Sử dụng Distributed Lock qua Redis hoặc Optimistic/Pessimistic Lock ở Database.]");
            addBullet(doc, "Giải pháp không chấp nhận (Cờ đỏ): [Ví dụ: Chỉ kiểm tra if/else trong bộ nhớ ứng dụng hoặc dùng synchronized cục bộ trên đa server.]");

            addParagraph(doc, "Tình huống 2: Bài toán nghẽn hiệu năng / Tối ưu Database", true, "0F172A");
            addBullet(doc, "Bối cảnh thực tế: [Ví dụ: Tác vụ chạy ngầm xử lý dữ liệu lớn làm cạn kiệt Connection Pool của hệ thống.]");
            addBullet(doc, "Hướng giải quyết kỳ vọng: [Ví dụ: Tách pool riêng cho background worker, tối ưu EXPLAIN query, dùng Redis Cache hoặc phân trang.]");

            addParagraph(doc, "Tình huống 3: Xử lý sự cố Production", true, "0F172A");
            addBullet(doc, "Bối cảnh thực tế: [Ví dụ: Sau khi release phiên bản mới, CPU Database tăng vọt 100% hoặc hàng đợi Message Queue bị ứ đọng.]");
            addBullet(doc, "Hướng giải quyết kỳ vọng: [Ví dụ: Quy trình đọc APM/Log, tìm slow query, thiết lập Retry và Dead Letter Queue (DLQ).]");

            doc.write(out);
            return out.toByteArray();
        } catch (Exception ex) {
            log.error("Failed to generate Word template: {}", ex.getMessage(), ex);
            throw new BusinessException("Không thể tạo file Word mẫu: " + ex.getMessage(), HttpStatus.INTERNAL_SERVER_ERROR, "TEMPLATE_ERROR");
        }
    }

    private void addHeading(XWPFDocument doc, String text, int fontSize, String hexColor) {
        XWPFParagraph p = doc.createParagraph();
        p.setSpacingBefore(200);
        p.setSpacingAfter(100);
        XWPFRun run = p.createRun();
        run.setText(text);
        run.setBold(true);
        run.setFontSize(fontSize);
        run.setColor(hexColor);
        run.setFontFamily("Calibri");
    }

    private void addParagraph(XWPFDocument doc, String text, boolean bold, String hexColor) {
        XWPFParagraph p = doc.createParagraph();
        p.setSpacingAfter(100);
        XWPFRun run = p.createRun();
        run.setText(text);
        run.setBold(bold);
        run.setFontSize(11);
        run.setColor(hexColor);
        run.setFontFamily("Calibri");
    }

    private void addBullet(XWPFDocument doc, String text) {
        XWPFParagraph p = doc.createParagraph();
        p.setIndentationLeft(360);
        p.setSpacingAfter(60);
        XWPFRun run = p.createRun();
        run.setText("• " + text);
        run.setFontSize(11);
        run.setColor("1E293B");
        run.setFontFamily("Calibri");
    }
}
