package com.smarthire.domain.tenant.repository;

import com.smarthire.domain.tenant.entity.JobKnowledgeChunk;
import java.util.List;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

public interface JobKnowledgeChunkRepository extends JpaRepository<JobKnowledgeChunk, Long> {

    List<JobKnowledgeChunk> findByDocument_IdOrderByChunkIndexAsc(Long documentId);

    List<JobKnowledgeChunk> findByJob_Id(Long jobId);

    List<JobKnowledgeChunk> findByJobIsNull();

    @Query("SELECT c FROM JobKnowledgeChunk c JOIN FETCH c.document WHERE c.job.id = :jobId OR c.job IS NULL")
    List<JobKnowledgeChunk> findApplicableChunks(@Param("jobId") Long jobId);

    @Query("SELECT c FROM JobKnowledgeChunk c JOIN FETCH c.document WHERE c.job IS NULL")
    List<JobKnowledgeChunk> findCompanyWideChunks();

    @Query("SELECT c FROM JobKnowledgeChunk c JOIN FETCH c.document WHERE (c.job.id = :jobId OR c.job IS NULL) AND c.embeddingJson IS NOT NULL")
    List<JobKnowledgeChunk> findApplicableChunksWithEmbedding(@Param("jobId") Long jobId);

    @Query("SELECT c FROM JobKnowledgeChunk c JOIN FETCH c.document WHERE c.job IS NULL AND c.embeddingJson IS NOT NULL")
    List<JobKnowledgeChunk> findCompanyWideChunksWithEmbedding();

    void deleteByDocument_Id(Long documentId);
}
