-- =========================================================================
-- SmartHire-AI Database Export: Tenant Database (smarthire_tenant_*)
-- RDBMS: MySQL
-- Migrations included: 56 files (V1 to V63)
-- Generated for: Local setup, DBA inspection, and full schema deployment
-- =========================================================================

-- -------------------------------------------------------------------------
-- [01/56] Migration: V1__init_tenant_schema.sql
-- -------------------------------------------------------------------------

-- Baseline schema for Tenant Database in SmartHire-AI Multi-Tenant SaaS
-- Executed per Tenant DB

CREATE TABLE users (
    id              BIGINT PRIMARY KEY AUTO_INCREMENT,
    email           VARCHAR(255) NOT NULL,
    password_hash   VARCHAR(255) NULL,
    full_name       VARCHAR(255) NOT NULL,
    role            VARCHAR(32)  NOT NULL,
    status          VARCHAR(32)  NOT NULL DEFAULT 'ACTIVE',
    created_at      TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at      TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    UNIQUE KEY uk_users_email (email)
);

CREATE TABLE oauth_accounts (
    id                BIGINT PRIMARY KEY AUTO_INCREMENT,
    user_id           BIGINT       NOT NULL,
    provider          VARCHAR(32)  NOT NULL,
    provider_user_id  VARCHAR(255) NOT NULL,
    created_at        TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT fk_oauth_user FOREIGN KEY (user_id) REFERENCES users (id),
    UNIQUE KEY uk_oauth_provider_user (provider, provider_user_id)
);

CREATE TABLE jobs (
    id               BIGINT PRIMARY KEY AUTO_INCREMENT,
    title            VARCHAR(255) NOT NULL,
    description      TEXT         NOT NULL,
    location         VARCHAR(255) NULL,
    employment_type  VARCHAR(32)  NULL,
    status           VARCHAR(32)  NOT NULL DEFAULT 'DRAFT',
    created_by       BIGINT       NOT NULL,
    closed_at        TIMESTAMP    NULL,
    created_at       TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at       TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    CONSTRAINT fk_jobs_user FOREIGN KEY (created_by) REFERENCES users (id)
);

CREATE TABLE cvs (
    id                 BIGINT PRIMARY KEY AUTO_INCREMENT,
    job_id             BIGINT       NOT NULL,
    user_id            BIGINT       NOT NULL,
    original_filename  VARCHAR(255) NOT NULL,
    file_url           VARCHAR(512) NOT NULL,
    status             VARCHAR(32)  NOT NULL DEFAULT 'UPLOADED',
    created_at         TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at         TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    CONSTRAINT fk_cvs_job FOREIGN KEY (job_id) REFERENCES jobs (id),
    CONSTRAINT fk_cvs_user FOREIGN KEY (user_id) REFERENCES users (id)
);

CREATE TABLE cv_analyses (
    id               BIGINT PRIMARY KEY AUTO_INCREMENT,
    cv_id            BIGINT       NOT NULL,
    summary          TEXT         NULL,
    skills_json      JSON         NULL,
    years_experience DECIMAL(4,1) NULL,
    raw_json         JSON         NULL,
    model_version    VARCHAR(64)  NULL,
    created_at       TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT fk_cv_analyses_cv FOREIGN KEY (cv_id) REFERENCES cvs (id),
    UNIQUE KEY uk_cv_analyses_cv (cv_id)
);

CREATE TABLE match_scores (
    id              BIGINT PRIMARY KEY AUTO_INCREMENT,
    job_id          BIGINT         NOT NULL,
    cv_id           BIGINT         NOT NULL,
    score           DECIMAL(5,2)   NOT NULL,
    breakdown_json  JSON           NULL,
    model_version   VARCHAR(64)    NULL,
    created_at      TIMESTAMP      NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at      TIMESTAMP      NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    CONSTRAINT fk_match_job FOREIGN KEY (job_id) REFERENCES jobs (id),
    CONSTRAINT fk_match_cv FOREIGN KEY (cv_id) REFERENCES cvs (id),
    UNIQUE KEY uk_match_job_cv (job_id, cv_id)
);

CREATE TABLE interviews (
    id           BIGINT PRIMARY KEY AUTO_INCREMENT,
    job_id       BIGINT      NOT NULL,
    candidate_id BIGINT      NOT NULL,
    cv_id        BIGINT      NULL,
    status       VARCHAR(32) NOT NULL DEFAULT 'CREATED',
    created_at   TIMESTAMP   NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at   TIMESTAMP   NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    CONSTRAINT fk_interviews_job FOREIGN KEY (job_id) REFERENCES jobs (id),
    CONSTRAINT fk_interviews_candidate FOREIGN KEY (candidate_id) REFERENCES users (id),
    CONSTRAINT fk_interviews_cv FOREIGN KEY (cv_id) REFERENCES cvs (id)
);

CREATE TABLE interview_questions (
    id            BIGINT PRIMARY KEY AUTO_INCREMENT,
    interview_id  BIGINT       NOT NULL,
    sort_order    INT          NOT NULL,
    question_text TEXT         NOT NULL,
    competency    VARCHAR(128) NULL,
    created_at    TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT fk_iq_interview FOREIGN KEY (interview_id) REFERENCES interviews (id)
);

CREATE TABLE interview_answers (
    id           BIGINT PRIMARY KEY AUTO_INCREMENT,
    question_id  BIGINT       NOT NULL,
    audio_url    VARCHAR(512) NULL,
    transcript   TEXT         NULL,
    status       VARCHAR(32)  NOT NULL DEFAULT 'RECORDED',
    created_at   TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT fk_ia_question FOREIGN KEY (question_id) REFERENCES interview_questions (id),
    UNIQUE KEY uk_answer_question (question_id)
);

CREATE TABLE interview_scores (
    id              BIGINT PRIMARY KEY AUTO_INCREMENT,
    interview_id    BIGINT       NOT NULL,
    overall_score   DECIMAL(5,2) NOT NULL,
    breakdown_json  JSON         NULL,
    feedback        TEXT         NULL,
    model_version   VARCHAR(64)  NULL,
    created_at      TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT fk_is_interview FOREIGN KEY (interview_id) REFERENCES interviews (id),
    UNIQUE KEY uk_score_interview (interview_id)
);

-- -------------------------------------------------------------------------
-- [02/56] Migration: V2__product_backlog_schema.sql
-- -------------------------------------------------------------------------

-- Expand schema for full product backlog (AUTH→PRACT)
-- Applied after V1__init_tenant_schema.sql

-- Profiles & orgs (lightweight)
CREATE TABLE IF NOT EXISTS user_profiles (
    id              BIGINT PRIMARY KEY AUTO_INCREMENT,
    user_id         BIGINT       NOT NULL,
    phone           VARCHAR(32)  NULL,
    avatar_url      VARCHAR(512) NULL,
    bio             TEXT         NULL,
    headline        VARCHAR(255) NULL,
    links_json      JSON         NULL,
    created_at      TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at      TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    CONSTRAINT fk_profile_user FOREIGN KEY (user_id) REFERENCES users (id),
    UNIQUE KEY uk_profile_user (user_id)
);

CREATE TABLE IF NOT EXISTS skills (
    id          BIGINT PRIMARY KEY AUTO_INCREMENT,
    name        VARCHAR(128) NOT NULL,
    category    VARCHAR(64)  NULL,
    UNIQUE KEY uk_skills_name (name)
);

CREATE TABLE IF NOT EXISTS job_skills (
    id          BIGINT PRIMARY KEY AUTO_INCREMENT,
    job_id      BIGINT         NOT NULL,
    skill_id    BIGINT         NOT NULL,
    required    BOOLEAN        NOT NULL DEFAULT TRUE,
    weight      DECIMAL(5,2)   NOT NULL DEFAULT 1.00,
    min_level   VARCHAR(32)    NULL,
    CONSTRAINT fk_js_job FOREIGN KEY (job_id) REFERENCES jobs (id),
    CONSTRAINT fk_js_skill FOREIGN KEY (skill_id) REFERENCES skills (id),
    UNIQUE KEY uk_job_skill (job_id, skill_id)
);

CREATE TABLE IF NOT EXISTS recruitment_stages (
    id          BIGINT PRIMARY KEY AUTO_INCREMENT,
    job_id      BIGINT       NOT NULL,
    name        VARCHAR(128) NOT NULL,
    sort_order  INT          NOT NULL,
    is_terminal BOOLEAN      NOT NULL DEFAULT FALSE,
    CONSTRAINT fk_rs_job FOREIGN KEY (job_id) REFERENCES jobs (id)
);

CREATE TABLE IF NOT EXISTS applications (
    id              BIGINT PRIMARY KEY AUTO_INCREMENT,
    job_id          BIGINT       NOT NULL,
    candidate_id    BIGINT       NOT NULL,
    stage_id        BIGINT       NULL,
    status          VARCHAR(32)  NOT NULL DEFAULT 'NEW',
    source          VARCHAR(64)  NULL,
    notes           TEXT         NULL,
    created_at      TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at      TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    CONSTRAINT fk_app_job FOREIGN KEY (job_id) REFERENCES jobs (id),
    CONSTRAINT fk_app_candidate FOREIGN KEY (candidate_id) REFERENCES users (id),
    CONSTRAINT fk_app_stage FOREIGN KEY (stage_id) REFERENCES recruitment_stages (id),
    UNIQUE KEY uk_app_job_candidate (job_id, candidate_id)
);

CREATE TABLE IF NOT EXISTS application_status_history (
    id              BIGINT PRIMARY KEY AUTO_INCREMENT,
    application_id  BIGINT       NOT NULL,
    from_status     VARCHAR(32)  NULL,
    to_status       VARCHAR(32)  NOT NULL,
    changed_by      BIGINT       NULL,
    note            TEXT         NULL,
    created_at      TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT fk_ash_app FOREIGN KEY (application_id) REFERENCES applications (id)
);

CREATE TABLE IF NOT EXISTS hiring_decisions (
    id              BIGINT PRIMARY KEY AUTO_INCREMENT,
    application_id  BIGINT       NOT NULL,
    decision        VARCHAR(32)  NOT NULL,
    reason          TEXT         NULL,
    decided_by      BIGINT       NOT NULL,
    created_at      TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT fk_hd_app FOREIGN KEY (application_id) REFERENCES applications (id)
);

-- CV pipeline extras
CREATE TABLE IF NOT EXISTS cv_documents (
    id           BIGINT PRIMARY KEY AUTO_INCREMENT,
    cv_id        BIGINT NOT NULL,
    raw_text     LONGTEXT NULL,
    page_count   INT NULL,
    created_at   TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT fk_cvdoc_cv FOREIGN KEY (cv_id) REFERENCES cvs (id),
    UNIQUE KEY uk_cvdoc_cv (cv_id)
);

CREATE TABLE IF NOT EXISTS cv_extractions (
    id              BIGINT PRIMARY KEY AUTO_INCREMENT,
    cv_id           BIGINT NOT NULL,
    extraction_json JSON NOT NULL,
    model_version   VARCHAR(64) NULL,
    created_at      TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT fk_cvext_cv FOREIGN KEY (cv_id) REFERENCES cvs (id),
    UNIQUE KEY uk_cvext_cv (cv_id)
);

CREATE TABLE IF NOT EXISTS cv_skills (
    id          BIGINT PRIMARY KEY AUTO_INCREMENT,
    cv_id       BIGINT NOT NULL,
    skill_id    BIGINT NULL,
    skill_name  VARCHAR(128) NOT NULL,
    confidence  DECIMAL(5,2) NULL,
    level       VARCHAR(32) NULL,
    CONSTRAINT fk_cvsk_cv FOREIGN KEY (cv_id) REFERENCES cvs (id)
);

CREATE TABLE IF NOT EXISTS overall_scores (
    id               BIGINT PRIMARY KEY AUTO_INCREMENT,
    application_id   BIGINT NOT NULL,
    overall          DECIMAL(5,2) NOT NULL,
    breakdown_json   JSON NULL,
    ranking_version  VARCHAR(32) NULL,
    updated_at       TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    CONSTRAINT fk_os_app FOREIGN KEY (application_id) REFERENCES applications (id),
    UNIQUE KEY uk_os_app (application_id)
);

CREATE TABLE IF NOT EXISTS candidate_rankings (
    id               BIGINT PRIMARY KEY AUTO_INCREMENT,
    job_id           BIGINT NOT NULL,
    application_id   BIGINT NOT NULL,
    rank_position    INT NOT NULL,
    score            DECIMAL(5,2) NOT NULL,
    ranking_version  VARCHAR(32) NULL,
    updated_at       TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    CONSTRAINT fk_cr_job FOREIGN KEY (job_id) REFERENCES jobs (id),
    CONSTRAINT fk_cr_app FOREIGN KEY (application_id) REFERENCES applications (id),
    UNIQUE KEY uk_cr_job_app (job_id, application_id)
);

