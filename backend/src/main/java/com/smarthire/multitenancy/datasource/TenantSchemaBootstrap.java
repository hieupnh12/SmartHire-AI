package com.smarthire.multitenancy.datasource;

import java.sql.Connection;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.sql.Statement;
import javax.sql.DataSource;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Component;

/**
 * Idempotent JDBC bootstrap for role tables. Runs on the tenant pool after Flyway,
 * outside Hibernate transactions (MySQL DDL would otherwise commit the JPA tx).
 */
@Component
public class TenantSchemaBootstrap {
    private static final Logger log = LoggerFactory.getLogger(TenantSchemaBootstrap.class);

    private static final String CREATE_ROLES = """
            CREATE TABLE IF NOT EXISTS roles (
                id         BIGINT PRIMARY KEY AUTO_INCREMENT,
                code       VARCHAR(64)  NOT NULL,
                name       VARCHAR(128) NOT NULL,
                workspace  VARCHAR(32)  NOT NULL,
                is_system  TINYINT(1)   NOT NULL DEFAULT 0,
                created_at TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP,
                updated_at TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
                UNIQUE KEY uk_roles_code (code)
            )
            """;

    private static final String SEED_ROLES = """
            INSERT IGNORE INTO roles (code, name, workspace, is_system)
            VALUES
                ('TENANT_ADMIN', 'Tenant Admin', 'ADMIN', 1),
                ('ADMIN', 'Admin', 'ADMIN', 1),
                ('HR', 'HR', 'RECRUITER', 1),
                ('RECRUITER', 'Recruiter', 'RECRUITER', 1),
                ('CANDIDATE', 'Candidate', 'CANDIDATE', 1)
            """;

    private static final String CREATE_PERMISSIONS = """
            CREATE TABLE IF NOT EXISTS role_permissions (
                id           BIGINT PRIMARY KEY AUTO_INCREMENT,
                `role`       VARCHAR(64)  NOT NULL,
                feature_code VARCHAR(64)  NOT NULL,
                created_at   TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP,
                updated_at   TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
                UNIQUE KEY uk_role_permissions_role_feature (`role`, feature_code)
            )
            """;

    private static final String CREATE_JOB_ASSIGNMENTS = """
            CREATE TABLE IF NOT EXISTS job_assignments (
                id               BIGINT PRIMARY KEY AUTO_INCREMENT,
                job_id           BIGINT NOT NULL,
                user_id          BIGINT NOT NULL,
                assignment_role  VARCHAR(32) NOT NULL,
                can_view         BOOLEAN NOT NULL DEFAULT TRUE,
                can_edit         BOOLEAN NOT NULL DEFAULT FALSE,
                assigned_by      BIGINT NOT NULL,
                created_at       TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
                updated_at       TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
                CONSTRAINT fk_ja_job FOREIGN KEY (job_id) REFERENCES jobs (id),
                CONSTRAINT fk_ja_user FOREIGN KEY (user_id) REFERENCES users (id),
                CONSTRAINT fk_ja_assigned_by FOREIGN KEY (assigned_by) REFERENCES users (id),
                UNIQUE KEY uk_job_assignments_job_user (job_id, user_id),
                KEY idx_job_assignments_user (user_id)
            )
            """;

    private static final String BACKFILL_JOB_ASSIGNMENTS = """
            INSERT INTO job_assignments (job_id, user_id, assignment_role, assigned_by, created_at, updated_at)
            SELECT j.id, j.created_by, 'PRIMARY_RECRUITER', j.created_by,
                   COALESCE(j.created_at, CURRENT_TIMESTAMP), CURRENT_TIMESTAMP
            FROM jobs j
            INNER JOIN users u ON u.id = j.created_by
            WHERE u.role NOT IN ('TENANT_ADMIN', 'ADMIN', 'CANDIDATE')
              AND j.deleted_at IS NULL
              AND NOT EXISTS (
                  SELECT 1 FROM job_assignments a WHERE a.job_id = j.id AND a.user_id = j.created_by
              )
            """;

