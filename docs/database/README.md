# Database Design & ERD — SmartHire-AI

> **Nguồn sự thật:** Flyway migration trong `backend/src/main/resources/db/migration/` (master + tenant).
> Entity JPA trong `backend/src/main/java/com/smarthire/domain/` là ánh xạ của schema đó, **không** phải nguồn sự thật.
> Khi hai bên lệch nhau, SQL migration thắng.
>
> **BẮT BUỘC:** Mới tạo bảng gì trong database thì phải tạo luôn entity tương ứng
> ([`MAINTENANCE.md` §1.1](MAINTENANCE.md#11-bắt-buộc-kèm-entity-khi-tạo-bảng),
> [`.cursor/rules/migration-entity-sync.mdc`](../../.cursor/rules/migration-entity-sync.mdc)).

| Thông tin | Giá trị |
|---|---|
| Quy trình tuyển dụng linh hoạt theo Tenant & Job 2026-12-13 | Tenant V67 (`V67__tenant_recruitment_policies.sql`): Tạo bảng `tenant_recruitment_policies` (entity `TenantRecruitmentPolicy`) lưu cấu hình bật/tắt, thứ tự vòng mặc định và `allow_job_override`; bổ sung `HUMAN_INTERVIEW` vào `RecruitmentStageCode` (7 vòng) và backfill `HUMAN_INTERVIEW` vào `recruitment_stages` cho các job hiện có |
| Quay màn hình bài thi & Phỏng vấn AI 2026-12-01 | Tenant V64 (`V64__screen_recordings.sql`): Thêm `screen_recording_url`, `screen_recording_public_id`, `screen_recording_duration_seconds`, `screen_recording_uploaded_at` trên `submissions` (`Submission`) và `ai_interviews` (`AiInterview`) để lưu liên kết video quay màn hình ứng viên trên Cloudinary (tách thư mục theo tenant) |
| Giám sát trực tiếp & Chống gian lận Bài đánh giá 2026-11-16 | Tenant V63 (`V63__assessment_strict_proctoring.sql`): Thêm `strict_proctor_enabled`, `proctor_meet_url` trên `tests` (entity `JobTest`) và `proctor_approved`, `proctor_approved_at`, `proctor_candidate_ready`, `proctor_meet_url`, `proctor_violations_count`, `proctor_terminated_reason` trên `submissions` (entity `Submission`) phục vụ mô hình giám sát Hybrid (AI Auto-Proctor & Strict Live Proctor qua Meet có HR duyệt) |
| Chuẩn hoá tên gói cước (bỏ hậu tố tiếng Anh) 2026-11-14 | Master V40 (`V40__clean_subscription_plan_names.sql`) chuẩn hóa tên các gói cước mặc định trên `subscription_plans` và snapshot `tenant_subscriptions` (loại bỏ `(Starter)`, `(Professional)`, `(Enterprise Scale)`), giao diện đa ngôn ngữ (EN, VI, JA) xử lý động qua tầng i18n |
| AI Interview RAG & Vector Evaluation 2026-11-12 | Master V41 (`V41__enable_pgvector_and_vector_store.sql`): kích hoạt extension `vector` và bảng `vector_store`. Tenant V62 (`V62__ai_interview_rag_evaluation.sql`) tạo bảng `ai_interview_rag_audits` (entity `AiInterviewRagAudit`, 2 FK tới `ai_interviews` và `ai_questions`, 1 index `idx_rag_audit_interview`) lưu vết đánh giá ngữ nghĩa và độ tương đồng Cosine vector RAG |
| Nhật ký hệ thống Tenant thay thế audit log 2026-11-13 | Master V39 (`V39__tenant_system_logs.sql`) xóa `platform_audit_logs`, tạo `tenant_system_logs` (entity `TenantSystemLog`, 4 index) phục vụ System/Application Logs theo ngữ cảnh Tenant (`tenant_code`, `trace_id` SLF4J MDC, `category`, `endpoint`, `status_code`, `stack_trace`) |
| Đa ngôn ngữ nội dung đánh giá AI 2026-11-13 | Tenant V61 (`V61__ai_localized_contents.sql`) tạo `ai_localized_contents` (entity `AiLocalizedContent`, UNIQUE `uk_ai_loc_content`, 1 index tra cứu `idx_ai_loc_lookup`) phục vụ Progressive Auto-Localization và cache 2 tầng (Redis + Tenant DB) cho nhận xét AI đa ngôn ngữ |
| Lưu cấu hình báo giá trên Lead 2026-11-12 | Master V38 (`V38__consultation_proposed_tenant_slug.sql`) thêm `proposed_code` (`VARCHAR(64)`), `proposed_subdomain` (`VARCHAR(128)`), `quoted_plan_id` (`BIGINT`) nullable vào `consultation_requests` (entity `ConsultationRequest`) để giữ lại mã doanh nghiệp, subdomain và gói báo giá đã chỉnh sửa khi quay lại deal wizard. Không thêm bảng/entity/FK/UNIQUE/index |
| Lưu việc làm & Thông báo việc làm mới 2026-11-12 | Tenant V60 (`V60__saved_jobs_and_job_alerts.sql`) tạo `saved_jobs` (entity `SavedJob`, 2 FK `ON DELETE CASCADE`, UNIQUE `(candidate_id, job_id)`, 2 index) và `job_alerts` (entity `JobAlert`, 1 FK `ON DELETE CASCADE`, 2 index), đồng thời bổ sung index `idx_rec_subject_target` trên `recommendations (subject_type, subject_id, target_type, score DESC)` |
| Thống nhất pháp nhân Đà Nẵng, TPBank & Luật BVDLCN 2025 2026-11-11 | Master V37 (`V37__unify_da_nang_legal_entity_and_tpbank.sql`) cập nhật `DEFAULT` cho 7 cột Bên A trên `contracts` về cụm Đà Nẵng (`0110888999`, FPT Đà Nẵng, `0988.888.888`, `support@smarthire.top`) và TPBank (`07744348801`, Chi nhánh Đà Nẵng); chuẩn hoá `policy_type` mới trên `master_consent_logs` sang `PRIVACY_POLICY_2025` (Luật BVDLCN 2025 & NĐ 356/2025/NĐ-CP). Không đổi số bảng/entity/FK/UNIQUE/index |
| Bỏ thuế VAT trên hợp đồng & hoá đơn 2026-11-09 | Master V36 (`V36__remove_tax_columns.sql`) xóa `contracts.tax_rate`, `contracts.tax_amount` và `invoices.tax_rate` (cùng field tương ứng trên entity `Contract`, `Invoice`). Giữ nguyên Mã số thuế doanh nghiệp (`tax_code`, `party_b_tax_code`, `billing_tax_code`). Không đổi số bảng/entity/FK/UNIQUE/index |
| Tự động chấm đề & giao kết quả 2026-10-28 | Tenant V59 thêm `tests.auto_grading_enabled` BOOLEAN NOT NULL DEFAULT FALSE (entity `JobTest.autoGradingEnabled`). Khi bật (`true`): AI & Sandbox chấm xong sẽ tự động chốt điểm chính thức (`score = suggestedScore`), cập nhật trạng thái `GRADED`, settle trạng thái ứng viên và gửi email kết quả cho ứng viên ngay mà không cần nhà tuyển dụng duyệt thủ công. Không thêm bảng/FK/UNIQUE/index |
| Nguồn đề thi 2026-10-27 | Tenant V58 thêm `tests.origin` VARCHAR(32) NOT NULL DEFAULT `AUTHORED` (entity `JobTest.origin`, enum `TestOrigin`: `AUTHORED`, `GENERATED`). Backfill `GENERATED` khi description là câu tạo tự động từ ngân hàng. Không thêm bảng/FK/UNIQUE/index. `TestStatus` giữ nguyên |
| Assessment ops hardening 2026-10-25 | Tenant V55: `coding_problems.verified_at` / `verified_language`; `tests.coding_test_weight_percent` INT NOT NULL DEFAULT 90; `answers.custom_run_count` INT NOT NULL DEFAULT 0; `email_outbox.reference_key` VARCHAR(128) + UNIQUE `(purpose, reference_key)`. Không thêm bảng/entity mới |
| Coding authoring aids 2026-10-25 | Tenant V56 thêm `coding_problems.constraints_text` TEXT nullable (entity `CodingProblem.constraintsText`) và `test_cases.explanation` TEXT nullable (entity `TestCase.explanation`). Không thêm bảng/FK/UNIQUE/index |
| AI Interview Speech Tasks 2026-10-15 | Master V34 seed 2 dòng `ai_model_configs`: `INTERVIEW_STT`, `INTERVIEW_TTS` (GEMINI). Không đổi schema. STT/TTS đọc provider/model/key từ Master DB; Interview/CV giữ fallback môi trường; Assessment giữ `AI_ASSESSMENT_*`, ưu tiên `CODE_GRADING` từ Master DB khi chấm bài |
| AI Model Registry & Catalog 2026-10-15 | Master V33 nâng cấp bảng `ai_model_pricings` thành Danh mục Model AI chuẩn hóa (entity `AiModelPricing`: thêm `display_name`, `context_window`, `supports_json`), seed bổ sung đầy đủ Groq, OpenRouter, Gemini Lite, Cursor và liên kết Dropdown FE loại bỏ hoàn toàn sai lệch gõ tay |
| AI Model Fallback Chain Waterfall 2026-10-15 | Master V32 thêm cột `fallback_chain` JSONB nullable vào `ai_model_configs` (entity `AiModelConfig.fallbackChain`) hỗ trợ chuỗi fallback dự phòng đa cấp (Cascade Routing) khi gặp 429 hoặc lỗi quota. Tự động tích hợp Redis 429 cooldown TTL để bảo vệ DB |
| Model sàng lọc CV 2026-10-14 | Master V31 đổi `CV_PARSING` từ `gemini-3.8-flash` (API 503) sang `gemini-3.5-flash-lite`. V30 đổi `gemini-3.6-flash` sang `gemini-3.5-flash-lite` và failover sang `gemini-3.1-flash-lite`. Không thêm bảng/cột/entity/FK/UNIQUE/index |
| Quy tắc ứng tuyển của ứng viên 2026-10-12 | Tenant V52 thêm `applications.withdraw_reason` VARCHAR(255) nullable (entity `Application.withdrawReason`) và 3 index `idx_app_candidate_status`, `idx_app_status_updated`, `idx_cvs_retain_until`. Enum `NotificationCategory` thêm `APPLICATION`. Không thêm bảng/entity/FK/UNIQUE. Quy tắc mới: một đơn đang xét/ứng viên, trượt CV ⇒ `REJECTED`, đơn đã kết thúc không mở lại, chỉ rút đơn khi chưa có kết quả lọc CV, `cvs.retain_until` đặt khi đơn kết thúc |
| Cấu hình AI Interview 2026-10-15 | Đổi provider/model/endpoint fallback sang OPENAI, vanilj/llama-3-8b-instruct-32k-v0.1:Q4_K_M và endpoint ngrok; không đổi datasource, Flyway, schema, entity hoặc số bảng/migration. |
| Duyệt assessment 2026-10-14 | Không đổi số bảng/entity/FK/UNIQUE/index/migration. Dùng `answers` cho điểm chính thức và evidence, `test_cases.weight` cho phần trăm hidden test; thêm giá trị nghiệp vụ `ASSESSMENT_RESULT` vào `email_outbox.purpose` (VARCHAR hiện có), gửi qua worker tenant |
| AI Metering, Cost Tracking & Tenant Quota Override 2026-10-11 | Master V28 tạo 2 bảng `ai_model_pricings` (entity `AiModelPricing`, UNIQUE `uk_ai_model_pricings_provider_model`, index `idx_ai_model_pricings_provider`, seed đơn giá USD/1M tokens) và `tenant_ai_usage_daily` (entity `TenantAiUsageDaily`, 1 FK `fk_taud_tenant` `ON DELETE CASCADE` tới `tenants`, UNIQUE `uk_tenant_ai_usage_daily_dim`, 2 index `idx_taud_tenant_date` & `idx_taud_usage_date`) phục vụ ghi nhận bất đồng bộ token/latency/chi phí AI theo ngày & tác vụ |
| Kiến trúc Quản lý Gói & Thuê bao SaaS B2B 2 Tầng 2026-10-10 | Master V27 bổ sung versioning/bảo lưu giá (`version`, `parent_plan_id` + `fk_sp_parent_plan`, `is_custom`, `target_tenant_id` + `fk_sp_target_tenant`, `is_archived`, 2 index) cho `subscription_plans` (`SubscriptionPlan`) và snapshot hợp đồng/vòng đời/proration (`plan_code_snapshot`, `plan_name_snapshot`, `plan_version_snapshot`, `contracted_price_yearly`, 6 cột `snapshot_max_*`, `snapshot_features_json`, `grace_period_ends_at`, `next_plan_id` + `fk_ts_next_plan`, `prorated_credit_amount`, `upgraded_from_subscription_id` + `fk_ts_upgraded_from`, `canceled_at`, `cancel_reason`, 2 index) cho `tenant_subscriptions` (`TenantSubscription`) |
| Tích hợp Dropbox Sign API Hợp đồng B2B 2026-10-09 | Master V26 bổ sung `esign_provider`, `external_signature_request_id` (+ index `idx_contracts_external_sig_req_id`), `esign_details_url`, `esign_test_mode`, `signed_pdf_bytes` (BYTEA) trên `contracts` (`Contract`) và `external_signature_id` trên `contract_signatures` (`ContractSignature`) phục vụ ký số Remote Email Signing qua Dropbox Sign API v3 kèm Audit Trail & SHA-256 checksum |
| Click-wrap Legal Consent Checkout 2026-10-09 | Master V25 tạo bảng `master_consent_logs` + entity `MasterConsentLog` (2 FK `ON DELETE SET NULL` tới `tenants` và `invoices`, 3 index tra cứu) và thêm 3 cột snapshot đồng thuận pháp lý (`terms_accepted`, `terms_version`, `terms_accepted_at`) vào `invoices` |
| Tách vật lý Candidate & User 2026-10-08 | Tenant V51 (đánh lại từ V50 vì trùng `V50__company_email_settings` trên DB tenant) tạo bảng `candidates` + entity `Candidate`, gộp và xóa `user_profiles` (`UserProfile`), thêm `phone`/`avatar_url`/`job_title` + `idx_users_role_status` cho `users`, chuyển 6 FK ứng viên (`applications`, `cvs.candidate_id`, `submissions`, `practice_sessions`, `ai_interview_consents`, `oauth_accounts.candidate_id`) sang `candidates(id)`, bổ sung `candidate_id` nullable + FK cho 2 bảng đa tác nhân (`notifications`, `notification_preferences`) |
| Cấu hình Gmail công ty 2026-10-07 | Tenant V50 (đánh lại từ V46 vì trùng `V46__cv_builder_data`) tạo bảng `company_email_settings` lưu thông tin Gmail gửi thư và mật khẩu ứng dụng mã hóa; thêm entity `CompanyEmailSetting`. Bắt buộc có Gmail mới gửi được email. Không thêm FK/UNIQUE |
| Cài đặt thông báo 2026-10-07 | Tenant V49 tạo `notification_preferences` + entity `NotificationPreference`, enum `NotificationCategory` (`AI_INTERVIEW`, `ASSESSMENT`, `HUMAN_INTERVIEW`); 1 FK CASCADE tới `users`, 1 UNIQUE `(user_id, category)`. Không có dòng nghĩa là bật cả web lẫn email |
| Trạng thái ứng viên 2026-10-07 | Bổ sung ApplicationStatus.HUMAN_INTERVIEW (phỏng vấn người–người); INTERVIEW giữ nghĩa phỏng vấn AI. DB dùng VARCHAR(32), không cần migration; số bảng/entity/FK/index không đổi |
| Human Interview 2026-10-06 | Tenant V48 thêm `interviews.configuration_json` JSON nullable (entity `Interview.configurationJson`), index `idx_human_schedule_window(status, scheduled_start, scheduled_end)` và `idx_interview_participant_user(user_id, interview_id)`. Không thêm bảng/entity/FK/UNIQUE. ScheduleStatus bổ sung DRAFT và RESCHEDULE_REQUESTED |
| CV Builder đợt 3 2026-10-05 | `builder_data` có thêm `sections[].items[].rows[]` (≤ 8 dòng `{label, value}`, bảng 2 cột mẫu Enterprise; `description` đồng bộ từ rows), `personalInfo.avatarCrop` và `theme.avatar` (khung ảnh tùy chỉnh). Không có migration, không thêm bảng/entity/FK/index |
| CV Builder đợt 2 2026-10-04 | Tenant V47 thêm `cvs.share_token` VARCHAR(64) nullable + UNIQUE `uk_cvs_share_token` (entity `Cv.shareToken`) cho link chia sẻ công khai chỉ đọc. `builder_data` có thêm `personalInfo.avatarUrl`, `language`. Không thêm bảng/entity/FK |
| CV Builder 2026-10-04 | Tenant V46 thêm `cvs.builder_data` JSON nullable (entity `Cv.builderData`); CV tạo bằng trình tạo CV được render PDF và đi qua pipeline CV hiện có. Không thêm bảng/entity/FK/UNIQUE/index |
| Danh mục công ty 2026-10-04 | Tenant V45 (đánh lại từ V42 vì trùng `V42__ai_answer_speech_metrics`) tạo `company_directory_entries` cho phòng ban/địa điểm; UNIQUE `(entry_type, name)`; backfill giá trị đang dùng từ `jobs`. Job service chỉ nhận phòng ban/địa điểm có trong danh mục. Không thêm FK |
| AI Conversation 2026-10-03 | Tenant V44 thêm `interview_sessions`/`interview_messages` và 2 entity; 2 FK CASCADE, 3 UNIQUE; lịch sử chat và metadata audio riêng tư. Phiên mới có `conversationVersion=1` trong JSON snapshot; báo cáo toàn phiên schemaVersion 3 |
| Assessment tự động 2026-10-03 | Tenant V43: `jobs.assessment_config_json` JSON nullable; `tests.assigned_application_id` nullable + UNIQUE + FK RESTRICT tới `applications`. Không thêm bảng/entity; thêm 1 FK và 1 UNIQUE |
| Spring AI Communication 2026-10-02 | Master V24 cập nhật model mặc định Interview đã lỗi thời sang `gemini-2.5-flash` và ngân sách tối thiểu 8192 token; giữ model admin đã chọn khác. Tenant V42 thêm `ai_answers.speech_metrics_json` nullable; không thêm bảng/entity/FK/UNIQUE/index |
| Ngân hàng câu hỏi chung 2026-10-02 | Tenant V41: `questions.test_id` nullable, thêm `authoring_metadata` JSON và `bank_archived` BOOLEAN; không thêm bảng, entity, FK, UNIQUE hoặc index. Ngân hàng chung đọc cả câu độc lập và câu từ assessment; chỉ sửa/lưu trữ câu độc lập qua API ngân hàng |
| AI Interview lộ trình 2026-09-28 | V35 (đánh lại từ V34 vì trùng V34 `cv application copy` của nhánh khác): cột JSON cấu hình/lộ trình trên `jobs`, snapshot + báo cáo + `attempt_number` + `expires_at` trên `ai_interviews`, rubric/trắc nghiệm trên `ai_questions`, `ai_feedbacks.evaluation_json`, index `idx_ai_interview_expiry`. Không thêm bảng, FK hay UNIQUE |
| AI Interview API 2026-09-28 | Thêm truy vấn đếm câu hỏi theo phiên để tự cập nhật trạng thái; không đổi schema, entity, FK hay migration |
| AI Interview workflow 2026-09-27 | V25: cấu hình AI Interview theo job, `applications.cv_screening_status`, cột worker; V26: 30–40 câu hỏi, bảng `ai_interview_logs` + entity `AiInterviewLog` |
| Phân bổ phòng ban theo địa điểm 2026-10-21 | Tenant V57 (đánh lại từ V55 vì trùng `V55__assessment_ops_hardening`) tạo `company_location_departments` (entity `CompanyLocationDepartment`, UNIQUE `(location_name, department_name)`, 2 index tra cứu); lưu quan hệ N:M giữa địa điểm và phòng ban, backfill từ jobs |
| Phân tích GitHub khi sàng CV 2026-10-21 | Tenant V54 tạo `github_analyses` (entity `GithubAnalysis`, 2 FK CASCADE, UNIQUE `(cv_id, job_id)`) và `github_repo_caches` (entity `GithubRepoCache`, không FK, UNIQUE repo+commit+fingerprint+strategy). Không lưu source code. Điểm GitHub tách khỏi `match_scores` |
| Kiến trúc | Separate Database per Tenant |
| Số database logic | 2 loại (1 Master + N Tenant) |
| Bảng tenant sau V67 | 79 bảng (tính thêm `candidate_device_tokens` V66 và `tenant_recruitment_policies` V67); không tính Flyway history |
| Entity JPA tenant | 74 class `@Entity` theo checkout hiện tại; V66/V67 bổ sung `CandidateDeviceToken`, `TenantRecruitmentPolicy` |
| Khoá ngoại tenant | 103 (`candidate_device_tokens.candidate_id` ở V66; V67 không thêm FK) |
| Ràng buộc UNIQUE tenant | V61 thêm `uk_ai_loc_content`. V60 thêm `uk_saved_jobs_candidate_job`. V57 thêm `uk_company_loc_dept`. V55 thêm `uk_email_outbox_purpose_ref`. V54 thêm `uk_github_analyses_cv_job` và `uk_github_repo_cache`. V53 thêm `uk_cp_question`. V51 thêm `uk_candidates_email` và `uk_notification_preference_candidate_category` |
| Số file migration trong repo | 102 (41 master + 61 tenant trong pipeline); V9 redesign nằm ngoài pipeline |
| Assessment đa phần 2026-10-12 | Tenant V53: rubric, khóa phần trắc nghiệm, gợi ý/duyệt điểm, liên kết coding→question và template sandbox; không thêm bảng/entity; thêm 2 FK và 1 UNIQUE |
| Cập nhật lần cuối | Tenant `V67` (`tenant_recruitment_policies`), Tenant `V66` (`candidate_device_tokens`), Tenant `V65` (`job_rag_knowledge_base`), Tenant `V64` (`screen_recordings`), Tenant `V63` (`assessment_strict_proctoring`) |
| Dọn legacy V21 | Xóa 19 bảng và dữ liệu legacy, xóa 2 cột ID legacy trong ranking; không chuyển ID cũ sang bản ghi mới |
| Metadata assessment 2026-09-25 | V13: `tests.created_by/updated_at`, `questions.difficulty/skill/explanation` cho Excel/UI authoring |
| Sửa lỗi assessment 2026-09-24 | V10/V11 khớp checksum lịch sử; V12 tạo schema mới và giữ bảng cũ; migration lỗi phải chặn mở tenant pool |
| Rà soát assessment 2026-09-21 | Bổ sung query/khóa hàng và nghiệp vụ MCQ; không đổi bảng, entity, FK, UNIQUE hay migration |

**Mục lục theo đúng thứ tự đặc tả**

1. [Database Architecture](#1-database-architecture)
2. [Database List](#2-database-list)
3. [Entity List](#3-entity-list)
4. [ERD](#4-erd)
5. [Entity Description](#5-entity-description)
6. [Table Specification / Data Dictionary](#6-table-specification--data-dictionary)
7. [Relationships](#7-relationships)
8. [Business Rules & Constraints](#8-business-rules--constraints)
9. [Index & Security](#9-index--security)
10. [Physical Database / Migration](#10-physical-database--migration)

**Tài liệu con**

| File | Nội dung |
|---|---|
| [`DATA_DICTIONARY_MASTER.md`](DATA_DICTIONARY_MASTER.md) | Đặc tả cột chi tiết 19 bảng Master (PostgreSQL) |
| [`DATA_DICTIONARY_TENANT.md`](DATA_DICTIONARY_TENANT.md) | Schema Tenant: mô hình hiện hành; V21 đã loại bỏ archive V12; V27–V32 thêm screening, assignment, landing |
| [`MAINTENANCE.md`](MAINTENANCE.md) | Quy trình bắt buộc khi schema hoặc entity thay đổi |

---

## 1. Database Architecture

### 1.1 Mô hình tổng thể

SmartHire-AI áp dụng **Separate Database per Tenant**: mỗi doanh nghiệp khách hàng sở hữu một database MySQL
riêng biệt với schema giống hệt nhau. Một database PostgreSQL trung tâm (Master) giữ danh bạ doanh nghiệp,
gói cước, hoá đơn và thông tin kết nối tới từng database tenant.

Không có bảng nào trong tenant DB chứa cột `tenant_id`. Việc cách ly dữ liệu **hoàn toàn** dựa vào việc
chọn đúng `DataSource` tại thời điểm chạy, nên rò rỉ dữ liệu chéo doanh nghiệp là bất khả thi ở tầng SQL.

```mermaid
flowchart TB
    REQ["HTTP Request<br/>header X-Tenant-ID hoặc subdomain"]
    ITC["TenantWebInterceptor"]
    CTX["TenantContext<br/>(ThreadLocal)"]
    RES["CurrentTenantIdentifierResolverImpl"]
    REG["TenantRegistryService<br/>+ TenantCredentialService"]
    PRV["DynamicMultiTenantConnectionProvider"]

    subgraph MASTER["Persistence Unit: master"]
        MEMF["masterEntityManagerFactory<br/>hbm2ddl = validate"]
        MDS["HikariCP · 1 pool"]
        PG[("PostgreSQL<br/>smarthire_master<br/>19 bảng")]
    end

    subgraph TENANT["Persistence Unit: tenant"]
        TEMF["tenantEntityManagerFactory<br/>hbm2ddl = none"]
        TDS["HikariCP · 1 pool / tenant<br/>tối đa TENANT_MAX_POOLS"]
        MY1[("MySQL<br/>tenant_acme<br/>60 tables")]
        MY2[("MySQL<br/>tenant_globex<br/>60 tables")]
        MYN[("MySQL<br/>tenant_...<br/>60 tables")]
    end

    REQ --> ITC --> CTX --> RES --> PRV
    REG -. "đọc db_url / db_username / db_password đã mã hoá" .-> PRV
    REG --> MEMF
    MEMF --> MDS --> PG
    PRV --> TEMF --> TDS
    TDS --> MY1
    TDS --> MY2
    TDS --> MYN
```

### 1.2 Hai persistence unit tách rời

| Hạng mục | Master | Tenant |
|---|---|---|
| Cấu hình | `config/MasterJpaConfig.java` | `config/MultiTenantJpaConfig.java` |
| Package entity quét | `com.smarthire.domain.master` | `com.smarthire.domain.tenant` |
| EntityManagerFactory | `masterEntityManagerFactory` | `tenantEntityManagerFactory` (`@Primary`) |
| TransactionManager | `masterTransactionManager` | `tenantTransactionManager` (`@Primary`) |
| RDBMS | PostgreSQL | MySQL |
| `hibernate.hbm2ddl.auto` | `validate` | `none` |
| Naming strategy | `CamelCaseToUnderscoresNamingStrategy` | Tên cột khai báo tường minh trong entity |
| DataSource | Một HikariCP cố định | `DynamicMultiTenantConnectionProvider` cấp pool theo tenant |
| Kiểu thời gian trong entity | `LocalDateTime` | `Instant` |
| Kiểu khoá ngoại trong entity | `Long` thô (không có association) | `@ManyToOne(fetch = LAZY)` |

> Giá trị `spring.jpa.hibernate.ddl-auto: auto` trong `application.yml` là giá trị **không hợp lệ** nhưng
> vô hại, vì cả hai `EntityManagerFactory` đều ghi đè nó bằng `validate` và `none`.

### 1.3 Cơ chế fail-closed khi thiếu ngữ cảnh tenant

`CurrentTenantIdentifierResolverImpl` trả về sentinel `__no_tenant__` khi `TenantContext` rỗng, blank, hoặc
bằng `smarthire_master`. Sentinel này không ứng với datasource nào nên registry từ chối trước khi có bất kỳ
truy cập JDBC nào. Hệ quả: một request hoặc một `@RabbitListener` quên set `TenantContext` sẽ **hỏng ngay**,
thay vì âm thầm đọc nhầm database của doanh nghiệp khác.

---

## 2. Database List

| # | Database | RDBMS | Số bảng | Instance | Phạm vi dữ liệu | Migration path |
|---|---|---|---|---|---|---|
| 01 | `smarthire_master` | PostgreSQL | 19 | Duy nhất toàn nền tảng | Doanh nghiệp, gói cước, hoá đơn, hợp đồng B2B, giao dịch thanh toán, usage, AI engine, quản trị nền tảng | `db/migration/master` |
| 02 | `<db_name> theo từng tenant` | MySQL | 55 theo pipeline repo | N instance, mỗi doanh nghiệp một database | Toàn bộ nghiệp vụ tuyển dụng của một doanh nghiệp | `db/migration/tenant` |

**Cấu hình kết nối** (`application.yml`, không commit giá trị thật):

| Thuộc tính | Biến môi trường | Mặc định |
|---|---|---|
| Master URL | `MASTER_DB_URL` | `jdbc:postgresql://localhost:5432/smarthire_master` |
| Master pool | `MASTER_DB_POOL_SIZE` | `10` |
| Tenant base URL | `TENANT_MYSQL_BASE_URL` | `jdbc:mysql://localhost:3306` |
| Tenant pool size | `TENANT_DB_POOL_SIZE` | `5` |
| Số pool tenant tối đa | `TENANT_MAX_POOLS` | `20` |
| Khoá mã hoá credential | `TENANT_CREDENTIALS_KEY` | bắt buộc, không mặc định |
| Tài khoản provisioning | `TENANT_PROVISIONING_USERNAME` | `smarthire_provisioner` |

---

## 3. Entity List

### 3.1 Master — 19 entity (`com.smarthire.domain.master.entity`)

| No | Entity | Bảng | Nhóm | Ghi chú |
|---|---|---|---|---|
| 01 | `TenantInfo` | `tenants` | Tenant | Gốc của Master DB |
| 02 | `SubscriptionPlan` | `subscription_plans` | Subscription | Bảng tra cứu gói + hạn mức, hỗ trợ versioning/grandfathering & custom Enterprise (V27) |
| 03 | `TenantSubscription` | `tenant_subscriptions` | Subscription | Gói đang áp dụng cho tenant kèm 11 cột snapshot hợp đồng (V27) |
| 04 | `Invoice` | `invoices` | Billing | Hoá đơn tài chính (mang snapshot `terms_accepted`, `terms_version`, `terms_accepted_at` từ V25) |
| 05 | `InvoiceLineItem` | `invoice_line_items` | Billing | Chi tiết dòng hàng hoá đơn (V10, V23) |
| 06 | `PaymentTransaction` | `payment_transactions` | Billing | Lịch sử giao dịch cổng thanh toán VNPay / SePay / PayPal (V21, V23) |
| 07 | `Contract` | `contracts` | Legal & B2B | Hợp đồng điện tử B2B tích hợp Dropbox Sign API v3 & SHA-256 checksum (V11, V12, V26) |
| 08 | `ContractSignature` | `contract_signatures` | Legal & B2B | Chữ ký số của từng bên trên hợp đồng (V11, V26) |
| 09 | `TenantUsageDaily` | `tenant_usage_daily` | Analytics | Usage tài nguyên tổng hợp theo ngày (V6) |
| 10 | `PlatformUser` | `platform_users` | Admin | Tài khoản quản trị nền tảng (`WORKSPACE_ADMIN`) |
| 11 | `TenantSystemLog` | `tenant_system_logs` | System / Debug | Nhật ký hệ thống & lỗi ứng dụng cấp Tenant (V39) |
| 12 | `ConsultationRequest` | `consultation_requests` | Sales | Yêu cầu demo/tư vấn B2B từ landing page (V8, V23) |
| 13 | `SystemSetting` | `system_settings` | System | Cấu hình hệ thống toàn sàn, PK tự nhiên `setting_key` (V14) |
| 14 | `AiProviderKey` | `ai_provider_keys` | AI Engine | Kho khóa API AI mã hóa AES-256-GCM (V14) |
| 15 | `AiModelConfig` | `ai_model_configs` | AI Engine | Định tuyến Model AI theo tác vụ, chuỗi fallback đa cấp (V14, V24, V29, V30, V31, V32) |
| 16 | `MasterNotificationLog` | `master_notification_logs` | Notification | Nhật ký gửi email/thông báo cấp nền tảng (V15, V23) |
| 17 | `MasterConsentLog` | `master_consent_logs` | Compliance & Audit | Bằng chứng pháp lý Click-wrap Agreement (`TERMS_OF_SERVICE`, `PRIVACY_POLICY_2025`; bản ghi cũ V25 dùng `PRIVACY_POLICY_ND13`) tại checkout |
| 18 | `AiModelPricing` | `ai_model_pricings` | AI Metering & Catalog | Danh mục Model AI chuẩn hóa & Đơn giá USD/1M tokens (V28, V33) |
| 19 | `TenantAiUsageDaily` | `tenant_ai_usage_daily` | AI Metering | Thống kê tiêu thụ token, độ trễ & chi phí USD theo ngày/tác vụ/model (V28) |

### 3.2 Tenant — 65 entity (`com.smarthire.domain.tenant.entity`)

| No | Entity | Bảng | Nhóm nghiệp vụ | Kế thừa `BaseEntity` |
|---|---|---|---|---|
| 01 | `User` | `users` | Identity | Có |
| 02 | `Candidate` | `candidates` | Identity | Có |
| 03 | `OauthAccount` | `oauth_accounts` | Identity | Không |
| 04 | `MemberInvitation` | `member_invitations` | Identity | Có |
| 05 | `Job` | `jobs` | Job & Skill | Có |
| 06 | `Skill` | `skills` | Job & Skill | Không |
| 07 | `JobSkill` | `job_skills` | Job & Skill | Không |
| 08 | `RecruitmentStage` | `recruitment_stages` | Job & Skill | Không |
| 09 | `Application` | `applications` | Application pipeline | Có |
| 10 | `ApplicationStatusHistory` | `application_status_history` | Application pipeline | Không |
| 11 | `HiringDecision` | `hiring_decisions` | Application pipeline | Không |
| 12 | `InterviewSchedule` | `interview_schedules` | Direct Interview | Không |
| 13 | `Cv` | `cvs` | CV & AI screening | Có |
| 14 | `CvDocument` | `cv_documents` | CV & AI screening | Không |
| 15 | `CvExtraction` | `cv_extractions` | CV & AI screening | Không |
| 16 | `CvAnalysis` | `cv_analyses` | CV & AI screening | Không |
| 17 | `CvSkill` | `cv_skills` | CV & AI screening | Không |
| 18 | `MatchScore` | `match_scores` | CV & AI screening | Không |
| 19 | `OverallScore` | `overall_scores` | Ranking | Không |
| 20 | `CandidateRanking` | `candidate_rankings` | Ranking | Không |
| 21 | `RankingConfig` | `ranking_configs` | Ranking | Không — PK tự nhiên `job_id` |
| 22 | `RankingSource` | `ranking_sources` | Ranking | Không — PK tự nhiên `application_id` |
| 23 | `Recommendation` | `recommendations` | Ranking | Không |
| 24 | `JobTest` | `tests` | Test & Proctoring | Không |
| 25 | `Question` | `questions` | Test & Proctoring | Không |
| 26 | `Option` | `options` | Test & Proctoring | Không |
| 27 | `CodingProblem` | `coding_problems` | Test & Proctoring | Không |
| 28 | `TestCase` | `test_cases` | Test & Proctoring | Không |
| 29 | `Submission` | `submissions` | Test & Proctoring | Không |
| 30 | `Answer` | `answers` | Test & Proctoring | Không |
| 31 | `CodingSubmission` | `coding_submissions` | Test & Proctoring | Không |
| 32 | `ProctorEvent` | `proctor_events` | Test & Proctoring | Không |
| 33 | `ProctorReport` | `proctor_reports` | Test & Proctoring | Không |
| 34 | `Interview` | `interviews` | Direct Interview | Có |
| 35 | `InterviewParticipant` | `interview_participants` | Direct Interview | Không — PK kép |
| 36 | `InterviewSecuritySetting` | `interview_security_settings` | Direct Interview | Có |
| 37 | `InterviewEvaluation` | `interview_evaluations` | Direct Interview | Không |
| 38 | `AiInterview` | `ai_interviews` | AI Interview | Không |
| 39 | `AiQuestion` | `ai_questions` | AI Interview | Không |
| 40 | `AiAnswer` | `ai_answers` | AI Interview | Không |
| 41 | `AiFeedback` | `ai_feedbacks` | AI Interview | Không |
| 42 | `Notification` | `notifications` | Notification | Không |
| 43 | `EmailOutbox` | `email_outbox` | Notification | Không |
| 44 | `PracticeSession` | `practice_sessions` | Practice | Không |
| 45 | `PracticeAnswer` | `practice_answers` | Practice | Không |
| 46 | `PracticeFeedback` | `practice_feedbacks` | Practice | Không |
| 47 | `RolePermission` | `role_permissions` | Identity | Có |
| 48 | `TenantRole` | `roles` | Identity | Có |
| 49 | `QuestionSkill` | `questionskills` | Test & Skill | Không |
| 50 | `AnswerSelectedOption` | `answer_selected_options` | Test & Skill | Không |
| 51 | `AiInterviewLog` | `ai_interview_logs` | AI Interview | Không |
| 52 | `JobScreeningConfig` | `job_screening_configs` | CV & AI screening | Không — PK tự nhiên `job_id` |
| 53 | `GateScore` | `gate_scores` | CV & AI screening | Có |
| 54 | `JobAssignment` | `job_assignments` | Job & Skill | Có |
| 55 | `LandingPageSetting` | `landing_page_settings` | Branding | Có |
| 56 | `AiInterviewProcessRun` | `ai_interview_process_runs` | AI Interview legacy V2 | Không |
| 57 | `AiInterviewConsent` | `ai_interview_consents` | AI Interview consent | Không |
| 58 | `AiAnswerRecording` | `ai_answer_recordings` | AI Interview legacy audio | Không |
| 59 | `InterviewSession` | `interview_sessions` | AI Conversation V44 | Không |
| 60 | `InterviewMessage` | `interview_messages` | AI Conversation V44 | Không |
| 61 | `CompanyDirectoryEntry` | `company_directory_entries` | Job & Skill | Có |
| 62 | `NotificationPreference` | `notification_preferences` | Notification | Không |
| 63 | `CompanyEmailSetting` | `company_email_settings` | Branding / Mail | Có |
| 64 | `GithubAnalysis` | `github_analyses` | CV & AI screening | Có |
| 65 | `GithubRepoCache` | `github_repo_caches` | CV & AI screening | Có |
| 66 | `CompanyLocationDepartment` | `company_location_departments` | Job & Skill | Có |
| 67 | `SavedJob` | `saved_jobs` | Job & Skill | Có |
| 68 | `JobAlert` | `job_alerts` | Job & Skill | Có |
| 69 | `AiLocalizedContent` | `ai_localized_contents` | Progressive AI Localization | Có |
| 70 | `AiInterviewRagAudit` | `ai_interview_rag_audits` | AI Interview RAG & Vector | Không |
| 71 | `JobKnowledgeDocument` | `job_knowledge_documents` | Job & Company Knowledge Base RAG | Có |
| 72 | `JobKnowledgeChunk` | `job_knowledge_chunks` | Job & Company Knowledge Base RAG | Không |
| 73 | `CandidateDeviceToken` | `candidate_device_tokens` | Notification | Có |
| 74 | `TenantRecruitmentPolicy` | `tenant_recruitment_policies` | Job & Skill / Workflow | Có |

V23 thêm bảng nối `answer_selected_options`, entity `AnswerSelectedOption` (`@EmbeddedId` + `@MapsId`);
`Answer.selectedOptions` là `@OneToMany(mappedBy = "answer", cascade = ALL, orphanRemoval)`.
Enum API `QuestionType`: `MCQ`, `MULTIPLE_CHOICE`, `ESSAY`;
`questions.question_type` vẫn là VARCHAR(32), không có CHECK SQL giới hạn giá trị.

**Bảng lưu trữ V12 đã bị V21 xóa (19 bảng, không có entity):** thêm tiền tố `legacy_v12_` vào các tên
`assessments`, `questions`, `question_options`, `attempts`, `attempt_answers`, `attempt_scores`,
`coding_problems`, `test_cases`, `coding_submissions`, `proctor_events`, `proctor_reports`,
`interviews`, `interview_questions`, `interview_answers`, `interview_answer_analyses`,
`interview_scores`, `interview_feedbacks`, `interview_schedules`, `practice_feedbacks`.
V21 xóa toàn bộ dữ liệu trong các bảng này theo yêu cầu bỏ lịch sử cũ, không chuyển dữ liệu
sang model hiện hành. Các bảng hiện hành và entity không thay đổi.

`BaseEntity` (`@MappedSuperclass`, không sinh bảng) cung cấp `id`, `created_at`, `updated_at` cùng callback
`@PrePersist` / `@PreUpdate`. Các entity không kế thừa nó tự khai báo `@Id` và chỉ có `created_at`.

### 3.3 Enum dùng cho cột trạng thái (`com.smarthire.domain.enums`)

V53: `QuestionType` gồm MCQ, MULTIPLE_CHOICE, ESSAY, CODING. SQL questions.question_type vẫn VARCHAR(32), không enum/CHECK. Rubric weight tổng 100, code có sample+hidden test, điểm duyệt 0..points được service kiểm tra. `uk_cp_question` bảo vệ tối đa một CodingProblem/câu hỏi.

V44 không thêm enum hoặc trạng thái lifecycle: session dùng lifecycle của `ai_interviews`, `ended_at` khóa transcript; `interview_messages.role` là VARCHAR(16), service chỉ ghi `USER`/`ASSISTANT` (SQL không có CHECK role).

| Enum | Bảng · cột sử dụng | Giá trị |
|---|---|---|
| `UserRole` | `users.role` | `TENANT_ADMIN`, `ADMIN`, `HR`, `RECRUITER` (`CANDIDATE` chỉ dùng cho JWT claim / authority, không lưu trong bảng `users` từ V51) |
| `UserStatus` | `users.status`, `candidates.status` | `ACTIVE`, `LOCKED`, `DISABLED` |
| `OAuthProvider` | `oauth_accounts.provider` | `GOOGLE` |
| `InvitationStatus` | `member_invitations.status` | `PENDING`, `ACCEPTED`, `REVOKED` |
| `JobStatus` | `jobs.status` | `DRAFT`, `PUBLISHED`, `PAUSED`, `CLOSED`, `ARCHIVED` |
| `ApplicationStatus` | `applications.status` | `NEW`, `IN_REVIEW`, `ASSESSMENT`, `INTERVIEW`, `HUMAN_INTERVIEW`, `OFFER`, `HIRED`, `REJECTED`, `FAILED`, `WITHDRAWN` |
| `CvScreeningStatus` | `applications.cv_screening_status` | `PENDING`, `PASSED`, `FAILED` |
| `GithubAnalysisStatus` | `github_analyses.status` | `NOT_PROVIDED`, `PENDING`, `PROCESSING`, `COMPLETED`, `PARTIAL`, `FAILED` |
| `HiringDecisionType` | `hiring_decisions.decision` | `HIRE`, `REJECT`, `HOLD` |
| `CvStatus` | `cvs.status` | `UPLOADED`, `PARSING`, `PARSED`, `EXTRACTING`, `ANALYZING`, `ANALYZED`, `FAILED` |
| `TestStatus` | `tests.status` | `DRAFT`, `PUBLISHED`, `ARCHIVED` |
| `TestOrigin` | `tests.origin` | `AUTHORED` (người soạn), `GENERATED` (hệ thống bốc từ ngân hàng). Không thay `TestStatus` |
| `TestSubmissionStatus` | `submissions.status` | `NOT_STARTED`, `IN_PROGRESS`, `SUBMITTED`, `PENDING`, `GRADING`, `COMPLETED`, `GRADED`, `FAILED`, `EXPIRED` |
| `SubmissionStatus` | `coding_submissions.status` | `QUEUED`, `RUNNING`, `PASSED`, `PARTIAL`, `FAILED`, `ERROR` |
| `InterviewStatus` | `interviews.status` | `CREATED`, `SCHEDULED`, `IN_PROGRESS`, `EVALUATED`, `CANCELLED` |
| `AiInterviewStatus` | `ai_interviews.status`, `ai_interview_logs.status` | `CREATED`, `GENERATING`, `QUESTIONS_READY`, `IN_PROGRESS`, `SCORING`, `SCORED`, `PASSED`, `ERROR`, `FAILED` |

Với phiên chưa bắt đầu, service tự chuyển `QUESTIONS_READY` khi số câu hỏi đạt số câu của kế hoạch trong `config_snapshot_json` (câu hỏi–đáp + trắc nghiệm; phiên cũ dùng `jobs.ai_interview_question_count`); thêm/sửa/xóa khiến số câu chưa đủ thì chuyển `CREATED`. `FAILED` chỉ kết thúc hồ sơ khi hết lượt hoặc quá hạn làm lại; còn quyền thì application giữ `INTERVIEW` và lần làm mới là một dòng `ai_interviews` mới (`attempt_number + 1`). `IN_PROGRESS` quá `expires_at` được backend tự chuyển `SCORING`. Đây là quy tắc service, không phải CHECK constraint SQL. API cập nhật phiên không cho sửa trạng thái hoặc điểm thủ công.
| `ScheduleStatus` | `interview_schedules.status` | `DRAFT`, `PROPOSED`, `CONFIRMED`, `RESCHEDULE_REQUESTED`, `CANCELLED`, `DONE` |
| `PracticeStatus` | `practice_sessions.status` | `CREATED`, `IN_PROGRESS`, `COMPLETED`, `FAILED` |
| `NotificationStatus` | **chưa dùng** | `PENDING`, `SENT`, `FAILED` |
| `NotificationCategory` | `notification_preferences.category` | `APPLICATION`, `AI_INTERVIEW`, `ASSESSMENT`, `HUMAN_INTERVIEW` |

Tất cả đều lưu dưới dạng `VARCHAR(32)` với `@Enumerated(EnumType.STRING)`. Database **không** có `CHECK`
constraint, nên miền giá trị chỉ được ứng dụng bảo đảm.

---

## 4. ERD

Các sơ đồ dưới đây chỉ thể hiện **quan hệ và lực lượng (cardinality)**. Danh sách cột đầy đủ nằm ở
[mục 6](#6-table-specification--data-dictionary).

Quy ước Mermaid: `||` đúng một · `o|` không hoặc một · `o{` không hoặc nhiều · `|{` một hoặc nhiều.

### 4.1 Master DB — PostgreSQL (19 bảng)

```mermaid
erDiagram
    tenants ||--o{ tenant_subscriptions : "đăng ký gói"
    subscription_plans ||--o{ tenant_subscriptions : "được áp dụng bởi"
    subscription_plans |o--o{ subscription_plans : "parent_plan_id (V27)"
    tenants |o--o{ subscription_plans : "target_tenant_id (V27)"
    tenants ||--o{ invoices : "phát sinh hoá đơn"
    tenant_subscriptions |o--o{ invoices : "subscription_id"
    contracts |o--o{ invoices : "contract_id (V23)"
    invoices ||--o{ invoice_line_items : "chi tiết dòng hàng"
    invoices ||--o{ payment_transactions : "giao dịch cổng thanh toán"
    tenants |o--o{ payment_transactions : "tenant_id (V23)"
    tenants |o--o{ contracts : "hợp đồng B2B"
    subscription_plans |o--o{ contracts : "plan_id"
    consultation_requests |o--o{ contracts : "consultation_request_id"
    contracts ||--o{ contract_signatures : "chữ ký số"
    tenants |o--o{ consultation_requests : "tenant_id (V23)"
    tenants ||--o{ tenant_usage_daily : "ghi nhận usage theo ngày"
    tenants ||--o{ tenant_ai_usage_daily : "ghi nhận token & chi phí AI theo ngày"
    tenants |o--o{ master_consent_logs : "bằng chứng đồng thuận"
    invoices |o--o{ master_consent_logs : "đồng thuận khi đặt hàng"

    tenants {
        bigint id PK
        varchar code UK
        varchar subdomain UK
        varchar db_name UK
        varchar db_password "đã mã hoá"
        varchar status "PENDING_PAYMENT / PROVISIONING / ACTIVE / SUSPENDED / FAILED / CANCELLED"
    }
    subscription_plans {
        bigint id PK
        varchar code UK
        int version
        bigint parent_plan_id FK
        bigint target_tenant_id FK
        decimal price_yearly
        int max_jobs
        int max_cv_parses
    }
    tenant_subscriptions {
        bigint id PK
        bigint tenant_id FK
        bigint plan_id FK
        bigint next_plan_id FK
        bigint upgraded_from_subscription_id FK
        varchar status
        timestamp ends_at "nullable"
    }
    invoices {
        bigint id PK
        varchar invoice_number UK
        bigint tenant_id FK
        bigint subscription_id FK "ON DELETE SET NULL"
        bigint contract_id FK "ON DELETE SET NULL"
        decimal amount
        boolean terms_accepted
        varchar terms_version
        timestamp terms_accepted_at
    }
    invoice_line_items {
        bigint id PK
        bigint invoice_id FK "ON DELETE CASCADE"
        varchar description
        decimal unit_price
        decimal total_price
    }
    payment_transactions {
        bigint id PK
        bigint invoice_id FK "ON DELETE CASCADE"
        bigint tenant_id FK "ON DELETE SET NULL"
        varchar txn_ref
        varchar payment_gateway
        decimal amount
        varchar transaction_status
    }
    contracts {
        bigint id PK
        varchar contract_number UK
        bigint tenant_id FK "nullable"
        bigint plan_id FK "nullable"
        bigint consultation_request_id FK "nullable"
        varchar esign_provider
        varchar external_signature_request_id
        varchar status
    }
    contract_signatures {
        bigint id PK
        bigint contract_id FK "ON DELETE CASCADE"
        varchar signer_email
        varchar external_signature_id
        varchar status
    }
    master_consent_logs {
        bigint id PK
        bigint tenant_id FK "ON DELETE SET NULL"
        bigint invoice_id FK "ON DELETE SET NULL"
        varchar actor_email
        varchar policy_type
        varchar policy_version
        boolean is_accepted
        varchar ip_address
    }
    tenant_usage_daily {
        bigint id PK
        bigint tenant_id FK
        date usage_date
    }
    tenant_ai_usage_daily {
        bigint id PK
        bigint tenant_id FK "ON DELETE CASCADE"
        date usage_date
        varchar task_type
        varchar provider
        varchar model_name
        decimal estimated_cost_usd
    }
    ai_model_pricings {
        bigint id PK
        varchar provider UK
        varchar model_name UK
        varchar display_name
        int context_window
        boolean supports_json
        decimal input_price_per_1m_tokens
        decimal output_price_per_1m_tokens
    }
    ai_provider_keys {
        bigint id PK
        varchar provider
        varchar key_alias
        text api_key_encrypted
        varchar status
    }
    ai_model_configs {
        bigint id PK
        varchar task_type UK
        varchar provider
        varchar model_name
        jsonb fallback_chain
        boolean is_active
    }
    system_settings {
        varchar setting_key PK
        text setting_value
        varchar category
    }
    master_notification_logs {
        bigint id PK
        varchar tenant_code "tham chiếu mềm"
        varchar type
        varchar status
    }
    platform_users {
        bigint id PK
        varchar email UK
        varchar role
    }
    tenant_system_logs {
        bigint id PK
        varchar tenant_code "tham chiếu mềm"
        varchar level "ERROR/WARN/INFO"
        varchar action
    }
    consultation_requests {
        bigint id PK
        bigint tenant_id FK "ON DELETE SET NULL"
        varchar work_email
        varchar status
    }
```

`platform_users`, `tenant_system_logs`, `master_notification_logs`, `system_settings`, `ai_provider_keys`, `ai_model_configs` và `ai_model_pricings` **không** có khoá ngoại — log và cấu hình nền tảng sống độc lập với vòng đời của từng tenant. `master_consent_logs` dùng FK `ON DELETE SET NULL` tới `tenants` và `invoices` để bằng chứng pháp lý không bị xoá mất khi huỷ tenant.

### 4.2 Tenant DB — bản đồ tổng quan theo nhóm nghiệp vụ

```mermaid
flowchart LR
    subgraph ID["Identity"]
        users
        candidates
        oauth_accounts
        member_invitations
    end
    subgraph JOB["Job & Skill"]
        company_directory_entries
        tenant_recruitment_policies
        jobs
        skills
        job_skills
        recruitment_stages
        saved_jobs
        job_alerts
    end
    subgraph APP["Application pipeline · TRỤC XOAY"]
        applications
        application_status_history
        hiring_decisions
    end
    subgraph CV["CV & AI screening"]
        cvs
        cv_documents
        cv_extractions
        cv_analyses
        cv_skills
        match_scores
    end
    subgraph RANK["Ranking"]
        overall_scores
        candidate_rankings
        ranking_configs
        ranking_sources
        recommendations
    end
    subgraph ASSESS["Test & Proctoring"]
        tests
        submissions
        proctor_reports
    end
    subgraph DIRECT["Direct Interview"]
        interviews
        interview_schedules
        interview_evaluations
    end
    subgraph INT["AI Interview"]
        ai_interviews
        ai_questions
        ai_answers
        ai_feedbacks
        ai_interview_logs
    end
    subgraph OTHER["Notification & Practice"]
        notifications
        notification_preferences
        email_outbox
        practice_sessions
    end

    ID --> JOB
    ID --> APP
    JOB --> APP
    APP --> CV
    APP --> ASSESS
    APP --> RANK
    APP --> DIRECT
    APP --> INT
    ID --> OTHER
```

### 4.3 Tenant — Identity & Access

```mermaid
erDiagram
    candidates ||--o{ oauth_accounts : "liên kết Google (candidate_id)"
    member_invitations }o..o{ users : "không có FK · đối chiếu bằng email"
```

### 4.4 Tenant — Job, Skill & Application pipeline (lõi)

```mermaid
erDiagram
    users ||--o{ jobs : "created_by"
    jobs ||--o{ job_skills : "yêu cầu kỹ năng"
    skills ||--o{ job_skills : "được yêu cầu bởi"
    jobs ||--o{ recruitment_stages : "định nghĩa vòng tuyển"

    jobs ||--o{ applications : "nhận đơn"
    candidates ||--o{ applications : "candidate_id"
    users |o--o{ applications : "assignee_id · nullable"
    recruitment_stages |o--o{ applications : "stage_id · nullable"

    applications ||--o{ application_status_history : "nhật ký đổi trạng thái"
    applications ||--o{ hiring_decisions : "quyết định tuyển"
    applications ||--o{ submissions : "lượt làm bài"
    applications ||--o{ interviews : "phỏng vấn trực tiếp"
    applications ||--o{ ai_interviews : "phỏng vấn AI"
    applications ||--o| overall_scores : "điểm tổng 1:1"
    applications ||--o| ranking_sources : "nguồn điểm 1:1"
    applications ||--o{ candidate_rankings : "thứ hạng trong job"
    jobs ||--o{ candidate_rankings : "bảng xếp hạng của job"
    jobs ||--o| ranking_configs : "trọng số chấm điểm 1:1"
    candidates ||--o{ saved_jobs : "đánh dấu lưu tin"
    jobs ||--o{ saved_jobs : "được ứng viên lưu"
    candidates ||--o{ job_alerts : "đăng ký thông báo việc mới"
```

### 4.5 Tenant — CV & AI screening

```mermaid
erDiagram
    candidates ||--o{ cvs : "sở hữu CV (candidate_id)"
    jobs |o--o{ cvs : "job_id · nullable từ V8"
    applications |o..o{ cvs : "application_id · KHÔNG có FK"

    cvs ||--o| cv_documents : "văn bản thô 1:1"
    cvs ||--o| cv_extractions : "JSON bóc tách 1:1"
    cvs ||--o| cv_analyses : "phân tích 1:1"
    cvs ||--o{ cv_skills : "kỹ năng phát hiện"
    skills |o..o{ cv_skills : "skill_id · KHÔNG có FK"

    jobs ||--o{ match_scores : "chấm khớp"
    cvs ||--o{ match_scores : "được chấm khớp"
    jobs ||--o{ github_analyses : "bằng chứng GitHub"
    cvs ||--o{ github_analyses : "bằng chứng GitHub"
    github_analyses }o..o{ github_repo_caches : "không có FK"
```

Pipeline chạy tuần tự qua RabbitMQ: `cv.parse` ghi `cv_documents` → `cv.extract` ghi `cv_extractions` →
`cv.analysis` ghi `cv_analyses` và `cv_skills` → `cv.matching` ghi `match_scores`. Sau khi chấm CV thành công,
`cv.github` ghi `github_analyses` và có thể ghi `github_repo_caches`. Cột `cvs.status` phản ánh chặng sàng CV. Lỗi GitHub không đổi `cvs.status` hay `match_scores`.

### 4.6 Tenant — Test & Proctoring

```mermaid
erDiagram
    jobs ||--o{ tests : "đề thi của job"
    applications |o--o| tests : "đề riêng assigned_application_id"
    users ||--o{ tests : "created_by"
    tests |o--o{ questions : "câu hỏi (NULL = ngân hàng chung)"
    questions ||--o{ questionskills : "question_id"
    skills ||--o{ questionskills : "skill_id"
    questions ||--o{ options : "lựa chọn"
    tests |o--o{ coding_problems : "bài lập trình (NULL = ngân hàng)"
    questions |o--o| coding_problems : "question_id UNIQUE"
    users |o--o{ answers : "reviewed_by"
    coding_problems ||--o{ test_cases : "bộ test"

    tests ||--o{ submissions : "lượt làm bài"
    applications ||--o{ submissions : "của đơn ứng tuyển"
    candidates ||--o{ submissions : "candidate_id"

    submissions ||--o{ answers : "câu trả lời"
    questions ||--o{ answers : "thuộc câu hỏi"
    options |o--o{ answers : "selected_option_id"
    answers ||--o{ answer_selected_options : "answer_id"
    options ||--o{ answer_selected_options : "option_id"

    submissions ||--o{ coding_submissions : "bài nộp code"
    coding_problems ||--o{ coding_submissions : "của bài tập"

    submissions ||--o{ assessment_proctor_events : "sự kiện vi phạm"
    submissions ||--o{ proctor_events : "sự kiện giám sát"
    submissions ||--o| proctor_reports : "báo cáo rủi ro 1:1"
```

### 4.7 Tenant — Direct Interview

```mermaid
erDiagram
    applications ||--o{ interviews : "phỏng vấn trực tiếp"
    interviews ||--o{ interview_schedules : "lịch"
    interviews ||--o{ interview_participants : "người tham gia"
    users ||--o{ interview_participants : "user_id"
    interviews ||--o| interview_security_settings : "cấu hình bảo mật 1:1"
    interviews ||--o{ interview_evaluations : "đánh giá"
    users ||--o{ interview_evaluations : "evaluator_id"
```

### 4.8 Tenant — AI Interview

```mermaid
erDiagram
    applications ||--o{ ai_interviews : "phiên AI"
    recruitment_stages |o--o{ ai_interviews : "workflow_stage_id"
    ai_interviews ||--o{ ai_questions : "câu hỏi AI"
    ai_interviews ||--o| interview_sessions : "new conversation attempt"
    interview_sessions ||--o{ interview_messages : "ordered chat history"
    ai_questions ||--o| ai_answers : "câu trả lời 1:1"
    ai_answers ||--o| ai_feedbacks : "feedback 1:1"
    ai_interviews ||--o{ ai_interview_logs : "nhật ký hoạt động"
    ai_interviews |o--o| ranking_sources : "ai_interview_id"
    submissions |o--o| ranking_sources : "submission_id"
```

### 4.9 Tenant — Notification & Practice

```mermaid
erDiagram
    users |o--o{ notifications : "thông báo in-app staff (user_id)"
    candidates |o--o{ notifications : "thông báo in-app candidate (candidate_id)"
    users |o--o{ notification_preferences : "kênh nhận staff (user_id)"
    candidates |o--o{ notification_preferences : "kênh nhận candidate (candidate_id)"
    candidates ||--o{ practice_sessions : "phiên tự luyện (candidate_id)"
    practice_sessions ||--o{ practice_answers : "câu hỏi và trả lời"
    practice_answers ||--o{ practice_feedbacks : "feedback từng câu"
    email_outbox {
        bigint id PK
        varchar to_email "không FK · gửi được cho người ngoài hệ thống"
        varchar status
        int attempts
    }
```

---

### 4.10 Loại bỏ archive ở V21

Sau V21 không còn bảng hoặc quan hệ legacy trong ERD. Các quan hệ hiện hành ở trên giữ nguyên.
Trước khi dọn `ttqt`, DB có 10 FK trên bảng legacy, không có FK từ bảng hiện hành trỏ vào legacy.
V21 drop bảng con trước bảng cha, không tắt `FOREIGN_KEY_CHECKS`; FK bất ngờ trỏ vào legacy
sẽ chặn thao tác thay vì bị gỡ âm thầm. Hai cột `ranking_sources.legacy_attempt_id` và
`legacy_interview_id` cũng bị xóa; chỉ giữ nguồn `submission_id`/`ai_interview_id` của model mới.

## 5. Entity Description

### 5.1 Master (19 entity)

| Entity | Mục đích | Thuộc tính then chốt | Vòng đời |
|---|---|---|---|
| `TenantInfo` | Đại diện một doanh nghiệp khách hàng và cách kết nối tới database riêng của họ | `code`, `subdomain`, `db_name`, `db_url`, `db_username`, `db_password` (mã hoá, `@JsonIgnore`), `managed_database`, hồ sơ công ty, `is_verified`, `is_deleted`, `deleted_at` | Tạo khi onboarding (`PENDING_PAYMENT` / `PROVISIONING`) → `ACTIVE` ↔ `SUSPENDED` hoặc `CANCELLED` (khi quá hạn / hủy / từ chối hợp đồng, giải phóng subdomain) → có thể xoá mềm / khôi phục |
| `SubscriptionPlan` | Định nghĩa gói dịch vụ và hạn mức tiêu thụ (Tier 1 Catalog) | `version`, `parent_plan_id`, `is_custom`, `target_tenant_id`, `is_archived`, `price_yearly`, `max_jobs`, `max_cv_parses`, `max_ai_interview_hours`, `max_storage_gb`, `max_proctoring_hours`, `video_retention_days`, `features_json` | Bảng tra cứu, hỗ trợ versioning/grandfathering & custom Enterprise (V27) |
| `TenantSubscription` | Gói mà một tenant đang dùng kèm 11 cột snapshot hợp đồng (Tier 2 Instance) | `tenant_id`, `plan_id`, `plan_*_snapshot`, `contracted_price_yearly`, `snapshot_max_*`, `snapshot_features_json`, `starts_at`, `ends_at`, `grace_period_ends_at`, `next_plan_id`, `prorated_credit_amount`, `upgraded_from_subscription_id` | `TRIAL` / `PENDING` → `ACTIVE` → `PAST_DUE` → `SUSPENDED` / `CANCELED` / `EXPIRED` |
| `Invoice` | Hoá đơn tài chính phát sinh cho tenant | `invoice_number`, `tenant_id`, `subscription_id`, `contract_id`, `amount`, `subtotal`, `currency`, `payment_gateway`, `transaction_id`, `paid_at`, `terms_accepted`, `terms_version`, `terms_accepted_at` (V25) | `PENDING` → `PAID` / `OVERDUE` / `CANCELLED` |
| `InvoiceLineItem` | Chi tiết dòng hàng hoá đơn (V10, V23) | `invoice_id`, `description`, `quantity`, `unit_price`, `total_price`, `item_type` (`BASE_PLAN`, `SUBSCRIPTION`, `EXTRA_QUOTA`, `ADDON`) | Tạo cùng hoá đơn, xoá theo hoá đơn (`ON DELETE CASCADE`) |
| `PaymentTransaction` | Lịch sử đối soát giao dịch từ cổng thanh toán (VNPay, SePay VietQR, PayPal) (V21, V23) | `invoice_id`, `tenant_id`, `txn_ref`, `transaction_no`, `payment_gateway`, `amount`, `currency`, `response_code`, `transaction_status`, `raw_response` | `PENDING` → `SUCCESS` / `FAILED` |
| `Contract` | Hợp đồng thương mại điện tử B2B tích hợp Dropbox Sign API v3 & SHA-256 checksum (V11, V12, V26) | `contract_number`, `tenant_id`, `plan_id`, `consultation_request_id`, thông tin pháp nhân Bên A/B, `total_amount`, `esign_provider`, `external_signature_request_id`, `signed_pdf_bytes`, `document_checksum`, `status` | `DRAFT` → `PENDING_SIGNATURE` → `SIGNED` / `REJECTED` / `EXPIRED` / `TERMINATED` |
| `ContractSignature` | Chữ ký số của từng bên trên hợp đồng (V11, V26) | `contract_id`, `signer_name`, `signer_email`, `signer_title`, `external_signature_id`, `signed_at`, `client_ip`, `status` | `PENDING` → `SIGNED` / `REJECTED` / `DECLINED` |
| `TenantUsageDaily` | Số liệu tiêu thụ theo ngày để đối chiếu hạn mức | `usage_date`, `cv_parses_count`, `ai_voice_seconds`, `proctoring_seconds`, `storage_bytes`, `active_jobs_count`, `ai_tokens_consumed` | Một dòng/tenant/ngày, cập nhật tăng dần |
| `PlatformUser` | Tài khoản quản trị nền tảng, tách hoàn toàn khỏi `users` của tenant | `email`, `password_hash`, `role` (mặc định `WORKSPACE_ADMIN`) | `ACTIVE` / khoá |
| `TenantSystemLog` | Nhật ký hệ thống & lỗi ứng dụng (System/Application Logs) theo ngữ cảnh từng Tenant (V39) | `tenant_code`, `level`, `category`, `action`, `message`, `endpoint`, `method`, `status_code`, `trace_id`, `stack_trace`, `metadata_json` | Chỉ ghi thêm, không sửa |
| `ConsultationRequest` | Lead demo/tư vấn B2B gửi từ landing page | `company_name`, `work_email`, `tenant_id`, `request_type`, `plan_tier`, `primary_need`, `status` | `PENDING` → `CONTACTED` → `PROVISIONED` / `REJECTED` |
| `SystemSetting` | Tham số cấu hình toàn nền tảng SaaS (V14) | `setting_key` (PK), `setting_value`, `category`, `is_encrypted`, `updated_by` | Đọc/ghi bởi `WORKSPACE_ADMIN` |
| `MasterNotificationLog` | Nhật ký gửi email/thông báo cấp nền tảng tới doanh nghiệp (V15, V23) | `tenant_code`, `type` (`INVOICE_CREATED`, `QUOTA_WARNING`, `SUBSCRIPTION_EXPIRY`), `to_email`, `status`, `error_message`, `sent_at` | Chỉ ghi thêm |
| `MasterConsentLog` | Bằng chứng đồng thuận pháp lý Click-wrap Agreement (`TERMS_OF_SERVICE`, `PRIVACY_POLICY_2025` — Luật BVDLCN 2025 & NĐ 356/2025/NĐ-CP; bản ghi lịch sử V25 giữ `PRIVACY_POLICY_ND13`) tại checkout | `tenant_id`, `invoice_id`, `actor_email`, `policy_type`, `policy_version`, `is_accepted`, `ip_address`, `user_agent`, `created_at` | Chỉ ghi thêm, giữ lại cả khi xoá tenant (`ON DELETE SET NULL`) |
| `AiProviderKey` | Kho khóa API tích hợp các nhà cung cấp AI (V14) | `provider`, `key_alias`, `api_key_encrypted` (AES-256-GCM), `endpoint_url`, `status`, `is_default`, `last_tested_at` | Thêm/sửa/xoá và kiểm tra kết nối trực tiếp |
| `AiModelConfig` | Định tuyến Model AI theo tác vụ nghiệp vụ (V14, V24) | `task_type`, `provider`, `model_name`, `temperature`, `max_tokens`, `timeout_seconds`, `is_active` | Cấu hình động, cache Redis 6 giờ |
| `AiModelPricing` | Bảng đơn giá USD/1M tokens theo nhà cung cấp và model (V28) | `provider`, `model_name`, `input_price_per_1m_tokens`, `output_price_per_1m_tokens`, `is_active` | Bảng tra cứu tính chi phí AI thực tế |
| `TenantAiUsageDaily` | Thống kê tiêu thụ token, độ trễ và chi phí USD của AI theo ngày/tenant/task/model (V28) | `tenant_id`, `usage_date`, `task_type`, `provider`, `model_name`, `total_requests`, `failed_requests`, `total_prompt_tokens`, `total_completion_tokens`, `estimated_cost_usd`, `total_latency_ms` | Cộng dồn bất đồng bộ sau mỗi lần gọi AI |

### 5.2 Tenant — Identity & Access

| Entity | Mục đích | Ghi chú quan trọng |
|---|---|---|
| `User` | Nhân sự nội bộ của doanh nghiệp (`TENANT_ADMIN`, `ADMIN`, `HR`, `RECRUITER`, custom role) | Tách vật lý khỏi ứng viên từ V51. Mang `phone`, `avatar_url`, `job_title`. `email` unique trong bảng `users` |
| `Candidate` | Tài khoản và hồ sơ ứng viên bên ngoài nộp đơn vào doanh nghiệp (bảng `candidates`, V51) | Gộp định danh (`email`, `password_hash`, `full_name`, `status`) và hồ sơ mở rộng (`phone`, `avatar_url`, `headline`, `bio`, `links_json`). Thay thế `user_profiles` |
| `OauthAccount` | Liên kết tài khoản Google của ứng viên (`candidate_id` → `candidates.id`) | Unique theo `(provider, provider_user_id)`, ON DELETE CASCADE |
| `MemberInvitation` | Lời mời nhân sự vào workspace | Lưu `token_hash` chứ **không** lưu token gốc. Không có FK tới `users`; đối chiếu bằng email khi chấp nhận |
| `RolePermission` | Quyền truy cập tính năng của role | UNIQUE `(role, feature_code)`; không có FK đến roles |
| `TenantRole` | Role hệ thống và tùy chỉnh | UNIQUE `code`; workspace phân vùng giao diện |

Các bảng `legacy_v12_*` không có entity/service và đã bị V21 xóa; không phải nguồn dữ liệu
của màn assessment hiện tại.

### 5.3 Tenant — Job & Skill

| Entity | Mục đích | Ghi chú quan trọng |
|---|---|---|
| `Job` | Tin tuyển dụng đầy đủ: mô tả, trách nhiệm, phúc lợi, dải lương, headcount, deadline, `work_mode`, học vấn tối thiểu | Vòng đời `DRAFT → PUBLISHED → PAUSED → CLOSED → ARCHIVED`, có `published_at`, `paused_at`, `closed_at` và `deleted_at` để xoá mềm. `salary_visible` điều khiển hiển thị lương ra trang tuyển dụng công khai |
| `Skill` | Từ điển kỹ năng dùng chung trong một tenant | `aliases_json` gom các biến thể tên về một chuẩn |
| `JobSkill` | Kỹ năng mà job yêu cầu | Bảng nối N-N, mang thêm `weight`, `required`, `min_level` để phục vụ chấm điểm khớp |
| `RecruitmentStage` | Sáu vòng catalog cố định mỗi job (Applied→Hired); recruiter sắp xếp/ẩn vòng giữa | `stage_code`, `sort_order`, `active`, `is_terminal` |
| `CompanyDirectoryEntry` | Danh mục phòng ban và địa điểm làm việc của tenant | `entry_type` phân biệt `DEPARTMENT`/`LOCATION`; tên không trùng trong cùng loại |
| `SavedJob` | Việc làm ứng viên đã đánh dấu lưu (V60) | UNIQUE `(candidate_id, job_id)`; 2 FK `ON DELETE CASCADE` tới `candidates` và `jobs` |
| `JobAlert` | Đăng ký nhận thông báo việc làm mới theo tiêu chí lọc (V60) | Hỗ trợ lọc `keyword`, `department`, `location`, `work_mode`, `employment_type` và kênh `web_enabled`/`email_enabled`; tự xoá khi xoá `candidates` |
| `AiLocalizedContent` | Bộ nhớ đệm bản dịch đa ngôn ngữ cho nội dung đánh giá AI (CV screening, phỏng vấn, bài thi) (V61) | UNIQUE `(entity_type, entity_id, content_hash, locale)`; lưu JSON bản dịch và mã hash SHA-256 nội dung gốc |

### 5.4 Tenant — Application pipeline

| Entity | Mục đích | Ghi chú quan trọng |
|---|---|---|
| `Application` | **Bảng trung tâm của toàn bộ tenant schema.** Một ứng viên nộp vào một job | Test submission, lịch phỏng vấn, AI interview, điểm tổng và thứ hạng đều neo vào đây. Mang `status`, `stage_id`, `assignee_id`, `tags`, `referral_code`, `reject_reason`, `withdrawn_at`, `withdraw_reason` (V52), `archived_at`, `ai_interview_invited_at` (V28) |
| `ApplicationStatusHistory` | Nhật ký mỗi lần đổi trạng thái | `from_status → to_status`, `changed_by`, `note`. `changed_by` là số thô, không có FK |
| `HiringDecision` | Quyết định cuối cùng của đơn | `HIRE` / `REJECT` / `HOLD` kèm `reason`. `decided_by` không có FK |

### 5.5 Tenant — CV & AI screening

| Entity | Mục đích | Ghi chú quan trọng |
|---|---|---|
| `Cv` | File CV và trạng thái pipeline | `storage_key`, `mime_type`, `file_size`, `checksum_sha256` (chống trùng file), `retain_until` (vòng đời lưu trữ), `error_code` / `error_message` khi pipeline hỏng, `builder_data` (JSON CV Builder, V46), `share_token` (link chia sẻ công khai, UNIQUE, V47). Có method `mark()` và `fail()` để chuyển trạng thái an toàn |
| `CvDocument` | Chặng 1 — văn bản thô bóc từ file | `raw_text` kiểu `LONGTEXT`, `page_count`, `ocr_used`, `parser_version` |
| `CvExtraction` | Chặng 2 — JSON có cấu trúc do AI bóc tách | `extraction_json`, `model_version`, `prompt_version` |
| `CvAnalysis` | Chặng 3 — tóm tắt và đánh giá | `summary`, `years_experience`, `skills_json`, `raw_json`, `model_version`, `prompt_version` |
| `CvSkill` | Kỹ năng phát hiện trong CV | `skill_id` nullable và **không có FK** — để trống khi chưa map được vào từ điển `skills`; `skill_name` luôn được ghi |
| `MatchScore` | Điểm khớp giữa một job và một CV | Unique `(job_id, cv_id)`, có `breakdown_json` và `model_version`. Không gồm điểm GitHub |
| `GithubAnalysis` | Kết quả đối chiếu repository GitHub công khai với JD | Unique `(cv_id, job_id)`. `score` null khi không có GitHub hoặc không đủ bằng chứng. Không lưu source code |
| `GithubRepoCache` | Cache kết quả theo repo, commit, nhóm kỹ năng và phiên bản chiến lược | Không FK. Đổi commit hoặc `strategy_version` thì không dùng lại |

### 5.6 Tenant — Ranking

| Entity | Mục đích | Ghi chú quan trọng |
|---|---|---|
| `OverallScore` | Điểm tổng hợp cuối cùng của một đơn | 1:1 với `applications`, có `ranking_version` |
| `CandidateRanking` | Thứ hạng cụ thể của đơn trong một job | Unique `(job_id, application_id)`, mang `rank_position` |
| `RankingConfig` | Bộ trọng số chấm điểm cấu hình riêng cho từng job | **PK tự nhiên `job_id`** để ép 1:1. `config_json` + `revision` cho phép version hoá cấu hình |
| `RankingSource` | Chốt ba nguồn điểm đã dùng để tính hạng | **PK tự nhiên `application_id`**. Ba cột `cv_id`, `submission_id`, `ai_interview_id` đều nullable và **đều có FK** |
| `Recommendation` | Gợi ý dạng đa hình | `subject_type`/`subject_id` → `target_type`/`target_id`. Không có FK nào; toàn vẹn phụ thuộc hoàn toàn vào code |

### 5.7 Tenant — Test & Proctoring

| Entity | Mục đích | Ghi chú quan trọng |
|---|---|---|
| `JobTest` | Đề thi gắn với một job (bảng `tests`) | V43: `assigned_application_id` nullable + UNIQUE + FK, tối đa một đề tự động cho mỗi hồ sơ; NULL là đề dùng chung trong job. V58: `origin` = `AUTHORED` hoặc `GENERATED`. Tên class tránh xung đột JUnit `Test` |
| `Question` | Câu hỏi trắc nghiệm hoặc tự luận, độc lập hoặc thuộc đề | V41: `test_id` nullable; `authoring_metadata` giữ nội dung bảng soạn/rubric/đáp án mẫu; `bank_archived` lưu trữ câu độc lập. Dữ liệu câu gốc của assessment không bị thay đổi khi xem ngân hàng |
| `QuestionSkill` | Liên kết N–N câu hỏi và kỹ năng | PK kép `(question_id, skill_id)`; 2 FK NOT NULL, ON DELETE CASCADE |
| `AnswerSelectedOption` | Lựa chọn đã chọn của câu MULTIPLE_CHOICE | PK kép `(answer_id, option_id)`; FK answer CASCADE, option RESTRICT |
| `Option` | Lựa chọn trả lời | `is_correct` — **không được trả cột này ra API cho thí sinh** |
| `CodingProblem` | Bài lập trình | `time_limit_ms`, `memory_mb`, FK `test_id` |
| `TestCase` | Bộ test của bài code | `is_sample`, `weight` |
| `Submission` | Một lượt làm bài của ứng viên | Điểm tổng nằm ở cột `score`; cho phép làm lại nhiều lần |
| `Answer` | Câu trả lời trong lượt làm | `selected_option_id` (có FK), `answer_text`, `is_correct`, `score` |
| `Answer.selectedOptions` | Các lựa chọn cho MULTIPLE_CHOICE | Entity `AnswerSelectedOption` → bảng `answer_selected_options`; MCQ dùng cột đơn cũ, ESSAY dùng `answer_text` |
| `CodingSubmission` | Bài nộp code | `language`, `source_code`, `result_json`, `status` |
| `AssessmentProctorEvent` | Sự kiện vi phạm giám sát thi thô (bảng `assessment_proctor_events`) | FK `submission_id` CASCADE, lưu vết `event` (`TAB_HIDDEN`, `LOST_FACE`, `MULTI_FACE`, `EXIT_FULLSCREEN`...), `detail`, `duration_seconds` (V55) |
| `ProctorEvent` | Sự kiện giám sát thô | FK `submission_id` |
| `ProctorReport` | Báo cáo rủi ro tổng hợp | 1:1 với `submissions` |

### 5.8 Tenant — Direct Interview

| Entity | Mục đích | Ghi chú quan trọng |
|---|---|---|
| `Interview` | Phiên phỏng vấn trực tiếp (người) | Neo vào `applications`; `interview_type`, `mode`, `status` |
| `InterviewSchedule` | Lịch của phiên | `scheduled_start` / `scheduled_end`, `location`, `meeting_url` |
| `InterviewParticipant` | Người tham gia | PK kép `(interview_id, user_id)`, `participant_role` |
| `InterviewSecuritySetting` | Cấu hình camera/mic/fullscreen… | 1:1 với `interviews` |
| `InterviewEvaluation` | Đánh giá của interviewer | Điểm technical/communication/culture/overall + `recommendation` |

### 5.9 Tenant — AI Interview

| Entity | Mục đích | Ghi chú quan trọng |
|---|---|---|
| `InterviewSession` | Phiên hội thoại của một lượt AI Interview mới | UNIQUE attempt; tổng lượt tối đa, số lượt candidate; ended_at khóa hội thoại |
| `InterviewMessage` | Tin nhắn candidate/AI theo thứ tự | UNIQUE session/sequence và session/request ID; key recording riêng tư không ra DTO |
| `AiInterview` | Phiên phỏng vấn AI | Neo vào `applications`, tùy chọn `workflow_stage_id`; `overall_score` trên phiên |
| `AiQuestion` | Câu hỏi do AI sinh | `question_order`, `question_type` |
| `AiAnswer` | Câu trả lời ứng viên | 1:1 với `ai_questions`; `answer_duration`, `answered_at`; V42 lưu `speech_metrics_json` từ trình duyệt độc lập với feedback |
| `AiFeedback` | Feedback AI theo từng câu trả lời | 1:1 với `ai_answers`; `score`, `strengths`, `weaknesses` |

### 5.10 Tenant — Notification & Practice

| Entity | Mục đích | Ghi chú quan trọng |
|---|---|---|
| `Notification` | Thông báo in-app (dual-actor) | `user_id` (staff) hoặc `candidate_id` (ứng viên); `type`, `payload_json`, `read_at`. Bảng **không** dùng enum `NotificationStatus` |
| `EmailOutbox` | Hàng đợi email theo mẫu outbox | Không có FK — cố ý. `attempts` đếm số lần thử |
| `NotificationPreference` | Cài đặt kênh nhận thông báo (web / email) theo loại | Dual-actor: tối đa một dòng mỗi `(user_id, category)` hoặc `(candidate_id, category)`; thiếu dòng = bật cả hai kênh. Service kiểm tra trước khi ghi `notifications` / `email_outbox` |
| `PracticeSession` | Phiên tự luyện | FK `candidate_id → candidates.id` (V51); tách khỏi ranking; có `started_at`, `completed_at`, `overall_score` |
| `PracticeAnswer` | Câu hỏi/trả lời trong phiên | Có thể kèm `audio_url`, `answer_duration` |
| `PracticeFeedback` | Feedback theo từng câu trả lời | FK `practice_answer_id`; `strengths` / `weaknesses` |

---

## 6. Table Specification / Data Dictionary

Đặc tả cột đầy đủ (tên cột, kiểu, độ dài, nullable, default, khoá, mô tả) được tách sang hai file riêng
để tài liệu này giữ được độ đọc:

| File | Phạm vi | Số bảng |
|---|---|---|
| [`DATA_DICTIONARY_MASTER.md`](DATA_DICTIONARY_MASTER.md) | PostgreSQL `smarthire_master` | 19 |
| [`DATA_DICTIONARY_TENANT.md`](DATA_DICTIONARY_TENANT.md) | MySQL — schema mỗi tenant | 55 theo pipeline repo, không còn archive |

### Quy ước ký hiệu dùng chung

| Ký hiệu | Ý nghĩa |
|---|---|
| `PK` | Primary key |
| `FK` | Foreign key **đã khai báo trong SQL** |
| `UQ` | Thuộc một ràng buộc UNIQUE |
| `IDX` | Thuộc một index thường |
| `?` | Cho phép `NULL` |
| `ref*` | Cột trông như khoá ngoại nhưng **không** có ràng buộc trong database |

### Quy ước đặt tên

| Đối tượng | Quy ước | Ví dụ |
|---|---|---|
| Bảng | `snake_case`, số nhiều | `interview_answers` |
| Cột | `snake_case` | `checksum_sha256` |
| Khoá chính | `id` (trừ `ranking_configs`, `ranking_sources` dùng PK tự nhiên) | `id` |
| Khoá ngoại | `<đối_tượng>_id` | `application_id` |
| Cột JSON | hậu tố `_json` | `breakdown_json` |
| Cột thời điểm | hậu tố `_at` | `published_at` |
| Ràng buộc FK | `fk_<viết_tắt_bảng>_<đích>` | `fk_app_candidate` |
| Ràng buộc UNIQUE | `uk_<viết_tắt_bảng>_<cột>` | `uk_app_job_candidate` |
| Index | `idx_<bảng>_<cột>` | `idx_app_job_status` |

`@Table(name = ...)` trong entity **bắt buộc** viết thường, khớp đúng tên bảng Flyway.

---

## 7. Relationships

### 7.1 Master — 21 khoá ngoại

| Bảng con | Cột | Bảng cha | Nullable | Lực lượng | Tên ràng buộc |
|---|---|---|---|---|---|
| `subscription_plans` | `parent_plan_id` | `subscription_plans` | Có | N:0..1 | `fk_sp_parent_plan` (`ON DELETE SET NULL`, V27) |
| `subscription_plans` | `target_tenant_id` | `tenants` | Có | N:0..1 | `fk_sp_target_tenant` (`ON DELETE SET NULL`, V27) |
| `tenant_subscriptions` | `tenant_id` | `tenants` | Không | N:1 | `fk_ts_tenant` |
| `tenant_subscriptions` | `plan_id` | `subscription_plans` | Không | N:1 | `fk_ts_plan` |
| `tenant_subscriptions` | `next_plan_id` | `subscription_plans` | Có | N:0..1 | `fk_ts_next_plan` (`ON DELETE SET NULL`, V27) |
| `tenant_subscriptions` | `upgraded_from_subscription_id` | `tenant_subscriptions` | Có | 0..1:0..1 | `fk_ts_upgraded_from` (`ON DELETE SET NULL`, V27) |
| `invoices` | `tenant_id` | `tenants` | Không | N:1 | `fk_inv_tenant` |
| `invoices` | `subscription_id` | `tenant_subscriptions` | Có | N:0..1 | `fk_inv_subscription` (`ON DELETE SET NULL`, V10) |
| `invoices` | `contract_id` | `contracts` | Có | N:0..1 | `fk_inv_contract` (`ON DELETE SET NULL`, V23) |
| `invoice_line_items` | `invoice_id` | `invoices` | Không | N:1 | `fk_ili_invoice` (`ON DELETE CASCADE`, V10) |
| `payment_transactions` | `invoice_id` | `invoices` | Không | N:1 | `fk_pt_invoice` (`ON DELETE CASCADE`, V21) |
| `payment_transactions` | `tenant_id` | `tenants` | Có | N:0..1 | `fk_pt_tenant` (`ON DELETE SET NULL`, V23) |
| `contracts` | `tenant_id` | `tenants` | Có | N:0..1 | `fk_contract_tenant` (`ON DELETE SET NULL`, V11/V17) |
| `contracts` | `plan_id` | `subscription_plans` | Có | N:0..1 | `fk_contract_plan` (`ON DELETE SET NULL`, V11) |
| `contracts` | `consultation_request_id` | `consultation_requests` | Có | N:0..1 | `fk_contract_lead` (`ON DELETE SET NULL`, V11) |
| `contract_signatures` | `contract_id` | `contracts` | Không | N:1 | `fk_cs_contract` (`ON DELETE CASCADE`, V11) |
| `consultation_requests` | `tenant_id` | `tenants` | Có | N:0..1 | `fk_cr_tenant` (`ON DELETE SET NULL`, V23) |
| `tenant_usage_daily` | `tenant_id` | `tenants` | Không | N:1 (1:1 theo ngày) | `fk_tud_tenant` |
| `tenant_ai_usage_daily` | `tenant_id` | `tenants` | Không | N:1 | `fk_taud_tenant` (`ON DELETE CASCADE`, V28) |
| `master_consent_logs` | `tenant_id` | `tenants` | Có | N:0..1 | `fk_mcl_tenant` (`ON DELETE SET NULL`, V25) |
| `master_consent_logs` | `invoice_id` | `invoices` | Có | N:0..1 | `fk_mcl_invoice` (`ON DELETE SET NULL`, V25) |

### 7.2 Tenant — 63 khoá ngoại hiện hành

V51 tách vật lý bảng `candidates` khỏi `users`, xoá `user_profiles` (`fk_profile_user`), đổi đích các FK ứng viên (`applications.candidate_id`, `cvs.candidate_id`, `submissions.candidate_id`, `practice_sessions.candidate_id`, `ai_interview_consents.candidate_id`) sang `candidates.id`, và hỗ trợ dual-actor (`user_id` nullable / `candidate_id` nullable) trên `oauth_accounts`, `notifications`, `notification_preferences`.

V49 bổ sung FK `ON DELETE CASCADE`: `notification_preferences.user_id` → `users.id` (N:0..1 từ V51).

V44 bổ sung hai FK NOT NULL `ON DELETE CASCADE`: `interview_sessions.ai_interview_id` → `ai_interviews.id` (mỗi attempt 0..1 session nhờ UNIQUE), `interview_messages.session_id` → `interview_sessions.id` (1:N). Các bảng legacy vẫn giữ quan hệ cũ.

| Bảng con | Cột | Bảng cha | Nullable | Lực lượng | Tên ràng buộc |
|---|---|---|---|---|---|
| `oauth_accounts` | `user_id` | `users` | Có (từ V51) | N:0..1 | `fk_oauth_user` |
| `oauth_accounts` | `candidate_id` | `candidates` | Có (từ V51) | N:0..1 | `fk_oauth_candidate`, DELETE CASCADE |
| `jobs` | `created_by` | `users` | Không | N:1 | `fk_jobs_user` |
| `job_screening_configs` | `job_id` | `jobs` | Không | 1:1 (PK) | `fk_job_screening_job` (V27) |
| `gate_scores` | `application_id` | `applications` | Không | 1:1 (UQ) | `fk_gate_score_application` (V27) |
| `job_assignments` | `job_id` | `jobs` | Không | N:1 | `fk_ja_job` (V30) |
| `job_assignments` | `user_id` | `users` | Không | N:1 | `fk_ja_user` (V30) |
| `job_assignments` | `assigned_by` | `users` | Không | N:1 | `fk_ja_assigned_by` (V30) |
| `job_skills` | `job_id` | `jobs` | Không | N:1 | `fk_js_job` |
| `job_skills` | `skill_id` | `skills` | Không | N:1 | `fk_js_skill` |
| `recruitment_stages` | `job_id` | `jobs` | Không | N:1 | `fk_rs_job` |
| `applications` | `job_id` | `jobs` | Không | N:1 | `fk_app_job` |
| `applications` | `candidate_id` | `candidates` | Không | N:1 | `fk_app_candidate` (V51) |
| `applications` | `stage_id` | `recruitment_stages` | Có | N:0..1 | `fk_app_stage` |
| `applications` | `assignee_id` | `users` | Có | N:0..1 | `fk_app_assignee` |
| `application_status_history` | `application_id` | `applications` | Không | N:1 | `fk_ash_app` |
| `hiring_decisions` | `application_id` | `applications` | Không | N:1 | `fk_hd_app` |
| `cvs` | `job_id` | `jobs` | Có (từ V8) | N:0..1 | `fk_cvs_job` |
| `cvs` | `candidate_id` | `candidates` | Không | N:1 | `fk_cvs_candidate` (V51) |
| `cv_documents` | `cv_id` | `cvs` | Không | 1:1 (UQ) | `fk_cvdoc_cv` |
| `cv_extractions` | `cv_id` | `cvs` | Không | 1:1 (UQ) | `fk_cvext_cv` |
| `cv_analyses` | `cv_id` | `cvs` | Không | 1:1 (UQ) | `fk_cv_analyses_cv` |
| `cv_skills` | `cv_id` | `cvs` | Không | N:1 | `fk_cvsk_cv` |
| `match_scores` | `job_id` | `jobs` | Không | N:1 | `fk_match_job` |
| `match_scores` | `cv_id` | `cvs` | Không | N:1 | `fk_match_cv` |
| `github_analyses` | `cv_id` | `cvs` | Không | N:1 | `fk_github_analyses_cv`, DELETE CASCADE (V54) |
| `github_analyses` | `job_id` | `jobs` | Không | N:1 | `fk_github_analyses_job`, DELETE CASCADE (V54) |
| `overall_scores` | `application_id` | `applications` | Không | 1:1 (UQ) | `fk_os_app` |
| `candidate_rankings` | `job_id` | `jobs` | Không | N:1 | `fk_cr_job` |
| `candidate_rankings` | `application_id` | `applications` | Không | N:1 (UQ cặp) | `fk_cr_app` |
| `ranking_configs` | `job_id` | `jobs` | Không | 1:1 (PK) | `fk_rank_config_job` |
| `ranking_sources` | `application_id` | `applications` | Không | 1:1 (PK) | `fk_rank_source_app` |
| `ranking_sources` | `cv_id` | `cvs` | Có | 1:0..1 | `fk_rank_source_cv` |
| `ranking_sources` | `submission_id` | `submissions` | Có | 1:0..1 | `fk_rank_source_submission` |
| `ranking_sources` | `ai_interview_id` | `ai_interviews` | Có | 1:0..1 | `fk_rank_source_ai_interview` |
| `tests` | `job_id` | `jobs` | Không | N:1 | `fk_tests_job` |
| `tests` | `created_by` | `users` | Có | N:0..1 | `fk_tests_created_by` |
| `tests` | `assigned_application_id` | `applications` | Có | 0..1:0..1 | `fk_tests_assigned_application`, UNIQUE `uk_tests_assigned_application`; RESTRICT khi xóa hồ sơ |
| `questions` | `test_id` | `tests` | Có | N:0..1 | `fk_questions_test`; V41 cho phép câu độc lập |
| `questionskills` | `question_id` | `questions` | Không | N:1 | `fk_questionskills_question`, DELETE CASCADE |
| `questionskills` | `skill_id` | `skills` | Không | N:1 | `fk_questionskills_skill`, DELETE CASCADE |
| `answer_selected_options` | `answer_id` | `answers` | Không | N:1 | `fk_aso_answer`, DELETE CASCADE |
| `answer_selected_options` | `option_id` | `options` | Không | N:1 | `fk_aso_option`, mặc định RESTRICT |
| `options` | `question_id` | `questions` | Không | N:1 | `fk_options_question` |
| `coding_problems` | `test_id` | `tests` | Có | N:1 | `fk_cp_test` |
| `test_cases` | `coding_problem_id` | `coding_problems` | Không | N:1 | `fk_tc_cp` |
| `submissions` | `test_id` | `tests` | Không | N:1 | `fk_submissions_test` |
| `submissions` | `candidate_id` | `candidates` | Không | N:1 | `fk_submissions_candidate` (V51) |
| `submissions` | `application_id` | `applications` | Không | N:1 | `fk_submissions_application` |
| `answers` | `submission_id` | `submissions` | Không | N:1 | `fk_answers_submission` |
| `answers` | `question_id` | `questions` | Không | N:1 | `fk_answers_question` |
| `answers` | `selected_option_id` | `options` | Có | N:0..1 | `fk_answers_option` |
| `coding_submissions` | `submission_id` | `submissions` | Không | N:1 | `fk_cs_submission` |
| `coding_submissions` | `coding_problem_id` | `coding_problems` | Không | N:1 | `fk_cs_cp` |
| `assessment_proctor_events` | `submission_id` | `submissions` | Không | N:1 | `fk_proctor_submission`, DELETE CASCADE (V55) |
| `proctor_events` | `submission_id` | `submissions` | Không | N:1 | `fk_pe_submission` |
| `proctor_reports` | `submission_id` | `submissions` | Không | 1:1 (UQ) | `fk_pr_submission` |
| `interviews` | `application_id` | `applications` | Không | N:1 | `fk_interviews_application` |
| `interview_schedules` | `interview_id` | `interviews` | Không | N:1 | `fk_isched_interview` |
| `interview_participants` | `interview_id` | `interviews` | Không | N:1 | `fk_ip_interview` |
| `interview_participants` | `user_id` | `users` | Không | N:1 | `fk_ip_user` |
| `interview_security_settings` | `interview_id` | `interviews` | Không | 1:1 (UQ) | `fk_iss_interview` |
| `interview_evaluations` | `interview_id` | `interviews` | Không | N:1 | `fk_ie_interview` |
| `interview_evaluations` | `evaluator_id` | `users` | Không | N:1 | `fk_ie_evaluator` |
| `ai_interviews` | `application_id` | `applications` | Không | N:1 | `fk_ai_int_application` |
| `ai_interviews` | `workflow_stage_id` | `recruitment_stages` | Có | N:0..1 | `fk_ai_int_stage` |
| `ai_questions` | `ai_interview_id` | `ai_interviews` | Không | N:1 | `fk_ai_q_interview` |
| `ai_answers` | `ai_question_id` | `ai_questions` | Không | 1:1 (UQ) | `fk_ai_a_question` |
| `ai_feedbacks` | `ai_answer_id` | `ai_answers` | Không | 1:1 (UQ) | `fk_ai_f_answer` |
| `ai_interview_logs` | `ai_interview_id` | `ai_interviews` | Không | N:1 | `fk_ai_log_interview`, DELETE CASCADE |
| `ai_interview_consents` | `candidate_id` | `candidates` | Không | N:1 | `fk_ai_consent_candidate` (V51), DELETE CASCADE |
| `notifications` | `user_id` | `users` | Có (từ V51) | N:0..1 | `fk_notif_user` |
| `notifications` | `candidate_id` | `candidates` | Có (từ V51) | N:0..1 | `fk_notif_candidate`, DELETE CASCADE |
| `notification_preferences` | `user_id` | `users` | Có (từ V51) | N:0..1 | `fk_notification_preference_user`, DELETE CASCADE |
| `notification_preferences` | `candidate_id` | `candidates` | Có (từ V51) | N:0..1 | `fk_notification_preference_candidate`, DELETE CASCADE |
| `practice_sessions` | `candidate_id` | `candidates` | Không | N:1 | `fk_ps_candidate` (V51) |
| `practice_answers` | `session_id` | `practice_sessions` | Không | N:1 | `fk_pa_ps` |
| `practice_feedbacks` | `practice_answer_id` | `practice_answers` | Không | N:1 | `fk_pf_answer` |
| `coding_problems` | `question_id` | `questions` | Có | 0..1:0..1 (UQ) | `fk_cp_question` (V53, RESTRICT) |
| `answers` | `reviewed_by` | `users` | Có | N:1 | `fk_answer_reviewer` (V53, RESTRICT) |
| `saved_jobs` | `candidate_id` | `candidates` | Không | N:1 | `fk_saved_jobs_candidate` (V60), DELETE CASCADE |
| `saved_jobs` | `job_id` | `jobs` | Không | N:1 | `fk_saved_jobs_job` (V60), DELETE CASCADE |
| `job_alerts` | `candidate_id` | `candidates` | Không | N:1 | `fk_job_alerts_candidate` (V60), DELETE CASCADE |

V21 bỏ các FK cùng 19 bảng archive và xóa hai cột `ranking_sources.legacy_attempt_id` /
`legacy_interview_id`. Không tạo FK thay thế dựa trên ID cũ; nguồn ranking hiện hành vẫn dùng
FK `submission_id` → `submissions` và `ai_interview_id` → `ai_interviews`.

### 7.3 Cột tham chiếu **không** có khoá ngoại

Đây là những cột trông như FK nhưng database không bảo vệ. Mọi kiểm tra toàn vẹn phải nằm ở tầng service.

| DB | Bảng | Cột | Ý định tham chiếu | Rủi ro |
|---|---|---|---|---|
| Tenant | `cvs` | `application_id` | `applications.id` | Thêm bằng `ALTER` ở V2 mà không kèm FK — có thể trỏ vào đơn đã xoá |
| Tenant | `cv_skills` | `skill_id` | `skills.id` | Cố ý để trống khi chưa map được vào từ điển |
| Tenant | `application_status_history` | `changed_by` | `users.id` | Xoá user là mất dấu vết truy vết |
| Tenant | `hiring_decisions` | `decided_by` | `users.id` | Như trên |
| Tenant | `recommendations` | `subject_id`, `target_id` | đa hình theo `*_type` | Database không kiểm tra được gì |
| Master | `tenant_system_logs` | `tenant_code` | `tenants.code` | Tham chiếu mềm bằng chuỗi, cố ý để log sống lâu hơn tenant |
| Master | `master_notification_logs` | `tenant_code` | `tenants.code` | Tham chiếu mềm bằng chuỗi để giữ lịch sử gửi email kể cả khi xoá tenant |

### 7.4 Hai đường đi từ CV về job

`cvs` có thể xác định job theo hai cách khác nhau và **không có ràng buộc nào bắt chúng khớp nhau**:

```
Đường 1:  cvs.job_id ─────────────────────────────▶ jobs.id
Đường 2:  cvs.application_id ──▶ applications.job_id ──▶ jobs.id
```

Service ghi CV phải đảm bảo hai đường này trỏ về cùng một job, hoặc chủ động để `job_id` trống khi CV thuộc
kho hồ sơ (talent pool) chưa gắn với tin tuyển dụng nào.

---

## 8. Business Rules & Constraints

### 8.1 Ràng buộc UNIQUE — Master (12)

| Bảng | Ràng buộc | Cột | Ý nghĩa nghiệp vụ |
|---|---|---|---|
| `subscription_plans` | `uk_plans_code` | `code` | Mã gói không trùng |
| `tenants` | `uk_tenants_code` | `code` | Mã doanh nghiệp không trùng |
| `tenants` | `uk_tenants_subdomain` | `subdomain` | Mỗi doanh nghiệp một subdomain |
| `tenants` | `uk_tenants_dbname` | `db_name` | Không hai tenant dùng chung database |
| `invoices` | `uk_invoices_number` | `invoice_number` | Mã hoá đơn tài chính không trùng (V10) |
| `contracts` | `uk_contracts_number` | `contract_number` | Số hợp đồng B2B không trùng (V11) |
| `contracts` | `uk_contracts_signing_token` | `signing_token` | Token ký hợp đồng điện tử không trùng (V11) |
| `platform_users` | `uk_platform_users_email` | `email` | Email quản trị viên không trùng |
| `tenant_usage_daily` | `uk_tenant_usage_daily` | `(tenant_id, usage_date)` | Mỗi tenant mỗi ngày đúng một dòng usage |
| `ai_model_configs` | `uk_ai_model_configs_task_type` | `task_type` | Mỗi tác vụ AI có một cấu hình định tuyến model (V14) |
| `ai_model_pricings` | `uk_ai_model_pricings_provider_model` | `(provider, model_name)` | Không trùng đơn giá của cùng một model và nhà cung cấp (V28) |
| `tenant_ai_usage_daily` | `uk_tenant_ai_usage_daily_dim` | `(tenant_id, usage_date, task_type, provider, model_name)` | Mỗi ngày mỗi tenant/tác vụ/model cộng dồn vào một bản ghi duy nhất (V28) |

### 8.2 Ràng buộc UNIQUE — Tenant (23, không tính PK)

V51 thêm `uk_candidates_email(email)` trên `candidates`, `uk_notification_preference_candidate_category(candidate_id, category)` trên `notification_preferences`, và bỏ `uk_profile_user` cùng bảng `user_profiles`.

V49 thêm `uk_notification_preference_user_category(user_id, category)`: mỗi người dùng một cài đặt cho mỗi loại thông báo.

V47 thêm `uk_cvs_share_token(share_token)`: token ngẫu nhiên 24 byte (base64url) định danh link chia sẻ CV; NULL khi chưa chia sẻ, MySQL cho phép nhiều NULL.

V45 thêm `uk_company_directory_type_name(entry_type, name)`: mỗi loại danh mục (`DEPARTMENT`/`LOCATION`) không có tên trùng.

V44 thêm 3 UNIQUE: `uk_interview_session_attempt(ai_interview_id)`, `uk_interview_message_sequence(session_id, sequence_no)`, `uk_interview_message_request(session_id, client_request_id)`. Request ID nullable cho tin AI; MySQL cho phép nhiều NULL. Candidate dùng UUID và gửi lại cùng ID/nội dung để nhận lượt đã commit, không gọi AI thêm.

V43 thêm `uk_tests_assigned_application(tests.assigned_application_id)`; MySQL cho phép nhiều NULL cho đề dùng chung, mỗi hồ sơ có tối đa một đề riêng. UNIQUE đồng thời tạo index trên cột này.

V22 thêm PK kép `questionskills(question_id, skill_id)` để ngăn gắn trùng kỹ năng cho câu hỏi; không thêm UNIQUE riêng.

| Bảng | Ràng buộc | Cột | Ý nghĩa nghiệp vụ |
|---|---|---|---|
| `users` | `uk_users_email` | `email` | Email nhân sự không trùng **trong phạm vi một tenant** |
| `candidates` | `uk_candidates_email` | `email` | Email ứng viên không trùng **trong phạm vi một tenant** (V51) |
| `oauth_accounts` | `uk_oauth_provider_user` | `(provider, provider_user_id)` | Một tài khoản Google chỉ liên kết một lần |
| `member_invitations` | `uk_member_invitations_token_hash` | `token_hash` | Token mời không trùng |
| `skills` | `uk_skills_name` | `name` | Từ điển kỹ năng không trùng tên |
| `job_skills` | `uk_job_skill` | `(job_id, skill_id)` | Một kỹ năng chỉ khai báo một lần cho mỗi job |
| `applications` | `uk_app_job_candidate` | `(job_id, candidate_id)` | **Một ứng viên chỉ nộp được một đơn cho mỗi job** |
| `cv_documents` | `uk_cvdoc_cv` | `cv_id` | Mỗi CV một bản văn bản thô |
| `cv_extractions` | `uk_cvext_cv` | `cv_id` | Mỗi CV một bản bóc tách |
| `cv_analyses` | `uk_cv_analyses_cv` | `cv_id` | Mỗi CV một bản phân tích |
| `match_scores` | `uk_match_job_cv` | `(job_id, cv_id)` | Mỗi cặp job-CV một điểm khớp |
| `github_analyses` | `uk_github_analyses_cv_job` | `(cv_id, job_id)` | Mỗi cặp CV-job một kết quả GitHub (V54) |
| `github_repo_caches` | `uk_github_repo_cache` | `(repo_full_name, commit_sha, skill_fingerprint, strategy_version)` | Không phân tích lại cùng commit và cùng chiến lược (V54) |
| `email_outbox` | `uk_email_outbox_purpose_ref` | `(purpose, reference_key)` | Một khóa idempotent cho mỗi mục đích gửi (V55) |
| `overall_scores` | `uk_os_app` | `application_id` | Mỗi đơn một điểm tổng |
| `candidate_rankings` | `uk_cr_job_app` | `(job_id, application_id)` | Mỗi đơn xuất hiện một lần trong bảng xếp hạng của job |
| `proctor_reports` | `uk_pr_submission` | `submission_id` | Mỗi lượt thi một báo cáo giám sát |
| `interview_security_settings` | `uk_iss_interview` | `interview_id` | Mỗi phiên một cấu hình bảo mật |
| `ai_answers` | `uk_ai_a_question` | `ai_question_id` | **Mỗi câu hỏi AI chỉ một câu trả lời** |
| `ai_feedbacks` | `uk_ai_f_answer` | `ai_answer_id` | Mỗi câu trả lời một bản feedback |
| `ranking_sources` | PK `application_id` | `application_id` | Mỗi đơn một bộ nguồn xếp hạng |
| `role_permissions` | `uk_role_permissions_role_feature` | `(role, feature_code)` | Không lặp quyền cho một role |
| `roles` | `uk_roles_code` | `code` | Mã role không trùng |
| `company_directory_entries` | `uk_company_directory_type_name` | `(entry_type, name)` | Không trùng phòng ban hoặc địa điểm trong cùng danh mục |
| `company_location_departments` | `uk_company_loc_dept` | `(location_name, department_name)` | Một phòng ban chỉ gán 1 lần tại một địa điểm (V55) |
| `notification_preferences` | `uk_notification_preference_user_category` | `(user_id, category)` | Mỗi nhân sự một cài đặt cho mỗi loại thông báo |
| `notification_preferences` | `uk_notification_preference_candidate_category` | `(candidate_id, category)` | Mỗi ứng viên một cài đặt cho mỗi loại thông báo (V51) |
| `saved_jobs` | `uk_saved_jobs_candidate_job` | `(candidate_id, job_id)` | Mỗi ứng viên chỉ lưu một tin tuyển dụng tối đa một lần (V60) |
| `ai_localized_contents` | `uk_ai_loc_content` | `(entity_type, entity_id, content_hash, locale)` | Đảm bảo duy nhất một bản dịch cho mỗi tổ hợp nội dung và ngôn ngữ đích (V61) |

### 8.3 Máy trạng thái

**Job** — `jobs.status`
```
DRAFT ──▶ PUBLISHED ──▶ PAUSED ──▶ PUBLISHED
            │             │
            └──▶ CLOSED ◀─┘ ──▶ ARCHIVED
```
Mỗi lần chuyển ghi mốc tương ứng: `published_at`, `paused_at`, `closed_at`. `deleted_at` dùng cho xoá mềm,
độc lập với `status`.

**Application** — `applications.status`
```
NEW ──▶ IN_REVIEW ──▶ INTERVIEW (AI) ──▶ ASSESSMENT ──▶ HUMAN_INTERVIEW ──▶ OFFER ──▶ HIRED
 └────────┴────────────┴─────────────┴────────────┴──▶ REJECTED   (trượt CV, recruiter từ chối, quá hạn, job bị gỡ)
                            └──▶ FAILED (hết lượt AI Interview)
 └────────┘──▶ WITHDRAWN   (từ mọi trạng thái chưa kết thúc và chưa lưu trữ, kể cả sau lọc CV)
```
Mọi lần chuyển **bắt buộc** ghi một dòng `application_status_history`. `WITHDRAWN` đi kèm `withdrawn_at`
(+ `withdraw_reason` tuỳ chọn), `REJECTED` đi kèm `reject_reason`. Từ 2026-10-12 (V52): `REJECTED`, `FAILED`,
`WITHDRAWN` là trạng thái **đã kết thúc** — không chuyển tiếp được nữa (`APPLICATION_CLOSED`); riêng
`WITHDRAWN` cho phép ứng viên nộp lại đúng job đó (tái sử dụng dòng, reset `cv_screening_status = PENDING`).

**CV** — `cvs.status`
```
UPLOADED ──▶ PARSING ──▶ PARSED ──▶ EXTRACTING ──▶ ANALYZING ──▶ ANALYZED
    └────────────┴──────────┴───────────┴─────────────┴──▶ FAILED
```
`FAILED` luôn đi kèm `error_code` và `error_message`; method `Cv.fail()` đảm bảo điều này. `Cv.mark()` xoá
sạch thông tin lỗi khi chuyển sang trạng thái thành công.

**GitHub analysis** — `github_analyses.status`
```
NOT_PROVIDED
PENDING ──▶ PROCESSING ──▶ COMPLETED
                ├────────▶ PARTIAL
                └────────▶ FAILED
```
`NOT_PROVIDED` nghĩa là ứng viên không đưa GitHub; `score` để null, không đưa vào điểm CV. `PARTIAL` khi hết ngân sách, repository private, hoặc chưa đủ file nguồn. `FAILED` là lỗi URL, GitHub API hoặc model và cũng để `score` null.

**Submission** — `submissions.status`
```
NOT_STARTED ──▶ IN_PROGRESS ──▶ SUBMITTED ──▶ GRADED
                     └──▶ EXPIRED
```

Đề chỉ có MCQ/MULTIPLE_CHOICE chấm đồng bộ: `IN_PROGRESS → GRADED`; hết hạn thành `EXPIRED`.
Đề có ESSAY/CODING chuyển `SUBMITTED` chờ chấm (hoặc `EXPIRED` khi hết hạn); tổng điểm và passed = NULL,
kể cả chưa trả lời câu tự luận. Điểm các câu trắc nghiệm đã lưu vẫn được tính riêng trong answers.
V53 bổ sung AI chấm rubric và test sandbox cho ESSAY/CODING; điểm đề xuất lưu riêng, staff duyệt vào answers.score. Chỉ khi mọi câu có điểm chính thức mới ghi tổng vào submissions.score và chuyển SUBMITTED → GRADED; EXPIRED giữ nguyên trạng thái. objective_completed_at khóa phần Quiz (MCQ/multi/essay) trước khi mở CODING; thời lượng phần riêng tùy chọn dùng giờ server. Pipeline tuần tự: lọc CV đậu → INTERVIEW (AI) → AI PASSED → ASSESSMENT → Assessment đạt → HUMAN_INTERVIEW.

**Lịch phỏng vấn trực tiếp V48** — `interview_schedules.status`: DRAFT → PROPOSED → CONFIRMED → DONE; PROPOSED/CONFIRMED → RESCHEDULE_REQUESTED → PROPOSED; lịch nháp/đang hoạt động → CANCELLED. Điểm 0–100; mỗi người chấm có một đánh giá, tuần tự hóa bằng khóa hàng interview; không thêm UNIQUE trong database.

**Interview (direct)** — `interviews.status`
```
CREATED ──▶ SCHEDULED ──▶ IN_PROGRESS ──▶ EVALUATED
    └───────────┴───────────────┴──▶ CANCELLED
```

**AI Interview** — `ai_interviews.status`
```
GENERATING ──▶ QUESTIONS_READY ──▶ IN_PROGRESS ──▶ SCORING ──▶ PASSED (application → ASSESSMENT)
    │                                                 └──────▶ FAILED (application → FAILED)
    └──▶ ERROR ──▶ GENERATING (retry, không tạo phiên mới)      SCORING ──▶ ERROR ──▶ SCORING (retry)
```
`CREATED`/`SCORED` chỉ còn cho dữ liệu cũ; phiên mới bắt đầu ở `GENERATING`.

Phiên `conversationVersion=1`: GENERATING chỉ chốt context, QUESTIONS_READY nghĩa là phòng hội thoại sẵn sàng, không yêu cầu AiQuestion. Khi start tạo session + lời chào/câu đầu; lượt chat không chấm điểm. Complete hoặc hết hạn → SCORING, worker đánh giá toàn transcript → PASSED/FAILED. Lỗi provider khi chat rollback lượt đó, giữ IN_PROGRESS để gửi lại; lỗi chấm → ERROR và retry cùng phiên. `ended_at` được chốt khi nộp.

### 8.4 Quy tắc nghiệp vụ mà database **không** bảo vệ được

- Duyệt assessment: `update_grading_result` giữ khóa submission và duyệt cả lô trong cùng transaction; điểm 0–điểm tối đa, tối đa hai số thập phân, ID câu không trùng/thuộc đúng bài; tổng chỉ công bố khi tất cả câu có điểm chính thức. Email `ASSESSMENT_RESULT` chỉ tạo sau khi duyệt mọi câu tự luận/code và tôn trọng preference ASSESSMENT; trùng người nhận/subject/body dùng lại outbox dưới khóa submission/outbox, không có UNIQUE mới trong SQL. Worker set tenant context và retry tối đa ba lần. Rubric giữ tiêu chí thực tế; coding có trọng số hidden dương/tổng 100, sample không tính điểm; bài legacy giữ tỉ lệ pass.

- Hội thoại V44 khóa hàng `ai_interviews` để tuần tự hóa start/turn/complete; user + assistant lưu cùng transaction. Service kiểm tra tenant/ownership, consent, hạn giờ và ngân sách tối đa 40 lượt. Evidence chấm phải trích đúng USER message; evidence sai/thuộc AI cho điểm 0. TTS chỉ nhận message AI đã lưu. Audio chunk tối đa 9 MB, kiểm tra MIME/container; STT transcript được candidate kiểm tra trước khi gửi.

Những quy tắc sau bắt buộc phải kiểm tra ở tầng service, vì không có constraint nào ép được.

| # | Quy tắc | Nơi thực thi |
|---|---|---|
| BR-01 | `TenantContext` phải được set trước mọi truy vấn tenant, kể cả trong `@RabbitListener` | `TenantWebInterceptor`, consumer messaging |
| BR-02 | `cvs.job_id` và `cvs.application_id → job_id` phải trỏ về cùng một job, hoặc `job_id` để trống | Service CV |
| BR-03 | Ba bảng điểm `match_scores`, `overall_scores`, `candidate_rankings` phải được cập nhật trong cùng một giao dịch chấm lại | Service ranking |
| BR-04 | `answers.selected_option_id` phải thuộc đúng `question_id` của chính dòng đó | Service test |
| BR-05 | `options.is_correct` không bao giờ được trả ra API dành cho thí sinh | DTO/mapper test |
| BR-06 | Miền giá trị enum (`status`, `role`, `decision`) — database chỉ lưu `VARCHAR`, không có `CHECK` | `@Enumerated(EnumType.STRING)` |
| BR-07 | `tests.duration_minutes` là nguồn sự thật; thời gian còn lại tính từ `submissions.started_at` | Service test |
| BR-08 | `member_invitations` hết hạn theo `expires_at`; token đối chiếu bằng `token_hash`, không bao giờ log token gốc | Service invitation |
| BR-09 | `cvs.retain_until`: dữ liệu cũ backfill 24 tháng (V7); từ V52 đặt `now + 180 ngày` (cấu hình `app.applications.cv-retention-days`) khi đơn kết thúc, xoá về NULL khi nộp lại. Quá hạn thì `ApplicationMaintenanceScheduler` xoá file + nội dung trích xuất | `ApplicationClosureService` |
| BR-10 | Hạn mức trong `subscription_plans` được đối chiếu với `tenant_usage_daily`; database không chặn vượt hạn mức | Service subscription |
| BR-11 | MCQ publish cần 1–100 câu, 2–10 options/câu và đúng một đáp án đúng; khóa nội dung/thời lượng sau publish | `QuestionService`, `AssessmentService` |
| BR-12 | Start giữ khóa hàng test; save/submit giữ khóa hàng submission, READ_COMMITTED. Upsert answer theo submission/question; SQL chưa có UNIQUE cho cặp này | `SubmissionService` |
| BR-13 | Candidate sở hữu application cùng job, đã PASSED AI Interview và ở `ASSESSMENT` mới được truy cập/bắt đầu bài thi; không đọc/lưu/nộp bài người khác | `SubmissionService`, tenant auth |
| BR-14 | Lượt quá hạn được chấm từ đáp án đã lưu khi có request tiếp theo; ghi EXPIRED và submitted_at bằng deadline. Chưa có worker quét chủ động | `SubmissionService` |
| BR-15 | `jobs.department` và `jobs.location` khi tạo/sửa phải khớp một mục trong danh mục công ty; cột job vẫn lưu snapshot tên để giữ tương thích dữ liệu hiện có | `JobService`, `CompanyDirectoryService` |
| BR-16 | Mỗi ứng viên chỉ có **một** đơn chưa kết thúc (khác `REJECTED`/`FAILED`/`WITHDRAWN`; `HIRED` cũng chặn) trong tenant. Kiểm tra dưới khoá hàng `candidates` (`findLockedById`) để hai lần nộp đồng thời không lọt | `ApplicantService.apply/createManual` |
| BR-17 | Đơn ở `NEW`/`IN_REVIEW`/`ASSESSMENT`/`HUMAN_INTERVIEW` không đổi trong 30 ngày (`updated_at`, cấu hình `app.applications.stale-days`) bị đóng `REJECTED`; job bị xoá (`JobService.delete`) đóng mọi đơn chưa kết thúc | `ApplicationClosureService` |
| BR-18 | `candidates.phone` chuẩn hoá và không trùng giữa hai ứng viên (không có UNIQUE vì dữ liệu cũ) | `AccountProfileService` |

- Ngân hàng chung V41: câu hỏi có `test_id = NULL` được thêm/sửa/lưu trữ độc lập; câu có `test_id` chỉ được sửa qua assessment gốc ở trạng thái DRAFT. API ngân hàng yêu cầu staff, xác thực tenant trước truy vấn; cả lô câu hỏi được lưu trong một transaction.
- Assessment tự động V43: cấu hình theo job chỉ chọn skill của job, tối đa 100 câu, khớp skill/type/difficulty và không trùng nội dung; copy câu/options/metadata để đóng băng đề. Đề riêng chỉ hiển thị và mở được với hồ sơ được gán. Worker RabbitMQ có `X-Tenant-ID`, khóa hồ sơ trước khi tạo; đề, thông báo và email outbox cùng transaction. Áp dụng cho hồ sơ `ASSESSMENT`, đã `PASSED` AI Interview, không rút/lưu trữ, cả trước và sau khi bật. Thiếu câu thì rollback và chờ cấu hình/ngân hàng được sửa, không ảnh hưởng kết quả AI Interview.

### 8.5 Hệ quả nghiệp vụ cần biết

- **Một dòng / (job, ứng viên):** ràng buộc `uk_app_job_candidate` nên nộp lại sau khi rút đơn tái sử dụng chính
  dòng cũ (`ApplicantService.apply`); đơn `REJECTED`/`FAILED` không bao giờ được mở lại cho cùng job.
- **Không ghi đè câu trả lời AI:** `uk_ai_a_question` khiến `ai_answers` không hỗ trợ trả lời lại cùng một câu.
- **Schema cho phép thi lại:** `submissions` cố ý **không** unique theo `(test_id, application_id)`. API MCQ hiện trả lượt gần nhất khi start lại, chưa cung cấp cấp quyền thi lại; không suy ra policy thi lại từ khả năng lưu nhiều dòng của SQL.
- **Không có `ON DELETE` nào được khai báo** trên toàn bộ khoá ngoại, nên mặc định là `RESTRICT`. Xoá
  cứng một `job` hay một `application` sẽ thất bại nếu còn bản ghi con. Đây là lý do `jobs` dùng `deleted_at`
  và `applications` dùng `archived_at` để xoá mềm.

---

### Lời mời AI Interview (2026-09-27)

- Service khóa application trước khi tạo phiên và notification trong cùng transaction tenant, tránh lặp do screening retry. Đây là quy tắc service, không phải UNIQUE trong database.
- Candidate chỉ đọc phiên/notification của mình. Start/answer/complete khóa phiên; chỉ trả lời khi IN_PROGRESS và không được sửa sau khi nộp.
- V25/V26 bổ sung schema (xem §10.3). Mỗi bước pipeline ghi một dòng vào `ai_interview_logs` trong cùng transaction với thay đổi trạng thái; không ghi nội dung câu trả lời.
- Mỗi application chỉ có một phiên AI Interview: service khóa hàng application trước khi tạo; phiên đã `PASSED`/`FAILED` trả 409 `AI_INTERVIEW_ALREADY_COMPLETED` khi candidate yêu cầu bắt đầu lại.

## 9. Index & Security

### 9.1 Index được khai báo tường minh

V53 thêm UNIQUE index `uk_cp_question(question_id)` trên coding_problems. Hai FK mới dùng index do MySQL tạo cho FK; không khai báo thêm index thường.

V44 tạo index qua UNIQUE (không có CREATE INDEX riêng): `uk_interview_session_attempt` tra cứu session theo attempt; `uk_interview_message_sequence` đọc history đúng thứ tự; `uk_interview_message_request` chống gửi trùng. Redis ticket WebSocket dùng GETDEL, TTL 60s, gắn tenant/actor/attempt; query ticket không chứa JWT và proxy không ghi access log trên `/ws/`.

V43: UNIQUE index `uk_tests_assigned_application` trên `tests.assigned_application_id` hỗ trợ tra cứu và chống tạo lặp đề riêng.


V23 thêm `idx_answer_selected_options_option(option_id)`; PK kép `(answer_id, option_id)`
ngăn chọn trùng. Service kiểm tra option thuộc đúng question; SQL FK không bảo vệ điều kiện chéo này.

V22 thêm `idx_questionskills_skill(skill_id)` trên `questionskills`. PK kép hỗ trợ truy vấn theo `question_id`.

| DB | Bảng | Index | Cột | Mục đích |
|---|---|---|---|---|
| Tenant | `users` | `idx_users_role_status` | `(role, status)` | Lọc nhân sự theo vai trò và trạng thái (V51) |
| Tenant | `applications` | `idx_app_candidate_status` | `(candidate_id, status)` | Kiểm tra một đơn đang xét / ứng viên (V52) |
| Tenant | `applications` | `idx_app_status_updated` | `(status, updated_at)` | Quét đơn quá hạn xử lý (V52) |
| Tenant | `cvs` | `idx_cvs_retain_until` | `(retain_until)` | Quét CV quá hạn lưu để xoá file (V52) |
| Tenant | `assessment_proctor_events` | `idx_proctor_submission_created` | `(submission_id, created_at)` | Tra cứu vết vi phạm proctoring theo bài nộp (V55) |
| Tenant | `github_analyses` | `idx_github_analyses_status` | `(status)` | Lọc kết quả GitHub theo trạng thái (V54) |
| Tenant | `github_repo_caches` | `idx_github_repo_cache_lookup` | `(repo_full_name, skill_fingerprint, strategy_version)` | Tìm cache cũ khi commit đổi (V54) |
| Tenant | `company_location_departments` | `idx_cld_location` | `(location_name)` | Lọc phòng ban theo địa điểm (V55) |
| Tenant | `company_location_departments` | `idx_cld_department` | `(department_name)` | Lọc địa điểm theo phòng ban (V55) |
| Tenant | `saved_jobs` | `idx_saved_jobs_candidate` | `(candidate_id, created_at DESC)` | Lấy danh sách việc làm đã lưu theo thứ tự mới nhất (V60) |
| Tenant | `saved_jobs` | `idx_saved_jobs_job` | `(job_id)` | Tra cứu bookmark theo job (V60) |
| Tenant | `job_alerts` | `idx_job_alerts_candidate` | `(candidate_id)` | Lấy cấu hình thông báo việc làm của ứng viên (V60) |
| Tenant | `job_alerts` | `idx_job_alerts_active` | `(active)` | Quét các đăng ký thông báo đang bật khi publish job mới (V60) |
| Tenant | `recommendations` | `idx_rec_subject_target` | `(subject_type, subject_id, target_type, score DESC)` | Truy vấn snapshot gợi ý xếp hạng cao nhất theo đối tượng (V60) |
| Tenant | `ai_localized_contents` | `idx_ai_loc_lookup` | `(entity_type, entity_id, locale)` | Tra cứu nhanh bản dịch theo loại thực thể, ID và ngôn ngữ đích (V61) |
| Tenant | `candidates` | `idx_candidates_status` | `(status)` | Lọc ứng viên theo trạng thái tài khoản (V51) |
| Tenant | `notifications` | `idx_notif_candidate` | `(candidate_id, created_at)` | Danh sách thông báo in-app của ứng viên (V51) |
| Tenant | `applications` | `idx_app_job_status` | `(job_id, status)` | Lọc danh sách ứng viên theo job và trạng thái |
| Tenant | `applications` | `idx_app_archived` | `(job_id, archived_at)` | Tách đơn đang hoạt động khỏi đơn đã lưu trữ |
| Tenant | `interview_schedules` | `idx_human_schedule_window` | `(status, scheduled_start, scheduled_end)` | Kiểm tra giao thời gian (V48) |
| Tenant | `interview_participants` | `idx_interview_participant_user` | `(user_id, interview_id)` | Kiểm tra lịch hội đồng (V48) |
| Tenant | `ai_interviews` | `idx_ai_interview_work_status` | `(status, id)` | Worker quét phiên `GENERATING`/`SCORING` (V25) |
| Tenant | `ai_interviews` | `idx_ai_interview_expiry` | `(status, expires_at, id)` | Dispatcher tự nộp phiên `IN_PROGRESS` quá hạn (V35) |
| Tenant | `email_outbox` | `idx_email_outbox_delivery` | `(purpose, status, attempts, id)` | Worker gửi email kết quả (V25) |
| Tenant | `email_outbox` | `uk_email_outbox_purpose_ref` | `(purpose, reference_key)` | Chặn gửi trùng kết quả assessment (V55) |
| Tenant | `ai_interview_logs` | `idx_ai_interview_logs_interview` | `(ai_interview_id, id)` | Đọc nhật ký theo phiên đúng thứ tự (V26) |
| Master | `consultation_requests` | `idx_consultation_requests_status` | `status` | Lọc lead theo trạng thái xử lý |
| Master | `consultation_requests` | `idx_consultation_requests_email` | `work_email` | Tra cứu lead trùng |
| Master | `consultation_requests` | `idx_consultation_requests_created_at` | `created_at DESC` | Danh sách lead mới nhất |
| Master | `master_consent_logs` | `idx_master_consent_logs_tenant` | `(tenant_id, created_at DESC)` | Tra cứu lịch sử đồng thuận pháp lý theo doanh nghiệp (V25) |
| Master | `master_consent_logs` | `idx_master_consent_logs_invoice` | `(invoice_id)` | Tra cứu bằng chứng đồng thuận gắn với đơn hàng/hóa đơn (V25) |
| Master | `master_consent_logs` | `idx_master_consent_logs_email` | `(actor_email, created_at DESC)` | Tra cứu bằng chứng đồng thuận theo email người đặt hàng (V25) |
| Master | `subscription_plans` | `idx_sp_status_custom_archived` | `(status, is_custom, is_archived)` | Lọc danh mục gói cước đang mở bán công khai trên trang Pricing/Checkout (V27) |
| Master | `subscription_plans` | `idx_sp_target_tenant_id` | `(target_tenant_id)` | Tra cứu gói Custom Enterprise thiết kế riêng cho từng Tenant (V27) |
| Master | `tenant_subscriptions` | `idx_ts_tenant_status` | `(tenant_id, status)` | Tra cứu nhanh hợp đồng thuê bao hiệu lực theo Tenant (V27) |
| Master | `tenant_subscriptions` | `idx_ts_ends_at_status` | `(status, ends_at)` | Scheduler quét chuyển trạng thái vòng đời thuê bao `ACTIVE` → `PAST_DUE` → `SUSPENDED` (V27) |
| Master | `ai_model_pricings` | `idx_ai_model_pricings_provider` | `(provider)` | Tra cứu đơn giá theo nhà cung cấp AI (V28) |
| Master | `tenant_ai_usage_daily` | `idx_taud_tenant_date` | `(tenant_id, usage_date)` | Truy vấn thống kê tiêu thụ & chi phí AI theo tenant và khoảng ngày (V28) |
| Master | `tenant_ai_usage_daily` | `idx_taud_usage_date` | `(usage_date)` | Tổng hợp tiêu thụ AI toàn sàn theo kỳ báo cáo (V28) |

### 9.2 Index do RDBMS tự sinh

- **MySQL (tenant):** tự tạo index cho **mọi** khoá ngoại; V21 loại bỏ index thuộc bảng legacy,
  giữ các index/FK hiện hành. V9 analytics bổ sung FK ngoài mô hình 48 entity nêu trên.
- **PostgreSQL (master):** **không** tự tạo index cho khoá ngoại. Bốn FK của master DB hiện chưa có index
  đi kèm. `invoices.tenant_id` và `tenant_subscriptions.tenant_id` là hai cột được lọc thường xuyên nhất và
  nên được bổ sung index khi lượng tenant tăng.
- Mọi ràng buộc `UNIQUE` đều đi kèm index ở cả hai RDBMS.

### 9.3 Bảo mật dữ liệu

| Hạng mục | Cơ chế |
|---|---|
| Cách ly dữ liệu giữa doanh nghiệp | Database riêng biệt hoàn toàn. Không bảng nào có `tenant_id`, nên không tồn tại truy vấn nào có thể đọc chéo tenant |
| Thiếu ngữ cảnh tenant | Sentinel `__no_tenant__` làm truy vấn thất bại ngay (fail-closed), không fallback về database mặc định |
| Credential database tenant | `tenants.db_password` lưu bản mã hoá (`VARCHAR(1024)`), giải mã bằng `TenantCredentialService` với khoá từ biến môi trường `TENANT_CREDENTIALS_KEY` |
| Rò rỉ credential qua API | `TenantInfo.dbPassword` gắn `@JsonIgnore` |
| Mật khẩu người dùng | Chỉ lưu `password_hash`; `users.password_hash` nullable cho tài khoản chỉ dùng OAuth |
| Token mời | `member_invitations.token_hash` lưu hash, không lưu token gốc |
| Đáp án bài thi | `options.is_correct`, hidden test_cases, harness và rubric không trả thí sinh; chỉ test sample có input/expected_output công khai |
| Migration lỗi | Không tự `repair`, không nuốt lỗi, đóng pool chưa khởi tạo xong; API không trả tên database/SQL nội bộ |
| Dữ liệu cá nhân trong CV | `cvs.retain_until` đặt mốc xoá; `checksum_sha256` để phát hiện trùng file mà không cần đọc lại nội dung |
| Truy vết | `tenant_system_logs` (cấp nền tảng/tenant) và `application_status_history` (cấp nghiệp vụ) — cả hai chỉ ghi thêm |
| Secret | Không commit `.env`, `deploy/.env.production`, `TENANT_CREDENTIALS_KEY`, `JWT_SECRET`. Tài liệu này không chứa giá trị thật |

### 9.4 Rủi ro đã biết

| Mức độ | Rủi ro | Vị trí |
|---|---|---|
| Cao | Ba bảng điểm không có ràng buộc nhất quán, dễ lệch khi chấm lại | `match_scores`, `overall_scores`, `candidate_rankings` |
| Trung bình | Hai đường đi khác nhau từ CV về job | `cvs.job_id` vs `cvs.application_id` |
| Trung bình | Cột "ai thực hiện" không có FK, xoá user là mất dấu vết | xem [mục 7.3](#73-cột-tham-chiếu-không-có-khoá-ngoại) |
| Trung bình | Khoá ngoại master DB chưa có index | `invoices`, `tenant_subscriptions` |
| Thấp | Enum `NotificationStatus` khai báo nhưng không bảng nào dùng | `domain/enums/NotificationStatus.java` |

---

## 10. Physical Database / Migration

### 10.1 Dual-pipeline Flyway

| Pipeline | Thư mục | Thời điểm chạy | Cơ chế |
|---|---|---|---|
| Master | `backend/src/main/resources/db/migration/master` | Khi ứng dụng khởi động | Flyway auto-config của Spring Boot (`spring.flyway.locations`) |
| Tenant | `backend/src/main/resources/db/migration/tenant` | Khi cấp phát tenant mới và khi nâng cấp schema tenant | `multitenancy/service/TenantProvisioningService` gọi Flyway thủ công trên từng datasource |

Hai pipeline dùng **hai phương ngữ SQL khác nhau** và không thể dùng chung file:

| | Master (PostgreSQL) | Tenant (MySQL) |
|---|---|---|
| Khoá chính tự tăng | `BIGINT GENERATED BY DEFAULT AS IDENTITY` | `BIGINT AUTO_INCREMENT` |
| Thêm cột có điều kiện | `ADD COLUMN IF NOT EXISTS` | `information_schema` + `PREPARE`/`EXECUTE` |
| Cập nhật timestamp | `@PreUpdate` trong entity | `ON UPDATE CURRENT_TIMESTAMP` |

### 10.2 Lịch sử migration — Master

| Version | File | Nội dung |
|---|---|---|
| V1 | `V1__init_master_schema.sql` | 5 bảng nền: `subscription_plans`, `tenants`, `tenant_subscriptions`, `invoices`, `platform_users` |
| V2 | `V2__tenant_connection_security.sql` | Mở rộng `db_password` lên 1024 ký tự, thêm `managed_database` |
| V3 | `V3__workspace_admin_role.sql` | Đổi role mặc định sang `WORKSPACE_ADMIN`, chuyển dữ liệu cũ từ `SUPER_ADMIN` |
| V4 | `V4__company_profile_fields.sql` | Hồ sơ công ty: logo, website, địa chỉ, ngành, quy mô, mô tả, `is_verified` |
| V5 | `V5__tenant_contact_and_billing.sql` | Thông tin liên hệ và email nhận hoá đơn |
| V6 | `V6__tenant_usage_and_platform_audit_logs.sql` | Thêm `tenant_usage_daily` và `platform_audit_logs` |
| V7 | `V7__add_missing_subscription_plan_fields.sql` | Hạn mức bổ sung: storage, proctoring, video retention, `features_json` |
| V8 | `V8__enterprise_consultation_requests.sql` | Thêm `consultation_requests` + 3 index |
| V9 | `V9__seed_subscription_plans.sql` | Seed các gói cước mặc định |
| V10 | `V10__enhance_invoices_and_tenants.sql` | Cập nhật cấu trúc invoices và tenants |
| V11 | `V11__b2b_contracts.sql` | Quản lý hợp đồng B2B |
| V12 | `V12__vietnam_legal_contracts.sql` | Mẫu hợp đồng pháp lý Việt Nam |
| V13 | `V13__enhance_master_schema_for_scale.sql` | Mở rộng schema master cho enterprise scale |
| V14 | `V14__system_settings_and_ai_configs.sql` | Cấu hình hệ thống và tham số AI |
| V15 | `V15__master_notification_logs.sql` | Nhật ký thông báo master |
| V17 | `V17__allow_null_tenant_in_contracts.sql` | Cho phép null tenant trong contracts tiền trạm |
| V18 | `V18__allow_null_subscription_quotas.sql` | Cho phép null quotas đại diện cho unlimited |
| V19 | `V19__drop_obsolete_signer_columns.sql` | Dọn dẹp cột người ký dư thừa |
| V20 | `V20__add_billing_info.sql` | Thêm mã số thuế, địa chỉ hóa đơn, thông tin thanh toán |
| V21 | `V21__payment_transactions_and_amount_scale.sql` | Bảng payment_transactions và mở rộng quy mô tiền tệ |
| V22 | `V22__consolidate_subscription_plan_pricing_to_vnd.sql` | Chuẩn hoá lưu giá gói duy nhất bằng `price_yearly` (VNĐ), xoá `price_monthly`, `price_monthly_vnd`, `price_yearly_vnd` |
| V23 | `V23__optimize_master_schema.sql` | Tối ưu schema master: liên kết hợp đồng–hóa đơn, độ chính xác tiền tệ VND và index log |
| V24 | `V24__spring_ai_interview_defaults.sql` | Thay riêng seed model Gemini Interview 1.5/2.0 bằng `gemini-2.5-flash`, tăng ngân sách tối thiểu 8192 token; giữ model khác do admin chọn, không đổi schema |
| V25 | `V25__checkout_legal_consent_logs.sql` | Tạo bảng `master_consent_logs` (entity `MasterConsentLog`) lưu bằng chứng Click-wrap Agreement (`TERMS_OF_SERVICE` & chính sách DLCN — từ 2026-11-11 ghi nhận `PRIVACY_POLICY_2025` theo Luật BVDLCN 2025 & NĐ 356/2025/NĐ-CP; dữ liệu cũ dùng `PRIVACY_POLICY_ND13`) kèm IP/User-Agent + 2 FK `ON DELETE SET NULL` + 3 index; thêm `terms_accepted`, `terms_version`, `terms_accepted_at` vào `invoices` |
| V26 | `V26__dropbox_sign_contract_integration.sql` | Tích hợp Dropbox Sign API v3 cho hợp đồng B2B: thêm `esign_provider`, `external_signature_request_id` (+ `idx_contracts_external_sig_req_id`), `esign_details_url`, `esign_test_mode`, `signed_pdf_bytes` (BYTEA) trên `contracts` và `external_signature_id` trên `contract_signatures` |
| V27 | `V27__two_tier_subscription_architecture.sql` | Kiến trúc Quản lý Gói & Thuê bao SaaS B2B 2 Tầng: thêm `version`, `parent_plan_id` (`fk_sp_parent_plan`), `is_custom`, `target_tenant_id` (`fk_sp_target_tenant`), `is_archived`, 2 index trên `subscription_plans`; thêm 11 cột snapshot hợp đồng (`plan_*_snapshot`, `contracted_price_yearly`, `snapshot_max_*`, `snapshot_features_json`), `grace_period_ends_at`, `next_plan_id` (`fk_ts_next_plan`), `prorated_credit_amount`, `upgraded_from_subscription_id` (`fk_ts_upgraded_from`), `canceled_at`, `cancel_reason`, 2 index và backfill cho `tenant_subscriptions` |
| V28 | `V28__ai_metering_and_model_pricing.sql` | AI Metering & Cost Tracking: tạo bảng `ai_model_pricings` (entity `AiModelPricing`, UNIQUE `(provider, model_name)`, index `idx_ai_model_pricings_provider`, seed đơn giá USD/1M tokens) và `tenant_ai_usage_daily` (entity `TenantAiUsageDaily`, FK `fk_taud_tenant` `ON DELETE CASCADE`, UNIQUE `(tenant_id, usage_date, task_type, provider, model_name)`, 2 index `idx_taud_tenant_date` & `idx_taud_usage_date`) |
| V29 | `V29__cv_parsing_gemini_model.sql` | Đổi model mặc định `CV_PARSING` từ Gemini đã tắt (`gemini-2.0-flash`, họ 1.5) sang `gemini-3.6-flash`, kể cả failover Gemini. Giữ model admin đã chọn. Không đổi schema |
| V30 | `V30__cv_parsing_available_model.sql` | `CV_PARSING` chuyển từ `gemini-3.6-flash` (API trả 503) sang `gemini-3.5-flash-lite`; failover Gemini sang `gemini-3.1-flash-lite`. Không đổi schema |
| V31 | `V31__cv_parsing_replace_overloaded_flash.sql` | `CV_PARSING` đang trỏ `gemini-3.8-flash` (cũng trả 503) được chuyển sang `gemini-3.5-flash-lite`. Không đổi schema |
| V32 | `V32__ai_model_fallback_chain.sql` | Bổ sung cột `fallback_chain` JSONB nullable vào `ai_model_configs` hỗ trợ chuỗi fallback dự phòng đa cấp (cascade routing waterfall) và tích hợp cơ chế Redis 429 cooldown TTL |
| V33 | `V33__ai_model_registry_enhancement.sql` | Nâng cấp `ai_model_pricings` thành Danh mục Model AI chuẩn hóa: thêm `display_name`, `context_window`, `supports_json`; seed các model Groq, OpenRouter, Gemini Lite, Cursor |
| V34 | `V34__interview_speech_ai_tasks.sql` | Seed `ai_model_configs` cho `INTERVIEW_STT` (`gemini-3.1-flash-lite`) và `INTERVIEW_TTS` (`gemini-3.8-flash-tts`), `ON CONFLICT (task_type) DO NOTHING`; không đổi schema |
| V35 | `V35__question_gen_ai_task.sql` | Seed `ai_model_configs` cho tác vụ `QUESTION_GEN` (`gemini-2.0-flash`), `ON CONFLICT (task_type) DO NOTHING`; không đổi schema |
| V36 | `V36__remove_tax_columns.sql` | Bỏ thuế VAT: xóa `contracts.tax_rate`, `contracts.tax_amount` và `invoices.tax_rate` |
| V37 | `V37__unify_da_nang_legal_entity_and_tpbank.sql` | Cập nhật `DEFAULT` 7 cột pháp nhân Bên A trên `contracts` theo cụm Đà Nẵng (`0110888999`, FPT Đà Nẵng, `0988.888.888`, `support@smarthire.top`) và tài khoản TPBank (`07744348801`, Chi nhánh Đà Nẵng) |
| V38 | `V38__consultation_proposed_tenant_slug.sql` | Thêm `proposed_code`, `proposed_subdomain`, `quoted_plan_id` (nullable) vào `consultation_requests` để lưu mã doanh nghiệp/subdomain đã chỉnh sửa khi báo giá và quay lại wizard |
| V39 | `V39__tenant_system_logs.sql` | Xóa `platform_audit_logs`, tạo bảng `tenant_system_logs` (entity `TenantSystemLog`, 4 index) lưu nhật ký hệ thống & lỗi ứng dụng (System/Application Logs) gắn ngữ cảnh `tenant_code`, `trace_id` (MDC) |
| V40 | `V40__clean_subscription_plan_names.sql` | Chuẩn hoá tên gói cước mặc định trên `subscription_plans` và `tenant_subscriptions` (loại bỏ hậu tố tiếng Anh `(Starter)`, `(Professional)`, `(Enterprise Scale)`), đồng bộ hóa với hệ thống i18n đa ngôn ngữ (EN, VI, JA) |
| V41 | `V41__enable_pgvector_and_vector_store.sql` | Kích hoạt extension `vector` (nếu có) và tạo bảng `vector_store` cho AI Interview RAG |
| V42 | `V42__add_tenant_ai_language.sql` | Thêm cột `ai_language VARCHAR(16) NOT NULL DEFAULT 'vi'` vào bảng `tenants` để cấu hình ngôn ngữ AI theo doanh nghiệp |

### 10.3 Lịch sử migration — Tenant

Lưu ý 2026-10-13: DB tenant thực tế đã dùng V52__candidate_application_rules.sql. Migration assessment được đánh số V53 để tránh trùng phiên bản; không sửa lịch sử/checksum V52 đã áp dụng.

V53 bổ sung mô hình đa phần; giữ nguyên số bảng/entity. Không tự chuyển metadata TU_LUAN_CODE thành bài code khi chưa có test case/harness.

| Version | File | Nội dung |
|---|---|---|
| V1 | `V1__init_tenant_schema.sql` | 10 bảng nền: identity, job, CV, match score, interview |
| V2 | `V2__product_backlog_schema.sql` | 32 bảng mở rộng cho toàn bộ backlog sản phẩm; thêm `published_at`, `deleted_at` cho `jobs` và `application_id` cho `cvs` |
| V3 | `V3__ranking_configuration.sql` | `ranking_configs` và `ranking_sources` với khoá chính tự nhiên |
| V4 | `V4__member_invitations.sql` | `member_invitations` |
| V5 | `V5__cv_screening_pipeline.sql` | Metadata file và version model cho pipeline CV — **viết idempotent** để retry được sau lần apply hỏng |
| V6 | `V6__job_management.sql` | 13 cột nghiệp vụ tuyển dụng cho `jobs` |
| V7 | `V7__application_management.sql` | 6 cột quản lý đơn, 2 index, `cvs.retain_until` + backfill 24 tháng |
| V8 | `V8__cv_job_optional.sql` | `cvs.job_id` chuyển thành nullable để hỗ trợ kho hồ sơ |
| V9 | `V9__recruiter_analytics.sql` | 5 bảng analytics và FK người review attempt cũ; FK này bị bỏ cùng bảng legacy ở V21 |
| V10 | `V10__role_permissions.sql` | Quyền theo role; phục hồi tên version khớp history/checksum ttqt, nội dung không đổi |
| V11 | `V11__custom_roles.sql` | Role tùy chỉnh và mở rộng cột role; phục hồi tên version khớp history/checksum ttqt |
| V12 | `V12__preserve_legacy_assessment_interview_schema.sql` | Lưu 19 bảng cũ bằng RENAME; tạo Test/Submission, Direct Interview, AI Interview, cập nhật Practice và nguồn ranking |
| V13 | `V13__assessment_authoring_metadata.sql` | Metadata biên soạn đề: `tests.created_by/updated_at`, `questions.difficulty/skill/explanation` |
| V21 | `V21__drop_legacy_assessment_interview_tables.sql` | Xóa 19 bảng legacy cùng dữ liệu và 2 cột ID legacy trong ranking; giữ FK model mới. Dùng V21 vì DB ttqt đã có lịch sử tới V20 |
| V22 | `V22__question_skills.sql` | Thêm `questionskills`, PK kép và 2 FK DELETE CASCADE tới questions/skills; index `idx_questionskills_skill` |
| V23 | `V23__assessment_multiple_answer_types.sql` | Thêm bảng nối lựa chọn nhiều đáp án; giữ selected_option_id và answer_text, không backfill MCQ cũ |
| V24 | `V24__assessment_authoring_metadata_compat.sql` | Idempotent: bổ sung `tests.created_by/updated_at` + `questions.difficulty/skill/explanation` + FK cho tenant có V13 lịch sử khác checkout (ttqt) |
| V25 | `V25__ai_interview_workflow.sql` | Cấu hình AI Interview trên `jobs`, `applications.cv_screening_status` (backfill từ `match_scores`), `ai_interviews.passing_score_snapshot/error_message`, `email_outbox.purpose`, 2 index worker |
| V26 | `V26__ai_interview_activity_logs.sql` | `jobs.ai_interview_question_count` mặc định 30, dữ liệu cũ kẹp về 30–40; bảng `ai_interview_logs` + FK DELETE CASCADE + index |
| V27 | `V27__job_screening_config.sql` | `job_screening_configs` + `gate_scores`; seed snapshot trọng số CV/gate cho job cũ. Đánh lại từ V13 của main vì V13 nhánh này là metadata assessment |
| V28 | `V28__ai_interview_invite.sql` | `applications.ai_interview_invited_at` — thời điểm đã gửi mail mời phỏng vấn AI. Đánh lại từ V14 của main |
| V29 | `V29__job_deadline_datetime.sql` | `jobs.deadline` DATE → DATETIME; job hết hạn tự đóng và sàng CV. Đánh lại từ V15 của main |
| V30 | `V30__job_assignments.sql` | `job_assignments`: recruiter phụ trách job, kèm backfill người tạo job. Đánh lại từ V16 của main |
| V31 | `V31__job_screening_mode.sql` | `jobs.screening_mode` `AUTO` hoặc `MANUAL`. Đánh lại từ V17 của main |
| V32 | `V32__create_landing_page_settings.sql` | Bảng `landing_page_settings`. Đánh lại từ V18 của main |
| V33 | `V33__ai_interview_five_questions.sql` | `jobs.ai_interview_question_count` mặc định 5, dữ liệu cũ đưa về 5 |
| V34 | `V34__cv_application_copy.sql` | `cvs.is_application_copy`: mỗi đơn ứng tuyển có bản sao CV riêng, nộp job khác không kéo CV của đơn cũ |
| V35 | `V35__ai_interview_rubric_and_roadmap.sql` | `jobs.ai_interview_policy_json`; `ai_interviews.config_snapshot_json/context_snapshot_json/report_json/attempt_number/expires_at`; `ai_questions.rubric_json/options_json/correct_option/explanation`; `ai_feedbacks.evaluation_json`; index `idx_ai_interview_expiry`. Chỉ thêm cột nullable/có default, không đổi dữ liệu cũ |
| V36 | `V36__recruitment_stage_catalog.sql` | `recruitment_stages.stage_code`, `active`; unique `(job_id, stage_code)` |
| V37 | `V37__job_role_matrix.sql` | `job_assignments.can_view`, `can_edit`; backfill role assignment legacy |
| V38 | `V38__ai_interview_availability_start.sql` | `jobs.ai_interview_available_from`; NULL nghĩa là mở AI Interview ngay |
| V39 | `V39__ai_interview_process_engine.sql` | `ai_interview_process_runs`; liên kết process/follow-up trên `ai_questions`; index current process/question sequence |
| V40 | `V40__ai_interview_voice_support.sql` | `ai_interview_consents`, `ai_answer_recordings`; audit consent và metadata audio/STT private |
| V41 | `V41__general_question_bank.sql` | `questions.test_id` nullable; `authoring_metadata` JSON; `bank_archived` BOOLEAN DEFAULT FALSE. Giữ FK test cũ, không thêm bảng/index/FK |
| V42 | `V42__ai_answer_speech_metrics.sql` | Thêm `ai_answers.speech_metrics_json` JSON nullable, không backfill tín hiệu chưa từng đo; giữ nguyên FK/UNIQUE/index |
| V43 | `V43__assessment_automation.sql` | Cấu hình JSON trên `jobs`; FK + UNIQUE `tests.assigned_application_id` nullable cho đề riêng. Không thêm bảng hoặc entity |
| V44 | `V44__interview_conversation.sql` | 2 bảng `interview_sessions`/`interview_messages`, entity tương ứng; 2 FK CASCADE + 3 UNIQUE; cột counter/history/request ID/metadata recording. Không backfill hoặc chuyển đổi phiên legacy |
| V45 | `V45__company_directory.sql` | Tạo `company_directory_entries`, unique `(entry_type, name)` và backfill phòng ban/địa điểm từ job hiện có. Đánh lại từ V42 vì trùng version |
| V46 | `V46__cv_builder_data.sql` | Thêm `cvs.builder_data` JSON nullable lưu nội dung CV Builder để chỉnh sửa lại; không backfill, không thêm bảng/FK/UNIQUE/index |
| V47 | `V47__cv_share_token.sql` | Thêm `cvs.share_token` VARCHAR(64) nullable + UNIQUE `uk_cvs_share_token` cho link chia sẻ CV công khai; không thêm bảng/FK |
| V48 | `V48__human_interview_configuration.sql` | `interviews.configuration_json` JSON nullable; `idx_human_schedule_window` và `idx_interview_participant_user`; không thêm bảng/FK/UNIQUE |
| V49 | `V49__notification_preferences.sql` | Tạo `notification_preferences` (entity `NotificationPreference`): `web_enabled`/`email_enabled` mặc định TRUE theo `(user_id, category)`; 1 FK CASCADE + 1 UNIQUE; không backfill |
| V50 | `V50__company_email_settings.sql` | Tạo `company_email_settings` (entity `CompanyEmailSetting`): Gmail gửi thư + mật khẩu ứng dụng mã hóa. Không FK/UNIQUE. Đánh lại từ V46 vì trùng version |
| V51 | `V51__separate_candidates_from_users.sql` | Tạo `candidates` (entity `Candidate`), gộp hồ sơ và xoá `user_profiles`; bổ sung `phone`, `avatar_url`, `job_title` trên `users`; chuyển toàn bộ FK ứng viên (`applications`, `cvs.candidate_id`, `submissions`, `practice_sessions`, `ai_interview_consents`) sang `candidates.id`; hỗ trợ dual-actor (`user_id` / `candidate_id`) trên `oauth_accounts`, `notifications`, `notification_preferences`. Đánh số V51 vì DB tenant đã có `V50__company_email_settings` |
| V52 | `V52__candidate_application_rules.sql` | Thêm `applications.withdraw_reason`; index `idx_app_candidate_status`, `idx_app_status_updated`, `idx_cvs_retain_until` phục vụ quy tắc một đơn/ứng viên, đóng đơn quá hạn và xoá CV hết hạn lưu |
| V53 | `V53__assessment_sections_and_grading.sql` | tests.objective_duration_minutes; questions.rubric_json; submissions.objective_completed_at; answers.language/evaluation_json/suggested_score/reviewed_by/reviewed_at + FK users; coding_problems.test_id nullable, question_id + UNIQUE + FK questions, category/starter_code_json/harness_json. Backfill rubric đơn cho essay có explanation; không tạo bảng/entity |
| V54 | `V54__github_analysis.sql` | `github_analyses` + entity `GithubAnalysis` (UNIQUE `(cv_id, job_id)`, 2 FK CASCADE) và `github_repo_caches` + entity `GithubRepoCache` (UNIQUE repo/commit/fingerprint/strategy, không FK). Không backfill, không lưu source code |
| V55 | `V55__assessment_ops_hardening.sql` | `coding_problems.verified_at` TIMESTAMP NULL, `verified_language` VARCHAR(32) NULL; `tests.coding_test_weight_percent` INT NOT NULL DEFAULT 90; `answers.custom_run_count` INT NOT NULL DEFAULT 0; `email_outbox.reference_key` VARCHAR(128) NULL + UNIQUE `uk_email_outbox_purpose_ref(purpose, reference_key)`. Không thêm bảng |
| V56 | `V56__coding_constraints_and_explanations.sql` | `coding_problems.constraints_text` TEXT nullable; `test_cases.explanation` TEXT nullable. Không thêm bảng/FK/UNIQUE/index |
| V57 | `V57__company_location_departments.sql` | `company_location_departments` + entity `CompanyLocationDepartment` (UNIQUE `(location_name, department_name)`, 2 index). Backfill từ jobs. Đánh lại từ V55 vì trùng version |
| V58 | `V58__test_origin.sql` | `tests.origin` VARCHAR(32) NOT NULL DEFAULT `AUTHORED`. Backfill `GENERATED` theo description đề bốc từ ngân hàng. Không thêm bảng/FK/UNIQUE |
| V59 | `V59__test_auto_grading.sql` | Thêm `tests.auto_grading_enabled` BOOLEAN NOT NULL DEFAULT FALSE (`JobTest.autoGradingEnabled`). Không thêm bảng/FK/UNIQUE |
| V60 | `V60__saved_jobs_and_job_alerts.sql` | Tạo `saved_jobs` (`SavedJob`, 2 FK CASCADE, UNIQUE `(candidate_id, job_id)`, 2 index), `job_alerts` (`JobAlert`, 1 FK CASCADE, 2 index), và index `idx_rec_subject_target` trên `recommendations` |
| V61 | `V61__ai_localized_contents.sql` | Tạo `ai_localized_contents` (`AiLocalizedContent`, UNIQUE `(entity_type, entity_id, content_hash, locale)`, index `idx_ai_loc_lookup`) phục vụ Progressive Auto-Localization và cache 2 tầng (Redis + DB) cho nội dung đánh giá AI |
| V62 | `V62__ai_interview_rag_evaluation.sql` | Bảng `ai_interview_rag_audits` (entity `AiInterviewRagAudit`): lưu vết đánh giá ngữ nghĩa RAG, độ tương đồng vector, ngưỡng áp dụng và danh sách key points |
| V63 | `V63__assessment_strict_proctoring.sql` | Giám sát nâng cao bài đánh giá: Thêm cấu hình `strict_proctor_enabled` và `proctor_meet_url` trên `tests`, trạng thái `proctor_approved`, `proctor_candidate_ready`, `proctor_violations_count`, `proctor_terminated_reason` trên `submissions` |
| V64 | `V64__screen_recordings.sql` | Thêm `screen_recording_url`, `screen_recording_public_id`, `screen_recording_duration_seconds`, `screen_recording_uploaded_at` trên `submissions` và `ai_interviews` để lưu video quay màn hình ứng viên trên Cloudinary |
| V65 | `V65__job_rag_knowledge_base.sql` | Tạo `job_knowledge_documents` (`JobKnowledgeDocument`, 2 FK CASCADE, 2 index) và `job_knowledge_chunks` (`JobKnowledgeChunk`, 2 FK CASCADE, 2 index) phục vụ RAG Knowledge Base nội bộ doanh nghiệp cho AI Interview & Assessment |
| V66 | `V66__candidate_device_tokens.sql` | Tạo `candidate_device_tokens` (`CandidateDeviceToken`, 1 FK CASCADE tới `candidates`, UNIQUE `uk_cdt_fcm_token`, 1 index) lưu token thiết bị FCM của ứng viên |
| V67 | `V67__tenant_recruitment_policies.sql` | Tạo `tenant_recruitment_policies` (`TenantRecruitmentPolicy`) lưu quy trình tuyển dụng mặc định của Tenant và cờ `allow_job_override`; backfill `HUMAN_INTERVIEW` vào `recruitment_stages` cho các job hiện có |

V9 redesign cũ được giữ nguyên tại `db/migration-archive/`, **ngoài** location Flyway.
Tenant tạo mới chạy V1–V13 rồi V21–V51: 60 bảng hiện hành (gồm 5 bảng analytics V9), chưa tính history.
V9 analytics đã có source trong checkout hiện tại. Tuy nhiên DB ttqt có V13–V20 khác checkout;
không dùng `repair` để đổi checksum hoặc giả mạo lịch sử. Việc đồng bộ lịch sử này là task riêng.
V27–V32 là schema screening, assignment và landing lấy từ main, đánh số sau V26 để không đè V13 và không lấp V14–V20.
V12 dành cho tenant còn schema `assessments/attempts`. Nếu tenant đã chạy V9 redesign từ nhánh khác,
**không chạy V12 trực tiếp**: phải kiểm tra schema/history và lập bản nâng cấp riêng.
V12 bảo toàn dữ liệu bằng đổi tên, không phải chuyển đổi nghiệp vụ: dữ liệu cũ chưa xuất hiện ở UI mới.
Ở bước V12, `ranking_sources.legacy_attempt_id/legacy_interview_id` giữ ID cũ, không còn FK;
V21 xóa hai cột đó. `submission_id/ai_interview_id` có FK đến model mới và không bị đổi giá trị.

### 10.4 Quy trình cấp phát tenant mới

```mermaid
sequenceDiagram
    participant API as Master API
    participant PRV as TenantProvisioningService
    participant PG as PostgreSQL master
    participant MY as MySQL server
    participant FW as Flyway (tenant)

    API->>PRV: onboard(tenantCode, companyInfo)
    PRV->>PG: INSERT INTO tenants (code, subdomain, db_name, ...)
    PRV->>MY: CREATE DATABASE <db_name>
    PRV->>MY: CREATE USER + GRANT
    PRV->>PG: UPDATE tenants SET db_url, db_username, db_password (đã mã hoá)
    PRV->>FW: migrate() trên datasource của tenant mới
    FW->>MY: Áp dụng V1–V13, V21–V36 (60 bảng, không còn archive)
    PRV-->>API: Tenant sẵn sàng
```

### 10.5 Quy tắc viết migration mới

1. **Không bao giờ sửa file migration đã được apply.** Luôn tạo version mới.
2. Đặt tên theo `V<n>__<mô_tả_snake_case>.sql`, tăng dần và không trùng trong từng pipeline; không lấp version đã dùng ở tenant khác.
3. Migration tenant phải chạy được trên **mọi** tenant đang tồn tại, kể cả tenant có dữ liệu cũ. Ưu tiên
   viết idempotent như `V5__cv_screening_pipeline.sql`.
4. MySQL 5.7 chỉ cho phép **một** cột `TIMESTAMP ... ON UPDATE CURRENT_TIMESTAMP` trên mỗi bảng.
5. Khi thêm cột `NOT NULL` vào bảng đã có dữ liệu, phải kèm `DEFAULT` hoặc câu lệnh backfill.
6. Khai báo khoá ngoại ngay trong cùng migration tạo cột — đừng lặp lại sai lầm của `cvs.application_id`.
7. Sau khi viết migration, **bắt buộc** cập nhật tài liệu này theo [`MAINTENANCE.md`](MAINTENANCE.md).

### 10.6 Kiểm chứng schema

```bash
# Master — Hibernate validate sẽ chặn ứng dụng khởi động nếu entity lệch schema
cd backend && ./mvnw spring-boot:run

# Đối chiếu số bảng thực tế
# PostgreSQL
psql -d smarthire_master -c "\dt"
# MySQL
mysql -e "SELECT COUNT(*) FROM information_schema.tables WHERE table_schema = '<db_name>';"

# Trạng thái migration
./mvnw flyway:info
```

Master DB chạy `hbm2ddl.auto = validate` nên mọi lệch pha giữa entity và schema sẽ làm ứng dụng **không khởi
động được**. Tenant DB chạy `none`, nên lệch pha ở tenant chỉ lộ ra khi truy vấn thật sự chạy — đây là lý do
tài liệu và migration tenant phải được rà soát kỹ hơn.

### 10.7 Kiểm tra và nâng cấp assessment

Ngày 2026-09-24, sau khi sao lưu và được người dùng chấp thuận, tenant `ttqt` đã nâng cấp
V11 → V12 thành công. Chạy lại không phát sinh migration; đủ `tests`, `questions`, `options`,
`submissions`, `answers`, đều chưa có bản ghi. `legacy_v12_assessments` và `legacy_v12_questions`
cũng rỗng. Lịch sử V9 analytics/V10/V11 được giữ nguyên. Chưa xác minh phiên đăng nhập UI thật
của tenant này sau khi khởi động lại backend.

Chạy từ `backend/` với Java 21+, Maven và thông tin provisioning trong `.env` (không in/commit secret):

```powershell
.\mvnw.cmd clean "-Dtest=AssessmentServiceTest,AssessmentFlowTest,TenantDataSourceFactoryTest,TenantInfrastructureTest" test
.\mvnw.cmd dependency:build-classpath "-Dmdep.outputFile=target/assessment-classpath.txt"
$cp = (Get-Content target/assessment-classpath.txt -Raw).Trim()
java --class-path $cp scripts/TenantMigrationCheck.java verify smarthire_tenant_assessment_verify_unique_name
java --class-path $cp scripts/TenantMigrationCheck.java inspect smarthire_tenant_ttqt
# Chỉ chạy khi đã sao lưu và được người quản trị chấp thuận:
java --class-path $cp scripts/TenantMigrationCheck.java migrate smarthire_tenant_ttqt
```

`verify` tạo database kiểm thử riêng, nâng cấp V11 → V13 với dữ liệu legacy mẫu, kiểm tra dữ liệu
còn nguyên trước khi dọn, thêm dữ liệu model mới rồi chạy V21. Kiểm tra legacy biến mất,
dữ liệu mẫu model mới và định nghĩa FK hiện hành còn nguyên; migrate lần hai không thay đổi.
Script không tự drop database kiểm thử.
`clean` quan trọng sau khi đổi tên migration: tránh file V5/V6/V9 cũ còn trong `target/classes`.
Build sạch và khởi động lại backend trước khi thử lại UI; pool đang cache không tự chạy lại migration.

`AssessmentFlowTest` mặc định dùng H2. Để chạy service test trên schema Flyway/MySQL, truyền
`ASSESSMENT_TEST_JDBC_URL`, `ASSESSMENT_TEST_USER`, `ASSESSMENT_TEST_PASSWORD`; URL bắt buộc trỏ
database có tiền tố `smarthire_tenant_assessment_verify_`. Test không tạo/drop schema bằng Hibernate
khi dùng MySQL và chỉ thêm dữ liệu fixture trong database kiểm thử.

MySQL DDL không rollback cả file khi một statement lỗi. Nếu V12 thất bại, dừng sử dụng tenant,
kiểm tra schema/history và bản sao lưu; không chạy `repair` rồi retry một cách tự động.

### 10.8 Dọn legacy V21 — kiểm chứng ngày 2026-09-26

Đã áp dụng V21 trên `smarthire_tenant_ttqt` theo yêu cầu xóa legacy và dữ liệu cũ:

- Trước khi chạy: 19 bảng legacy đều rỗng, 10 FK trên bảng legacy; không có FK từ bảng hiện hành
  hoặc schema khác trỏ vào legacy trong phạm vi metadata tài khoản kết nối có thể đọc.
- Sau khi chạy: không còn 19 bảng legacy và 2 cột ID legacy trong `ranking_sources`.
- 57 bảng hiện hành, số bản ghi từng bảng và 71 định nghĩa FK hiện hành (gồm quy tắc UPDATE/DELETE)
  giữ nguyên. Con số này bao gồm mở rộng V14–V20 trên ttqt, khác 53 bảng/67 FK từ pipeline repo.
- Flyway ghi V21 thành công, chạy lần hai không có thay đổi. Không sửa/repair lịch sử V1–V20.
- Kiểm thử riêng nâng cấp V11 → V13 → V21 xác nhận dữ liệu legacy mẫu bị bỏ, dữ liệu model mới
  còn nguyên và tập FK hiện hành không đổi. Không chạy kiểm thử giao diện trong task này.

DB ttqt có V13–V20 khác checkout, nên chỉ resolve migration V21 khi rollout; không dùng toàn bộ
pipeline checkout để nâng cấp DB này. Script không xác nhận checksum các migration cũ bị loại khỏi
location; việc đồng bộ lịch sử vẫn phải xử lý riêng. Phạm vi rollout toàn bộ tenant được cập nhật bên dưới.

Chạy từ `backend/`, dùng classpath đã tạo ở §10.7 và secret trong `.env`:

```powershell
java --class-path $cp scripts/LegacyCleanupCheck.java inspect smarthire_tenant_ttqt
# migrate xóa vĩnh viễn bảng/dữ liệu legacy; chỉ dùng khi đã được yêu cầu dọn tenant này:
java --class-path $cp scripts/LegacyCleanupCheck.java migrate smarthire_tenant_ttqt
```

Script kiểm tra FK trỏ vào legacy trước khi chạy, chỉ nạp V21, bật validation cho V21 và so sánh
số bản ghi/tập FK hiện hành trước-sau. Các bảng legacy có FK con được xóa trước bảng cha;
không tắt kiểm tra FK. Nếu một tenant có quan hệ khác dự kiến, dừng để đánh giá thay vì chuyển
ID legacy sang bản ghi mới theo suy đoán.

### 10.9 Phạm vi toàn bộ tenant hiện tại và tương lai

V21 là migration chung trong `db/migration/tenant`, không có điều kiện riêng cho `ttqt`.
`TenantProvisioningService.provision` gọi `TenantDataSourceFactory.migrate` trước khi chuyển tenant
sang ACTIVE; `DynamicMultiTenantConnectionProvider` cũng gọi cùng hàm khi tạo pool tenant.
Backend chạy bản có V21 sẽ tự áp dụng migration cho tenant mới và tenant chưa được nâng cấp
khi mở pool. Pool đã cache không tự chạy lại, nên rollout tenant hiện tại thực hiện bằng script.
Phải đưa file V21 vào bản build/deploy backend; việc sửa source không cập nhật một bản deploy cũ.

Ngày 2026-09-26 đã đối chiếu 30 tenant trong master registry (đều managed database) với các schema
trên provisioning server. `hllo`, `koko`, `ttqt` đã chạy V21; `se37` được nâng V3 → V13 → V21
để tạo model mới trước khi xóa model cũ. Không sửa checksum/lịch sử cũ của các tenant lệch version.
Tenant chờ thanh toán hoặc provisioning dở chưa có model cũ/legacy không bị tự kích hoạt hoặc
ghi khống V21; chúng sẽ chạy pipeline chung khi được cấp phát bằng backend đã cập nhật.

Kết quả quét cuối: 19 database tenant hiện hữu trên server (15 DB có trong registry + 4 DB kiểm thử).
8 DB đã provision/kiểm thử đều có V21, không còn bảng legacy hoặc cột ID legacy; số bản ghi và
định nghĩa FK hiện hành giữ nguyên qua bước cleanup. 11 DB còn lại chưa provision và không có
model cũ/legacy. 15 tenant khác trong registry chưa có database trên server. Kiểm thử tạo mới từ
DB trống chạy đủ pipeline lên V21 thành công, không còn legacy; chạy lại không phát sinh migration.

```powershell
# Quét mọi smarthire_tenant_* trên provisioning server, kể cả DB kiểm thử.
java --class-path $cp scripts/LegacyCleanupCheck.java inspect all
java --class-path $cp scripts/LegacyCleanupCheck.java migrate all
# Kiểm chứng pipeline từ DB hoàn toàn trống (tên mới, không trùng DB hiện có).
java --class-path $cp scripts/TenantMigrationCheck.java fresh smarthire_tenant_assessment_verify_fresh_unique_name
```

Chế độ `all` báo riêng DB chưa provision, tiếp tục kiểm tra tenant khác khi có lỗi, rồi trả lỗi nếu
còn tenant chưa xử lý. DB có model cũ nhưng chưa V12 bị chặn để kiểm tra migration tiền đề;
không chạy V21 trực tiếp rồi bỏ qua các migration tạo model mới. Tenant external/unmanaged hoặc
MySQL server khác cần rollout qua kết nối tương ứng; danh sách hiện tại không có loại này.

### 10.10 Quan hệ câu hỏi–kỹ năng V22

`questionskills` liên kết N–N câu hỏi assessment và kỹ năng, entity `QuestionSkill` dùng `IdClass`
với `questionId`/`skillId`. Khi persist entity, gán hai trường ID; association `question`/`skill`
là LAZY và chỉ đọc cột FK, theo mẫu `InterviewParticipant`. Không cascade JPA REMOVE tới cha.
SQL có DELETE CASCADE từ cả hai cha xuống dòng nối. Không tự chuyển giá trị văn bản
`questions.skill` hoặc thay đổi API/UI trong thay đổi này.

Đã rollout V22 ngày 2026-09-26 cho cả 8 DB đã provision/kiểm thử trên server; 11 DB chưa provision
chạy V22 qua pipeline chung khi được cấp phát. Đã kiểm thử MySQL: liên kết nhiều–nhiều, chống trùng
PK, từ chối cả hai FK không tồn tại, xóa dây chuyền từ cả hai cha. Dữ liệu fixture rollback sau test.
`AssessmentFlowTest` cũng chạy thành công với entity mới được Hibernate nạp.

```powershell
java --class-path $cp scripts/QuestionSkillsCheck.java smarthire_tenant_assessment_verify_fresh_20260926
java --class-path $cp scripts/QuestionSkillsCheck.java all
```

Script chỉ resolve V22 để giữ lịch sử khác nhau của các tenant; không repair checksum migration cũ.
# AI Interview Process & Voice — V39/V40

V39 adds `ai_interview_process_runs`, sequential process state, and question-to-process/follow-up links. V40 adds
candidate recording consent and private voice/STT metadata. New tenant entities are `AiInterviewProcessRun`,
`AiInterviewConsent`, and `AiAnswerRecording`. Reference answers and storage object keys are not candidate-facing data.

### 10.11 Cấu hình Gmail công ty V50

Tenant V50 (đánh lại từ V46 vì trùng `V46__cv_builder_data`) tạo bảng `company_email_settings` để cho phép từng doanh nghiệp cấu hình tài khoản Gmail và Google App Password gửi thư riêng biệt. Entity JPA tương ứng là `CompanyEmailSetting`. Mật khẩu ứng dụng được mã hóa AES-256 GCM bằng `TenantCredentialService`. Khi công ty chưa cấu hình Gmail, hệ thống chặn gửi email mời nhân viên và yêu cầu cấu hình trên giao diện Company.