CREATE TABLE IF NOT EXISTS recommendations (
    id            BIGINT PRIMARY KEY AUTO_INCREMENT,
    subject_type  VARCHAR(32) NOT NULL,
    subject_id    BIGINT NOT NULL,
    target_type   VARCHAR(32) NOT NULL,
    target_id     BIGINT NOT NULL,
    score         DECIMAL(5,2) NOT NULL,
    reason_json   JSON NULL,
    created_at    TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- Assessment
CREATE TABLE IF NOT EXISTS assessments (
    id           BIGINT PRIMARY KEY AUTO_INCREMENT,
    job_id       BIGINT NOT NULL,
    title        VARCHAR(255) NOT NULL,
    duration_seconds INT NOT NULL,
    status       VARCHAR(32) NOT NULL DEFAULT 'DRAFT',
    created_at   TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT fk_as_job FOREIGN KEY (job_id) REFERENCES jobs (id)
);

CREATE TABLE IF NOT EXISTS questions (
    id              BIGINT PRIMARY KEY AUTO_INCREMENT,
    assessment_id   BIGINT NOT NULL,
    question_type   VARCHAR(32) NOT NULL,
    prompt          TEXT NOT NULL,
    points          DECIMAL(5,2) NOT NULL DEFAULT 1,
    sort_order      INT NOT NULL DEFAULT 0,
    CONSTRAINT fk_q_as FOREIGN KEY (assessment_id) REFERENCES assessments (id)
);

CREATE TABLE IF NOT EXISTS question_options (
    id           BIGINT PRIMARY KEY AUTO_INCREMENT,
    question_id  BIGINT NOT NULL,
    option_text  TEXT NOT NULL,
    is_correct   BOOLEAN NOT NULL DEFAULT FALSE,
    CONSTRAINT fk_qo_q FOREIGN KEY (question_id) REFERENCES questions (id)
);

CREATE TABLE IF NOT EXISTS coding_problems (
    id              BIGINT PRIMARY KEY AUTO_INCREMENT,
    assessment_id   BIGINT NOT NULL,
    title           VARCHAR(255) NOT NULL,
    prompt          TEXT NOT NULL,
    time_limit_ms   INT NOT NULL DEFAULT 2000,
    memory_mb       INT NOT NULL DEFAULT 256,
    CONSTRAINT fk_cp_as FOREIGN KEY (assessment_id) REFERENCES assessments (id)
);

CREATE TABLE IF NOT EXISTS test_cases (
    id                  BIGINT PRIMARY KEY AUTO_INCREMENT,
    coding_problem_id   BIGINT NOT NULL,
    input_data          TEXT NOT NULL,
    expected_output     TEXT NOT NULL,
    is_sample           BOOLEAN NOT NULL DEFAULT FALSE,
    weight              DECIMAL(5,2) NOT NULL DEFAULT 1,
    CONSTRAINT fk_tc_cp FOREIGN KEY (coding_problem_id) REFERENCES coding_problems (id)
);

CREATE TABLE IF NOT EXISTS attempts (
    id              BIGINT PRIMARY KEY AUTO_INCREMENT,
    assessment_id   BIGINT NOT NULL,
    application_id  BIGINT NOT NULL,
    status          VARCHAR(32) NOT NULL DEFAULT 'NOT_STARTED',
    started_at      TIMESTAMP NULL,
    submitted_at    TIMESTAMP NULL,
    duration_seconds INT NOT NULL,
    created_at      TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT fk_att_as FOREIGN KEY (assessment_id) REFERENCES assessments (id),
    CONSTRAINT fk_att_app FOREIGN KEY (application_id) REFERENCES applications (id)
);

CREATE TABLE IF NOT EXISTS attempt_answers (
    id           BIGINT PRIMARY KEY AUTO_INCREMENT,
    attempt_id   BIGINT NOT NULL,
    question_id  BIGINT NOT NULL,
    option_id    BIGINT NULL,
    answer_text  TEXT NULL,
    CONSTRAINT fk_aa_att FOREIGN KEY (attempt_id) REFERENCES attempts (id),
    CONSTRAINT fk_aa_q FOREIGN KEY (question_id) REFERENCES questions (id)
);

CREATE TABLE IF NOT EXISTS coding_submissions (
    id                  BIGINT PRIMARY KEY AUTO_INCREMENT,
    attempt_id          BIGINT NOT NULL,
    coding_problem_id   BIGINT NOT NULL,
    language            VARCHAR(32) NOT NULL,
    source_code         LONGTEXT NOT NULL,
    status              VARCHAR(32) NOT NULL DEFAULT 'QUEUED',
    result_json         JSON NULL,
    created_at          TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT fk_cs_att FOREIGN KEY (attempt_id) REFERENCES attempts (id),
    CONSTRAINT fk_cs_cp FOREIGN KEY (coding_problem_id) REFERENCES coding_problems (id)
);

CREATE TABLE IF NOT EXISTS attempt_scores (
    id           BIGINT PRIMARY KEY AUTO_INCREMENT,
    attempt_id   BIGINT NOT NULL,
    total_score  DECIMAL(5,2) NOT NULL,
    breakdown_json JSON NULL,
    graded_at    TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT fk_ascore_att FOREIGN KEY (attempt_id) REFERENCES attempts (id),
    UNIQUE KEY uk_ascore_att (attempt_id)
);

CREATE TABLE IF NOT EXISTS proctor_events (
    id           BIGINT PRIMARY KEY AUTO_INCREMENT,
    attempt_id   BIGINT NOT NULL,
    event_type   VARCHAR(64) NOT NULL,
    payload_json JSON NULL,
    created_at   TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT fk_pe_att FOREIGN KEY (attempt_id) REFERENCES attempts (id)
);

CREATE TABLE IF NOT EXISTS proctor_reports (
    id           BIGINT PRIMARY KEY AUTO_INCREMENT,
    attempt_id   BIGINT NOT NULL,
    risk_score   DECIMAL(5,2) NOT NULL,
    summary_json JSON NULL,
    created_at   TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT fk_pr_att FOREIGN KEY (attempt_id) REFERENCES attempts (id),
    UNIQUE KEY uk_pr_att (attempt_id)
);

-- Interview extras
CREATE TABLE IF NOT EXISTS interview_answer_analyses (
    id           BIGINT PRIMARY KEY AUTO_INCREMENT,
    answer_id    BIGINT NOT NULL,
    analysis_json JSON NOT NULL,
    model_version VARCHAR(64) NULL,
    created_at   TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT fk_iaa_ans FOREIGN KEY (answer_id) REFERENCES interview_answers (id),
    UNIQUE KEY uk_iaa_ans (answer_id)
);

CREATE TABLE IF NOT EXISTS interview_feedbacks (
    id            BIGINT PRIMARY KEY AUTO_INCREMENT,
    interview_id  BIGINT NOT NULL,
    content       TEXT NOT NULL,
    shared_with_candidate BOOLEAN NOT NULL DEFAULT FALSE,
    created_at    TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT fk_if_int FOREIGN KEY (interview_id) REFERENCES interviews (id),
    UNIQUE KEY uk_if_int (interview_id)
);

CREATE TABLE IF NOT EXISTS interview_schedules (
    id              BIGINT PRIMARY KEY AUTO_INCREMENT,
    application_id  BIGINT NOT NULL,
    interview_id    BIGINT NULL,
    starts_at       TIMESTAMP NOT NULL,
    ends_at         TIMESTAMP NOT NULL,
    timezone        VARCHAR(64) NOT NULL DEFAULT 'UTC',
    status          VARCHAR(32) NOT NULL DEFAULT 'PROPOSED',
    location_or_url VARCHAR(512) NULL,
    created_by      BIGINT NOT NULL,
    created_at      TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT fk_isched_app FOREIGN KEY (application_id) REFERENCES applications (id)
);

CREATE TABLE IF NOT EXISTS notifications (
    id           BIGINT PRIMARY KEY AUTO_INCREMENT,
    user_id      BIGINT NOT NULL,
    type         VARCHAR(64) NOT NULL,
    title        VARCHAR(255) NOT NULL,
    body         TEXT NULL,
    payload_json JSON NULL,
    read_at      TIMESTAMP NULL,
    created_at   TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT fk_notif_user FOREIGN KEY (user_id) REFERENCES users (id)
);

CREATE TABLE IF NOT EXISTS email_outbox (
    id           BIGINT PRIMARY KEY AUTO_INCREMENT,
    to_email     VARCHAR(255) NOT NULL,
    subject      VARCHAR(255) NOT NULL,
    body         TEXT NOT NULL,
    status       VARCHAR(32) NOT NULL DEFAULT 'PENDING',
    attempts     INT NOT NULL DEFAULT 0,
    created_at   TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    sent_at      TIMESTAMP NULL
);

-- Practice
CREATE TABLE IF NOT EXISTS practice_sessions (
    id           BIGINT PRIMARY KEY AUTO_INCREMENT,
    candidate_id BIGINT NOT NULL,
    topic        VARCHAR(255) NULL,
    status       VARCHAR(32) NOT NULL DEFAULT 'CREATED',
    created_at   TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT fk_ps_user FOREIGN KEY (candidate_id) REFERENCES users (id)
);

CREATE TABLE IF NOT EXISTS practice_answers (
    id           BIGINT PRIMARY KEY AUTO_INCREMENT,
    session_id   BIGINT NOT NULL,
    question_text TEXT NOT NULL,
    answer_text  TEXT NULL,
    audio_url    VARCHAR(512) NULL,
    created_at   TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT fk_pa_ps FOREIGN KEY (session_id) REFERENCES practice_sessions (id)
);

CREATE TABLE IF NOT EXISTS practice_feedbacks (
    id           BIGINT PRIMARY KEY AUTO_INCREMENT,
    session_id   BIGINT NOT NULL,
    content      TEXT NOT NULL,
    score        DECIMAL(5,2) NULL,
    created_at   TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT fk_pf_ps FOREIGN KEY (session_id) REFERENCES practice_sessions (id),
    UNIQUE KEY uk_pf_ps (session_id)
);

-- Job publishing columns
ALTER TABLE jobs ADD COLUMN published_at TIMESTAMP NULL;
ALTER TABLE jobs ADD COLUMN deleted_at TIMESTAMP NULL;

ALTER TABLE cvs
    ADD COLUMN application_id BIGINT NULL;

-- -------------------------------------------------------------------------
-- [03/56] Migration: V3__ranking_configuration.sql
-- -------------------------------------------------------------------------

CREATE TABLE ranking_configs (
    job_id BIGINT PRIMARY KEY,
    config_json JSON NOT NULL,
    revision BIGINT NOT NULL DEFAULT 1,
    CONSTRAINT fk_rank_config_job FOREIGN KEY (job_id) REFERENCES jobs(id)
);
CREATE TABLE ranking_sources (
    application_id BIGINT PRIMARY KEY,
    cv_id BIGINT NULL,
    attempt_id BIGINT NULL,
    interview_id BIGINT NULL,
    CONSTRAINT fk_rank_source_app FOREIGN KEY (application_id) REFERENCES applications(id),
    CONSTRAINT fk_rank_source_cv FOREIGN KEY (cv_id) REFERENCES cvs(id),
    CONSTRAINT fk_rank_source_attempt FOREIGN KEY (attempt_id) REFERENCES attempts(id),
    CONSTRAINT fk_rank_source_interview FOREIGN KEY (interview_id) REFERENCES interviews(id)
);

-- -------------------------------------------------------------------------
-- [04/56] Migration: V4__member_invitations.sql
-- -------------------------------------------------------------------------

CREATE TABLE member_invitations (
    id          BIGINT PRIMARY KEY AUTO_INCREMENT,
    email       VARCHAR(255) NOT NULL,
    full_name   VARCHAR(255) NOT NULL,
    role        VARCHAR(32)  NOT NULL,
    token_hash  VARCHAR(64)  NOT NULL,
    status      VARCHAR(32)  NOT NULL DEFAULT 'PENDING',
    expires_at  TIMESTAMP    NOT NULL,
    created_at  TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at  TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    UNIQUE KEY uk_member_invitations_token_hash (token_hash)
);

-- -------------------------------------------------------------------------
-- [05/56] Migration: V5__cv_screening_pipeline.sql
-- -------------------------------------------------------------------------

-- CV screening operations. Idempotent so a previous failed apply can be retried.
-- Do not use a second TIMESTAMP ... ON UPDATE CURRENT_TIMESTAMP (MySQL 5.7 rejects it).

SET @db := DATABASE();

SET @exists := (SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = @db AND TABLE_NAME = 'cvs' AND COLUMN_NAME = 'mime_type');
SET @sql := IF(@exists = 0, 'ALTER TABLE cvs ADD COLUMN mime_type VARCHAR(128) NULL', 'SELECT 1');
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

SET @exists := (SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = @db AND TABLE_NAME = 'cvs' AND COLUMN_NAME = 'file_size');
SET @sql := IF(@exists = 0, 'ALTER TABLE cvs ADD COLUMN file_size BIGINT NULL', 'SELECT 1');
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

SET @exists := (SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = @db AND TABLE_NAME = 'cvs' AND COLUMN_NAME = 'checksum_sha256');
SET @sql := IF(@exists = 0, 'ALTER TABLE cvs ADD COLUMN checksum_sha256 CHAR(64) NULL', 'SELECT 1');
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

SET @exists := (SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = @db AND TABLE_NAME = 'cvs' AND COLUMN_NAME = 'storage_key');
SET @sql := IF(@exists = 0, 'ALTER TABLE cvs ADD COLUMN storage_key VARCHAR(512) NULL', 'SELECT 1');
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

SET @exists := (SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = @db AND TABLE_NAME = 'cvs' AND COLUMN_NAME = 'error_code');
SET @sql := IF(@exists = 0, 'ALTER TABLE cvs ADD COLUMN error_code VARCHAR(64) NULL', 'SELECT 1');
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

SET @exists := (SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = @db AND TABLE_NAME = 'cvs' AND COLUMN_NAME = 'error_message');
SET @sql := IF(@exists = 0, 'ALTER TABLE cvs ADD COLUMN error_message VARCHAR(512) NULL', 'SELECT 1');
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

SET @exists := (SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = @db AND TABLE_NAME = 'cv_documents' AND COLUMN_NAME = 'parser_version');
SET @sql := IF(@exists = 0, 'ALTER TABLE cv_documents ADD COLUMN parser_version VARCHAR(64) NULL', 'SELECT 1');
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

SET @exists := (SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = @db AND TABLE_NAME = 'cv_documents' AND COLUMN_NAME = 'ocr_used');
SET @sql := IF(@exists = 0, 'ALTER TABLE cv_documents ADD COLUMN ocr_used BOOLEAN NOT NULL DEFAULT FALSE', 'SELECT 1');
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

SET @exists := (SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = @db AND TABLE_NAME = 'cv_extractions' AND COLUMN_NAME = 'prompt_version');
SET @sql := IF(@exists = 0, 'ALTER TABLE cv_extractions ADD COLUMN prompt_version VARCHAR(64) NULL', 'SELECT 1');
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

SET @exists := (SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = @db AND TABLE_NAME = 'cv_extractions' AND COLUMN_NAME = 'updated_at');
SET @sql := IF(@exists = 0, 'ALTER TABLE cv_extractions ADD COLUMN updated_at DATETIME NULL', 'SELECT 1');
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

SET @exists := (SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = @db AND TABLE_NAME = 'cv_analyses' AND COLUMN_NAME = 'prompt_version');
SET @sql := IF(@exists = 0, 'ALTER TABLE cv_analyses ADD COLUMN prompt_version VARCHAR(64) NULL', 'SELECT 1');
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

SET @exists := (SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = @db AND TABLE_NAME = 'skills' AND COLUMN_NAME = 'aliases_json');
SET @sql := IF(@exists = 0, 'ALTER TABLE skills ADD COLUMN aliases_json JSON NULL', 'SELECT 1');
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

-- -------------------------------------------------------------------------
-- [06/56] Migration: V6__job_management.sql
-- -------------------------------------------------------------------------

-- Job recruitment fields used by recruiter management and public career pages.

ALTER TABLE jobs
    ADD COLUMN department VARCHAR(128) NULL,
    ADD COLUMN work_mode VARCHAR(32) NULL,
    ADD COLUMN headcount INT NULL,
    ADD COLUMN deadline DATE NULL,
    ADD COLUMN salary_min DECIMAL(12, 2) NULL,
    ADD COLUMN salary_max DECIMAL(12, 2) NULL,
    ADD COLUMN salary_currency VARCHAR(8) NULL,
    ADD COLUMN salary_visible BOOLEAN NOT NULL DEFAULT TRUE,
    ADD COLUMN responsibilities TEXT NULL,
    ADD COLUMN benefits TEXT NULL,
    ADD COLUMN min_years_experience DECIMAL(4, 1) NULL,
    ADD COLUMN education_level VARCHAR(64) NULL,
    ADD COLUMN paused_at TIMESTAMP NULL;

-- -------------------------------------------------------------------------
-- [07/56] Migration: V7__application_management.sql
-- -------------------------------------------------------------------------

ALTER TABLE applications
    ADD COLUMN referral_code VARCHAR(64) NULL,
    ADD COLUMN tags VARCHAR(512) NULL,
    ADD COLUMN assignee_id BIGINT NULL,
    ADD COLUMN archived_at TIMESTAMP NULL,
    ADD COLUMN reject_reason TEXT NULL,
    ADD COLUMN withdrawn_at TIMESTAMP NULL,
    ADD CONSTRAINT fk_app_assignee FOREIGN KEY (assignee_id) REFERENCES users (id);

CREATE INDEX idx_app_job_status ON applications (job_id, status);
CREATE INDEX idx_app_archived ON applications (job_id, archived_at);

ALTER TABLE cvs
    ADD COLUMN retain_until TIMESTAMP NULL;

UPDATE cvs SET retain_until = DATE_ADD(created_at, INTERVAL 24 MONTH) WHERE retain_until IS NULL;

-- -------------------------------------------------------------------------
-- [08/56] Migration: V8__cv_job_optional.sql
-- -------------------------------------------------------------------------

ALTER TABLE cvs
    MODIFY job_id BIGINT NULL;

-- -------------------------------------------------------------------------
-- [09/56] Migration: V9__recruiter_analytics.sql
-- -------------------------------------------------------------------------

CREATE TABLE job_recruiter_assignments (
    id              BIGINT PRIMARY KEY AUTO_INCREMENT,
    job_id          BIGINT      NOT NULL,
    recruiter_id    BIGINT      NOT NULL,
    assignment_role VARCHAR(32) NOT NULL DEFAULT 'OWNER',
    assigned_at     TIMESTAMP   NOT NULL DEFAULT CURRENT_TIMESTAMP,
    unassigned_at   TIMESTAMP   NULL,
    created_by      BIGINT      NULL,
    CONSTRAINT fk_jra_job FOREIGN KEY (job_id) REFERENCES jobs (id),
    CONSTRAINT fk_jra_recruiter FOREIGN KEY (recruiter_id) REFERENCES users (id),
    UNIQUE KEY uk_jra_job_recruiter (job_id, recruiter_id),
    INDEX idx_jra_recruiter_active (recruiter_id, unassigned_at)
);

INSERT INTO job_recruiter_assignments (job_id, recruiter_id, assignment_role, created_by)
SELECT id, created_by, 'OWNER', created_by FROM jobs;

CREATE TABLE recruitment_sla_policies (
    id                  BIGINT PRIMARY KEY AUTO_INCREMENT,
    job_id              BIGINT      NULL,
    stage_id            BIGINT      NULL,
    application_status  VARCHAR(32) NOT NULL,
    threshold_minutes   INT         NOT NULL,
    active              BOOLEAN     NOT NULL DEFAULT TRUE,
    created_at          TIMESTAMP   NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at          TIMESTAMP   NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    CONSTRAINT fk_sla_job FOREIGN KEY (job_id) REFERENCES jobs (id),
    CONSTRAINT fk_sla_stage FOREIGN KEY (stage_id) REFERENCES recruitment_stages (id),
    INDEX idx_sla_lookup (job_id, stage_id, application_status, active)
);

INSERT INTO recruitment_sla_policies (application_status, threshold_minutes) VALUES
    ('NEW', 1440), ('IN_REVIEW', 1440), ('ASSESSMENT', 2880),
    ('INTERVIEW', 1440), ('OFFER', 1440);

CREATE TABLE offers (
    id              BIGINT PRIMARY KEY AUTO_INCREMENT,
    application_id  BIGINT       NOT NULL,
    status          VARCHAR(32)  NOT NULL DEFAULT 'DRAFT',
    offered_at      TIMESTAMP    NULL,
    expires_at      TIMESTAMP    NULL,
    accepted_at     TIMESTAMP    NULL,
    declined_at     TIMESTAMP    NULL,
    withdrawn_at    TIMESTAMP    NULL,
    created_by      BIGINT       NOT NULL,
    created_at      TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at      TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    CONSTRAINT fk_offer_application FOREIGN KEY (application_id) REFERENCES applications (id),
    CONSTRAINT fk_offer_creator FOREIGN KEY (created_by) REFERENCES users (id),
    INDEX idx_offer_status_date (status, offered_at)
);

ALTER TABLE attempts
    ADD COLUMN review_status VARCHAR(32) NOT NULL DEFAULT 'NOT_REQUIRED',
    ADD COLUMN reviewed_by BIGINT NULL,
    ADD COLUMN reviewed_at TIMESTAMP NULL,
    ADD COLUMN review_note TEXT NULL,
    ADD CONSTRAINT fk_attempt_reviewer FOREIGN KEY (reviewed_by) REFERENCES users (id);

CREATE TABLE candidate_quality_snapshots (
    id              BIGINT PRIMARY KEY AUTO_INCREMENT,
    application_id  BIGINT         NOT NULL,
    score           DECIMAL(5,2)   NOT NULL,
    components_json JSON           NULL,
    model_version   VARCHAR(64)    NULL,
    calculated_at   TIMESTAMP      NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT fk_cqs_application FOREIGN KEY (application_id) REFERENCES applications (id),
    INDEX idx_cqs_application_date (application_id, calculated_at)
);

INSERT INTO candidate_quality_snapshots (application_id, score, model_version, calculated_at)
SELECT application_id, overall, ranking_version, updated_at FROM overall_scores;

CREATE TABLE analytics_targets (
    id                  BIGINT PRIMARY KEY AUTO_INCREMENT,
    metric_code         VARCHAR(64)   NOT NULL,
    target_value        DECIMAL(12,2) NOT NULL,
    comparison_operator VARCHAR(8)    NOT NULL,
    effective_from      TIMESTAMP     NOT NULL DEFAULT CURRENT_TIMESTAMP,
    effective_to        TIMESTAMP     NULL,
    created_at          TIMESTAMP     NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at          TIMESTAMP     NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    INDEX idx_target_effective (metric_code, effective_from, effective_to)
);

INSERT INTO analytics_targets (metric_code, target_value, comparison_operator) VALUES
    ('TIME_TO_SHORTLIST_DAYS', 3, 'LTE'),
    ('RESPONSE_TIME_HOURS', 24, 'LTE'),
    ('OFFER_ACCEPTANCE_PERCENT', 75, 'GTE'),
    ('HIRE_RATE_PERCENT', 14.8, 'GTE');

CREATE INDEX idx_app_assignee_created ON applications (assignee_id, created_at);
CREATE INDEX idx_app_source_created ON applications (source, created_at);
CREATE INDEX idx_history_status_created ON application_status_history (to_status, created_at);
CREATE INDEX idx_schedule_status_start ON interview_schedules (status, starts_at);

-- -------------------------------------------------------------------------
-- [10/56] Migration: V10__role_permissions.sql
-- -------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS role_permissions (
    id           BIGINT PRIMARY KEY AUTO_INCREMENT,
    `role`       VARCHAR(32)  NOT NULL,
    feature_code VARCHAR(64)  NOT NULL,
    created_at   TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at   TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    UNIQUE KEY uk_role_permissions_role_feature (`role`, feature_code)
);

INSERT IGNORE INTO role_permissions (`role`, feature_code)
SELECT v.`role`, v.feature_code
FROM (
    SELECT 'HR' AS `role`, 'DASHBOARD' AS feature_code
    UNION ALL SELECT 'HR', 'JOBS'
    UNION ALL SELECT 'HR', 'APPLICANTS'
    UNION ALL SELECT 'HR', 'CV_SCREENING'
    UNION ALL SELECT 'HR', 'RANKING'
    UNION ALL SELECT 'HR', 'PIPELINE'
    UNION ALL SELECT 'HR', 'ANALYTICS'
    UNION ALL SELECT 'HR', 'ASSESSMENTS'
    UNION ALL SELECT 'HR', 'INTERVIEWS'
    UNION ALL SELECT 'HR', 'SCHEDULES'
    UNION ALL SELECT 'HR', 'NOTIFICATIONS'
    UNION ALL SELECT 'RECRUITER', 'DASHBOARD'
    UNION ALL SELECT 'RECRUITER', 'JOBS'
    UNION ALL SELECT 'RECRUITER', 'APPLICANTS'
    UNION ALL SELECT 'RECRUITER', 'CV_SCREENING'
    UNION ALL SELECT 'RECRUITER', 'RANKING'
    UNION ALL SELECT 'RECRUITER', 'PIPELINE'
    UNION ALL SELECT 'RECRUITER', 'ANALYTICS'
    UNION ALL SELECT 'RECRUITER', 'ASSESSMENTS'
    UNION ALL SELECT 'RECRUITER', 'INTERVIEWS'
    UNION ALL SELECT 'RECRUITER', 'SCHEDULES'
    UNION ALL SELECT 'RECRUITER', 'NOTIFICATIONS'
) v;

-- -------------------------------------------------------------------------
-- [11/56] Migration: V11__custom_roles.sql
-- -------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS roles (
    id         BIGINT PRIMARY KEY AUTO_INCREMENT,
    code       VARCHAR(64)  NOT NULL,
    name       VARCHAR(128) NOT NULL,
    workspace  VARCHAR(32)  NOT NULL,
    is_system  TINYINT(1)   NOT NULL DEFAULT 0,
    created_at TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    UNIQUE KEY uk_roles_code (code)
);

INSERT IGNORE INTO roles (code, name, workspace, is_system)
VALUES
    ('TENANT_ADMIN', 'Tenant Admin', 'ADMIN', 1),
    ('ADMIN', 'Admin', 'ADMIN', 1),
    ('HR', 'HR', 'RECRUITER', 1),
    ('RECRUITER', 'Recruiter', 'RECRUITER', 1),
    ('CANDIDATE', 'Candidate', 'CANDIDATE', 1);

ALTER TABLE users MODIFY COLUMN role VARCHAR(64) NOT NULL;
ALTER TABLE member_invitations MODIFY COLUMN role VARCHAR(64) NOT NULL;

-- Widen only when the table exists (half-migrated tenants).
SET @widen_role_permissions := IF(
    (SELECT COUNT(*) FROM information_schema.tables WHERE table_schema = DATABASE() AND table_name = 'role_permissions') > 0,
    'ALTER TABLE role_permissions MODIFY COLUMN `role` VARCHAR(64) NOT NULL',
    'SELECT 1');
PREPARE stmt FROM @widen_role_permissions;
EXECUTE stmt;
DEALLOCATE PREPARE stmt;

-- -------------------------------------------------------------------------
-- [12/56] Migration: V12__preserve_legacy_assessment_interview_schema.sql
-- -------------------------------------------------------------------------

-- V12: Align the legacy schema with the current assessment/interview entities.
-- V9 is reserved for recruiter analytics in existing tenant histories.
-- Preserve legacy rows; conversion into the new model requires a separate review.

-- ---------------------------------------------------------------------------
-- 1) Detach ranking_sources FKs that point at old attempt/interview tables
-- ---------------------------------------------------------------------------
ALTER TABLE ranking_sources DROP FOREIGN KEY fk_rank_source_attempt;
ALTER TABLE ranking_sources DROP FOREIGN KEY fk_rank_source_interview;