    private static final String[] FEATURES = {
            "DASHBOARD", "JOBS", "APPLICANTS", "CV_SCREENING", "RANKING", "PIPELINE",
            "ANALYTICS", "ASSESSMENTS", "AI_INTERVIEWS", "INTERVIEWS", "SCHEDULES", "NOTIFICATIONS"
    };

    private static final String CREATE_LANDING_PAGE_SETTINGS = """
            CREATE TABLE IF NOT EXISTS landing_page_settings (
                id         BIGINT PRIMARY KEY AUTO_INCREMENT,
                config_json JSON NOT NULL,
                is_published BOOLEAN NOT NULL DEFAULT TRUE,
                published_at TIMESTAMP NULL,
                created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
                updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
            )
            """;

    private static final String CREATE_COMPANY_EMAIL_SETTINGS = """
            CREATE TABLE IF NOT EXISTS company_email_settings (
                id BIGINT AUTO_INCREMENT PRIMARY KEY,
                provider VARCHAR(32) NOT NULL DEFAULT 'GMAIL',
                mail_username VARCHAR(255) NOT NULL,
                mail_password_encrypted VARCHAR(512) NOT NULL,
                from_name VARCHAR(128) NULL,
                is_active BOOLEAN NOT NULL DEFAULT TRUE,
                created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
                updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
            )
            """;

    private static final String BACKFILL_STAGE_CODES = """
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
            WHERE rs.stage_code IS NULL
            """;

    private static final String CREATE_CANDIDATE_DEVICE_TOKENS = """
            CREATE TABLE IF NOT EXISTS candidate_device_tokens (
                id BIGINT AUTO_INCREMENT PRIMARY KEY,
                candidate_id BIGINT NOT NULL,
                fcm_token VARCHAR(512) NOT NULL,
                platform VARCHAR(32) NULL,
                device_model VARCHAR(128) NULL,
                app_version VARCHAR(64) NULL,
                last_seen_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
                created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
                updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
                CONSTRAINT fk_cdt_candidate FOREIGN KEY (candidate_id) REFERENCES candidates (id) ON DELETE CASCADE,
                UNIQUE KEY uk_cdt_fcm_token (fcm_token),
                KEY idx_cdt_candidate (candidate_id)
            )
            """;

    public void apply(DataSource dataSource) {
        try (Connection connection = dataSource.getConnection(); Statement statement = connection.createStatement()) {
            statement.execute(CREATE_ROLES);
            statement.execute(SEED_ROLES);
            statement.execute(CREATE_PERMISSIONS);
            statement.execute(CREATE_LANDING_PAGE_SETTINGS);
            statement.execute(CREATE_COMPANY_EMAIL_SETTINGS);
            statement.execute(CREATE_JOB_ASSIGNMENTS);
            backfillJobAssignments(statement);
            widenRoleColumn(statement, "users", "role");
            widenRoleColumn(statement, "member_invitations", "role");
            widenRoleColumn(statement, "role_permissions", "role");
            seedDefaultFeatures(statement);
            ensureRecruitmentStageCatalog(statement);
            ensureCvApplicationCopy(statement);
            ensureJobAssignmentPermissions(statement);
            ensureAssessmentOpsHardening(statement);
            ensureCodingAuthoringAids(statement);
            ensureAssessmentSectionsAndGrading(statement);
            ensureTestFlagsAndProctoring(statement);
            ensureScreenRecordings(statement);
            ensureSavedJobsAlertsAndAiTables(statement);
            statement.execute(CREATE_CANDIDATE_DEVICE_TOKENS);
            ensureTenantRecruitmentPolicy(statement);
        } catch (SQLException ex) {
            log.error("Failed to ensure tenant role tables", ex);
            throw new IllegalStateException("Failed to ensure tenant role tables", ex);
        }
    }

