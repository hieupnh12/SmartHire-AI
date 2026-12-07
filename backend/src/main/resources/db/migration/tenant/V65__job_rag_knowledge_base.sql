-- V64: Job & Company RAG Knowledge Base for AI Interview and Assessment Grounding
CREATE TABLE IF NOT EXISTS job_knowledge_documents (
    id BIGINT AUTO_INCREMENT PRIMARY KEY,
    job_id BIGINT NULL,
    title VARCHAR(255) NOT NULL,
    file_name VARCHAR(255) NULL,
    file_type VARCHAR(64) NULL,
    file_size_bytes BIGINT NULL,
    storage_url VARCHAR(1024) NULL,
    raw_text MEDIUMTEXT NULL,
    status VARCHAR(32) NOT NULL DEFAULT 'PROCESSED',
    error_message TEXT NULL,
    chunk_count INT NOT NULL DEFAULT 0,
    created_by BIGINT NOT NULL,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    CONSTRAINT fk_knowledge_doc_job FOREIGN KEY (job_id) REFERENCES jobs (id) ON DELETE CASCADE,
    CONSTRAINT fk_knowledge_doc_user FOREIGN KEY (created_by) REFERENCES users (id) ON DELETE CASCADE,
    KEY idx_knowledge_doc_job (job_id),
    KEY idx_knowledge_doc_status (status)
);

CREATE TABLE IF NOT EXISTS job_knowledge_chunks (
    id BIGINT AUTO_INCREMENT PRIMARY KEY,
    document_id BIGINT NOT NULL,
    job_id BIGINT NULL,
    chunk_index INT NOT NULL,
    chunk_text TEXT NOT NULL,
    embedding_json JSON NULL,
    token_count INT NULL,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT fk_knowledge_chunk_doc FOREIGN KEY (document_id) REFERENCES job_knowledge_documents (id) ON DELETE CASCADE,
    CONSTRAINT fk_knowledge_chunk_job FOREIGN KEY (job_id) REFERENCES jobs (id) ON DELETE CASCADE,
    KEY idx_knowledge_chunk_doc (document_id),
    KEY idx_knowledge_chunk_job (job_id)
);