-- ---------------------------------------------------------------------------
-- 2) Archive legacy AI-interview child tables
-- ---------------------------------------------------------------------------
RENAME TABLE `interview_answer_analyses` TO `legacy_v12_interview_answer_analyses`;
RENAME TABLE `interview_answers` TO `legacy_v12_interview_answers`;
RENAME TABLE `interview_questions` TO `legacy_v12_interview_questions`;
RENAME TABLE `interview_scores` TO `legacy_v12_interview_scores`;
RENAME TABLE `interview_feedbacks` TO `legacy_v12_interview_feedbacks`;

-- ---------------------------------------------------------------------------
-- 3) Archive legacy assessment tables before creating the current model
-- ---------------------------------------------------------------------------
ALTER TABLE coding_submissions DROP FOREIGN KEY fk_cs_att;
ALTER TABLE coding_submissions DROP FOREIGN KEY fk_cs_cp;
ALTER TABLE proctor_events DROP FOREIGN KEY fk_pe_att;
ALTER TABLE proctor_reports DROP FOREIGN KEY fk_pr_att;
ALTER TABLE attempt_answers DROP FOREIGN KEY fk_aa_att;
ALTER TABLE attempt_answers DROP FOREIGN KEY fk_aa_q;
ALTER TABLE attempt_scores DROP FOREIGN KEY fk_ascore_att;
ALTER TABLE attempts DROP FOREIGN KEY fk_att_as;
ALTER TABLE attempts DROP FOREIGN KEY fk_att_app;
ALTER TABLE questions DROP FOREIGN KEY fk_q_as;
ALTER TABLE question_options DROP FOREIGN KEY fk_qo_q;
ALTER TABLE coding_problems DROP FOREIGN KEY fk_cp_as;
ALTER TABLE test_cases DROP FOREIGN KEY fk_tc_cp;