    /**
     * Mirrors V55 for tenants whose Flyway history reached a later version without these columns
     * (e.g. version collision / renumbering with validateOnMigrate=false).
     */
    private static void ensureAssessmentOpsHardening(Statement statement) throws SQLException {
        if (tableExists(statement, "coding_problems")) {
            if (!columnExists(statement, "coding_problems", "verified_at")) {
                statement.execute("ALTER TABLE coding_problems ADD COLUMN verified_at TIMESTAMP NULL");
            }
            if (!columnExists(statement, "coding_problems", "verified_language")) {
                statement.execute("ALTER TABLE coding_problems ADD COLUMN verified_language VARCHAR(32) NULL");
            }
        }
        if (tableExists(statement, "tests") && !columnExists(statement, "tests", "coding_test_weight_percent")) {
            statement.execute(
                    "ALTER TABLE tests ADD COLUMN coding_test_weight_percent INT NOT NULL DEFAULT 90");
        }
        if (tableExists(statement, "answers") && !columnExists(statement, "answers", "custom_run_count")) {
            statement.execute("ALTER TABLE answers ADD COLUMN custom_run_count INT NOT NULL DEFAULT 0");
        }
        if (tableExists(statement, "email_outbox")) {
            if (!columnExists(statement, "email_outbox", "reference_key")) {
                statement.execute("ALTER TABLE email_outbox ADD COLUMN reference_key VARCHAR(128) NULL");
            }
            if (!indexExists(statement, "email_outbox", "uk_email_outbox_purpose_ref")) {
                statement.execute(
                        "CREATE UNIQUE INDEX uk_email_outbox_purpose_ref ON email_outbox (purpose, reference_key)");
            }
        }
    }

    /** Mirrors V56 for tenants whose Flyway history skipped authoring-aid columns. */
    private static void ensureCodingAuthoringAids(Statement statement) throws SQLException {
        addColumnIfMissing(statement, "coding_problems", "constraints_text", "TEXT NULL");
        addColumnIfMissing(statement, "test_cases", "explanation", "TEXT NULL");
    }

    /** Mirrors V53 for tenants whose Flyway history skipped section/grading columns. */
    private static void ensureAssessmentSectionsAndGrading(Statement statement) throws SQLException {
        addColumnIfMissing(statement, "tests", "objective_duration_minutes", "INT NULL");
        addColumnIfMissing(statement, "questions", "rubric_json", "JSON NULL");
        addColumnIfMissing(statement, "submissions", "objective_completed_at", "TIMESTAMP NULL");
        addColumnIfMissing(statement, "answers", "language", "VARCHAR(32) NULL");
        addColumnIfMissing(statement, "answers", "evaluation_json", "JSON NULL");
        addColumnIfMissing(statement, "answers", "suggested_score", "DECIMAL(10,2) NULL");
        addColumnIfMissing(statement, "answers", "reviewed_by", "BIGINT NULL");
        addColumnIfMissing(statement, "answers", "reviewed_at", "TIMESTAMP NULL");
        addColumnIfMissing(statement, "coding_problems", "question_id", "BIGINT NULL");
        addColumnIfMissing(statement, "coding_problems", "category", "VARCHAR(32) NOT NULL DEFAULT 'CODING_ALGORITHM'");
        addColumnIfMissing(statement, "coding_problems", "starter_code_json", "JSON NULL");
        addColumnIfMissing(statement, "coding_problems", "harness_json", "JSON NULL");
    }

    /** Mirrors V58, V59 and V63 for tenants whose Flyway history skipped test/proctoring columns. */
    private static void ensureTestFlagsAndProctoring(Statement statement) throws SQLException {
        if (tableExists(statement, "tests") && !columnExists(statement, "tests", "origin")) {
            statement.execute("ALTER TABLE `tests` ADD COLUMN `origin` VARCHAR(32) NOT NULL DEFAULT 'AUTHORED'");
            statement.execute("""
                    UPDATE tests SET origin = 'GENERATED'
                    WHERE description = 'Tạo tự động từ ngân hàng câu hỏi theo cấu hình của job.'
                    """);
        }
        addColumnIfMissing(statement, "tests", "auto_grading_enabled", "BOOLEAN NOT NULL DEFAULT FALSE");
        addColumnIfMissing(statement, "tests", "strict_proctor_enabled", "BOOLEAN NOT NULL DEFAULT FALSE");
        addColumnIfMissing(statement, "tests", "proctor_meet_url", "VARCHAR(512) NULL");
        addColumnIfMissing(statement, "submissions", "proctor_approved", "BOOLEAN NOT NULL DEFAULT FALSE");
        addColumnIfMissing(statement, "submissions", "proctor_approved_at", "TIMESTAMP NULL");
        addColumnIfMissing(statement, "submissions", "proctor_candidate_ready", "BOOLEAN NOT NULL DEFAULT FALSE");
        addColumnIfMissing(statement, "submissions", "proctor_meet_url", "VARCHAR(512) NULL");
        addColumnIfMissing(statement, "submissions", "proctor_violations_count", "INT NOT NULL DEFAULT 0");
        addColumnIfMissing(statement, "submissions", "proctor_terminated_reason", "VARCHAR(255) NULL");
    }

