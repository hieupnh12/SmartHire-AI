package com.smarthire.tenant.knowledge.service;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.smarthire.common.exception.BusinessException;
import com.smarthire.common.storage.FileStorageService;
import com.smarthire.domain.tenant.entity.Job;
import com.smarthire.domain.tenant.entity.JobKnowledgeChunk;
import com.smarthire.domain.tenant.entity.JobKnowledgeDocument;
import com.smarthire.domain.tenant.entity.JobSkill;
import com.smarthire.domain.tenant.entity.User;
import com.smarthire.domain.tenant.repository.JobKnowledgeChunkRepository;
import com.smarthire.domain.tenant.repository.JobKnowledgeDocumentRepository;
import com.smarthire.domain.tenant.repository.JobRepository;
import com.smarthire.domain.tenant.repository.JobSkillRepository;
import com.smarthire.multitenancy.context.TenantContext;
import com.smarthire.tenant.aiInterview.ai.RagVectorStoreClient;
import com.smarthire.tenant.aiInterview.service.InterviewRagService;
import com.smarthire.tenant.cv.parse.CvDocumentParser;
import com.smarthire.tenant.cv.service.CvAccess;
import com.smarthire.tenant.job.service.JobAccess;
import com.smarthire.tenant.knowledge.dto.JobKnowledgeDto;
import java.io.ByteArrayOutputStream;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.HashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Objects;
import java.util.Set;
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

    public static final String JOB_PROFILE_FILE_TYPE = "application/x-job-profile";
    public static final String JOB_PROFILE_FILE_NAME = "__job_profile__.txt";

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

    @org.springframework.beans.factory.annotation.Autowired(required = false)
    private RagVectorStoreClient vectorStoreClient;

    @org.springframework.beans.factory.annotation.Autowired(required = false)
    private JobSkillRepository jobSkillRepository;

    public void setVectorStoreClient(RagVectorStoreClient vectorStoreClient) {
        this.vectorStoreClient = vectorStoreClient;
    }

    public void setJobSkillRepository(JobSkillRepository jobSkillRepository) {
        this.jobSkillRepository = jobSkillRepository;
    }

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

            if (vectorStoreClient != null && vectorStoreClient.isAvailable()) {
                try {
                    String tenantId = TenantContext.getCurrentTenant();
                    Long jobId = document.getJob() != null ? document.getJob().getId() : null;
                    vectorStoreClient.upsertKnowledgeChunks(tenantId, jobId, document.getId(), document.getTitle(), entities);
                } catch (Exception ex) {
                    log.warn("Could not sync chunks to PgVectorStore for document #{}: {}", document.getId(), ex.getMessage());
                }
            }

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

    @Transactional
    public List<JobKnowledgeDto.DocumentResponse> listDocuments(Long jobId) {
        cvAccess.staff();
        List<JobKnowledgeDocument> docs;
        if (jobId != null) {
            Job job = jobRepository.findById(jobId)
                    .orElseThrow(() -> new BusinessException("Job not found", HttpStatus.NOT_FOUND, "JOB_NOT_FOUND"));
            jobAccess.requireViewJob(jobId);
            ensureJobProfileDocument(job);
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
        if (JOB_PROFILE_FILE_TYPE.equals(doc.getFileType())) {
            throw new BusinessException(
                    "Tài liệu hồ sơ Job tự động không thể xóa thủ công; hãy cập nhật thông tin Job để hệ thống tự đồng bộ.",
                    HttpStatus.BAD_REQUEST, "JOB_PROFILE_DOC_LOCKED");
        }

        List<Long> chunkIds = chunkRepository.findByDocument_IdOrderByChunkIndexAsc(documentId).stream()
                .map(JobKnowledgeChunk::getId)
                .toList();
        chunkRepository.deleteByDocument_Id(documentId);
        documentRepository.delete(doc);
        if (vectorStoreClient != null && vectorStoreClient.isAvailable()) {
            try {
                vectorStoreClient.deleteKnowledgeDocument(TenantContext.getCurrentTenant(), documentId, chunkIds);
            } catch (Exception ex) {
                log.warn("Could not delete document #{} from PgVectorStore: {}", documentId, ex.getMessage());
            }
        }
        log.info("Deleted knowledge document #{} '{}'", documentId, doc.getTitle());
    }

    /**
     * Create or incrementally update the dedicated RAG knowledge document for a Job's own profile.
     * Other uploaded RAG documents on the same Job are untouched; only changed Job profile content is re-indexed.
     */
    @Transactional
    public void syncJobProfileDocument(Long jobId) {
        if (jobId == null) return;
        jobRepository.findById(jobId).ifPresent(this::syncJobProfileDocument);
    }

    @Transactional
    public void syncJobProfileDocument(Job job) {
        if (job == null || job.getId() == null || job.getCreatedBy() == null) {
            return;
        }
        String profileText = buildJobProfileText(job);
        if (profileText.isBlank()) {
            return;
        }
        var existingOpt = documentRepository.findFirstByJob_IdAndFileType(job.getId(), JOB_PROFILE_FILE_TYPE);
        String docTitle = "Hồ sơ Job: " + (job.getTitle() != null && !job.getTitle().isBlank() ? job.getTitle().trim() : "#" + job.getId());
        if (existingOpt.isPresent()) {
            JobKnowledgeDocument existing = existingOpt.get();
            if (Objects.equals(existing.getRawText(), profileText)
                    && Objects.equals(existing.getTitle(), docTitle)
                    && "PROCESSED".equals(existing.getStatus())) {
                return;
            }
            List<Long> oldChunkIds = chunkRepository.findByDocument_IdOrderByChunkIndexAsc(existing.getId()).stream()
                    .map(JobKnowledgeChunk::getId)
                    .toList();
            if (!oldChunkIds.isEmpty()) {
                chunkRepository.deleteByDocument_Id(existing.getId());
                if (vectorStoreClient != null && vectorStoreClient.isAvailable()) {
                    try {
                        vectorStoreClient.deleteKnowledgeDocument(TenantContext.getCurrentTenant(), existing.getId(), oldChunkIds);
                    } catch (Exception ex) {
                        log.warn("Could not remove stale PgVectorStore chunks for job profile doc #{}: {}", existing.getId(), ex.getMessage());
                    }
                }
            }
            existing.setTitle(docTitle);
            existing.setFileName(JOB_PROFILE_FILE_NAME);
            existing.setFileSizeBytes((long) profileText.getBytes(StandardCharsets.UTF_8).length);
            existing.setRawText(profileText);
            existing.setStatus("PROCESSING");
            existing = documentRepository.save(existing);
            processChunkingAndEmbedding(existing, profileText);
            return;
        }

        JobKnowledgeDocument doc = JobKnowledgeDocument.builder()
                .job(job)
                .title(docTitle)
                .fileName(JOB_PROFILE_FILE_NAME)
                .fileType(JOB_PROFILE_FILE_TYPE)
                .fileSizeBytes((long) profileText.getBytes(StandardCharsets.UTF_8).length)
                .rawText(profileText)
                .status("PROCESSING")
                .createdBy(job.getCreatedBy())
                .build();
        doc = documentRepository.save(doc);
        processChunkingAndEmbedding(doc, profileText);
    }

    private void ensureJobProfileDocument(Job job) {
        if (job == null || job.getId() == null) return;
        try {
            if (documentRepository.findFirstByJob_IdAndFileType(job.getId(), JOB_PROFILE_FILE_TYPE).isEmpty()) {
                syncJobProfileDocument(job);
            }
        } catch (Exception ex) {
            log.warn("Lazy sync of job profile RAG document failed for job #{}: {}", job.getId(), ex.getMessage());
        }
    }

    private String buildJobProfileText(Job job) {
        StringBuilder sb = new StringBuilder();
        if (job.getTitle() != null && !job.getTitle().isBlank()) {
            sb.append("Vị trí tuyển dụng: ").append(job.getTitle().trim()).append("\n");
        }
        if (job.getDepartment() != null && !job.getDepartment().isBlank()) {
            sb.append("Phòng ban: ").append(job.getDepartment().trim()).append("\n");
        }
        if (job.getEmploymentType() != null && !job.getEmploymentType().isBlank()) {
            sb.append("Hình thức làm việc: ").append(job.getEmploymentType().trim());
            if (job.getWorkMode() != null && !job.getWorkMode().isBlank()) {
                sb.append(" (").append(job.getWorkMode().trim()).append(")");
            }
            sb.append("\n");
        }
        if (job.getLocation() != null && !job.getLocation().isBlank()) {
            sb.append("Địa điểm: ").append(job.getLocation().trim()).append("\n");
        }
        if (job.getMinYearsExperience() != null) {
            sb.append("Kinh nghiệm tối thiểu: ").append(job.getMinYearsExperience()).append(" năm\n");
        }
        if (job.getEducationLevel() != null && !job.getEducationLevel().isBlank()) {
            sb.append("Học vấn: ").append(job.getEducationLevel().trim()).append("\n");
        }
        if (job.getDescription() != null && !job.getDescription().isBlank()) {
            sb.append("\nMô tả công việc (JD):\n").append(job.getDescription().trim()).append("\n");
        }
        if (job.getResponsibilities() != null && !job.getResponsibilities().isBlank()) {
            sb.append("\nTrách nhiệm chính:\n").append(job.getResponsibilities().trim()).append("\n");
        }
        if (jobSkillRepository != null && job.getId() != null) {
            List<JobSkill> skills = jobSkillRepository.findByJob_IdOrderByIdAsc(job.getId());
            if (skills != null && !skills.isEmpty()) {
                sb.append("\nKỹ năng yêu cầu:\n");
                for (JobSkill js : skills) {
                    if (js.getSkill() != null && js.getSkill().getName() != null) {
                        sb.append("- ").append(js.getSkill().getName())
                                .append(js.isRequired() ? " (Bắt buộc)" : " (Ưu tiên)");
                        if (js.getMinLevel() != null && !js.getMinLevel().isBlank()) {
                            sb.append(" - Level: ").append(js.getMinLevel());
                        }
                        sb.append("\n");
                    }
                }
            }
        }
        return sb.toString().trim();
    }

    /**
     * Hybrid Search (Vector Cosine Similarity + Lexical Keyword Matching + Reranking):
     * Retrieve top-K relevant knowledge chunks for a given query text.
     */
    @Transactional
    public List<JobKnowledgeDto.KnowledgeChunkMatch> searchRelevantChunks(Long jobId, String queryText, int topK, double minThreshold) {
        if (queryText == null || queryText.isBlank()) {
            return List.of();
        }
        if (jobId != null) {
            jobRepository.findById(jobId).ifPresent(this::ensureJobProfileDocument);
        }

        int safeTopK = Math.max(1, topK);
        Map<String, JobKnowledgeDto.KnowledgeChunkMatch> merged = new HashMap<>();
        boolean pgSucceeded = false;

        if (vectorStoreClient != null && vectorStoreClient.isAvailable()) {
            String tenantId = TenantContext.getCurrentTenant();
            if (tenantId != null && !tenantId.isBlank()) {
                try {
                    double preFilterThreshold = Math.max(0.20, minThreshold - 0.15);
                    List<JobKnowledgeDto.KnowledgeChunkMatch> pgMatches =
                            vectorStoreClient.searchKnowledgeChunks(tenantId, jobId, queryText, safeTopK * 3, preFilterThreshold);
                    pgSucceeded = true;
                    for (var m : pgMatches) {
                        String key = matchKey(m);
                        double kw = computeKeywordScore(queryText, m.snippet());
                        double reranked = combineHybridScore(m.similarity(), kw);
                        if (reranked >= minThreshold || (kw >= 0.45 && reranked >= minThreshold * 0.8)) {
                            merged.put(key, new JobKnowledgeDto.KnowledgeChunkMatch(
                                    m.chunkId(), m.documentId(), m.documentTitle(), m.chunkIndex(), m.snippet(), reranked));
                        }
                    }
                } catch (Exception ex) {
                    log.warn("PgVectorStore search failed, falling back to Tenant DB JSON vectors: {}", ex.getMessage());
                }
            }
        }

        List<JobKnowledgeChunk> candidates = (jobId != null)
                ? chunkRepository.findApplicableChunksWithEmbedding(jobId)
                : chunkRepository.findCompanyWideChunksWithEmbedding();

        if (!pgSucceeded && !candidates.isEmpty()) {
            float[] queryVector = ragService.embed(queryText);
            if (queryVector != null && queryVector.length > 0) {
                for (JobKnowledgeChunk chunk : candidates) {
                    if (chunk.getEmbeddingJson() == null || chunk.getEmbeddingJson().isBlank()) {
                        continue;
                    }
                    try {
                        float[] chunkVector = mapper.readValue(chunk.getEmbeddingJson(), float[].class);
                        double sim = InterviewRagService.cosineSimilarity(queryVector, chunkVector);
                        double kw = computeKeywordScore(queryText, chunk.getChunkText());
                        double reranked = combineHybridScore(sim, kw);
                        if (reranked >= minThreshold || (kw >= 0.45 && reranked >= minThreshold * 0.8)) {
                            String title = chunk.getDocument() != null ? chunk.getDocument().getTitle() : "Tài liệu nội bộ";
                            JobKnowledgeDto.KnowledgeChunkMatch m = new JobKnowledgeDto.KnowledgeChunkMatch(
                                    chunk.getId(),
                                    chunk.getDocument() != null ? chunk.getDocument().getId() : null,
                                    title,
                                    chunk.getChunkIndex(),
                                    chunk.getChunkText(),
                                    reranked);
                            merged.merge(matchKey(m), m, (a, b) -> a.similarity() >= b.similarity() ? a : b);
                        }
                    } catch (Exception ex) {
                        log.warn("Failed to parse vector for chunk #{}: {}", chunk.getId(), ex.getMessage());
                    }
                }
            }
        }

        // Keyword / Lexical pass (catches exact acronyms, error codes, or terms missed by dense embeddings)
        List<JobKnowledgeChunk> lexicalPool = !candidates.isEmpty() ? candidates
                : ((jobId != null) ? chunkRepository.findApplicableChunks(jobId) : chunkRepository.findCompanyWideChunks());
        for (JobKnowledgeChunk chunk : lexicalPool) {
            double kw = computeKeywordScore(queryText, chunk.getChunkText());
            if (kw < 0.35) continue;
            String title = chunk.getDocument() != null ? chunk.getDocument().getTitle() : "Tài liệu nội bộ";
            JobKnowledgeDto.KnowledgeChunkMatch candidateMatch = new JobKnowledgeDto.KnowledgeChunkMatch(
                    chunk.getId(),
                    chunk.getDocument() != null ? chunk.getDocument().getId() : null,
                    title,
                    chunk.getChunkIndex(),
                    chunk.getChunkText(),
                    combineHybridScore(0.0, kw));
            merged.compute(matchKey(candidateMatch), (k, existing) -> {
                if (existing == null) {
                    return candidateMatch.similarity() >= minThreshold * 0.8 ? candidateMatch : null;
                }
                double boosted = Math.max(existing.similarity(), combineHybridScore(existing.similarity(), kw));
                return new JobKnowledgeDto.KnowledgeChunkMatch(
                        existing.chunkId(), existing.documentId(), existing.documentTitle(),
                        existing.chunkIndex(), existing.snippet(), boosted);
            });
        }

        return merged.values().stream()
                .sorted(Comparator.comparingDouble(JobKnowledgeDto.KnowledgeChunkMatch::similarity).reversed())
                .limit(safeTopK)
                .toList();
    }

    private static String matchKey(JobKnowledgeDto.KnowledgeChunkMatch m) {
        return m.chunkId() != null ? "c:" + m.chunkId() : "d:" + m.documentId() + ":" + m.chunkIndex();
    }

    private static double combineHybridScore(double vectorSim, double keywordScore) {
        if (vectorSim <= 0.0) {
            return keywordScore * 0.85;
        }
        if (keywordScore <= 0.0) {
            return vectorSim;
        }
        return Math.min(1.0, vectorSim + 0.20 * keywordScore);
    }

    static double computeKeywordScore(String queryText, String chunkText) {
        if (queryText == null || queryText.isBlank() || chunkText == null || chunkText.isBlank()) {
            return 0.0;
        }
        String normQuery = queryText.toLowerCase(Locale.ROOT).trim();
        String normChunk = chunkText.toLowerCase(Locale.ROOT);
        Set<String> queryTokens = tokenizeForKeyword(normQuery);
        if (queryTokens.isEmpty()) {
            return 0.0;
        }
        Set<String> chunkTokens = tokenizeForKeyword(normChunk);
        int hits = 0;
        for (String token : queryTokens) {
            if (chunkTokens.contains(token)) {
                hits++;
            }
        }
        double tokenRatio = (double) hits / queryTokens.size();
        double phraseBonus = (normQuery.length() >= 4 && normChunk.contains(normQuery)) ? 0.30 : 0.0;
        return Math.min(1.0, tokenRatio * 0.70 + phraseBonus);
    }

    private static Set<String> tokenizeForKeyword(String text) {
        Set<String> tokens = new LinkedHashSet<>();
        for (String raw : text.split("[^\\p{L}\\p{Nd}_+.#-]+")) {
            if (raw.length() >= 2) {
                tokens.add(raw);
            }
        }
        return tokens;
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