RENAME TABLE `attempt_scores` TO `legacy_v12_attempt_scores`;
RENAME TABLE `attempt_answers` TO `legacy_v12_attempt_answers`;
RENAME TABLE `coding_submissions` TO `legacy_v12_coding_submissions`;
RENAME TABLE `proctor_events` TO `legacy_v12_proctor_events`;
RENAME TABLE `proctor_reports` TO `legacy_v12_proctor_reports`;
RENAME TABLE `attempts` TO `legacy_v12_attempts`;
RENAME TABLE `question_options` TO `legacy_v12_question_options`;
RENAME TABLE `test_cases` TO `legacy_v12_test_cases`;
RENAME TABLE `coding_problems` TO `legacy_v12_coding_problems`;
RENAME TABLE `questions` TO `legacy_v12_questions`;
RENAME TABLE `assessments` TO `legacy_v12_assessments`;

-- ---------------------------------------------------------------------------
-- 4) Rebuild Test module tables
-- ---------------------------------------------------------------------------
CREATE TABLE tests (
    id               BIGINT PRIMARY KEY AUTO_INCREMENT,
    job_id           BIGINT NOT NULL,
    title            VARCHAR(255) NOT NULL,
    description      TEXT NULL,
    duration_minutes INT NOT NULL,
    passing_score    DECIMAL(10,2) NULL,
    status           VARCHAR(32) NOT NULL DEFAULT 'DRAFT',
    created_at       TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT fk_tests_job FOREIGN KEY (job_id) REFERENCES jobs (id)
);

CREATE TABLE questions (
    id             BIGINT PRIMARY KEY AUTO_INCREMENT,
    test_id        BIGINT NOT NULL,
    question_text  TEXT NOT NULL,
    question_type  VARCHAR(32) NOT NULL,
    points         INT NOT NULL DEFAULT 1,
    question_order INT NOT NULL DEFAULT 0,
    CONSTRAINT fk_questions_test FOREIGN KEY (test_id) REFERENCES tests (id)
);

CREATE TABLE options (
    id           BIGINT PRIMARY KEY AUTO_INCREMENT,
    question_id  BIGINT NOT NULL,
    option_text  TEXT NOT NULL,
    is_correct   BOOLEAN NOT NULL DEFAULT FALSE,
    CONSTRAINT fk_options_question FOREIGN KEY (question_id) REFERENCES questions (id)
);

CREATE TABLE submissions (
    id              BIGINT PRIMARY KEY AUTO_INCREMENT,
    test_id         BIGINT NOT NULL,
    candidate_id    BIGINT NOT NULL,
    application_id  BIGINT NOT NULL,
    started_at      TIMESTAMP NULL,
    submitted_at    TIMESTAMP NULL,
    score           DECIMAL(10,2) NULL,
    notes           TEXT NULL,
    status          VARCHAR(32) NOT NULL DEFAULT 'NOT_STARTED',
    created_at      TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT fk_submissions_test FOREIGN KEY (test_id) REFERENCES tests (id),
    CONSTRAINT fk_submissions_candidate FOREIGN KEY (candidate_id) REFERENCES users (id),
    CONSTRAINT fk_submissions_application FOREIGN KEY (application_id) REFERENCES applications (id)
);

CREATE TABLE answers (
    id                  BIGINT PRIMARY KEY AUTO_INCREMENT,
    submission_id       BIGINT NOT NULL,
    question_id         BIGINT NOT NULL,
    selected_option_id  BIGINT NULL,
    answer_text         TEXT NULL,
    is_correct          BOOLEAN NULL,
    score               DECIMAL(10,2) NULL,
    CONSTRAINT fk_answers_submission FOREIGN KEY (submission_id) REFERENCES submissions (id),
    CONSTRAINT fk_answers_question FOREIGN KEY (question_id) REFERENCES questions (id),
    CONSTRAINT fk_answers_option FOREIGN KEY (selected_option_id) REFERENCES options (id)
);

CREATE TABLE coding_problems (
    id              BIGINT PRIMARY KEY AUTO_INCREMENT,
    test_id         BIGINT NOT NULL,
    title           VARCHAR(255) NOT NULL,
    prompt          TEXT NOT NULL,
    time_limit_ms   INT NOT NULL DEFAULT 2000,
    memory_mb       INT NOT NULL DEFAULT 256,
    CONSTRAINT fk_cp_test FOREIGN KEY (test_id) REFERENCES tests (id)
);

CREATE TABLE test_cases (
    id                  BIGINT PRIMARY KEY AUTO_INCREMENT,
    coding_problem_id   BIGINT NOT NULL,
    input_data          TEXT NOT NULL,
    expected_output     TEXT NOT NULL,
    is_sample           BOOLEAN NOT NULL DEFAULT FALSE,
    weight              DECIMAL(5,2) NOT NULL DEFAULT 1,
    CONSTRAINT fk_tc_cp FOREIGN KEY (coding_problem_id) REFERENCES coding_problems (id)
);

CREATE TABLE coding_submissions (
    id                  BIGINT PRIMARY KEY AUTO_INCREMENT,
    submission_id       BIGINT NOT NULL,
    coding_problem_id   BIGINT NOT NULL,
    language            VARCHAR(32) NOT NULL,
    source_code         LONGTEXT NOT NULL,
    status              VARCHAR(32) NOT NULL DEFAULT 'QUEUED',
    result_json         JSON NULL,
    created_at          TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT fk_cs_submission FOREIGN KEY (submission_id) REFERENCES submissions (id),
    CONSTRAINT fk_cs_cp FOREIGN KEY (coding_problem_id) REFERENCES coding_problems (id)
);

CREATE TABLE proctor_events (
    id             BIGINT PRIMARY KEY AUTO_INCREMENT,
    submission_id  BIGINT NOT NULL,
    event_type     VARCHAR(64) NOT NULL,
    payload_json   JSON NULL,
    created_at     TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT fk_pe_submission FOREIGN KEY (submission_id) REFERENCES submissions (id)
);

CREATE TABLE proctor_reports (
    id             BIGINT PRIMARY KEY AUTO_INCREMENT,
    submission_id  BIGINT NOT NULL,
    risk_score     DECIMAL(5,2) NOT NULL,
    summary_json   JSON NULL,
    created_at     TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT fk_pr_submission FOREIGN KEY (submission_id) REFERENCES submissions (id),
    UNIQUE KEY uk_pr_submission (submission_id)
);

-- ---------------------------------------------------------------------------
-- 5) Rebuild interviews as direct (human) interviews
-- ---------------------------------------------------------------------------
ALTER TABLE interview_schedules DROP FOREIGN KEY fk_isched_app;
RENAME TABLE `interview_schedules` TO `legacy_v12_interview_schedules`;
RENAME TABLE `interviews` TO `legacy_v12_interviews`;

CREATE TABLE interviews (
    id              BIGINT PRIMARY KEY AUTO_INCREMENT,
    application_id  BIGINT NOT NULL,
    interview_type  VARCHAR(64) NOT NULL,
    mode            VARCHAR(64) NOT NULL,
    status          VARCHAR(32) NOT NULL DEFAULT 'CREATED',
    created_at      TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at      TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    CONSTRAINT fk_interviews_application FOREIGN KEY (application_id) REFERENCES applications (id)
);

CREATE TABLE interview_schedules (
    id               BIGINT PRIMARY KEY AUTO_INCREMENT,
    interview_id     BIGINT NOT NULL,
    scheduled_start  TIMESTAMP NOT NULL,
    scheduled_end    TIMESTAMP NOT NULL,
    location         VARCHAR(255) NULL,
    meeting_url      VARCHAR(512) NULL,
    status           VARCHAR(32) NOT NULL DEFAULT 'PROPOSED',
    CONSTRAINT fk_isched_interview FOREIGN KEY (interview_id) REFERENCES interviews (id)
);

CREATE TABLE interview_participants (
    interview_id      BIGINT NOT NULL,
    user_id           BIGINT NOT NULL,
    participant_role  VARCHAR(64) NOT NULL,
    joined_at         TIMESTAMP NULL,
    PRIMARY KEY (interview_id, user_id),
    CONSTRAINT fk_ip_interview FOREIGN KEY (interview_id) REFERENCES interviews (id),
    CONSTRAINT fk_ip_user FOREIGN KEY (user_id) REFERENCES users (id)
);

CREATE TABLE interview_security_settings (
    id                       BIGINT PRIMARY KEY AUTO_INCREMENT,
    interview_id             BIGINT NOT NULL,
    camera_required          BOOLEAN NOT NULL DEFAULT FALSE,
    microphone_required      BOOLEAN NOT NULL DEFAULT FALSE,
    screen_share_required    BOOLEAN NOT NULL DEFAULT FALSE,
    fullscreen_required      BOOLEAN NOT NULL DEFAULT FALSE,
    browser_restriction      BOOLEAN NOT NULL DEFAULT FALSE,
    created_at               TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at               TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    CONSTRAINT fk_iss_interview FOREIGN KEY (interview_id) REFERENCES interviews (id),
    UNIQUE KEY uk_iss_interview (interview_id)
);

CREATE TABLE interview_evaluations (
    id                   BIGINT PRIMARY KEY AUTO_INCREMENT,
    interview_id         BIGINT NOT NULL,
    evaluator_id         BIGINT NOT NULL,
    technical_score      DECIMAL(10,2) NULL,
    communication_score  DECIMAL(10,2) NULL,
    culture_score        DECIMAL(10,2) NULL,
    overall_score        DECIMAL(10,2) NULL,
    comments             TEXT NULL,
    recommendation       VARCHAR(64) NULL,
    created_at           TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT fk_ie_interview FOREIGN KEY (interview_id) REFERENCES interviews (id),
    CONSTRAINT fk_ie_evaluator FOREIGN KEY (evaluator_id) REFERENCES users (id)
);

-- ---------------------------------------------------------------------------
-- 6) AI Interview module
-- ---------------------------------------------------------------------------
CREATE TABLE ai_interviews (
    id                 BIGINT PRIMARY KEY AUTO_INCREMENT,
    application_id     BIGINT NOT NULL,
    workflow_stage_id  BIGINT NULL,
    started_at         TIMESTAMP NULL,
    completed_at       TIMESTAMP NULL,
    overall_score      DECIMAL(10,2) NULL,
    status             VARCHAR(32) NOT NULL DEFAULT 'CREATED',
    created_at         TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT fk_ai_int_application FOREIGN KEY (application_id) REFERENCES applications (id),
    CONSTRAINT fk_ai_int_stage FOREIGN KEY (workflow_stage_id) REFERENCES recruitment_stages (id)
);

CREATE TABLE ai_questions (
    id              BIGINT PRIMARY KEY AUTO_INCREMENT,
    ai_interview_id BIGINT NOT NULL,
    question_text   TEXT NOT NULL,
    question_type   VARCHAR(32) NOT NULL,
    question_order  INT NOT NULL DEFAULT 0,
    created_at      TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT fk_ai_q_interview FOREIGN KEY (ai_interview_id) REFERENCES ai_interviews (id)
);

CREATE TABLE ai_answers (
    id               BIGINT PRIMARY KEY AUTO_INCREMENT,
    ai_question_id   BIGINT NOT NULL,
    answer_text      TEXT NULL,
    answer_duration  INT NULL,
    answered_at      TIMESTAMP NULL,
    CONSTRAINT fk_ai_a_question FOREIGN KEY (ai_question_id) REFERENCES ai_questions (id),
    UNIQUE KEY uk_ai_a_question (ai_question_id)
);

CREATE TABLE ai_feedbacks (
    id             BIGINT PRIMARY KEY AUTO_INCREMENT,
    ai_answer_id   BIGINT NOT NULL,
    score          DECIMAL(10,2) NULL,
    feedback_text  TEXT NULL,
    strengths      TEXT NULL,
    weaknesses     TEXT NULL,
    created_at     TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT fk_ai_f_answer FOREIGN KEY (ai_answer_id) REFERENCES ai_answers (id),
    UNIQUE KEY uk_ai_f_answer (ai_answer_id)
);

-- ---------------------------------------------------------------------------
-- 7) Practice alignment
-- ---------------------------------------------------------------------------
ALTER TABLE practice_feedbacks DROP FOREIGN KEY fk_pf_ps;
RENAME TABLE `practice_feedbacks` TO `legacy_v12_practice_feedbacks`;

ALTER TABLE practice_sessions
    ADD COLUMN started_at TIMESTAMP NULL AFTER topic,
    ADD COLUMN completed_at TIMESTAMP NULL AFTER started_at,
    ADD COLUMN overall_score DECIMAL(10,2) NULL AFTER completed_at;

ALTER TABLE practice_answers
    ADD COLUMN question_type VARCHAR(32) NULL AFTER question_text,
    ADD COLUMN question_order INT NULL AFTER question_type,
    ADD COLUMN answer_duration INT NULL AFTER answer_text,
    ADD COLUMN answered_at TIMESTAMP NULL AFTER audio_url;