    /** Mirrors V64 for tenants whose Flyway history skipped screen recording columns. */
    private static void ensureScreenRecordings(Statement statement) throws SQLException {
        for (String table : new String[] {"submissions", "ai_interviews"}) {
            addColumnIfMissing(statement, table, "screen_recording_url", "VARCHAR(512) NULL");
            addColumnIfMissing(statement, table, "screen_recording_public_id", "VARCHAR(255) NULL");
            addColumnIfMissing(statement, table, "screen_recording_duration_seconds", "INT NULL");
            addColumnIfMissing(statement, table, "screen_recording_uploaded_at", "TIMESTAMP NULL");
        }
    }

    /** Mirrors V60, V61 and V62 for tenants whose Flyway history skipped newer tables/indexes. */
    private static void ensureSavedJobsAlertsAndAiTables(Statement statement) throws SQLException {
        if (tableExists(statement, "candidates") && tableExists(statement, "jobs")) {
            statement.execute("""
                    CREATE TABLE IF NOT EXISTS saved_jobs (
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
                    )
                    """);
            statement.execute("""
                    CREATE TABLE IF NOT EXISTS job_alerts (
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
                    )
                    """);
        }
        createIndexIfMissing(statement, "recommendations", "idx_rec_subject_target",
                "subject_type, subject_id, target_type, score DESC");
        statement.execute("""
                CREATE TABLE IF NOT EXISTS ai_localized_contents (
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
                ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
                """);
        createIndexIfMissing(statement, "ai_localized_contents", "idx_ai_loc_lookup",
                "entity_type, entity_id, locale");
        if (tableExists(statement, "ai_interviews") && tableExists(statement, "ai_questions")) {
            statement.execute("""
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
                    )
                    """);
            createIndexIfMissing(statement, "ai_interview_rag_audits", "idx_rag_audit_interview", "ai_interview_id");
        }
    }

    private static void addColumnIfMissing(Statement statement, String table, String column, String definition)
            throws SQLException {
        if (tableExists(statement, table) && !columnExists(statement, table, column)) {
            statement.execute("ALTER TABLE `" + table + "` ADD COLUMN `" + column + "` " + definition);
        }
    }

    private static void createIndexIfMissing(Statement statement, String table, String index, String columnsSql)
            throws SQLException {
        if (tableExists(statement, table) && !indexExists(statement, table, index)) {
            statement.execute("CREATE INDEX `" + index + "` ON `" + table + "` (" + columnsSql + ")");
        }
    }

    /** Mirrors V37 for tenants whose Flyway history skipped it. */
    private static void ensureJobAssignmentPermissions(Statement statement) throws SQLException {
        if (!tableExists(statement, "job_assignments")) {
            return;
        }
        if (!columnExists(statement, "job_assignments", "can_view")) {
            statement.execute("ALTER TABLE job_assignments ADD COLUMN can_view BOOLEAN NOT NULL DEFAULT TRUE AFTER assignment_role");
        }
        if (!columnExists(statement, "job_assignments", "can_edit")) {
            statement.execute("ALTER TABLE job_assignments ADD COLUMN can_edit BOOLEAN NOT NULL DEFAULT FALSE AFTER can_view");
        }
        statement.execute("UPDATE job_assignments SET can_view = TRUE, can_edit = TRUE WHERE assignment_role IN ('OWNER', 'COLLABORATOR', 'PRIMARY_RECRUITER', 'CO_RECRUITER')");
        statement.execute("UPDATE job_assignments SET can_view = TRUE, can_edit = FALSE WHERE assignment_role IN ('VIEWER', 'HIRING_MANAGER')");
    }

