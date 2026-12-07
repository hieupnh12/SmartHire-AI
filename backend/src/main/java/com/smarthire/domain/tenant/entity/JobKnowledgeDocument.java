package com.smarthire.domain.tenant.entity;

import jakarta.persistence.CascadeType;
import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.FetchType;
import jakarta.persistence.JoinColumn;
import jakarta.persistence.ManyToOne;
import jakarta.persistence.OneToMany;
import jakarta.persistence.Table;
import java.util.ArrayList;
import java.util.List;
import lombok.AccessLevel;
import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;
import lombok.experimental.FieldDefaults;

@Getter
@Setter
@Builder
@NoArgsConstructor
@AllArgsConstructor
@FieldDefaults(level = AccessLevel.PRIVATE)
@Entity
@Table(name = "job_knowledge_documents")
public class JobKnowledgeDocument extends BaseEntity {

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "job_id")
    Job job;

    @Column(nullable = false)
    String title;

    @Column(name = "file_name")
    String fileName;

    @Column(name = "file_type", length = 64)
    String fileType;

    @Column(name = "file_size_bytes")
    Long fileSizeBytes;

    @Column(name = "storage_url", length = 1024)
    String storageUrl;

    @Column(name = "raw_text", columnDefinition = "MEDIUMTEXT")
    String rawText;

    @Builder.Default
    @Column(nullable = false, length = 32)
    String status = "PROCESSED";

    @Column(name = "error_message", columnDefinition = "TEXT")
    String errorMessage;

    @Builder.Default
    @Column(name = "chunk_count", nullable = false)
    int chunkCount = 0;

    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "created_by", nullable = false)
    User createdBy;

    @Builder.Default
    @OneToMany(mappedBy = "document", cascade = CascadeType.ALL, orphanRemoval = true)
    List<JobKnowledgeChunk> chunks = new ArrayList<>();
}
