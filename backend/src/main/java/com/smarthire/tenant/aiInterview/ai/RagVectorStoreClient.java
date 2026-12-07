package com.smarthire.tenant.aiInterview.ai;

import com.smarthire.domain.tenant.entity.JobKnowledgeChunk;
import com.smarthire.tenant.aiInterview.service.InterviewRagService;
import com.smarthire.tenant.knowledge.dto.JobKnowledgeDto;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import javax.sql.DataSource;
import lombok.extern.slf4j.Slf4j;
import org.springframework.ai.document.Document;
import org.springframework.ai.embedding.Embedding;
import org.springframework.ai.embedding.EmbeddingModel;
import org.springframework.ai.embedding.EmbeddingRequest;
import org.springframework.ai.embedding.EmbeddingResponse;
import org.springframework.ai.vectorstore.SearchRequest;
import org.springframework.ai.vectorstore.VectorStore;
import org.springframework.ai.vectorstore.filter.FilterExpressionBuilder;
import org.springframework.ai.vectorstore.pgvector.PgVectorStore;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Qualifier;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Component;

/**
 * Spring AI PgVectorStore gateway backed by Master PostgreSQL {@code vector_store} (768-dim HNSW).
 * Degrades gracefully when the pgvector extension is not installed in the current environment.
 */
@Component
@Slf4j
public class RagVectorStoreClient {

    private static final String SOURCE_TYPE_KB = "JOB_KNOWLEDGE";
    private static final String GLOBAL_JOB_SCOPE = "GLOBAL";

    private final VectorStore vectorStore;

    @Autowired
    public RagVectorStoreClient(
            @Qualifier("masterDataSource") DataSource masterDataSource,
            InterviewRagService ragService) {
        this.vectorStore = initPgVectorStore(masterDataSource, new InterviewEmbeddingModel(ragService));
    }

    RagVectorStoreClient(VectorStore vectorStore) {
        this.vectorStore = vectorStore;
    }

    public boolean isAvailable() {
        return vectorStore != null;
    }

    public void upsertKnowledgeChunks(
            String tenantId,
            Long jobId,
            Long documentId,
            String documentTitle,
            List<JobKnowledgeChunk> chunks) {
        if (vectorStore == null || tenantId == null || tenantId.isBlank() || chunks == null || chunks.isEmpty()) {
            return;
        }
        String scopeJobId = jobId != null ? String.valueOf(jobId) : GLOBAL_JOB_SCOPE;
        List<Document> docs = new ArrayList<>();
        for (JobKnowledgeChunk chunk : chunks) {
            if (chunk.getId() == null || chunk.getChunkText() == null || chunk.getChunkText().isBlank()) {
                continue;
            }
            String docUuid = chunkUuid(tenantId, chunk.getId()).toString();
            Map<String, Object> metadata = new HashMap<>();
            metadata.put("tenantId", tenantId);
            metadata.put("sourceType", SOURCE_TYPE_KB);
            metadata.put("jobId", scopeJobId);
            metadata.put("documentId", documentId != null ? String.valueOf(documentId) : "");
            metadata.put("documentTitle", documentTitle != null ? documentTitle : "Tài liệu nội bộ");
            metadata.put("chunkId", chunk.getId());
            metadata.put("chunkIndex", chunk.getChunkIndex());
            docs.add(new Document(docUuid, chunk.getChunkText(), metadata));
        }
        if (!docs.isEmpty()) {
            vectorStore.add(docs);
        }
    }

    public void deleteKnowledgeDocument(String tenantId, Long documentId, List<Long> chunkIds) {
        if (vectorStore == null || tenantId == null || tenantId.isBlank()) {
            return;
        }
        if (chunkIds != null && !chunkIds.isEmpty()) {
            List<String> ids = chunkIds.stream()
                    .map(cid -> chunkUuid(tenantId, cid).toString())
                    .toList();
            vectorStore.delete(ids);
            return;
        }
        if (documentId != null) {
            var b = new FilterExpressionBuilder();
            var expr = b.and(
                    b.eq("tenantId", tenantId),
                    b.eq("documentId", String.valueOf(documentId))
            ).build();
            vectorStore.delete(expr);
        }
    }