    private static void widenRoleColumn(Statement statement, String table, String column) throws SQLException {
        if (!tableExists(statement, table)) {
            return;
        }
        Integer length = columnLength(statement, table, column);
        if (length != null && length >= 64) {
            return;
        }
        statement.execute("ALTER TABLE `" + table + "` MODIFY COLUMN `" + column + "` VARCHAR(64) NOT NULL");
    }

    /** Mirrors V36 for tenants whose Flyway history skipped it (ignored/future versions). */
    private static void ensureRecruitmentStageCatalog(Statement statement) throws SQLException {
        if (!tableExists(statement, "recruitment_stages")) {
            return;
        }
        if (!columnExists(statement, "recruitment_stages", "stage_code")) {
            statement.execute("ALTER TABLE recruitment_stages ADD COLUMN stage_code VARCHAR(32) NULL AFTER job_id");
            statement.execute(BACKFILL_STAGE_CODES);
        }
        if (!columnExists(statement, "recruitment_stages", "active")) {
            statement.execute(
                    "ALTER TABLE recruitment_stages ADD COLUMN active TINYINT(1) NOT NULL DEFAULT 1 AFTER is_terminal");
        }
        if (columnNullable(statement, "recruitment_stages", "stage_code")) {
            statement.execute(
                    "UPDATE recruitment_stages SET stage_code = CONCAT('LEGACY_', id) WHERE stage_code IS NULL");
            statement.execute("ALTER TABLE recruitment_stages MODIFY COLUMN stage_code VARCHAR(32) NOT NULL");
        }
        if (!indexExists(statement, "recruitment_stages", "uk_recruitment_stages_job_code")) {
            statement.execute(
                    "ALTER TABLE recruitment_stages ADD UNIQUE KEY uk_recruitment_stages_job_code (job_id, stage_code)");
        }
    }

    /** Mirrors V67 for tenants whose Flyway history skipped it or fresh tenants. */
    private static void ensureTenantRecruitmentPolicy(Statement statement) throws SQLException {
        statement.execute("""
                CREATE TABLE IF NOT EXISTS tenant_recruitment_policies (
                    id BIGINT AUTO_INCREMENT PRIMARY KEY,
                    stages_json JSON NOT NULL,
                    allow_job_override TINYINT(1) NOT NULL DEFAULT 1,
                    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
                    updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
                )
                """);
        statement.execute("""
                INSERT INTO tenant_recruitment_policies (stages_json, allow_job_override)
                SELECT JSON_ARRAY(
                    JSON_OBJECT('stageCode', 'APPLIED', 'sortOrder', 0, 'active', true),
                    JSON_OBJECT('stageCode', 'SCREENING', 'sortOrder', 1, 'active', true),
                    JSON_OBJECT('stageCode', 'ASSESSMENT', 'sortOrder', 2, 'active', true),
                    JSON_OBJECT('stageCode', 'INTERVIEW', 'sortOrder', 3, 'active', true),
                    JSON_OBJECT('stageCode', 'HUMAN_INTERVIEW', 'sortOrder', 4, 'active', true),
                    JSON_OBJECT('stageCode', 'OFFER', 'sortOrder', 5, 'active', true),
                    JSON_OBJECT('stageCode', 'HIRED', 'sortOrder', 6, 'active', true)
                ), 1
                WHERE NOT EXISTS (SELECT 1 FROM tenant_recruitment_policies)
                """);
        if (!tableExists(statement, "recruitment_stages") || !tableExists(statement, "jobs")) {
            return;
        }
        statement.execute("""
                UPDATE recruitment_stages rs
                SET rs.sort_order = rs.sort_order + 1
                WHERE rs.stage_code IN ('OFFER', 'HIRED')
                  AND NOT EXISTS (
                      SELECT 1 FROM (
                          SELECT DISTINCT job_id FROM recruitment_stages WHERE stage_code = 'HUMAN_INTERVIEW'
                      ) existing WHERE existing.job_id = rs.job_id
                  )
                """);
        statement.execute("""
                INSERT INTO recruitment_stages (job_id, stage_code, name, sort_order, is_terminal, active)
                SELECT j.id,
                       'HUMAN_INTERVIEW',
                       'Human Interview',
                       COALESCE((
                           SELECT MIN(rs_offer.sort_order) - 1
                           FROM recruitment_stages rs_offer
                           WHERE rs_offer.job_id = j.id AND rs_offer.stage_code = 'OFFER'
                       ), 4),
                       0,
                       1
                FROM jobs j
                WHERE EXISTS (SELECT 1 FROM recruitment_stages rs_any WHERE rs_any.job_id = j.id)
                  AND NOT EXISTS (
                      SELECT 1 FROM recruitment_stages rs_hi
                      WHERE rs_hi.job_id = j.id AND rs_hi.stage_code = 'HUMAN_INTERVIEW'
                  )
                """);
    }