CREATE TABLE practice_feedbacks (
    id                  BIGINT PRIMARY KEY AUTO_INCREMENT,
    practice_answer_id  BIGINT NOT NULL,
    score               DECIMAL(10,2) NULL,
    feedback_text       TEXT NULL,
    strengths           TEXT NULL,
    weaknesses          TEXT NULL,
    created_at          TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT fk_pf_answer FOREIGN KEY (practice_answer_id) REFERENCES practice_answers (id)
);

-- ---------------------------------------------------------------------------
-- 8) ranking_sources → submission / ai_interview
-- ---------------------------------------------------------------------------
ALTER TABLE ranking_sources
    CHANGE COLUMN attempt_id legacy_attempt_id BIGINT NULL,
    CHANGE COLUMN interview_id legacy_interview_id BIGINT NULL,
    ADD COLUMN submission_id BIGINT NULL,
    ADD COLUMN ai_interview_id BIGINT NULL;

-- Legacy source IDs are retained above; new sources start unselected.

ALTER TABLE ranking_sources
    ADD CONSTRAINT fk_rank_source_submission FOREIGN KEY (submission_id) REFERENCES submissions (id),
    ADD CONSTRAINT fk_rank_source_ai_interview FOREIGN KEY (ai_interview_id) REFERENCES ai_interviews (id);

-- -------------------------------------------------------------------------
-- [13/56] Migration: V13__assessment_authoring_metadata.sql
-- -------------------------------------------------------------------------

-- Enrich assessment authoring metadata used by recruiter Excel/UI flows.
-- difficulty/skill/explanation are persisted for staff; never required for candidate take-test.

ALTER TABLE tests
    ADD COLUMN created_by BIGINT NULL,
    ADD COLUMN updated_at TIMESTAMP NULL,
    ADD CONSTRAINT fk_tests_created_by FOREIGN KEY (created_by) REFERENCES users (id);

UPDATE tests SET updated_at = created_at WHERE updated_at IS NULL;

ALTER TABLE questions
    ADD COLUMN difficulty VARCHAR(16) NULL,
    ADD COLUMN skill VARCHAR(255) NULL,
    ADD COLUMN explanation TEXT NULL;

-- -------------------------------------------------------------------------
-- [14/56] Migration: V21__drop_legacy_assessment_interview_tables.sql
-- -------------------------------------------------------------------------

-- Retire V12 archives and their data. Current model FKs remain unchanged.
-- Drop children before parents; keep FOREIGN_KEY_CHECKS enabled so unexpected
-- incoming references stop the migration instead of leaving dangling FKs.
DROP TABLE IF EXISTS legacy_v12_interview_answer_analyses;
DROP TABLE IF EXISTS legacy_v12_interview_answers;
DROP TABLE IF EXISTS legacy_v12_interview_questions;
DROP TABLE IF EXISTS legacy_v12_interview_scores;
DROP TABLE IF EXISTS legacy_v12_interview_feedbacks;
DROP TABLE IF EXISTS legacy_v12_interview_schedules;
DROP TABLE IF EXISTS legacy_v12_interviews;
DROP TABLE IF EXISTS legacy_v12_attempt_scores;
DROP TABLE IF EXISTS legacy_v12_attempt_answers;
DROP TABLE IF EXISTS legacy_v12_coding_submissions;
DROP TABLE IF EXISTS legacy_v12_proctor_events;
DROP TABLE IF EXISTS legacy_v12_proctor_reports;
DROP TABLE IF EXISTS legacy_v12_attempts;
DROP TABLE IF EXISTS legacy_v12_question_options;
DROP TABLE IF EXISTS legacy_v12_test_cases;
DROP TABLE IF EXISTS legacy_v12_coding_problems;
DROP TABLE IF EXISTS legacy_v12_questions;
DROP TABLE IF EXISTS legacy_v12_assessments;
DROP TABLE IF EXISTS legacy_v12_practice_feedbacks;

-- These IDs reference discarded historical rows, not current model IDs.
-- Conditional DDL permits retry after a partially completed MySQL migration.
SET @drop_legacy_attempt = IF(EXISTS(
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = DATABASE() AND table_name = 'ranking_sources'
      AND column_name = 'legacy_attempt_id'
), 'ALTER TABLE ranking_sources DROP COLUMN legacy_attempt_id', 'SELECT 1');
PREPARE legacy_cleanup FROM @drop_legacy_attempt;
EXECUTE legacy_cleanup;
DEALLOCATE PREPARE legacy_cleanup;

SET @drop_legacy_interview = IF(EXISTS(
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = DATABASE() AND table_name = 'ranking_sources'
      AND column_name = 'legacy_interview_id'
), 'ALTER TABLE ranking_sources DROP COLUMN legacy_interview_id', 'SELECT 1');
PREPARE legacy_cleanup FROM @drop_legacy_interview;
EXECUTE legacy_cleanup;
DEALLOCATE PREPARE legacy_cleanup;

-- -------------------------------------------------------------------------
-- [15/56] Migration: V22__question_skills.sql
-- -------------------------------------------------------------------------

CREATE TABLE questionskills (
    question_id BIGINT NOT NULL,
    skill_id    BIGINT NOT NULL,
    PRIMARY KEY (question_id, skill_id),
    KEY idx_questionskills_skill (skill_id),
    CONSTRAINT fk_questionskills_question FOREIGN KEY (question_id)
        REFERENCES questions (id) ON DELETE CASCADE,
    CONSTRAINT fk_questionskills_skill FOREIGN KEY (skill_id)
        REFERENCES skills (id) ON DELETE CASCADE
);

-- -------------------------------------------------------------------------
-- [16/56] Migration: V23__assessment_multiple_answer_types.sql
-- -------------------------------------------------------------------------

-- Existing MCQ answers retain selected_option_id for backward compatibility.
CREATE TABLE answer_selected_options (
    answer_id BIGINT NOT NULL,
    option_id BIGINT NOT NULL,
    PRIMARY KEY (answer_id, option_id),
    KEY idx_answer_selected_options_option (option_id),
    CONSTRAINT fk_aso_answer FOREIGN KEY (answer_id) REFERENCES answers (id) ON DELETE CASCADE,
    CONSTRAINT fk_aso_option FOREIGN KEY (option_id) REFERENCES options (id)
);

-- -------------------------------------------------------------------------
-- [17/56] Migration: V24__assessment_authoring_metadata_compat.sql
-- -------------------------------------------------------------------------

-- Re-apply V13 assessment authoring columns for tenants whose V13 was a different
-- migration (e.g. ttqt: "job screening config"). Idempotent — no-op when already present.

SET @db := DATABASE();

SET @exists := (
    SELECT COUNT(*) FROM information_schema.COLUMNS
    WHERE TABLE_SCHEMA = @db AND TABLE_NAME = 'tests' AND COLUMN_NAME = 'created_by'
);
SET @sql := IF(
    @exists = 0,
    'ALTER TABLE tests ADD COLUMN created_by BIGINT NULL',
    'SELECT 1'
);
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

SET @exists := (
    SELECT COUNT(*) FROM information_schema.COLUMNS
    WHERE TABLE_SCHEMA = @db AND TABLE_NAME = 'tests' AND COLUMN_NAME = 'updated_at'
);
SET @sql := IF(
    @exists = 0,
    'ALTER TABLE tests ADD COLUMN updated_at TIMESTAMP NULL',
    'SELECT 1'
);
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

SET @exists := (
    SELECT COUNT(*) FROM information_schema.TABLE_CONSTRAINTS
    WHERE TABLE_SCHEMA = @db AND TABLE_NAME = 'tests' AND CONSTRAINT_NAME = 'fk_tests_created_by'
);
SET @sql := IF(
    @exists = 0,
    'ALTER TABLE tests ADD CONSTRAINT fk_tests_created_by FOREIGN KEY (created_by) REFERENCES users (id)',
    'SELECT 1'
);
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

UPDATE tests SET updated_at = created_at WHERE updated_at IS NULL;

SET @exists := (
    SELECT COUNT(*) FROM information_schema.COLUMNS
    WHERE TABLE_SCHEMA = @db AND TABLE_NAME = 'questions' AND COLUMN_NAME = 'difficulty'
);
SET @sql := IF(
    @exists = 0,
    'ALTER TABLE questions ADD COLUMN difficulty VARCHAR(16) NULL',
    'SELECT 1'
);
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

SET @exists := (
    SELECT COUNT(*) FROM information_schema.COLUMNS
    WHERE TABLE_SCHEMA = @db AND TABLE_NAME = 'questions' AND COLUMN_NAME = 'skill'
);
SET @sql := IF(
    @exists = 0,
    'ALTER TABLE questions ADD COLUMN skill VARCHAR(255) NULL',
    'SELECT 1'
);
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

SET @exists := (
    SELECT COUNT(*) FROM information_schema.COLUMNS
    WHERE TABLE_SCHEMA = @db AND TABLE_NAME = 'questions' AND COLUMN_NAME = 'explanation'
);
SET @sql := IF(
    @exists = 0,
    'ALTER TABLE questions ADD COLUMN explanation TEXT NULL',
    'SELECT 1'
);
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

-- -------------------------------------------------------------------------
-- [18/56] Migration: V25__ai_interview_workflow.sql
-- -------------------------------------------------------------------------

ALTER TABLE jobs
    ADD COLUMN ai_interview_enabled BOOLEAN NOT NULL DEFAULT FALSE,
    ADD COLUMN ai_interview_passing_score DECIMAL(5,2) NOT NULL DEFAULT 70.00,
    ADD COLUMN ai_interview_question_count INT NOT NULL DEFAULT 5,
    ADD COLUMN ai_interview_available_until TIMESTAMP NULL;

ALTER TABLE applications
    ADD COLUMN cv_screening_status VARCHAR(16) NOT NULL DEFAULT 'PENDING';

-- Only an actual screening verdict on the latest linked CV can backfill eligibility.
UPDATE applications a
JOIN cvs c ON c.application_id = a.id
JOIN match_scores m ON m.cv_id = c.id AND m.job_id = a.job_id
LEFT JOIN cvs newer ON newer.application_id = a.id AND newer.id > c.id
SET a.cv_screening_status = CASE
    WHEN JSON_UNQUOTE(JSON_EXTRACT(m.breakdown_json, '$.passed')) = 'true' THEN 'PASSED'
    WHEN JSON_UNQUOTE(JSON_EXTRACT(m.breakdown_json, '$.passed')) = 'false' THEN 'FAILED'
    ELSE 'PENDING' END
WHERE newer.id IS NULL;

ALTER TABLE ai_interviews
    ADD COLUMN passing_score_snapshot DECIMAL(5,2) NULL,
    ADD COLUMN error_message VARCHAR(255) NULL;

CREATE INDEX idx_ai_interview_work_status ON ai_interviews(status, id);
ALTER TABLE email_outbox ADD COLUMN purpose VARCHAR(64) NULL;
CREATE INDEX idx_email_outbox_delivery ON email_outbox(purpose, status, attempts, id);

-- -------------------------------------------------------------------------
-- [19/56] Migration: V26__ai_interview_activity_logs.sql
-- -------------------------------------------------------------------------

-- AI Interview rounds use 30-40 generated questions.
ALTER TABLE jobs ALTER COLUMN ai_interview_question_count SET DEFAULT 30;
UPDATE jobs SET ai_interview_question_count = 30 WHERE ai_interview_question_count < 30;
UPDATE jobs SET ai_interview_question_count = 40 WHERE ai_interview_question_count > 40;

-- Append-only activity trail of every step the AI Interview pipeline performs.
CREATE TABLE ai_interview_logs (
    id              BIGINT PRIMARY KEY AUTO_INCREMENT,
    ai_interview_id BIGINT NOT NULL,
    event           VARCHAR(64) NOT NULL,
    status          VARCHAR(32) NULL,
    detail          VARCHAR(1000) NULL,
    created_at      TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    KEY idx_ai_interview_logs_interview (ai_interview_id, id),
    CONSTRAINT fk_ai_log_interview FOREIGN KEY (ai_interview_id)
        REFERENCES ai_interviews (id) ON DELETE CASCADE
);

-- -------------------------------------------------------------------------
-- [20/56] Migration: V27__job_screening_config.sql
-- -------------------------------------------------------------------------

-- Per-job CV Screening weights and independent Gate Screening weights.
-- Renumbered from main V13 so it does not collide with V13 assessment authoring on this branch.
-- Recruiter can change both groups later; they are never shared with ranking_configs (RANK-03).
-- Idempotent: tenants migrated under the old numbering (V13/V17) already have these tables.

CREATE TABLE IF NOT EXISTS job_screening_configs (
    job_id BIGINT PRIMARY KEY,
    cv_skill_weight DECIMAL(5,2) NOT NULL,
    cv_preferred_weight DECIMAL(5,2) NOT NULL,
    cv_experience_weight DECIMAL(5,2) NOT NULL,
    cv_education_weight DECIMAL(5,2) NOT NULL,
    cv_jaccard_weight DECIMAL(5,2) NOT NULL,
    cv_semantic_weight DECIMAL(5,2) NOT NULL,
    cv_pass_threshold DECIMAL(5,2) NOT NULL,
    gate_cv_weight DECIMAL(5,2) NOT NULL,
    gate_interview_weight DECIMAL(5,2) NOT NULL,
    gate_assessment_weight DECIMAL(5,2) NOT NULL,
    gate_pass_threshold DECIMAL(5,2) NOT NULL,
    CONSTRAINT fk_job_screening_job FOREIGN KEY (job_id) REFERENCES jobs(id),
    CONSTRAINT chk_cv_weights_nonneg CHECK (
        cv_skill_weight >= 0 AND cv_preferred_weight >= 0 AND cv_experience_weight >= 0
        AND cv_education_weight >= 0 AND cv_jaccard_weight >= 0 AND cv_semantic_weight >= 0
    ),
    CONSTRAINT chk_gate_weights_nonneg CHECK (
        gate_cv_weight >= 0 AND gate_interview_weight >= 0 AND gate_assessment_weight >= 0
    ),
    CONSTRAINT chk_cv_threshold CHECK (cv_pass_threshold >= 0 AND cv_pass_threshold <= 100),
    CONSTRAINT chk_gate_threshold CHECK (gate_pass_threshold >= 0 AND gate_pass_threshold <= 100)
);