    public List<JobKnowledgeDto.KnowledgeChunkMatch> searchKnowledgeChunks(
            String tenantId,
            Long jobId,
            String queryText,
            int topK,
            double minThreshold) {
        if (vectorStore == null || tenantId == null || tenantId.isBlank()
                || queryText == null || queryText.isBlank()) {
            return List.of();
        }
        var b = new FilterExpressionBuilder();
        var scopeFilter = (jobId != null)
                ? b.or(b.eq("jobId", String.valueOf(jobId)), b.eq("jobId", GLOBAL_JOB_SCOPE))
                : b.eq("jobId", GLOBAL_JOB_SCOPE);
        var filter = b.and(
                b.and(b.eq("tenantId", tenantId), b.eq("sourceType", SOURCE_TYPE_KB)),
                scopeFilter
        ).build();

        SearchRequest request = SearchRequest.builder()
                .query(queryText)
                .topK(Math.max(1, topK))
                .similarityThreshold(minThreshold)
                .filterExpression(filter)
                .build();

        List<Document> hits = vectorStore.similaritySearch(request);
        if (hits == null || hits.isEmpty()) {
            return List.of();
        }
        List<JobKnowledgeDto.KnowledgeChunkMatch> matches = new ArrayList<>();
        for (Document doc : hits) {
            Map<String, Object> meta = doc.getMetadata();
            Long chunkId = parseLong(meta.get("chunkId"));
            Long documentId = parseLong(meta.get("documentId"));
            String title = meta.get("documentTitle") != null ? meta.get("documentTitle").toString() : "Tài liệu nội bộ";
            int chunkIndex = meta.get("chunkIndex") instanceof Number n ? n.intValue() : 0;
            double score = doc.getScore() != null ? doc.getScore() : minThreshold;
            matches.add(new JobKnowledgeDto.KnowledgeChunkMatch(
                    chunkId, documentId, title, chunkIndex, doc.getText(), score));
        }
        return matches;
    }

    static UUID chunkUuid(String tenantId, Long chunkId) {
        return UUID.nameUUIDFromBytes((tenantId + ":" + SOURCE_TYPE_KB + ":" + chunkId).getBytes(StandardCharsets.UTF_8));
    }

    private static Long parseLong(Object val) {
        if (val instanceof Number n) return n.longValue();
        if (val instanceof String s && !s.isBlank()) {
            try { return Long.parseLong(s); } catch (NumberFormatException ignored) {}
        }
        return null;
    }

    private static VectorStore initPgVectorStore(DataSource masterDataSource, EmbeddingModel embeddingModel) {
        try {
            JdbcTemplate jdbcTemplate = new JdbcTemplate(masterDataSource);
            Boolean ready = jdbcTemplate.queryForObject(
                    "SELECT EXISTS (SELECT 1 FROM pg_extension WHERE extname = 'vector') "
                            + "AND to_regclass('public.vector_store') IS NOT NULL",
                    Boolean.class);
            if (!Boolean.TRUE.equals(ready)) {
                log.info("pgvector extension or vector_store table not active; using Tenant DB fallback for RAG vectors");
                return null;
            }
            PgVectorStore store = PgVectorStore.builder(jdbcTemplate, embeddingModel)
                    .vectorTableName("vector_store")
                    .dimensions(InterviewRagService.VECTOR_DIMENSIONS)
                    .distanceType(PgVectorStore.PgDistanceType.COSINE_DISTANCE)
                    .indexType(PgVectorStore.PgIndexType.HNSW)
                    .initializeSchema(false)
                    .vectorTableValidationsEnabled(false)
                    .build();
            store.afterPropertiesSet();
            log.info("Spring AI PgVectorStore initialized on Master PostgreSQL vector_store (768-dim HNSW)");
            return store;
        } catch (Exception ex) {
            log.warn("Could not initialize PgVectorStore, falling back to Tenant DB JSON vectors: {}", ex.getMessage());
            return null;
        }
    }

    private static final class InterviewEmbeddingModel implements EmbeddingModel {
        private final InterviewRagService ragService;

        private InterviewEmbeddingModel(InterviewRagService ragService) {
            this.ragService = ragService;
        }

        @Override
        public EmbeddingResponse call(EmbeddingRequest request) {
            List<String> instructions = request.getInstructions();
            List<Embedding> results = new ArrayList<>(instructions.size());
            for (int i = 0; i < instructions.size(); i++) {
                float[] vector = ragService.embed(instructions.get(i));
                if (vector.length == 0) {
                    vector = new float[InterviewRagService.VECTOR_DIMENSIONS];
                }
                results.add(new Embedding(vector, i));
            }
            return new EmbeddingResponse(results);
        }

        @Override
        public float[] embed(Document document) {
            float[] vector = ragService.embed(document.getText());
            return vector.length > 0 ? vector : new float[InterviewRagService.VECTOR_DIMENSIONS];
        }

        @Override
        public int dimensions() {
            return InterviewRagService.VECTOR_DIMENSIONS;
        }
    }
}