    /** Mirrors V34 for tenants whose Flyway history skipped it. */
    private static void ensureCvApplicationCopy(Statement statement) throws SQLException {
        if (!tableExists(statement, "cvs") || columnExists(statement, "cvs", "is_application_copy")) {
            return;
        }
        statement.execute(
                "ALTER TABLE cvs ADD COLUMN is_application_copy TINYINT(1) NOT NULL DEFAULT 0 AFTER application_id");
    }

    private static void backfillJobAssignments(Statement statement) throws SQLException {
        if (!tableExists(statement, "jobs") || !tableExists(statement, "users")) {
            return;
        }
        statement.execute(BACKFILL_JOB_ASSIGNMENTS);
    }

    private static void seedDefaultFeatures(Statement statement) throws SQLException {
        try (ResultSet rs = statement.executeQuery("SELECT COUNT(*) FROM role_permissions")) {
            if (!rs.next() || rs.getLong(1) > 0) {
                return;
            }
        }
        for (String role : new String[] {"HR", "RECRUITER"}) {
            for (String feature : FEATURES) {
                statement.execute(
                        "INSERT IGNORE INTO role_permissions (`role`, feature_code) VALUES ('"
                                + role + "', '" + feature + "')");
            }
        }
    }

    private static boolean tableExists(Statement statement, String table) throws SQLException {
        try (ResultSet rs = statement.executeQuery(
                "SELECT COUNT(*) FROM information_schema.tables WHERE table_schema = DATABASE() AND table_name = '"
                        + table + "'")) {
            return rs.next() && rs.getLong(1) > 0;
        }
    }

    private static boolean columnExists(Statement statement, String table, String column) throws SQLException {
        try (ResultSet rs = statement.executeQuery(
                "SELECT COUNT(*) FROM information_schema.columns WHERE table_schema = DATABASE()"
                        + " AND table_name = '" + table + "' AND column_name = '" + column + "'")) {
            return rs.next() && rs.getLong(1) > 0;
        }
    }

    private static boolean columnNullable(Statement statement, String table, String column) throws SQLException {
        try (ResultSet rs = statement.executeQuery(
                "SELECT IS_NULLABLE FROM information_schema.columns WHERE table_schema = DATABASE()"
                        + " AND table_name = '" + table + "' AND column_name = '" + column + "'")) {
            return rs.next() && "YES".equalsIgnoreCase(rs.getString(1));
        }
    }

    private static boolean indexExists(Statement statement, String table, String index) throws SQLException {
        try (ResultSet rs = statement.executeQuery(
                "SELECT COUNT(*) FROM information_schema.statistics WHERE table_schema = DATABASE()"
                        + " AND table_name = '" + table + "' AND index_name = '" + index + "'")) {
            return rs.next() && rs.getLong(1) > 0;
        }
    }

    private static Integer columnLength(Statement statement, String table, String column) throws SQLException {
        try (ResultSet rs = statement.executeQuery(
                "SELECT CHARACTER_MAXIMUM_LENGTH FROM information_schema.columns WHERE table_schema = DATABASE()"
                        + " AND table_name = '" + table + "' AND column_name = '" + column + "'")) {
            if (!rs.next()) {
                return null;
            }
            long value = rs.getLong(1);
            return rs.wasNull() ? null : (int) value;
        }
    }
}