INSERT INTO job_screening_configs (
    job_id,
    cv_skill_weight, cv_preferred_weight, cv_experience_weight, cv_education_weight, cv_jaccard_weight, cv_semantic_weight,
    cv_pass_threshold,
    gate_cv_weight, gate_interview_weight, gate_assessment_weight, gate_pass_threshold
)
SELECT
    id,
    40.00, 8.00, 12.00, 0.00, 15.00, 25.00,
    60.00,
    40.00, 35.00, 25.00, 70.00
FROM jobs j
WHERE NOT EXISTS (SELECT 1 FROM job_screening_configs c WHERE c.job_id = j.id);

CREATE TABLE IF NOT EXISTS gate_scores (
    id BIGINT PRIMARY KEY AUTO_INCREMENT,
    application_id BIGINT NOT NULL UNIQUE,
    score DECIMAL(5,2) NOT NULL,
    breakdown_json JSON NOT NULL,
    passed BOOLEAN NOT NULL,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP NULL,
    CONSTRAINT fk_gate_score_application FOREIGN KEY (application_id) REFERENCES applications(id)
);

-- -------------------------------------------------------------------------
-- [21/56] Migration: V28__ai_interview_invite.sql
-- -------------------------------------------------------------------------

-- Idempotent: tenants migrated under the old numbering (V14/V18) already have this column.
SET @db := DATABASE();

SET @exists := (
    SELECT COUNT(*) FROM information_schema.COLUMNS
    WHERE TABLE_SCHEMA = @db AND TABLE_NAME = 'applications' AND COLUMN_NAME = 'ai_interview_invited_at'
);
SET @sql := IF(
    @exists = 0,
    'ALTER TABLE applications ADD COLUMN ai_interview_invited_at TIMESTAMP NULL',
    'SELECT 1'
);
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

-- -------------------------------------------------------------------------
-- [22/56] Migration: V29__job_deadline_datetime.sql
-- -------------------------------------------------------------------------

ALTER TABLE jobs
    MODIFY deadline DATETIME NULL;

UPDATE jobs
SET deadline = TIMESTAMP(DATE(deadline), '23:59:59')
WHERE deadline IS NOT NULL
  AND TIME(deadline) = '00:00:00';

-- -------------------------------------------------------------------------
-- [23/56] Migration: V30__job_assignments.sql
-- -------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS job_assignments (
    id               BIGINT PRIMARY KEY AUTO_INCREMENT,
    job_id           BIGINT NOT NULL,
    user_id          BIGINT NOT NULL,
    assignment_role  VARCHAR(32) NOT NULL,
    assigned_by      BIGINT NOT NULL,
    created_at       TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at       TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    CONSTRAINT fk_ja_job FOREIGN KEY (job_id) REFERENCES jobs (id),
    CONSTRAINT fk_ja_user FOREIGN KEY (user_id) REFERENCES users (id),
    CONSTRAINT fk_ja_assigned_by FOREIGN KEY (assigned_by) REFERENCES users (id),
    UNIQUE KEY uk_job_assignments_job_user (job_id, user_id),
    KEY idx_job_assignments_user (user_id)
);

INSERT INTO job_assignments (job_id, user_id, assignment_role, assigned_by, created_at, updated_at)
SELECT j.id,
       j.created_by,
       'PRIMARY_RECRUITER',
       j.created_by,
       COALESCE(j.created_at, CURRENT_TIMESTAMP),
       CURRENT_TIMESTAMP
FROM jobs j
INNER JOIN users u ON u.id = j.created_by
WHERE u.role NOT IN ('TENANT_ADMIN', 'ADMIN', 'CANDIDATE')
  AND j.deleted_at IS NULL
  AND NOT EXISTS (
      SELECT 1 FROM job_assignments a WHERE a.job_id = j.id AND a.user_id = j.created_by
  );

-- -------------------------------------------------------------------------
-- [24/56] Migration: V31__job_screening_mode.sql
-- -------------------------------------------------------------------------

-- Idempotent: tenants migrated under the old numbering (V20) already have this column.
SET @db := DATABASE();

SET @exists := (
    SELECT COUNT(*) FROM information_schema.COLUMNS
    WHERE TABLE_SCHEMA = @db AND TABLE_NAME = 'jobs' AND COLUMN_NAME = 'screening_mode'
);
SET @sql := IF(
    @exists = 0,
    'ALTER TABLE jobs ADD COLUMN screening_mode VARCHAR(16) NOT NULL DEFAULT ''MANUAL'' AFTER work_mode',
    'SELECT 1'
);
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

-- -------------------------------------------------------------------------
-- [25/56] Migration: V32__create_landing_page_settings.sql
-- -------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS landing_page_settings (
    id BIGINT PRIMARY KEY AUTO_INCREMENT,
    config_json JSON NOT NULL,
    is_published BOOLEAN NOT NULL DEFAULT TRUE,
    published_at TIMESTAMP NULL,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
);

-- -------------------------------------------------------------------------
-- [26/56] Migration: V33__ai_interview_five_questions.sql
-- -------------------------------------------------------------------------

-- AI Interview rounds use exactly 5 generated questions.
ALTER TABLE jobs ALTER COLUMN ai_interview_question_count SET DEFAULT 5;
UPDATE jobs SET ai_interview_question_count = 5 WHERE ai_interview_question_count <> 5;

-- -------------------------------------------------------------------------
-- [27/56] Migration: V34__cv_application_copy.sql
-- -------------------------------------------------------------------------

ALTER TABLE cvs
    ADD COLUMN is_application_copy TINYINT(1) NOT NULL DEFAULT 0 AFTER application_id;

-- -------------------------------------------------------------------------
-- [28/56] Migration: V35__ai_interview_rubric_and_roadmap.sql
-- -------------------------------------------------------------------------

ALTER TABLE jobs ADD COLUMN ai_interview_policy_json JSON NULL;
ALTER TABLE ai_interviews
    ADD COLUMN config_snapshot_json JSON NULL,
    ADD COLUMN context_snapshot_json JSON NULL,
    ADD COLUMN report_json JSON NULL,
    ADD COLUMN attempt_number INT NOT NULL DEFAULT 1,
    ADD COLUMN expires_at TIMESTAMP NULL;
ALTER TABLE ai_questions
    ADD COLUMN rubric_json JSON NULL,
    ADD COLUMN options_json JSON NULL,
    ADD COLUMN correct_option INT NULL,
    ADD COLUMN explanation TEXT NULL;
ALTER TABLE ai_feedbacks ADD COLUMN evaluation_json JSON NULL;
CREATE INDEX idx_ai_interview_expiry ON ai_interviews(status, expires_at, id);

-- -------------------------------------------------------------------------
-- [29/56] Migration: V36__recruitment_stage_catalog.sql
-- -------------------------------------------------------------------------

SET @add_stage_code = (
    SELECT IF(COUNT(*) = 0,
        'ALTER TABLE recruitment_stages ADD COLUMN stage_code VARCHAR(32) NULL AFTER job_id',
        'SELECT 1')
    FROM information_schema.columns
    WHERE table_schema = DATABASE()
      AND table_name = 'recruitment_stages'
      AND column_name = 'stage_code'
);
PREPARE add_stage_code_stmt FROM @add_stage_code;
EXECUTE add_stage_code_stmt;
DEALLOCATE PREPARE add_stage_code_stmt;

SET @add_stage_active = (
    SELECT IF(COUNT(*) = 0,
        'ALTER TABLE recruitment_stages ADD COLUMN active TINYINT(1) NOT NULL DEFAULT 1 AFTER is_terminal',
        'SELECT 1')
    FROM information_schema.columns
    WHERE table_schema = DATABASE()
      AND table_name = 'recruitment_stages'
      AND column_name = 'active'
);
PREPARE add_stage_active_stmt FROM @add_stage_active;
EXECUTE add_stage_active_stmt;
DEALLOCATE PREPARE add_stage_active_stmt;

UPDATE recruitment_stages rs
    INNER JOIN (
        SELECT id,
               CASE rn
                   WHEN 1 THEN 'APPLIED'
                   WHEN 2 THEN 'SCREENING'
                   WHEN 3 THEN 'ASSESSMENT'
                   WHEN 4 THEN 'INTERVIEW'
                   WHEN 5 THEN 'OFFER'
                   WHEN 6 THEN 'HIRED'
                   ELSE CONCAT('LEGACY_', rn)
               END AS mapped_code
        FROM (
            SELECT id,
                   ROW_NUMBER() OVER (PARTITION BY job_id ORDER BY sort_order, id) AS rn
            FROM recruitment_stages
        ) ranked
    ) mapped ON rs.id = mapped.id
SET rs.stage_code = mapped.mapped_code
WHERE rs.stage_code IS NULL;

UPDATE recruitment_stages SET stage_code = CONCAT('LEGACY_', id) WHERE stage_code IS NULL;

ALTER TABLE recruitment_stages
    MODIFY COLUMN stage_code VARCHAR(32) NOT NULL;

SET @add_stage_code_unique = (
    SELECT IF(COUNT(*) = 0,
        'ALTER TABLE recruitment_stages ADD UNIQUE KEY uk_recruitment_stages_job_code (job_id, stage_code)',
        'SELECT 1')
    FROM information_schema.statistics
    WHERE table_schema = DATABASE()
      AND table_name = 'recruitment_stages'
      AND index_name = 'uk_recruitment_stages_job_code'
);
PREPARE add_stage_code_unique_stmt FROM @add_stage_code_unique;
EXECUTE add_stage_code_unique_stmt;
DEALLOCATE PREPARE add_stage_code_unique_stmt;

-- -------------------------------------------------------------------------
-- [30/56] Migration: V37__job_role_matrix.sql
-- -------------------------------------------------------------------------

-- V37: Granular Job Permissions (can_view, can_edit) and Role Backfill
SET @db := DATABASE();

SET @exists_view := (
    SELECT COUNT(*) FROM information_schema.COLUMNS
    WHERE TABLE_SCHEMA = @db AND TABLE_NAME = 'job_assignments' AND COLUMN_NAME = 'can_view'
);
SET @sql_view := IF(
    @exists_view = 0,
    'ALTER TABLE job_assignments ADD COLUMN can_view BOOLEAN NOT NULL DEFAULT TRUE AFTER assignment_role',
    'SELECT 1'
);
PREPARE stmt FROM @sql_view; EXECUTE stmt; DEALLOCATE PREPARE stmt;

SET @exists_edit := (
    SELECT COUNT(*) FROM information_schema.COLUMNS
    WHERE TABLE_SCHEMA = @db AND TABLE_NAME = 'job_assignments' AND COLUMN_NAME = 'can_edit'
);
SET @sql_edit := IF(
    @exists_edit = 0,
    'ALTER TABLE job_assignments ADD COLUMN can_edit BOOLEAN NOT NULL DEFAULT FALSE AFTER can_view',
    'SELECT 1'
);
PREPARE stmt FROM @sql_edit; EXECUTE stmt; DEALLOCATE PREPARE stmt;

-- Backfill legacy roles and flags
UPDATE job_assignments
SET assignment_role = 'OWNER', can_view = TRUE, can_edit = TRUE
WHERE assignment_role = 'PRIMARY_RECRUITER';

UPDATE job_assignments
SET assignment_role = 'COLLABORATOR', can_view = TRUE, can_edit = TRUE
WHERE assignment_role = 'CO_RECRUITER';

UPDATE job_assignments
SET can_view = TRUE, can_edit = TRUE
WHERE assignment_role IN ('OWNER', 'COLLABORATOR');

UPDATE job_assignments
SET can_view = TRUE, can_edit = FALSE
WHERE assignment_role IN ('VIEWER', 'HIRING_MANAGER');

-- -------------------------------------------------------------------------
-- [31/56] Migration: V38__ai_interview_availability_start.sql
-- -------------------------------------------------------------------------

ALTER TABLE jobs
    ADD COLUMN ai_interview_available_from TIMESTAMP NULL AFTER ai_interview_question_count;

-- -------------------------------------------------------------------------
-- [32/56] Migration: V39__ai_interview_process_engine.sql
-- -------------------------------------------------------------------------

CREATE TABLE ai_interview_process_runs (
    id BIGINT PRIMARY KEY AUTO_INCREMENT,
    ai_interview_id BIGINT NOT NULL,
    process_key VARCHAR(64) NOT NULL,
    process_order INT NOT NULL,
    status VARCHAR(32) NOT NULL DEFAULT 'PENDING',
    main_question_target INT NOT NULL DEFAULT 0,
    main_question_generated INT NOT NULL DEFAULT 0,
    main_question_completed INT NOT NULL DEFAULT 0,
    follow_up_count INT NOT NULL DEFAULT 0,
    score DECIMAL(10,2) NULL,
    config_snapshot_json JSON NOT NULL,
    report_json JSON NULL,
    started_at TIMESTAMP NULL,
    completed_at TIMESTAMP NULL,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    CONSTRAINT fk_ai_process_interview FOREIGN KEY (ai_interview_id) REFERENCES ai_interviews(id) ON DELETE CASCADE,
    CONSTRAINT uk_ai_process_order UNIQUE (ai_interview_id, process_order),
    CONSTRAINT uk_ai_process_key UNIQUE (ai_interview_id, process_key)
);

ALTER TABLE ai_questions
    ADD COLUMN process_run_id BIGINT NULL,
    ADD COLUMN parent_question_id BIGINT NULL,
    ADD COLUMN question_role VARCHAR(16) NOT NULL DEFAULT 'MAIN',
    ADD COLUMN sequence_no INT NOT NULL DEFAULT 0,
    ADD CONSTRAINT fk_ai_question_process FOREIGN KEY (process_run_id) REFERENCES ai_interview_process_runs(id) ON DELETE CASCADE,
    ADD CONSTRAINT fk_ai_question_parent FOREIGN KEY (parent_question_id) REFERENCES ai_questions(id) ON DELETE SET NULL;

