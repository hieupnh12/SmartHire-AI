package com.smarthire.domain.tenant.repository;

import com.smarthire.domain.tenant.entity.JobKnowledgeDocument;
import java.util.List;
import java.util.Optional;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

public interface JobKnowledgeDocumentRepository extends JpaRepository<JobKnowledgeDocument, Long> {

    List<JobKnowledgeDocument> findByJob_IdOrderByIdDesc(Long jobId);

    List<JobKnowledgeDocument> findByJobIsNullOrderByIdDesc();

    @Query("SELECT d FROM JobKnowledgeDocument d WHERE d.job.id = :jobId OR d.job IS NULL ORDER BY d.id DESC")
    List<JobKnowledgeDocument> findApplicableForJob(@Param("jobId") Long jobId);

    Optional<JobKnowledgeDocument> findByIdAndJob_Id(Long id, Long jobId);

    Optional<JobKnowledgeDocument> findFirstByJob_IdAndFileType(Long jobId, String fileType);
}