CREATE INDEX idx_ai_process_current ON ai_interview_process_runs(ai_interview_id, process_order, status);
CREATE INDEX idx_ai_question_process_sequence ON ai_questions(process_run_id, sequence_no, id);

-- -------------------------------------------------------------------------
-- [33/56] Migration: V40__ai_interview_voice_support.sql
-- -------------------------------------------------------------------------

CREATE TABLE ai_interview_consents (
    id BIGINT PRIMARY KEY AUTO_INCREMENT,
    ai_interview_id BIGINT NOT NULL,
    candidate_id BIGINT NOT NULL,
    accepted BOOLEAN NOT NULL,
    policy_version VARCHAR(64) NOT NULL,
    consented_at TIMESTAMP NOT NULL,
    user_agent VARCHAR(512) NULL,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT fk_ai_consent_interview FOREIGN KEY (ai_interview_id) REFERENCES ai_interviews(id) ON DELETE CASCADE,
    CONSTRAINT fk_ai_consent_candidate FOREIGN KEY (candidate_id) REFERENCES users(id),
    CONSTRAINT uk_ai_consent_interview UNIQUE (ai_interview_id)
);

CREATE TABLE ai_answer_recordings (
    id BIGINT PRIMARY KEY AUTO_INCREMENT,
    ai_answer_id BIGINT NOT NULL,
    storage_key VARCHAR(512) NOT NULL,
    mime_type VARCHAR(128) NOT NULL,
    size_bytes BIGINT NULL,
    duration_seconds INT NULL,
    status VARCHAR(32) NOT NULL DEFAULT 'UPLOADING',
    transcript_raw TEXT NULL,
    transcript_confidence DECIMAL(5,2) NULL,
    stt_provider VARCHAR(64) NULL,
    started_at TIMESTAMP NULL,
    ended_at TIMESTAMP NULL,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT fk_ai_recording_answer FOREIGN KEY (ai_answer_id) REFERENCES ai_answers(id) ON DELETE CASCADE,
    CONSTRAINT uk_ai_recording_answer UNIQUE (ai_answer_id)
);

CREATE INDEX idx_ai_recording_status ON ai_answer_recordings(status, id);

-- -------------------------------------------------------------------------
-- [34/56] Migration: V41__general_question_bank.sql
-- -------------------------------------------------------------------------

-- Standalone bank questions do not require a JobTest. Existing test questions retain their FK.
ALTER TABLE questions
    MODIFY COLUMN test_id BIGINT NULL,
    ADD COLUMN authoring_metadata JSON NULL,
    ADD COLUMN bank_archived BOOLEAN NOT NULL DEFAULT FALSE;

-- -------------------------------------------------------------------------
-- [35/56] Migration: V42__ai_answer_speech_metrics.sql
-- -------------------------------------------------------------------------

ALTER TABLE ai_answers ADD COLUMN speech_metrics_json JSON NULL;

-- -------------------------------------------------------------------------
-- [36/56] Migration: V43__assessment_automation.sql
-- -------------------------------------------------------------------------

ALTER TABLE jobs ADD COLUMN assessment_config_json JSON NULL;
ALTER TABLE tests
    ADD COLUMN assigned_application_id BIGINT NULL,
    ADD CONSTRAINT uk_tests_assigned_application UNIQUE (assigned_application_id),
    ADD CONSTRAINT fk_tests_assigned_application FOREIGN KEY (assigned_application_id) REFERENCES applications(id);

-- -------------------------------------------------------------------------
-- [37/56] Migration: V44__interview_conversation.sql
-- -------------------------------------------------------------------------

CREATE TABLE interview_sessions (
    id BIGINT PRIMARY KEY AUTO_INCREMENT,
    ai_interview_id BIGINT NOT NULL,
    max_turns INT NOT NULL,
    candidate_turns INT NOT NULL DEFAULT 0,
    ended_at TIMESTAMP NULL,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT uk_interview_session_attempt UNIQUE (ai_interview_id),
    CONSTRAINT fk_interview_session_attempt FOREIGN KEY (ai_interview_id) REFERENCES ai_interviews(id) ON DELETE CASCADE
);

CREATE TABLE interview_messages (
    id BIGINT PRIMARY KEY AUTO_INCREMENT,
    session_id BIGINT NOT NULL,
    sequence_no INT NOT NULL,
    role VARCHAR(16) NOT NULL,
    content TEXT NOT NULL,
    client_request_id VARCHAR(36) NULL,
    recording_key VARCHAR(512) NULL,
    recording_mime VARCHAR(128) NULL,
    recording_size BIGINT NULL,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT uk_interview_message_sequence UNIQUE (session_id, sequence_no),
    CONSTRAINT uk_interview_message_request UNIQUE (session_id, client_request_id),
    CONSTRAINT fk_interview_message_session FOREIGN KEY (session_id) REFERENCES interview_sessions(id) ON DELETE CASCADE
);

-- -------------------------------------------------------------------------
-- [38/56] Migration: V45__company_directory.sql
-- -------------------------------------------------------------------------

CREATE TABLE company_directory_entries (
    id BIGINT NOT NULL AUTO_INCREMENT,
    entry_type VARCHAR(32) NOT NULL,
    name VARCHAR(255) NOT NULL,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    PRIMARY KEY (id),
    CONSTRAINT uk_company_directory_type_name UNIQUE (entry_type, name)
);

INSERT IGNORE INTO company_directory_entries (entry_type, name)
SELECT 'DEPARTMENT', TRIM(department)
FROM jobs
WHERE department IS NOT NULL AND TRIM(department) <> '';

INSERT IGNORE INTO company_directory_entries (entry_type, name)
SELECT 'LOCATION', TRIM(location)
FROM jobs
WHERE location IS NOT NULL AND TRIM(location) <> '';

-- -------------------------------------------------------------------------
-- [39/56] Migration: V46__cv_builder_data.sql
-- -------------------------------------------------------------------------

-- CV Builder: keep the editable CV JSON next to the generated PDF so candidates can re-edit it.
ALTER TABLE cvs ADD COLUMN builder_data JSON NULL;

-- -------------------------------------------------------------------------
-- [40/56] Migration: V47__cv_share_token.sql
-- -------------------------------------------------------------------------

-- CV Builder: optional public share link. NULL = not shared; the token is the only credential for the public view.
ALTER TABLE cvs ADD COLUMN share_token VARCHAR(64) NULL;
ALTER TABLE cvs ADD CONSTRAINT uk_cvs_share_token UNIQUE (share_token);

-- -------------------------------------------------------------------------
-- [41/56] Migration: V48__human_interview_configuration.sql
-- -------------------------------------------------------------------------

ALTER TABLE interviews ADD COLUMN configuration_json JSON NULL;
CREATE INDEX idx_human_schedule_window ON interview_schedules (status, scheduled_start, scheduled_end);
CREATE INDEX idx_interview_participant_user ON interview_participants (user_id, interview_id);

-- -------------------------------------------------------------------------
-- [42/56] Migration: V49__notification_preferences.sql
-- -------------------------------------------------------------------------

CREATE TABLE notification_preferences (
    id BIGINT PRIMARY KEY AUTO_INCREMENT,
    user_id BIGINT NOT NULL,
    category VARCHAR(32) NOT NULL,
    web_enabled BOOLEAN NOT NULL DEFAULT TRUE,
    email_enabled BOOLEAN NOT NULL DEFAULT TRUE,
    updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    CONSTRAINT uk_notification_preference_user_category UNIQUE (user_id, category),
    CONSTRAINT fk_notification_preference_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
);

-- -------------------------------------------------------------------------
-- [43/56] Migration: V50__company_email_settings.sql
-- -------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS company_email_settings (
    id BIGINT AUTO_INCREMENT PRIMARY KEY,
    provider VARCHAR(32) NOT NULL DEFAULT 'GMAIL',
    mail_username VARCHAR(255) NOT NULL,
    mail_password_encrypted VARCHAR(512) NOT NULL,
    from_name VARCHAR(128) NULL,
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- -------------------------------------------------------------------------
-- [44/56] Migration: V51__separate_candidates_from_users.sql
-- -------------------------------------------------------------------------

-- V51: Physically separate external Candidates (candidates) from internal Staff (users)
-- and merge user_profiles into candidates / users.
-- Uses V51 so existing tenants with V50__company_email_settings.sql in flyway_schema_history execute this migration.

-- 1. Create dedicated candidates table (merging candidate profile columns from user_profiles)
CREATE TABLE candidates (
    id            BIGINT PRIMARY KEY AUTO_INCREMENT,
    email         VARCHAR(255) NOT NULL,
    password_hash VARCHAR(255) NULL,
    full_name     VARCHAR(255) NOT NULL,
    phone         VARCHAR(32)  NULL,
    avatar_url    VARCHAR(512) NULL,
    headline      VARCHAR(255) NULL,
    bio           TEXT         NULL,
    links_json    JSON         NULL,
    status        VARCHAR(32)  NOT NULL DEFAULT 'ACTIVE',
    created_at    TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at    TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    CONSTRAINT uk_candidates_email UNIQUE (email),
    INDEX idx_candidates_status (status)
);

-- 2. Add staff profile columns and role/status index to users
ALTER TABLE users
    ADD COLUMN phone      VARCHAR(32)  NULL AFTER full_name,
    ADD COLUMN avatar_url VARCHAR(512) NULL AFTER phone,
    ADD COLUMN job_title  VARCHAR(128) NULL AFTER avatar_url,
    ADD INDEX idx_users_role_status (role, status);

-- 3. Migrate staff profile fields from user_profiles into users
UPDATE users u
INNER JOIN user_profiles up ON up.user_id = u.id
SET u.phone = up.phone,
    u.avatar_url = up.avatar_url,
    u.job_title = LEFT(up.headline, 128)
WHERE u.role <> 'CANDIDATE';

-- 4. Migrate candidate rows (and any user referenced by candidate FKs) into candidates preserving IDs
INSERT INTO candidates (
    id, email, password_hash, full_name, phone, avatar_url, headline, bio, links_json, status, created_at, updated_at
)
SELECT
    u.id,
    u.email,
    u.password_hash,
    u.full_name,
    up.phone,
    up.avatar_url,
    up.headline,
    up.bio,
    up.links_json,
    u.status,
    u.created_at,
    u.updated_at
FROM users u
LEFT JOIN user_profiles up ON up.user_id = u.id
WHERE u.role = 'CANDIDATE'
   OR EXISTS (SELECT 1 FROM applications a WHERE a.candidate_id = u.id)
   OR EXISTS (SELECT 1 FROM cvs c WHERE c.user_id = u.id)
   OR EXISTS (SELECT 1 FROM submissions s WHERE s.candidate_id = u.id)
   OR EXISTS (SELECT 1 FROM practice_sessions ps WHERE ps.candidate_id = u.id)
   OR EXISTS (SELECT 1 FROM ai_interview_consents aic WHERE aic.candidate_id = u.id);

-- 5. Repoint candidate Foreign Keys from users(id) to candidates(id)
-- Note: MySQL 8.x requires DROP FOREIGN KEY and ADD CONSTRAINT with the same name in separate ALTER TABLE statements.
ALTER TABLE applications DROP FOREIGN KEY fk_app_candidate;
ALTER TABLE applications ADD CONSTRAINT fk_app_candidate FOREIGN KEY (candidate_id) REFERENCES candidates (id);

ALTER TABLE cvs DROP FOREIGN KEY fk_cvs_user;
ALTER TABLE cvs CHANGE COLUMN user_id candidate_id BIGINT NOT NULL;
ALTER TABLE cvs ADD CONSTRAINT fk_cvs_candidate FOREIGN KEY (candidate_id) REFERENCES candidates (id);

ALTER TABLE submissions DROP FOREIGN KEY fk_submissions_candidate;
ALTER TABLE submissions ADD CONSTRAINT fk_submissions_candidate FOREIGN KEY (candidate_id) REFERENCES candidates (id);

ALTER TABLE practice_sessions DROP FOREIGN KEY fk_ps_user;
ALTER TABLE practice_sessions ADD CONSTRAINT fk_ps_candidate FOREIGN KEY (candidate_id) REFERENCES candidates (id);

ALTER TABLE ai_interview_consents DROP FOREIGN KEY fk_ai_consent_candidate;
ALTER TABLE ai_interview_consents ADD CONSTRAINT fk_ai_consent_candidate FOREIGN KEY (candidate_id) REFERENCES candidates (id);

DELETE FROM oauth_accounts
WHERE user_id NOT IN (SELECT id FROM candidates);

ALTER TABLE oauth_accounts DROP FOREIGN KEY fk_oauth_user;
ALTER TABLE oauth_accounts CHANGE COLUMN user_id candidate_id BIGINT NOT NULL;
ALTER TABLE oauth_accounts ADD CONSTRAINT fk_oauth_candidate FOREIGN KEY (candidate_id) REFERENCES candidates (id) ON DELETE CASCADE;

-- 6. Update dual-actor tables (notifications & notification_preferences) to support both users and candidates
ALTER TABLE notifications
    DROP FOREIGN KEY fk_notif_user,
    MODIFY COLUMN user_id BIGINT NULL,
    ADD COLUMN candidate_id BIGINT NULL AFTER user_id;

UPDATE notifications n
INNER JOIN candidates c ON c.id = n.user_id
SET n.candidate_id = n.user_id,
    n.user_id = NULL;

ALTER TABLE notifications
    ADD CONSTRAINT fk_notif_user FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE,
    ADD CONSTRAINT fk_notif_candidate FOREIGN KEY (candidate_id) REFERENCES candidates (id) ON DELETE CASCADE,
    ADD INDEX idx_notif_candidate (candidate_id, id);

ALTER TABLE notification_preferences
    DROP FOREIGN KEY fk_notification_preference_user,
    MODIFY COLUMN user_id BIGINT NULL,
    ADD COLUMN candidate_id BIGINT NULL AFTER user_id;

UPDATE notification_preferences np
INNER JOIN candidates c ON c.id = np.user_id
SET np.candidate_id = np.user_id,
    np.user_id = NULL;

ALTER TABLE notification_preferences
    ADD CONSTRAINT fk_notification_preference_user FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE,
    ADD CONSTRAINT fk_notification_preference_candidate FOREIGN KEY (candidate_id) REFERENCES candidates (id) ON DELETE CASCADE,
    ADD CONSTRAINT uk_notification_preference_candidate_category UNIQUE (candidate_id, category);

-- 7. Drop obsolete user_profiles table and remove migrated candidate rows from users
DROP TABLE user_profiles;

DELETE u FROM users u
WHERE u.role = 'CANDIDATE'
  AND NOT EXISTS (SELECT 1 FROM jobs j WHERE j.created_by = u.id)
  AND NOT EXISTS (SELECT 1 FROM job_assignments ja WHERE ja.user_id = u.id OR ja.assigned_by = u.id)
  AND NOT EXISTS (SELECT 1 FROM applications a WHERE a.assignee_id = u.id)
  AND NOT EXISTS (SELECT 1 FROM tests t WHERE t.created_by = u.id)
  AND NOT EXISTS (SELECT 1 FROM interview_participants ip WHERE ip.user_id = u.id)
  AND NOT EXISTS (SELECT 1 FROM interview_evaluations ie WHERE ie.evaluator_id = u.id);

-- -------------------------------------------------------------------------
-- [45/56] Migration: V52__candidate_application_rules.sql
-- -------------------------------------------------------------------------

ALTER TABLE applications
    ADD COLUMN withdraw_reason VARCHAR(255) NULL;

CREATE INDEX idx_app_candidate_status ON applications (candidate_id, status);
CREATE INDEX idx_app_status_updated ON applications (status, updated_at);
CREATE INDEX idx_cvs_retain_until ON cvs (retain_until);

-- -------------------------------------------------------------------------
-- [46/56] Migration: V53__assessment_sections_and_grading.sql
-- -------------------------------------------------------------------------

ALTER TABLE tests ADD COLUMN objective_duration_minutes INT NULL;
ALTER TABLE questions ADD COLUMN rubric_json JSON NULL;
ALTER TABLE submissions ADD COLUMN objective_completed_at TIMESTAMP NULL;
ALTER TABLE answers ADD COLUMN language VARCHAR(32) NULL,
    ADD COLUMN evaluation_json JSON NULL,
    ADD COLUMN suggested_score DECIMAL(10,2) NULL,
    ADD COLUMN reviewed_by BIGINT NULL,
    ADD COLUMN reviewed_at TIMESTAMP NULL,
    ADD CONSTRAINT fk_answer_reviewer FOREIGN KEY (reviewed_by) REFERENCES users(id);
ALTER TABLE coding_problems MODIFY test_id BIGINT NULL,
    ADD COLUMN question_id BIGINT NULL,
    ADD COLUMN category VARCHAR(32) NOT NULL DEFAULT 'CODING_ALGORITHM',
    ADD COLUMN starter_code_json JSON NULL,
    ADD COLUMN harness_json JSON NULL,
    ADD CONSTRAINT fk_cp_question FOREIGN KEY (question_id) REFERENCES questions(id),
    ADD UNIQUE KEY uk_cp_question (question_id);
-- Preserve old essays and their authoring data; never invent executable hidden tests.
UPDATE questions SET rubric_json = JSON_OBJECT('referenceAnswer', explanation,
    'criteria', JSON_ARRAY(JSON_OBJECT('description', 'Technical correctness and completeness', 'weight', 100)))
WHERE question_type = 'ESSAY' AND explanation IS NOT NULL;

-- -------------------------------------------------------------------------
-- [47/56] Migration: V54__github_analysis.sql
-- -------------------------------------------------------------------------

-- Public GitHub evidence for CV screening. Source code is not stored.
CREATE TABLE github_analyses (
    id BIGINT AUTO_INCREMENT PRIMARY KEY,
    cv_id BIGINT NOT NULL,
    job_id BIGINT NOT NULL,
    status VARCHAR(32) NOT NULL,
    score DECIMAL(5,2) NULL,
    source_urls JSON NULL,
    result_json JSON NULL,
    error_code VARCHAR(64) NULL,
    error_message VARCHAR(512) NULL,
    strategy_version VARCHAR(32) NOT NULL,
    model_version VARCHAR(64) NULL,
    prompt_version VARCHAR(32) NULL,
    prompt_tokens INT NOT NULL DEFAULT 0,
    completion_tokens INT NOT NULL DEFAULT 0,
    github_requests INT NOT NULL DEFAULT 0,
    duration_ms INT NOT NULL DEFAULT 0,
    cache_hit BOOLEAN NOT NULL DEFAULT FALSE,
    analyzed_at TIMESTAMP NULL,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    CONSTRAINT uk_github_analyses_cv_job UNIQUE (cv_id, job_id),
    CONSTRAINT fk_github_analyses_cv FOREIGN KEY (cv_id) REFERENCES cvs (id) ON DELETE CASCADE,
    CONSTRAINT fk_github_analyses_job FOREIGN KEY (job_id) REFERENCES jobs (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE INDEX idx_github_analyses_status ON github_analyses (status);

-- Reusable public-repo result for the same commit, skill set, and analysis strategy.
-- No foreign key: the row is not a candidate document and holds no source text.
CREATE TABLE github_repo_caches (
    id BIGINT AUTO_INCREMENT PRIMARY KEY,
    repo_full_name VARCHAR(200) NOT NULL,
    commit_sha CHAR(40) NOT NULL,
    skill_fingerprint CHAR(64) NOT NULL,
    strategy_version VARCHAR(32) NOT NULL,
    model_version VARCHAR(64) NULL,
    selected_files_json JSON NOT NULL,
    result_json JSON NOT NULL,
    prompt_tokens INT NOT NULL DEFAULT 0,
    completion_tokens INT NOT NULL DEFAULT 0,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    CONSTRAINT uk_github_repo_cache UNIQUE (repo_full_name, commit_sha, skill_fingerprint, strategy_version)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE INDEX idx_github_repo_cache_lookup
    ON github_repo_caches (repo_full_name, skill_fingerprint, strategy_version);

-- -------------------------------------------------------------------------
-- [48/56] Migration: V55__assessment_ops_hardening.sql
-- -------------------------------------------------------------------------

-- Publish gate verification, configurable coding weights, custom-run counters, email idempotency key.
ALTER TABLE coding_problems
    ADD COLUMN verified_at TIMESTAMP NULL,
    ADD COLUMN verified_language VARCHAR(32) NULL;

ALTER TABLE tests
    ADD COLUMN coding_test_weight_percent INT NOT NULL DEFAULT 90;

ALTER TABLE answers
    ADD COLUMN custom_run_count INT NOT NULL DEFAULT 0;

ALTER TABLE email_outbox
    ADD COLUMN reference_key VARCHAR(128) NULL;

CREATE UNIQUE INDEX uk_email_outbox_purpose_ref ON email_outbox (purpose, reference_key);

-- -------------------------------------------------------------------------
-- [49/56] Migration: V56__coding_constraints_and_explanations.sql
-- -------------------------------------------------------------------------

-- Authoring aids for coding problems: constraints text and per-case explanations (samples).
ALTER TABLE coding_problems
    ADD COLUMN constraints_text TEXT NULL;

ALTER TABLE test_cases
    ADD COLUMN explanation TEXT NULL;

-- -------------------------------------------------------------------------
-- [50/56] Migration: V57__company_location_departments.sql
-- -------------------------------------------------------------------------

CREATE TABLE company_location_departments (
    id              BIGINT NOT NULL AUTO_INCREMENT,
    location_name   VARCHAR(255) NOT NULL,
    department_name VARCHAR(128) NOT NULL,
    created_at      TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at      TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    PRIMARY KEY (id),
    CONSTRAINT uk_company_loc_dept UNIQUE (location_name, department_name),
    KEY idx_cld_location (location_name),
    KEY idx_cld_department (department_name)
);

-- Backfill from existing jobs where both location and department are set
INSERT IGNORE INTO company_location_departments (location_name, department_name)
SELECT TRIM(location), TRIM(department)
FROM jobs
WHERE location IS NOT NULL AND TRIM(location) <> ''
  AND department IS NOT NULL AND TRIM(department) <> '';

-- -------------------------------------------------------------------------
-- [51/56] Migration: V58__test_origin.sql
-- -------------------------------------------------------------------------

ALTER TABLE tests
    ADD COLUMN origin VARCHAR(32) NOT NULL DEFAULT 'AUTHORED';

UPDATE tests
SET origin = 'GENERATED'
WHERE description = 'Tạo tự động từ ngân hàng câu hỏi theo cấu hình của job.';

-- -------------------------------------------------------------------------
-- [52/56] Migration: V59__test_auto_grading.sql
-- -------------------------------------------------------------------------

ALTER TABLE tests
    ADD COLUMN auto_grading_enabled BOOLEAN NOT NULL DEFAULT FALSE;

-- -------------------------------------------------------------------------
-- [53/56] Migration: V60__saved_jobs_and_job_alerts.sql
-- -------------------------------------------------------------------------

CREATE TABLE saved_jobs (
    id           BIGINT NOT NULL AUTO_INCREMENT,
    candidate_id BIGINT NOT NULL,
    job_id       BIGINT NOT NULL,
    created_at   TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (id),
    CONSTRAINT fk_saved_jobs_candidate FOREIGN KEY (candidate_id) REFERENCES candidates (id) ON DELETE CASCADE,
    CONSTRAINT fk_saved_jobs_job FOREIGN KEY (job_id) REFERENCES jobs (id) ON DELETE CASCADE,
    CONSTRAINT uk_saved_jobs_candidate_job UNIQUE (candidate_id, job_id),
    KEY idx_saved_jobs_candidate (candidate_id, created_at DESC),
    KEY idx_saved_jobs_job (job_id)
);

CREATE TABLE job_alerts (
    id              BIGINT NOT NULL AUTO_INCREMENT,
    candidate_id    BIGINT NOT NULL,
    keyword         VARCHAR(255) NULL,
    department      VARCHAR(128) NULL,
    location        VARCHAR(255) NULL,
    work_mode       VARCHAR(32) NULL,
    employment_type VARCHAR(32) NULL,
    web_enabled     BOOLEAN NOT NULL DEFAULT TRUE,
    email_enabled   BOOLEAN NOT NULL DEFAULT TRUE,
    active          BOOLEAN NOT NULL DEFAULT TRUE,
    created_at      TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at      TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    PRIMARY KEY (id),
    CONSTRAINT fk_job_alerts_candidate FOREIGN KEY (candidate_id) REFERENCES candidates (id) ON DELETE CASCADE,
    KEY idx_job_alerts_candidate (candidate_id),
    KEY idx_job_alerts_active (active)
);

CREATE INDEX idx_rec_subject_target ON recommendations (subject_type, subject_id, target_type, score DESC);

-- -------------------------------------------------------------------------
-- [54/56] Migration: V61__ai_localized_contents.sql
-- -------------------------------------------------------------------------

-- V61: AI Localized Contents cache for progressive multi-language AI evaluations
CREATE TABLE ai_localized_contents (
    id BIGINT AUTO_INCREMENT PRIMARY KEY,
    entity_type VARCHAR(64) NOT NULL,
    entity_id BIGINT NOT NULL,
    content_hash VARCHAR(64) NOT NULL,
    locale VARCHAR(16) NOT NULL,
    source_locale VARCHAR(16) NOT NULL DEFAULT 'vi',
    localized_json JSON NOT NULL,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    CONSTRAINT uk_ai_loc_content UNIQUE (entity_type, entity_id, content_hash, locale)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE INDEX idx_ai_loc_lookup ON ai_localized_contents (entity_type, entity_id, locale);

-- -------------------------------------------------------------------------
-- [55/56] Migration: V62__ai_interview_rag_evaluation.sql
-- -------------------------------------------------------------------------

-- V62: Audit table for AI Interview RAG & Vector semantic evaluation
CREATE TABLE IF NOT EXISTS ai_interview_rag_audits (
    id BIGINT AUTO_INCREMENT PRIMARY KEY,
    ai_interview_id BIGINT NOT NULL,
    ai_question_id BIGINT NULL,
    candidate_answer TEXT,
    similarity_score DECIMAL(5, 4),
    threshold_used DECIMAL(5, 4) NOT NULL DEFAULT 0.6500,
    matched_keypoints_json JSON,
    missing_keypoints_json JSON,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT fk_rag_audit_interview FOREIGN KEY (ai_interview_id) REFERENCES ai_interviews(id) ON DELETE CASCADE,
    CONSTRAINT fk_rag_audit_question FOREIGN KEY (ai_question_id) REFERENCES ai_questions(id) ON DELETE CASCADE
);

CREATE INDEX idx_rag_audit_interview ON ai_interview_rag_audits(ai_interview_id);

-- -------------------------------------------------------------------------
-- [56/56] Migration: V63__assessment_strict_proctoring.sql
-- -------------------------------------------------------------------------

-- V63: Assessment strict live proctoring (secondary device Google Meet & HR approval gate)
ALTER TABLE tests
    ADD COLUMN strict_proctor_enabled BOOLEAN NOT NULL DEFAULT FALSE,
    ADD COLUMN proctor_meet_url VARCHAR(512) NULL;

ALTER TABLE submissions
    ADD COLUMN proctor_approved BOOLEAN NOT NULL DEFAULT FALSE,
    ADD COLUMN proctor_approved_at TIMESTAMP NULL,
    ADD COLUMN proctor_candidate_ready BOOLEAN NOT NULL DEFAULT FALSE,
    ADD COLUMN proctor_meet_url VARCHAR(512) NULL,
    ADD COLUMN proctor_violations_count INT NOT NULL DEFAULT 0,
    ADD COLUMN proctor_terminated_reason VARCHAR(255) NULL;

