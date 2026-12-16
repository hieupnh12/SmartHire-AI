# Data Dictionary - Tenant DB (MySQL)

## Đa ngôn ngữ nội dung đánh giá AI V61 (2026-11-13)

Nguồn: `V61__ai_localized_contents.sql`. Bảng mới: `ai_localized_contents`.

| Bảng · cột / index | Kiểu | Null | Default | Ý nghĩa |
|---|---|---|---|---|
| `ai_localized_contents.id` | BIGINT | Không | AUTO_INCREMENT | Khóa chính tự tăng |
| `ai_localized_contents.entity_type` | VARCHAR(64) | Không | — | Loại thực thể AI (vd: `CV_SCREENING`, `AI_INTERVIEW_REPORT`, `ASSESSMENT_GRADING`) |
| `ai_localized_contents.entity_id` | BIGINT | Không | — | ID của thực thể tương ứng (vd: `cv_id`) |
| `ai_localized_contents.content_hash` | VARCHAR(64) | Không | — | Mã băm SHA-256 từ nội dung đánh giá gốc chuẩn hóa để phát hiện thay đổi |
| `ai_localized_contents.locale` | VARCHAR(16) | Không | — | Mã ngôn ngữ đích đã dịch (`ja`, `en`, `vi`) |
| `ai_localized_contents.source_locale` | VARCHAR(16) | Không | `'vi'` | Mã ngôn ngữ gốc của nội dung AI sinh ban đầu |
| `ai_localized_contents.localized_json` | JSON | Không | — | Cấu trúc dữ liệu đã được dịch và bảo toàn thuật ngữ kỹ thuật |
| `ai_localized_contents.created_at` | TIMESTAMP | Không | CURRENT_TIMESTAMP | Thời điểm tạo bản dịch |
| `ai_localized_contents.updated_at` | TIMESTAMP | Không | CURRENT_TIMESTAMP | Thời điểm cập nhật |
| `uk_ai_loc_content` | UNIQUE `(entity_type, entity_id, content_hash, locale)` | — | — | Đảm bảo duy nhất một bản dịch cho mỗi tổ hợp nội dung + ngôn ngữ |
| `idx_ai_loc_lookup` | INDEX `(entity_type, entity_id, locale)` | — | — | Hỗ trợ truy vấn nhanh bản dịch của thực thể theo ngôn ngữ |

## Tự động chấm điểm và công bố kết quả V59 (2026-10-28)

Nguồn: `V59__test_auto_grading.sql`. Không tạo bảng mới.

| Bảng · cột / index | Kiểu | Null | Default | Ý nghĩa |
|---|---|---|---|---|
| `tests.auto_grading_enabled` | BOOLEAN | Không | FALSE | Khi bật (`true`), AI/Sandbox chấm xong sẽ tự động chốt điểm chính thức và gửi email kết quả cho ứng viên ngay mà không cần duyệt thủ công |

## Nguồn gốc đề thi V58 (2026-10-27)

Nguồn: `V58__test_origin.sql`. Không tạo bảng mới.

| Bảng · cột / index | Kiểu | Null | Default | Ý nghĩa |
|---|---|---|---|---|
| `tests.origin` | VARCHAR(32) | Không | `'AUTHORED'` | Nguồn gốc đề thi (`AUTHORED` = tạo thủ công bởi nhà tuyển dụng; `GENERATED` = tạo tự động từ ngân hàng câu hỏi) |

## Assessment ops hardening V55 (2026-10-25)

Nguồn: `V55__assessment_ops_hardening.sql`. Không tạo bảng mới.

| Bảng · cột / index | Kiểu | Null | Default | Ý nghĩa |
|---|---|---|---|---|
| `coding_problems.verified_at` | TIMESTAMP | Có | NULL | Thời điểm lời giải mẫu pass 100% test (kể cả hidden); bắt buộc trước `publish_test` |
| `coding_problems.verified_language` | VARCHAR(32) | Có | NULL | Ngôn ngữ dùng khi verify thành công |
| `tests.coding_test_weight_percent` | INT | Không | 90 | % điểm coding từ hidden tests (0–100); phần còn lại là AI review |
| `answers.custom_run_count` | INT | Không | 0 | Số lần candidate chạy custom input trên câu code |
| `email_outbox.reference_key` | VARCHAR(128) | Có | NULL | Khóa idempotent (vd. `assessment-result:{submissionId}`) |
| `uk_email_outbox_purpose_ref` | UNIQUE `(purpose, reference_key)` | — | — | Chống trùng email theo purpose + reference (NULL reference vẫn cho phép nhiều dòng) |

## Quy tắc ứng tuyển của ứng viên V52 (2026-10-12)

Nguồn: `V52__candidate_application_rules.sql`. Không tạo bảng mới, không thêm FK/UNIQUE.

| Bảng · cột / index | Kiểu | Null | Default | Ý nghĩa |
|---|---|---|---|---|
| `applications.withdraw_reason` | VARCHAR(255) | Có | NULL | Lý do ứng viên chọn khi rút đơn (entity `Application.withdrawReason`); xoá về NULL khi nộp lại |
| `idx_app_candidate_status` | INDEX `(candidate_id, status)` | — | — | Kiểm tra "mỗi ứng viên chỉ một đơn đang xét" |
| `idx_app_status_updated` | INDEX `(status, updated_at)` | — | — | Job tự đóng đơn quá hạn xử lý |
| `idx_cvs_retain_until` | INDEX `(retain_until)` | — | — | Job xoá file CV quá hạn lưu |

Thay đổi giá trị (không đổi kiểu cột):

- `cvs.retain_until` giờ được đặt `= now + app.applications.cv-retention-days` (mặc định 180 ngày) khi đơn kết thúc (`REJECTED`/`FAILED`/`WITHDRAWN`); quá hạn thì job xoá file, `storage_key`, `builder_data`, `share_token`, `cv_documents`, `cv_extractions`. Điểm (`match_scores`, `cv_analyses`) được giữ.
- `candidates.email` của ứng viên đã yêu cầu xoá dữ liệu được thay bằng `erased+<sha256(email)>@erased.invalid`, `status = DISABLED`, các cột hồ sơ về NULL.
- `candidates.phone` được chuẩn hoá (bỏ khoảng trắng/dấu, `+84` → `0`) khi cập nhật hồ sơ và không trùng giữa hai ứng viên (kiểm tra ở service, không có UNIQUE trong DB vì dữ liệu cũ có thể trùng).
- `notification_preferences.category` có thêm giá trị `APPLICATION`; `email_outbox.purpose` có thêm `APPLICATION_RESULT`.

## Tách vật lý Candidate khỏi User V51 (2026-10-08)

Nguồn: `V51__separate_candidates_from_users.sql` (đánh số V51 vì DB tenant hiện có đã ghi nhận `V50__company_email_settings.sql`). Tách vật lý ứng viên (`candidates`, entity `Candidate`) khỏi nhân sự nội bộ (`users`, entity `User`), gộp toàn bộ thông tin hồ sơ từ `user_profiles` và xoá bảng `user_profiles`.

### `candidates` (Entity `Candidate`)

| Cột | Kiểu SQL | NULL | Default | Ý nghĩa |
|---|---|---|---|---|
| `id` | BIGINT | Không | AUTO_INCREMENT | PK (giữ nguyên ID khi migrate từ `users`) |
| `email` | VARCHAR(255) | Không | — | `uk_candidates_email` — email đăng nhập ứng viên |
| `password_hash` | VARCHAR(255) | Có | NULL | NULL với tài khoản chỉ dùng Google OAuth |
| `full_name` | VARCHAR(255) | Không | — | Họ tên ứng viên |
| `status` | VARCHAR(32) | Không | `'ACTIVE'` | `UserStatus`: `ACTIVE`, `LOCKED`, `DISABLED`; index `idx_candidates_status` |
| `phone` | VARCHAR(32) | Có | NULL | Số điện thoại (gộp từ `user_profiles`) |
| `avatar_url` | VARCHAR(512) | Có | NULL | Ảnh đại diện (gộp từ `user_profiles`) |
| `bio` | TEXT | Có | NULL | Giới thiệu bản thân (gộp từ `user_profiles`) |
| `headline` | VARCHAR(255) | Có | NULL | Tiêu đề nghề nghiệp (gộp từ `user_profiles`) |
| `links_json` | JSON | Có | NULL | Liên kết mạng xã hội / portfolio (gộp từ `user_profiles`) |
| `created_at` | TIMESTAMP | Không | CURRENT_TIMESTAMP | Thời điểm tạo |
| `updated_at` | TIMESTAMP | Không | CURRENT_TIMESTAMP ON UPDATE | Thời điểm cập nhật |

### Thay đổi trên các bảng hiện có ở V51

| Bảng · cột | Thay đổi | Ràng buộc / Index mới |
|---|---|---|
| `users.phone`, `users.avatar_url`, `users.job_title` | Thêm cột hồ sơ nhân sự nội bộ (gộp từ `user_profiles`), xoá toàn bộ dòng `role = 'CANDIDATE'` | `idx_users_role_status (role, status)` |
| `user_profiles` | Xoá bảng (`DROP TABLE user_profiles`) và entity `UserProfile` | Bỏ `fk_profile_user`, `uk_profile_user` |
| `applications.candidate_id` | Đổi đích FK từ `users.id` sang `candidates.id` | `fk_app_candidate` → `candidates(id)` |
| `cvs.candidate_id` | Đổi tên cột `user_id` → `candidate_id` và đổi đích FK sang `candidates.id` | `fk_cvs_candidate` → `candidates(id)` |
| `submissions.candidate_id` | Đổi đích FK từ `users.id` sang `candidates.id` | `fk_submissions_candidate` → `candidates(id)` |
| `practice_sessions.candidate_id` | Đổi đích FK từ `users.id` sang `candidates.id` | `fk_ps_candidate` → `candidates(id)` |
| `ai_interview_consents.candidate_id` | Đổi đích FK từ `users.id` sang `candidates.id` (`ON DELETE CASCADE`) | `fk_ai_consent_candidate` → `candidates(id)` |
| `oauth_accounts` | `user_id` chuyển thành nullable; thêm `candidate_id BIGINT NULL` (dual-actor) | `fk_oauth_candidate` (`ON DELETE CASCADE`) |
| `notifications` | `user_id` chuyển thành nullable; thêm `candidate_id BIGINT NULL` (dual-actor) | `fk_notif_candidate` (`ON DELETE CASCADE`), `idx_notif_candidate (candidate_id, created_at)` |
| `notification_preferences` | `user_id` chuyển thành nullable; thêm `candidate_id BIGINT NULL` (dual-actor) | `fk_notification_preference_candidate` (`ON DELETE CASCADE`), `uk_notification_preference_candidate_category (candidate_id, category)` |

## AI Conversation V44 (2026-10-03)

Nguồn: `V44__interview_conversation.sql`. Hai bảng mới có entity `InterviewSession`/`InterviewMessage` cùng thay đổi; không backfill lịch sử cũ.

### interview_sessions

| Cột | Kiểu SQL | NULL | Default | Ý nghĩa |
|---|---|---|---|---|
| id | BIGINT | Không | AUTO_INCREMENT | PK |
| ai_interview_id | BIGINT | Không | Không | UNIQUE + FK tới ai_interviews.id, DELETE CASCADE |
| max_turns | INT | Không | Không | Ngân sách lượt candidate, service giới hạn 1–40 |
| candidate_turns | INT | Không | 0 | Số lượt user đã commit |
| ended_at | TIMESTAMP | Có | NULL | Chốt khi nộp, khóa hội thoại |
| created_at | TIMESTAMP | Không | CURRENT_TIMESTAMP | Entity dùng callback Instant.now |

### interview_messages

| Cột | Kiểu SQL | NULL | Default | Ý nghĩa |
|---|---|---|---|---|
| id | BIGINT | Không | AUTO_INCREMENT | PK |
| session_id | BIGINT | Không | Không | FK tới interview_sessions.id, DELETE CASCADE |
| sequence_no | INT | Không | Không | Thứ tự 0-based, UNIQUE(session_id, sequence_no) |
| role | VARCHAR(16) | Không | Không | USER / ASSISTANT, kiểm tra bởi service, không SQL CHECK |
| content | TEXT | Không | Không | USER tối đa 10.000 ký tự; AI tối đa 12.000; plain text |
| client_request_id | VARCHAR(36) | Có | NULL | UUID của USER, UNIQUE(session_id, client_request_id); AI để NULL |
| recording_key | VARCHAR(512) | Có | NULL | Key audio authenticated, không trả qua DTO |
| recording_mime | VARCHAR(128) | Có | NULL | audio/webm, audio/ogg hoặc audio/mp4 |
| recording_size | BIGINT | Có | NULL | Byte, tối đa 9 MB theo service |
| created_at | TIMESTAMP | Không | CURRENT_TIMESTAMP | Thời gian lưu message |

Không thêm cột ai_interviews: JSON snapshot có `conversationVersion=1` cho phiên mới; `report_json` schemaVersion 3 chứa POST_SESSION, bốn tiêu chí, evidence(messageId/quote), summary/strengths/weaknesses và điểm backend tổng hợp. Phiên không có marker tiếp tục xử lý legacy.

## AI Interview Process Engine & Voice V39-V40 (2026-10-01)

V39 adds `ai_interview_process_runs` so a session creates and completes one process at a time. `ai_questions` gains
`process_run_id`, `parent_question_id`, `question_role`, and `sequence_no`. V40 adds consent and private audio metadata.
`storage_key` is never a public URL; candidate-facing responses never include a reference answer, rubric, correct option, or audio URL.

| Table | Purpose | Constraints |
|---|---|---|
| `ai_interview_process_runs` | Process key/order/status, counters, snapshot and process report | FK cascade; unique interview/process key and order |
| `ai_questions` V39 fields | Current process, follow-up parent, role and sequence | FK process cascade; parent uses `SET NULL` |
| `ai_interview_consents` | Candidate recording consent and policy audit | one consent per interview |
| `ai_answer_recordings` | Private object key, audio/STT state and transcript metadata | one recording per answer |

## AI Interview workflow V25–V26 (2026-09-27)

V25 thêm cấu hình AI Interview theo job, trạng thái CV screening của đơn và cột phục vụ worker.
V26 đặt số câu hỏi 30–40 (mặc định 30; dữ liệu cũ < 30 nâng lên 30, > 40 hạ xuống 40) và thêm
bảng nhật ký `ai_interview_logs` (chi tiết ở [H.5](#h5-ai_interview_logs--nhật-ký-hoạt-động-ai-interview)).

| Bảng · cột | Kiểu | Null | Default | Khóa | Ý nghĩa |
|---|---|---|---|---|---|
| `jobs.ai_interview_enabled` | BOOLEAN | Không | FALSE | — | Job có bật vòng AI Interview |
| `jobs.ai_interview_passing_score` | DECIMAL(5,2) | Không | 70.00 | — | Ngưỡng đạt `aiInterviewPassingScore` (0–100) |
| `jobs.ai_interview_question_count` | INT | Không | 5 (V33; V26 là 30, V25 là 5) | — | Số câu hỏi–đáp AI sinh; service cho 1–30 (từ V35, trước đó cố định 5) |
| `jobs.ai_interview_policy_json` | JSON | Có | NULL | — | V35. Cấu hình `InterviewPolicy`: thời gian, số lần làm, trọng số 5 nhóm năng lực, Job Skills, lộ trình chặng, Mini Assessment. NULL = mặc định |
| `jobs.ai_interview_available_until` | TIMESTAMP | Có | NULL | — | Hạn cuối được bắt đầu AI Interview; NULL = không giới hạn |
| `jobs.ai_interview_available_from` | TIMESTAMP | Có | NULL | — | Thời điểm sớm nhất được bắt đầu AI Interview; NULL = mở ngay |
| `applications.cv_screening_status` | VARCHAR(16) | Không | `'PENDING'` | — | `CvScreeningStatus`: `PENDING`, `PASSED`, `FAILED` |
| `ai_interviews.passing_score_snapshot` | DECIMAL(5,2) | Có | NULL | — | Ngưỡng đạt chốt lúc candidate bắt đầu |
| `ai_interviews.error_message` | VARCHAR(255) | Có | NULL | — | Thông báo lỗi đã làm sạch khi sinh câu/chấm lỗi |
| `email_outbox.purpose` | VARCHAR(64) | Có | NULL | IDX | Mục đích email: `AI_INTERVIEW_RESULT`, `ASSESSMENT_INVITATION`, `ASSESSMENT_RESULT`; worker xử lý theo tenant, không đổi schema |

## Dọn legacy V21 (2026-09-26)

V12 tạo model Test/Interview/AI/Practice hiện hành, không dùng lại V9 đã thuộc analytics.
V21 xóa 19 bảng `legacy_v12_*` (README §3.2), toàn bộ dữ liệu, PK, UNIQUE và FK trên chúng.
Không còn archive sau V21. Hai cột `ranking_sources.legacy_attempt_id` và
`ranking_sources.legacy_interview_id` (BIGINT nullable, không FK) cũng bị xóa.
ID legacy không được chuyển sang nguồn mới. Các cột nguồn hiện hành bên dưới giữ nguyên.

| Bảng · cột | Kiểu | Null | Default | Khóa | Ý nghĩa |
|---|---|---|---|---|---|
| `ranking_sources.submission_id` | BIGINT | Có | NULL | FK → submissions.id | Nguồn mới, không backfill |
| `ranking_sources.ai_interview_id` | BIGINT | Có | NULL | FK → ai_interviews.id | Nguồn mới, không backfill |

Hai bảng quyền V10/V11 đã có, được phục hồi đúng version, không sửa nội dung SQL:

| Bảng · cột | Kiểu | Null | Default | Khóa |
|---|---|---|---|---|
| `role_permissions.id` | BIGINT AUTO_INCREMENT | Không | — | PK |
| `role_permissions.role` | VARCHAR(64) | Không | — | UQ cùng feature_code |
| `role_permissions.feature_code` | VARCHAR(64) | Không | — | UQ cùng role |
| `role_permissions.created_at` | TIMESTAMP | Không | CURRENT_TIMESTAMP | — |
| `role_permissions.updated_at` | TIMESTAMP | Không | CURRENT_TIMESTAMP, ON UPDATE | — |
| `roles.id` | BIGINT AUTO_INCREMENT | Không | — | PK |
| `roles.code` | VARCHAR(64) | Không | — | UQ |
| `roles.name` | VARCHAR(128) | Không | — | — |
| `roles.workspace` | VARCHAR(32) | Không | — | — |
| `roles.is_system` | TINYINT(1) | Không | 0 | — |
| `roles.created_at` | TIMESTAMP | Không | CURRENT_TIMESTAMP | — |
| `roles.updated_at` | TIMESTAMP | Không | CURRENT_TIMESTAMP, ON UPDATE | — |

V11 mở rộng `users.role`, `member_invitations.role` thành VARCHAR(64) NOT NULL, không FK đến roles.

## Các bảng hiện hành

> Xem [Database Design & ERD](README.md) và [Data Dictionary Master](DATA_DICTIONARY_MASTER.md).

**Database:** MySQL riêng cho mỗi doanh nghiệp. **Số bảng:** 60 theo pipeline repo sau V32, không còn archive, không tính Flyway history. DB ttqt có thêm mở rộng từ lịch sử V14–V20 ngoài checkout.
**Nguồn:** `backend/src/main/resources/db/migration/tenant/`, V1–V13, V21–V32. V27–V32 là screening, assignment và landing, đánh số lại để không trùng V13 và V21–V26.
**Entity:** `com.smarthire.domain.tenant.entity`. **Hibernate:** `hbm2ddl.auto = none`.

KÃ½ hiá»‡u: `PK` khoÃ¡ chÃ­nh Â· `FK` khoÃ¡ ngoáº¡i Ä‘Ã£ khai bÃ¡o Â· `UQ` thuá»™c rÃ ng buá»™c unique Â· `IDX` cÃ³ index Â·
`ref*` trÃ´ng nhÆ° khoÃ¡ ngoáº¡i nhÆ°ng **khÃ´ng** cÃ³ rÃ ng buá»™c trong database.

**Quy Æ°á»›c Ã¡p dá»¥ng cho má»i báº£ng trong file nÃ y**

- `id` luÃ´n lÃ  `BIGINT AUTO_INCREMENT PRIMARY KEY`, trá»« `ranking_configs` vÃ  `ranking_sources` dÃ¹ng khoÃ¡ tá»± nhiÃªn, vÃ  `interview_participants` dÃ¹ng PK kÃ©p.
- `created_at` lÃ  `TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP`.
- `updated_at` lÃ  `TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP` (chá»‰ cÃ³ á»Ÿ má»™t sá»‘ báº£ng).
- Cá»™t tráº¡ng thÃ¡i lÆ°u `VARCHAR(32)`, Ã¡nh xáº¡ báº±ng `@Enumerated(EnumType.STRING)`, **khÃ´ng** cÃ³ `CHECK` constraint.
- Entity dÃ¹ng `Instant` cho cá»™t thá»i gian vÃ  `@ManyToOne(fetch = LAZY)` cho khoÃ¡ ngoáº¡i.
- **KhÃ´ng báº£ng nÃ o cÃ³ cá»™t `tenant_id`** â€” cÃ¡ch ly dá»¯ liá»‡u do viá»‡c chá»n datasource Ä‘áº£m nhiá»‡m.

**Má»¥c lá»¥c**

- [A. Identity & Access](#a-identity--access) â€” 4 báº£ng
- [B. Job & Skill](#b-job--skill) â€” 4 báº£ng
- [C. Application pipeline](#c-application-pipeline) â€” 3 báº£ng
- [D. CV & AI screening](#d-cv--ai-screening) â€” 6 báº£ng
- [E. Ranking](#e-ranking) â€” 5 báº£ng
- [F. Test & Proctoring](#f-test--proctoring) â€” 10 báº£ng
- [G. Direct Interview](#g-direct-interview) â€” 5 báº£ng
- [H. AI Interview](#h-ai-interview) â€” 4 báº£ng
- [I. Notification](#i-notification) â€” 2 báº£ng
- [J. Practice](#j-practice) â€” 3 báº£ng

---

## A. Identity & Access

### A.1 `users` â€” NgÆ°á»i dÃ¹ng cá»§a doanh nghiá»‡p

Entity `User` (káº¿ thá»«a `BaseEntity`). Má»i vai trÃ² dÃ¹ng chung má»™t báº£ng, phÃ¢n biá»‡t báº±ng `role`.

| Cá»™t | Kiá»ƒu | KhoÃ¡ | Null | Default | MÃ´ táº£ |
|---|---|---|---|---|---|
| `id` | BIGINT | PK | KhÃ´ng | auto | |
| `email` | VARCHAR(255) | UQ | KhÃ´ng | â€” | Email Ä‘Äƒng nháº­p, unique trong pháº¡m vi tenant |
| `password_hash` | VARCHAR(255) | | CÃ³ | NULL | NULL vá»›i tÃ i khoáº£n chá»‰ Ä‘Äƒng nháº­p báº±ng OAuth |
| `full_name` | VARCHAR(255) | | KhÃ´ng | â€” | Há» tÃªn |
| `role` | VARCHAR(32) | | KhÃ´ng | â€” | `UserRole`: TENANT_ADMIN, ADMIN, HR, RECRUITER, CANDIDATE |
| `status` | VARCHAR(32) | | KhÃ´ng | `'ACTIVE'` | `UserStatus`: ACTIVE, LOCKED, DISABLED |
| `created_at` | TIMESTAMP | | KhÃ´ng | now | |
| `updated_at` | TIMESTAMP | | KhÃ´ng | now on update | |

**RÃ ng buá»™c:** `uk_users_email`

### A.2 `oauth_accounts` â€” LiÃªn káº¿t Ä‘Äƒng nháº­p ngoÃ i

Entity `OauthAccount`.

| Cá»™t | Kiá»ƒu | KhoÃ¡ | Null | Default | MÃ´ táº£ |
|---|---|---|---|---|---|
| `id` | BIGINT | PK | KhÃ´ng | auto | |
| `user_id` | BIGINT | FK â†’ `users.id` | KhÃ´ng | â€” | TÃ i khoáº£n Ä‘Æ°á»£c liÃªn káº¿t |
| `provider` | VARCHAR(32) | UQ | KhÃ´ng | â€” | `OAuthProvider`: hiá»‡n chá»‰ `GOOGLE` |
| `provider_user_id` | VARCHAR(255) | UQ | KhÃ´ng | â€” | Äá»‹nh danh ngÆ°á»i dÃ¹ng phÃ­a provider |
| `created_at` | TIMESTAMP | | KhÃ´ng | now | |

**RÃ ng buá»™c:** `fk_oauth_user`, `uk_oauth_provider_user (provider, provider_user_id)`

### A.3 `user_profiles` â€” Há»“ sÆ¡ má»Ÿ rá»™ng

Entity `UserProfile` (káº¿ thá»«a `BaseEntity`).

| Cá»™t | Kiá»ƒu | KhoÃ¡ | Null | Default | MÃ´ táº£ |
|---|---|---|---|---|---|
| `id` | BIGINT | PK | KhÃ´ng | auto | |
| `user_id` | BIGINT | FK â†’ `users.id`, UQ | KhÃ´ng | â€” | 1:1 vá»›i tÃ i khoáº£n |
| `phone` | VARCHAR(32) | | CÃ³ | NULL | Äiá»‡n thoáº¡i |
| `avatar_url` | VARCHAR(512) | | CÃ³ | NULL | áº¢nh Ä‘áº¡i diá»‡n |
| `bio` | TEXT | | CÃ³ | NULL | Giá»›i thiá»‡u báº£n thÃ¢n |
| `headline` | VARCHAR(255) | | CÃ³ | NULL | DÃ²ng tiÃªu Ä‘á» nghá» nghiá»‡p |
| `links_json` | JSON | | CÃ³ | NULL | LiÃªn káº¿t máº¡ng xÃ£ há»™i, portfolio |
| `created_at` | TIMESTAMP | | KhÃ´ng | now | |
| `updated_at` | TIMESTAMP | | KhÃ´ng | now on update | |

**RÃ ng buá»™c:** `fk_profile_user`, `uk_profile_user (user_id)`

### A.4 `member_invitations` â€” Lá»i má»i nhÃ¢n sá»±

Entity `MemberInvitation` (káº¿ thá»«a `BaseEntity`). KhÃ´ng cÃ³ khoÃ¡ ngoáº¡i tá»›i `users`.

| Cá»™t | Kiá»ƒu | KhoÃ¡ | Null | Default | MÃ´ táº£ |
|---|---|---|---|---|---|
| `id` | BIGINT | PK | KhÃ´ng | auto | |
| `email` | VARCHAR(255) | | KhÃ´ng | â€” | Email ngÆ°á»i Ä‘Æ°á»£c má»i |
| `full_name` | VARCHAR(255) | | KhÃ´ng | â€” | Há» tÃªn ngÆ°á»i Ä‘Æ°á»£c má»i |
| `role` | VARCHAR(32) | | KhÃ´ng | â€” | Vai trÃ² sáº½ Ä‘Æ°á»£c cáº¥p khi cháº¥p nháº­n |
| `token_hash` | VARCHAR(64) | UQ | KhÃ´ng | â€” | **Hash** cá»§a token má»i; token gá»‘c khÃ´ng bao giá» Ä‘Æ°á»£c lÆ°u hay log |
| `status` | VARCHAR(32) | | KhÃ´ng | `'PENDING'` | `InvitationStatus`: PENDING, ACCEPTED, REVOKED |
| `expires_at` | TIMESTAMP | | KhÃ´ng | â€” | Háº¡n dÃ¹ng cá»§a lá»i má»i |
| `created_at` | TIMESTAMP | | KhÃ´ng | now | |
| `updated_at` | TIMESTAMP | | KhÃ´ng | now on update | |

**RÃ ng buá»™c:** `uk_member_invitations_token_hash`

---

## B. Job & Skill

### B.1 `jobs` â€” Tin tuyá»ƒn dá»¥ng

Entity `Job` (káº¿ thá»«a `BaseEntity`). Báº£ng Ä‘Æ°á»£c má»Ÿ rá»™ng qua V2 vÃ  V6.

| Cá»™t | Kiá»ƒu | KhoÃ¡ | Null | Default | MÃ´ táº£ |
|---|---|---|---|---|---|
| `assessment_config_json` | JSON | | Có | NULL | V43: cấu hình durationMinutes, passingPercent, autoAssign, sections(skill/type/difficulty/count/points) |
| `id` | BIGINT | PK | KhÃ´ng | auto | |
| `title` | VARCHAR(255) | | KhÃ´ng | â€” | TiÃªu Ä‘á» tin |
| `description` | TEXT | | KhÃ´ng | â€” | MÃ´ táº£ cÃ´ng viá»‡c |
| `location` | VARCHAR(255) | | CÃ³ | NULL | Äá»‹a Ä‘iá»ƒm lÃ m viá»‡c |
| `employment_type` | VARCHAR(32) | | CÃ³ | NULL | ToÃ n thá»i gian, bÃ¡n thá»i gian, há»£p Ä‘á»“ngâ€¦ |
| `status` | VARCHAR(32) | | KhÃ´ng | `'DRAFT'` | `JobStatus`: DRAFT, PUBLISHED, PAUSED, CLOSED, ARCHIVED |
| `created_by` | BIGINT | FK â†’ `users.id` | KhÃ´ng | â€” | Recruiter táº¡o tin |
| `published_at` | TIMESTAMP | | CÃ³ | NULL | Thá»i Ä‘iá»ƒm Ä‘Äƒng cÃ´ng khai (V2) |
| `paused_at` | TIMESTAMP | | CÃ³ | NULL | Thá»i Ä‘iá»ƒm táº¡m dá»«ng (V6) |
| `closed_at` | TIMESTAMP | | CÃ³ | NULL | Thá»i Ä‘iá»ƒm Ä‘Ã³ng tin |
| `deleted_at` | TIMESTAMP | | CÃ³ | NULL | XoÃ¡ má»m (V2); khÃ¡c vá»›i `status` |
| `department` | VARCHAR(128) | | CÃ³ | NULL | PhÃ²ng ban (V6) |
| `work_mode` | VARCHAR(32) | | CÃ³ | NULL | Onsite, hybrid, remote (V6) |
| `screening_mode` | VARCHAR(16) | | Không | `'MANUAL'` | Chế độ sàng lọc CV `AUTO` hoặc `MANUAL` (V31) |
| `headcount` | INT | | CÃ³ | NULL | Sá»‘ lÆ°á»£ng cáº§n tuyá»ƒn (V6) |
| `deadline` | DATETIME | | Có | NULL | Hết hạn đăng tin (V6 DATE → V29 DATETIME). Hết giờ job đóng; chỉ `AUTO` tự sàng CV |
| `salary_min` | DECIMAL(12,2) | | CÃ³ | NULL | LÆ°Æ¡ng tá»‘i thiá»ƒu (V6) |
| `salary_max` | DECIMAL(12,2) | | CÃ³ | NULL | LÆ°Æ¡ng tá»‘i Ä‘a (V6) |
| `salary_currency` | VARCHAR(8) | | CÃ³ | NULL | ÄÆ¡n vá»‹ tiá»n tá»‡ (V6) |
| `salary_visible` | BOOLEAN | | KhÃ´ng | TRUE | CÃ³ hiá»ƒn thá»‹ lÆ°Æ¡ng ra trang cÃ´ng khai khÃ´ng (V6) |
| `responsibilities` | TEXT | | CÃ³ | NULL | TrÃ¡ch nhiá»‡m cÃ´ng viá»‡c (V6) |
| `benefits` | TEXT | | CÃ³ | NULL | PhÃºc lá»£i (V6) |
| `min_years_experience` | DECIMAL(4,1) | | CÃ³ | NULL | Sá»‘ nÄƒm kinh nghiá»‡m tá»‘i thiá»ƒu (V6) |
| `education_level` | VARCHAR(64) | | CÃ³ | NULL | TrÃ¬nh Ä‘á»™ há»c váº¥n tá»‘i thiá»ƒu (V6) |
| `created_at` | TIMESTAMP | | KhÃ´ng | now | |
| `updated_at` | TIMESTAMP | | KhÃ´ng | now on update | |

**RÃ ng buá»™c:** `fk_jobs_user`

### B.2 `skills` â€” Tá»« Ä‘iá»ƒn ká»¹ nÄƒng

Entity `Skill`. Báº£ng khÃ´ng cÃ³ cá»™t thá»i gian.

| Cá»™t | Kiá»ƒu | KhoÃ¡ | Null | Default | MÃ´ táº£ |
|---|---|---|---|---|---|
| `id` | BIGINT | PK | KhÃ´ng | auto | |
| `name` | VARCHAR(128) | UQ | KhÃ´ng | â€” | TÃªn ká»¹ nÄƒng chuáº©n |
| `category` | VARCHAR(64) | | CÃ³ | NULL | NhÃ³m ká»¹ nÄƒng |
| `aliases_json` | JSON | | CÃ³ | NULL | CÃ¡c biáº¿n thá»ƒ tÃªn gom vá» ká»¹ nÄƒng nÃ y (V5) |

**RÃ ng buá»™c:** `uk_skills_name`

### B.3 `job_skills` â€” Ká»¹ nÄƒng yÃªu cáº§u cá»§a tin tuyá»ƒn dá»¥ng

Entity `JobSkill`. Báº£ng ná»‘i N-N cÃ³ thuá»™c tÃ­nh.

| Cá»™t | Kiá»ƒu | KhoÃ¡ | Null | Default | MÃ´ táº£ |
|---|---|---|---|---|---|
| `id` | BIGINT | PK | KhÃ´ng | auto | |
| `job_id` | BIGINT | FK â†’ `jobs.id`, UQ | KhÃ´ng | â€” | Tin tuyá»ƒn dá»¥ng |
| `skill_id` | BIGINT | FK â†’ `skills.id`, UQ | KhÃ´ng | â€” | Ká»¹ nÄƒng |
| `required` | BOOLEAN | | KhÃ´ng | TRUE | Báº¯t buá»™c hay chá»‰ lÃ  Ä‘iá»ƒm cá»™ng |
| `weight` | DECIMAL(5,2) | | KhÃ´ng | 1.00 | Trá»ng sá»‘ khi cháº¥m Ä‘iá»ƒm khá»›p |
| `min_level` | VARCHAR(32) | | CÃ³ | NULL | Cáº¥p Ä‘á»™ tá»‘i thiá»ƒu |

**RÃ ng buá»™c:** `fk_js_job`, `fk_js_skill`, `uk_job_skill (job_id, skill_id)`

### B.4 `recruitment_stages` â€” VÃ²ng tuyá»ƒn cá»§a tin tuyá»ƒn dá»¥ng

Entity `RecruitmentStage`. Báº£ng khÃ´ng cÃ³ cá»™t thá»i gian.

| Cá»™t | Kiá»ƒu | KhoÃ¡ | Null | Default | MÃ´ táº£ |
|---|---|---|---|---|---|
| `id` | BIGINT | PK | KhÃ´ng | auto | |
| `job_id` | BIGINT | FK â†’ `jobs.id` | KhÃ´ng | â€” | Tin tuyá»ƒn dá»¥ng sá»Ÿ há»¯u vÃ²ng nÃ y |
| `stage_code` | VARCHAR(32) | UQ (job_id, stage_code) | KhÃ´ng | â€” | MÃ£ catalog: APPLIED, SCREENING, â€¦, HIRED |
| `name` | VARCHAR(128) | | KhÃ´ng | â€” | TÃªn hiá»ƒn thá»‹ (máº·c Ä‘á»‹nh theo catalog) |
| `sort_order` | INT | | KhÃ´ng | â€” | Thá»© tá»± trong pipeline |
| `is_terminal` | BOOLEAN | | KhÃ´ng | FALSE | ÄÃ¡nh dáº¥u vÃ²ng káº¿t thÃºc |
| `active` | BOOLEAN | | KhÃ´ng | TRUE | FALSE = áº©n khá»i pipeline, khÃ´ng xÃ³a báº£n ghi |

**RÃ ng buá»™c:** `fk_rs_job`, `uk_recruitment_stages_job_code (job_id, stage_code)`

---

### B.5 `company_directory_entries` — Danh mục công ty (V45)

Entity `CompanyDirectoryEntry` (kế thừa `BaseEntity`).

| Cột | Kiểu | Khoá | Null | Default | Mô tả |
|---|---|---|---|---|---|
| `id` | BIGINT | PK | Không | auto | Định danh mục |
| `entry_type` | VARCHAR(32) | UQ | Không | — | `DEPARTMENT` hoặc `LOCATION` |
| `name` | VARCHAR(255) | UQ | Không | — | Tên phòng ban hoặc địa chỉ/địa điểm hiển thị |
| `created_at` | TIMESTAMP | | Không | CURRENT_TIMESTAMP | Thời điểm tạo |
| `updated_at` | TIMESTAMP | | Không | CURRENT_TIMESTAMP on update | Thời điểm cập nhật |

**Ràng buộc:** `uk_company_directory_type_name (entry_type, name)`. Không có FK; `jobs.department` và `jobs.location` lưu snapshot chuỗi và được service kiểm tra với danh mục.

---

### B.6 `company_location_departments` — Phân bổ phòng ban theo địa điểm (V57)

Entity `CompanyLocationDepartment` (kế thừa `BaseEntity`).

| Cột | Kiểu | Khoá | Null | Default | Mô tả |
|---|---|---|---|---|---|
| `id` | BIGINT | PK | Không | auto | Định danh bản ghi gán |
| `location_name` | VARCHAR(255) | UQ, IDX | Không | — | Tên địa điểm công ty |
| `department_name` | VARCHAR(128) | UQ, IDX | Không | — | Tên phòng ban hoạt động tại địa điểm này |
| `created_at` | TIMESTAMP | | Không | CURRENT_TIMESTAMP | Thời điểm tạo |
| `updated_at` | TIMESTAMP | | Không | CURRENT_TIMESTAMP on update | Thời điểm cập nhật |

**Ràng buộc:** `uk_company_loc_dept (location_name, department_name)`. Index `idx_cld_location (location_name)` và `idx_cld_department (department_name)`. Mối quan hệ N:M giữa địa điểm và phòng ban. Backfill từ các job đang có cặp địa điểm và phòng ban.

---

## C. Application pipeline

### C.1 `applications` â€” ÄÆ¡n á»©ng tuyá»ƒn (báº£ng trung tÃ¢m)

Entity `Application` (káº¿ thá»«a `BaseEntity`). Má»Ÿ rá»™ng qua V7.

| Cá»™t | Kiá»ƒu | KhoÃ¡ | Null | Default | MÃ´ táº£ |
|---|---|---|---|---|---|
| `id` | BIGINT | PK | KhÃ´ng | auto | |
| `job_id` | BIGINT | FK â†’ `jobs.id`, UQ, IDX | KhÃ´ng | â€” | Tin á»©ng tuyá»ƒn |
| `candidate_id` | BIGINT | FK â†’ `users.id`, UQ | KhÃ´ng | â€” | á»¨ng viÃªn |
| `stage_id` | BIGINT | FK â†’ `recruitment_stages.id` | CÃ³ | NULL | VÃ²ng tuyá»ƒn hiá»‡n táº¡i |
| `status` | VARCHAR(32) | IDX | KhÃ´ng | `'NEW'` | `ApplicationStatus`: NEW, IN_REVIEW, ASSESSMENT, INTERVIEW (AI), HUMAN_INTERVIEW (người–người), OFFER, HIRED, REJECTED, FAILED, WITHDRAWN |
| `source` | VARCHAR(64) | | CÃ³ | NULL | Nguá»“n á»©ng tuyá»ƒn |
| `notes` | TEXT | | CÃ³ | NULL | Ghi chÃº ná»™i bá»™ cá»§a recruiter |
| `referral_code` | VARCHAR(64) | | CÃ³ | NULL | MÃ£ giá»›i thiá»‡u (V7) |
| `tags` | VARCHAR(512) | | CÃ³ | NULL | NhÃ£n phÃ¢n loáº¡i, lÆ°u dáº¡ng chuá»—i (V7) |
| `assignee_id` | BIGINT | FK â†’ `users.id` | CÃ³ | NULL | NgÆ°á»i phá»¥ trÃ¡ch Ä‘Æ¡n (V7) |
| `archived_at` | TIMESTAMP | IDX | CÃ³ | NULL | LÆ°u trá»¯ Ä‘Æ¡n, tÃ¡ch khá»i danh sÃ¡ch hoáº¡t Ä‘á»™ng (V7) |
| `reject_reason` | TEXT | | CÃ³ | NULL | LÃ½ do tá»« chá»‘i (V7) |
| `withdrawn_at` | TIMESTAMP | | CÃ³ | NULL | Thá»i Ä‘iá»ƒm á»©ng viÃªn rÃºt Ä‘Æ¡n (V7) |
| `ai_interview_invited_at` | TIMESTAMP | | Có | NULL | Thời điểm đã gửi mail mời phỏng vấn AI sau khi CV đạt (V28) |
| `created_at` | TIMESTAMP | | KhÃ´ng | now | |
| `updated_at` | TIMESTAMP | | KhÃ´ng | now on update | |

**RÃ ng buá»™c:** `fk_app_job`, `fk_app_candidate`, `fk_app_stage`, `fk_app_assignee`,
`uk_app_job_candidate (job_id, candidate_id)`
**Index:** `idx_app_job_status (job_id, status)`, `idx_app_archived (job_id, archived_at)`

### C.2 `application_status_history` â€” Nháº­t kÃ½ Ä‘á»•i tráº¡ng thÃ¡i

Entity `ApplicationStatusHistory`.

| Cá»™t | Kiá»ƒu | KhoÃ¡ | Null | Default | MÃ´ táº£ |
|---|---|---|---|---|---|
| `id` | BIGINT | PK | KhÃ´ng | auto | |
| `application_id` | BIGINT | FK â†’ `applications.id` | KhÃ´ng | â€” | ÄÆ¡n liÃªn quan |
| `from_status` | VARCHAR(32) | | CÃ³ | NULL | Tráº¡ng thÃ¡i trÆ°á»›c; NULL á»Ÿ láº§n ghi Ä‘áº§u tiÃªn |
| `to_status` | VARCHAR(32) | | KhÃ´ng | â€” | Tráº¡ng thÃ¡i sau |
| `changed_by` | BIGINT | ref* | CÃ³ | NULL | NgÆ°á»i thá»±c hiá»‡n â€” **khÃ´ng cÃ³ khoÃ¡ ngoáº¡i** |
| `note` | TEXT | | CÃ³ | NULL | Ghi chÃº kÃ¨m theo |
| `created_at` | TIMESTAMP | | KhÃ´ng | now | |

**RÃ ng buá»™c:** `fk_ash_app`

### C.3 `hiring_decisions` â€” Quyáº¿t Ä‘á»‹nh tuyá»ƒn dá»¥ng

Entity `HiringDecision`.

| Cá»™t | Kiá»ƒu | KhoÃ¡ | Null | Default | MÃ´ táº£ |
|---|---|---|---|---|---|
| `id` | BIGINT | PK | KhÃ´ng | auto | |
| `application_id` | BIGINT | FK â†’ `applications.id` | KhÃ´ng | â€” | ÄÆ¡n Ä‘Æ°á»£c quyáº¿t Ä‘á»‹nh |
| `decision` | VARCHAR(32) | | KhÃ´ng | â€” | `HiringDecisionType`: HIRE, REJECT, HOLD |
| `reason` | TEXT | | CÃ³ | NULL | LÃ½ do |
| `decided_by` | BIGINT | ref* | KhÃ´ng | â€” | NgÆ°á»i quyáº¿t Ä‘á»‹nh â€” **khÃ´ng cÃ³ khoÃ¡ ngoáº¡i** |
| `created_at` | TIMESTAMP | | KhÃ´ng | now | |

**RÃ ng buá»™c:** `fk_hd_app`

---

## D. CV & AI screening

### D.1 `cvs` â€” Há»“ sÆ¡ CV

Entity `Cv` (káº¿ thá»«a `BaseEntity`). Má»Ÿ rá»™ng qua V2, V5, V7, V8.

| Cá»™t | Kiá»ƒu | KhoÃ¡ | Null | Default | MÃ´ táº£ |
|---|---|---|---|---|---|
| `id` | BIGINT | PK | KhÃ´ng | auto | |
| `job_id` | BIGINT | FK â†’ `jobs.id` | **CÃ³** (tá»« V8) | NULL | Tin tuyá»ƒn dá»¥ng; Ä‘á»ƒ trá»‘ng khi CV thuá»™c kho há»“ sÆ¡ |
| `user_id` | BIGINT | FK â†’ `users.id` | KhÃ´ng | â€” | Chá»§ sá»Ÿ há»¯u CV |
| `application_id` | BIGINT | ref* | CÃ³ | NULL | ÄÆ¡n á»©ng tuyá»ƒn â€” **khÃ´ng cÃ³ khoÃ¡ ngoáº¡i** (V2) |
| `is_application_copy` | BOOLEAN | | Không | FALSE | TRUE = bản sao CV riêng cho một đơn ứng tuyển (file riêng, sàng lọc riêng); không hiện trong kho "CV của tôi" (V34) |
| `original_filename` | VARCHAR(255) | | KhÃ´ng | â€” | TÃªn file gá»‘c do ngÆ°á»i dÃ¹ng táº£i lÃªn |
| `file_url` | VARCHAR(512) | | KhÃ´ng | â€” | URL truy cáº­p file |
| `storage_key` | VARCHAR(512) | | CÃ³ | NULL | KhoÃ¡ lÆ°u trá»¯ ná»™i bá»™ (V5) |
| `mime_type` | VARCHAR(128) | | CÃ³ | NULL | Kiá»ƒu MIME Ä‘Ã£ xÃ¡c thá»±c (V5) |
| `file_size` | BIGINT | | CÃ³ | NULL | Dung lÆ°á»£ng byte (V5) |
| `checksum_sha256` | CHAR(64) | | CÃ³ | NULL | Checksum Ä‘á»ƒ phÃ¡t hiá»‡n file trÃ¹ng (V5) |
| `retain_until` | TIMESTAMP | | CÃ³ | NULL | Má»‘c háº¿t háº¡n lÆ°u trá»¯; V7 backfill 24 thÃ¡ng tá»« `created_at` |
| `status` | VARCHAR(32) | | KhÃ´ng | `'UPLOADED'` | `CvStatus` â€” 7 giÃ¡ trá»‹ theo cháº·ng pipeline |
| `error_code` | VARCHAR(64) | | CÃ³ | NULL | MÃ£ lá»—i khi pipeline há»ng (V5) |
| `error_message` | VARCHAR(512) | | CÃ³ | NULL | ThÃ´ng Ä‘iá»‡p lá»—i, bá»‹ cáº¯t cÃ²n tá»‘i Ä‘a 512 kÃ½ tá»± (V5) |
| `builder_data` | JSON | | Có | NULL | JSON nội dung CV tạo bằng CV Builder (`templateId`, `accentColor`, `theme`, `language` vi/en, `personalInfo` gồm `avatarUrl`, `avatarCrop {x, y, zoom, aspect}`, `github`, `linkedin`, `details[]` ≤ 12 dòng `{label, value}`, `logoUrl` (Cloudinary hoặc `/cv-assets/*`), `theme.font` modern/classic/compact/tahoma, `theme.avatar {shape, sizeMm}`, `sections[]` với `items[].level`, `items[].rows[]` ≤ 8 dòng `{label, value}` cho bảng 2 cột mẫu Enterprise) để mở lại chỉnh sửa; NULL = CV tải lên từ file (V46) |
| `share_token` | VARCHAR(64) | UQ | Có | NULL | Token ngẫu nhiên của link chia sẻ công khai chỉ đọc `/cv/share/{token}`; NULL = chưa chia sẻ (V47) |
| `created_at` | TIMESTAMP | | KhÃ´ng | now | |
| `updated_at` | TIMESTAMP | | KhÃ´ng | now on update | |

**RÃ ng buá»™c:** `fk_cvs_job`, `fk_cvs_user`, `uk_cvs_share_token` (V47)

### D.2 `cv_documents` â€” VÄƒn báº£n thÃ´ (cháº·ng 1)

Entity `CvDocument`.

| Cá»™t | Kiá»ƒu | KhoÃ¡ | Null | Default | MÃ´ táº£ |
|---|---|---|---|---|---|
| `id` | BIGINT | PK | KhÃ´ng | auto | |
| `cv_id` | BIGINT | FK â†’ `cvs.id`, UQ | KhÃ´ng | â€” | CV nguá»“n |
| `raw_text` | LONGTEXT | | CÃ³ | NULL | ToÃ n bá»™ vÄƒn báº£n bÃ³c tá»« file |
| `page_count` | INT | | CÃ³ | NULL | Sá»‘ trang |
| `parser_version` | VARCHAR(64) | | CÃ³ | NULL | PhiÃªn báº£n bá»™ parser (V5) |
| `ocr_used` | BOOLEAN | | KhÃ´ng | FALSE | ÄÃ£ pháº£i dÃ¹ng OCR hay khÃ´ng (V5) |
| `created_at` | TIMESTAMP | | KhÃ´ng | now | |

**RÃ ng buá»™c:** `fk_cvdoc_cv`, `uk_cvdoc_cv (cv_id)`

### D.3 `cv_extractions` â€” BÃ³c tÃ¡ch cÃ³ cáº¥u trÃºc (cháº·ng 2)

Entity `CvExtraction`.

| Cá»™t | Kiá»ƒu | KhoÃ¡ | Null | Default | MÃ´ táº£ |
|---|---|---|---|---|---|
| `id` | BIGINT | PK | KhÃ´ng | auto | |
| `cv_id` | BIGINT | FK â†’ `cvs.id`, UQ | KhÃ´ng | â€” | CV nguá»“n |
| `extraction_json` | JSON | | KhÃ´ng | â€” | Há»c váº¥n, kinh nghiá»‡m, dá»± Ã¡nâ€¦ dáº¡ng cÃ³ cáº¥u trÃºc |
| `model_version` | VARCHAR(64) | | CÃ³ | NULL | PhiÃªn báº£n model AI |
| `prompt_version` | VARCHAR(64) | | CÃ³ | NULL | PhiÃªn báº£n prompt (V5) |
| `created_at` | TIMESTAMP | | KhÃ´ng | now | |
| `updated_at` | DATETIME | | CÃ³ | NULL | Kiá»ƒu `DATETIME` chá»© khÃ´ng pháº£i `TIMESTAMP` â€” MySQL 5.7 chá»‰ cho má»™t cá»™t `ON UPDATE` má»—i báº£ng (V5) |

**RÃ ng buá»™c:** `fk_cvext_cv`, `uk_cvext_cv (cv_id)`

### D.4 `cv_analyses` â€” PhÃ¢n tÃ­ch vÃ  tÃ³m táº¯t (cháº·ng 3)

Entity `CvAnalysis`.

| Cá»™t | Kiá»ƒu | KhoÃ¡ | Null | Default | MÃ´ táº£ |
|---|---|---|---|---|---|
| `id` | BIGINT | PK | KhÃ´ng | auto | |
| `cv_id` | BIGINT | FK â†’ `cvs.id`, UQ | KhÃ´ng | â€” | CV nguá»“n |
| `summary` | TEXT | | CÃ³ | NULL | TÃ³m táº¯t á»©ng viÃªn |
| `skills_json` | JSON | | CÃ³ | NULL | Ká»¹ nÄƒng tá»•ng há»£p |
| `years_experience` | DECIMAL(4,1) | | CÃ³ | NULL | Sá»‘ nÄƒm kinh nghiá»‡m Æ°á»›c tÃ­nh |
| `raw_json` | JSON | | CÃ³ | NULL | Pháº£n há»“i thÃ´ cá»§a model, Ä‘á»ƒ truy váº¿t |
| `model_version` | VARCHAR(64) | | CÃ³ | NULL | PhiÃªn báº£n model AI |
| `prompt_version` | VARCHAR(64) | | CÃ³ | NULL | PhiÃªn báº£n prompt (V5) |
| `created_at` | TIMESTAMP | | KhÃ´ng | now | |

**RÃ ng buá»™c:** `fk_cv_analyses_cv`, `uk_cv_analyses_cv (cv_id)`

### D.5 `cv_skills` â€” Ká»¹ nÄƒng phÃ¡t hiá»‡n trong CV

Entity `CvSkill`. Báº£ng khÃ´ng cÃ³ cá»™t thá»i gian.

| Cá»™t | Kiá»ƒu | KhoÃ¡ | Null | Default | MÃ´ táº£ |
|---|---|---|---|---|---|
| `id` | BIGINT | PK | KhÃ´ng | auto | |
| `cv_id` | BIGINT | FK â†’ `cvs.id` | KhÃ´ng | â€” | CV nguá»“n |
| `skill_id` | BIGINT | ref* | CÃ³ | NULL | Ká»¹ nÄƒng trong tá»« Ä‘iá»ƒn â€” **khÃ´ng cÃ³ khoÃ¡ ngoáº¡i**, Ä‘á»ƒ trá»‘ng khi chÆ°a map Ä‘Æ°á»£c |
| `skill_name` | VARCHAR(128) | | KhÃ´ng | â€” | TÃªn ká»¹ nÄƒng nhÆ° AI Ä‘á»c Ä‘Æ°á»£c |
| `confidence` | DECIMAL(5,2) | | CÃ³ | NULL | Äá»™ tin cáº­y cá»§a phÃ¡t hiá»‡n |
| `level` | VARCHAR(32) | | CÃ³ | NULL | Cáº¥p Ä‘á»™ Æ°á»›c tÃ­nh |

**RÃ ng buá»™c:** `fk_cvsk_cv`

### D.6 `match_scores` â€” Äiá»ƒm khá»›p job â†” CV

Entity `MatchScore`.

| Cá»™t | Kiá»ƒu | KhoÃ¡ | Null | Default | MÃ´ táº£ |
|---|---|---|---|---|---|
| `id` | BIGINT | PK | KhÃ´ng | auto | |
| `job_id` | BIGINT | FK â†’ `jobs.id`, UQ | KhÃ´ng | â€” | Tin tuyá»ƒn dá»¥ng |
| `cv_id` | BIGINT | FK â†’ `cvs.id`, UQ | KhÃ´ng | â€” | CV Ä‘Æ°á»£c cháº¥m |
| `score` | DECIMAL(5,2) | | KhÃ´ng | â€” | Äiá»ƒm khá»›p |
| `breakdown_json` | JSON | | CÃ³ | NULL | Chi tiáº¿t cÃ¡ch tÃ­nh Ä‘iá»ƒm |
| `model_version` | VARCHAR(64) | | CÃ³ | NULL | PhiÃªn báº£n model cháº¥m |
| `created_at` | TIMESTAMP | | KhÃ´ng | now | |
| `updated_at` | TIMESTAMP | | KhÃ´ng | now on update | |

**RÃ ng buá»™c:** `fk_match_job`, `fk_match_cv`, `uk_match_job_cv (job_id, cv_id)`

### D.7 `job_screening_configs` — Trọng số sàng CV và Gate theo job (V27)

Entity `JobScreeningConfig`. PK tự nhiên `job_id`, không kế thừa `BaseEntity`.

| Cột | Kiểu | Khoá | Null | Default | Mô tả |
|---|---|---|---|---|---|
| `job_id` | BIGINT | PK, FK → `jobs.id` | Không | — | Một cấu hình / job |
| `cv_skill_weight` | DECIMAL(5,2) | | Không | — | Trọng số skill bắt buộc |
| `cv_preferred_weight` | DECIMAL(5,2) | | Không | — | Trọng số skill ưu tiên |
| `cv_experience_weight` | DECIMAL(5,2) | | Không | — | Trọng số kinh nghiệm |
| `cv_education_weight` | DECIMAL(5,2) | | Không | — | Trọng số học vấn |
| `cv_jaccard_weight` | DECIMAL(5,2) | | Không | — | Trọng số Jaccard |
| `cv_semantic_weight` | DECIMAL(5,2) | | Không | — | Trọng số semantic / Gemini |
| `cv_pass_threshold` | DECIMAL(5,2) | | Không | — | Ngưỡng đậu CV (0–100) |
| `gate_cv_weight` | DECIMAL(5,2) | | Không | — | Trọng số CV trong Gate |
| `gate_interview_weight` | DECIMAL(5,2) | | Không | — | Trọng số AI interview trong Gate |
| `gate_assessment_weight` | DECIMAL(5,2) | | Không | — | Trọng số assessment trong Gate |
| `gate_pass_threshold` | DECIMAL(5,2) | | Không | — | Ngưỡng đậu Gate (0–100) |

**Ràng buộc:** `fk_job_screening_job`; CHECK trọng số ≥ 0; CHECK ngưỡng 0–100.

### D.8 `gate_scores` — Điểm Gate theo đơn (V27)

Entity `GateScore` (kế thừa `BaseEntity`).

| Cột | Kiểu | Khoá | Null | Default | Mô tả |
|---|---|---|---|---|---|
| `id` | BIGINT | PK | Không | auto | |
| `application_id` | BIGINT | FK → `applications.id`, UQ | Không | — | Một điểm Gate / đơn |
| `score` | DECIMAL(5,2) | | Không | — | Điểm Gate |
| `breakdown_json` | JSON | | Không | — | Chi tiết CV / interview / assessment |
| `passed` | BOOLEAN | | Không | — | Đậu ngưỡng Gate |
| `created_at` | TIMESTAMP | | Không | now | |
| `updated_at` | TIMESTAMP | | Có | NULL | |

**Ràng buộc:** `fk_gate_score_application`

### D.9 `github_analyses` — Bằng chứng GitHub theo CV và job (V54)

Entity `GithubAnalysis`. `score` null khi không có URL, repository không public, hoặc không đủ bằng chứng. Không lưu nội dung source.

| Cột | Kiểu | Khoá | Null | Default | Mô tả |
|---|---|---|---|---|---|
| `id` | BIGINT | PK | Không | auto | |
| `cv_id` | BIGINT | FK → `cvs.id` | Không | — | CV được đối chiếu |
| `job_id` | BIGINT | FK → `jobs.id` | Không | — | Job dùng để chọn file |
| `status` | VARCHAR(32) | | Không | — | `NOT_PROVIDED`, `PENDING`, `PROCESSING`, `COMPLETED`, `PARTIAL`, `FAILED` |
| `score` | DECIMAL(5,2) | | Có | NULL | Điểm bằng chứng GitHub, tách khỏi điểm CV |
| `source_urls` | JSON | | Có | NULL | URL đã chuẩn hoá |
| `result_json` | JSON | | Có | NULL | Kỹ năng, bằng chứng, giới hạn. Không chứa source |
| `error_code` | VARCHAR(64) | | Có | NULL | Mã lỗi hoặc lý do thiếu dữ liệu |
| `error_message` | VARCHAR(512) | | Có | NULL | Mô tả ngắn |
| `strategy_version` | VARCHAR(32) | | Không | — | Phiên bản cách chọn file |
| `model_version` | VARCHAR(64) | | Có | NULL | Model đã dùng |
| `prompt_version` | VARCHAR(32) | | Có | NULL | Phiên bản prompt |
| `prompt_tokens` | INT | | Không | 0 | Token prompt của lần chạy |
| `completion_tokens` | INT | | Không | 0 | Token sinh ra |
| `github_requests` | INT | | Không | 0 | Số request GitHub API |
| `duration_ms` | INT | | Không | 0 | Thời gian xử lý |
| `cache_hit` | BOOLEAN | | Không | FALSE | Dùng lại kết quả cùng commit |
| `analyzed_at` | TIMESTAMP | | Có | NULL | Thời điểm kết thúc |
| `created_at` | TIMESTAMP | | Không | now | |
| `updated_at` | TIMESTAMP | | Không | now on update | |

**Ràng buộc:** `fk_github_analyses_cv` ON DELETE CASCADE, `fk_github_analyses_job` ON DELETE CASCADE, `uk_github_analyses_cv_job (cv_id, job_id)`, index `idx_github_analyses_status`

### D.10 `github_repo_caches` — Cache repository công khai (V54)

Entity `GithubRepoCache`. Không FK và không lưu nội dung file.

| Cột | Kiểu | Khoá | Null | Default | Mô tả |
|---|---|---|---|---|---|
| `id` | BIGINT | PK | Không | auto | |
| `repo_full_name` | VARCHAR(200) | UQ | Không | — | `owner/repo` |
| `commit_sha` | CHAR(40) | UQ | Không | — | Commit đã phân tích |
| `skill_fingerprint` | CHAR(64) | UQ | Không | — | SHA-256 của JD skills, prompt và model |
| `strategy_version` | VARCHAR(32) | UQ | Không | — | Phiên bản chọn file |
| `model_version` | VARCHAR(64) | | Có | NULL | Model đã dùng |
| `selected_files_json` | JSON | | Không | — | Path đã chọn, không có nội dung |
| `result_json` | JSON | | Không | — | Kết quả kỹ năng đã chuẩn hoá |
| `prompt_tokens` | INT | | Không | 0 | |
| `completion_tokens` | INT | | Không | 0 | |
| `created_at` | TIMESTAMP | | Không | now | |
| `updated_at` | TIMESTAMP | | Không | now on update | |

**Ràng buộc:** `uk_github_repo_cache (repo_full_name, commit_sha, skill_fingerprint, strategy_version)`, index `idx_github_repo_cache_lookup`

---

## E. Ranking

### E.1 `overall_scores` â€” Äiá»ƒm tá»•ng há»£p cá»§a Ä‘Æ¡n

Entity `OverallScore`. Báº£ng chá»‰ cÃ³ `updated_at`, khÃ´ng cÃ³ `created_at`.

| Cá»™t | Kiá»ƒu | KhoÃ¡ | Null | Default | MÃ´ táº£ |
|---|---|---|---|---|---|
| `id` | BIGINT | PK | KhÃ´ng | auto | |
| `application_id` | BIGINT | FK â†’ `applications.id`, UQ | KhÃ´ng | â€” | ÄÆ¡n Ä‘Æ°á»£c cháº¥m |
| `overall` | DECIMAL(5,2) | | KhÃ´ng | â€” | Äiá»ƒm tá»•ng há»£p cuá»‘i cÃ¹ng |
| `breakdown_json` | JSON | | CÃ³ | NULL | ÄÃ³ng gÃ³p cá»§a tá»«ng nguá»“n Ä‘iá»ƒm |
| `ranking_version` | VARCHAR(32) | | CÃ³ | NULL | PhiÃªn báº£n thuáº­t toÃ¡n Ä‘Ã£ dÃ¹ng |
| `updated_at` | TIMESTAMP | | KhÃ´ng | now on update | |

**RÃ ng buá»™c:** `fk_os_app`, `uk_os_app (application_id)`

### E.2 `candidate_rankings` â€” Thá»© háº¡ng á»©ng viÃªn trong job

Entity `CandidateRanking`. Báº£ng chá»‰ cÃ³ `updated_at`.

| Cá»™t | Kiá»ƒu | KhoÃ¡ | Null | Default | MÃ´ táº£ |
|---|---|---|---|---|---|
| `id` | BIGINT | PK | KhÃ´ng | auto | |
| `job_id` | BIGINT | FK â†’ `jobs.id`, UQ | KhÃ´ng | â€” | Pháº¡m vi xáº¿p háº¡ng |
| `application_id` | BIGINT | FK â†’ `applications.id`, UQ | KhÃ´ng | â€” | ÄÆ¡n Ä‘Æ°á»£c xáº¿p háº¡ng |
| `rank_position` | INT | | KhÃ´ng | â€” | Vá»‹ trÃ­ trong báº£ng xáº¿p háº¡ng |
| `score` | DECIMAL(5,2) | | KhÃ´ng | â€” | Äiá»ƒm dÃ¹ng Ä‘á»ƒ xáº¿p háº¡ng |
| `ranking_version` | VARCHAR(32) | | CÃ³ | NULL | PhiÃªn báº£n thuáº­t toÃ¡n |
| `updated_at` | TIMESTAMP | | KhÃ´ng | now on update | |

**RÃ ng buá»™c:** `fk_cr_job`, `fk_cr_app`, `uk_cr_job_app (job_id, application_id)`

### E.3 `ranking_configs` â€” Cáº¥u hÃ¬nh trá»ng sá»‘ cháº¥m Ä‘iá»ƒm

Entity `RankingConfig`. **KhoÃ¡ chÃ­nh tá»± nhiÃªn** lÃ  `job_id`, Ã©p quan há»‡ 1:1 vá»›i `jobs`.

| Cá»™t | Kiá»ƒu | KhoÃ¡ | Null | Default | MÃ´ táº£ |
|---|---|---|---|---|---|
| `job_id` | BIGINT | PK, FK â†’ `jobs.id` | KhÃ´ng | â€” | Tin tuyá»ƒn dá»¥ng sá»Ÿ há»¯u cáº¥u hÃ¬nh |
| `config_json` | JSON | | KhÃ´ng | â€” | Bá»™ trá»ng sá»‘ cho tá»«ng nguá»“n Ä‘iá»ƒm |
| `revision` | BIGINT | | KhÃ´ng | 1 | TÄƒng má»—i láº§n cáº¥u hÃ¬nh thay Ä‘á»•i |

**RÃ ng buá»™c:** `fk_rank_config_job`

### E.4 `ranking_sources` â€” Nguá»“n Ä‘iá»ƒm Ä‘Ã£ dÃ¹ng Ä‘á»ƒ xáº¿p háº¡ng

Entity `RankingSource`. **KhoÃ¡ chÃ­nh tá»± nhiÃªn** lÃ  `application_id`. Cáº£ ba cá»™t nguá»“n Ä‘á»u cÃ³ khoÃ¡ ngoáº¡i tháº­t.

| Cá»™t | Kiá»ƒu | KhoÃ¡ | Null | Default | MÃ´ táº£ |
|---|---|---|---|---|---|
| `application_id` | BIGINT | PK, FK â†’ `applications.id` | KhÃ´ng | â€” | ÄÆ¡n Ä‘Æ°á»£c xáº¿p háº¡ng |
| `cv_id` | BIGINT | FK â†’ `cvs.id` | CÃ³ | NULL | CV Ä‘Ã£ dÃ¹ng Ä‘á»ƒ tÃ­nh Ä‘iá»ƒm |
| `submission_id` | BIGINT | FK â†’ `submissions.id` | CÃ³ | NULL | LÆ°á»£t thi Ä‘Ã£ dÃ¹ng |
| `ai_interview_id` | BIGINT | FK â†’ `ai_interviews.id` | CÃ³ | NULL | PhiÃªn AI Ä‘Ã£ dÃ¹ng |

**RÃ ng buá»™c:** `fk_rank_source_app`, `fk_rank_source_cv`, `fk_rank_source_submission`, `fk_rank_source_ai_interview`

### E.5 `recommendations` â€” Gá»£i Ã½ Ä‘a hÃ¬nh

Entity `Recommendation`. **KhÃ´ng cÃ³ khoÃ¡ ngoáº¡i nÃ o** â€” toÃ n váº¹n phá»¥ thuá»™c hoÃ n toÃ n vÃ o táº§ng service.

| Cá»™t | Kiá»ƒu | KhoÃ¡ | Null | Default | MÃ´ táº£ |
|---|---|---|---|---|---|
| `id` | BIGINT | PK | KhÃ´ng | auto | |
| `subject_type` | VARCHAR(32) | | KhÃ´ng | â€” | Loáº¡i Ä‘á»‘i tÆ°á»£ng nháº­n gá»£i Ã½ |
| `subject_id` | BIGINT | ref* | KhÃ´ng | â€” | Id Ä‘á»‘i tÆ°á»£ng nháº­n, diá»…n giáº£i theo `subject_type` |
| `target_type` | VARCHAR(32) | | KhÃ´ng | â€” | Loáº¡i Ä‘á»‘i tÆ°á»£ng Ä‘Æ°á»£c gá»£i Ã½ |
| `target_id` | BIGINT | ref* | KhÃ´ng | â€” | Id Ä‘á»‘i tÆ°á»£ng Ä‘Æ°á»£c gá»£i Ã½ |
| `score` | DECIMAL(5,2) | | KhÃ´ng | â€” | Äá»™ phÃ¹ há»£p |
| `reason_json` | JSON | | CÃ³ | NULL | LÃ½ do gá»£i Ã½ |
| `created_at` | TIMESTAMP | | KhÃ´ng | now | |

**Ràng buộc / index:** `idx_rec_subject_target (subject_type, subject_id, target_type, score DESC)` (V60)

---

## F. Test & Proctoring

### F.1 `tests` — Đề thi

Entity `JobTest` (class Java tránh xung đột JUnit `Test`).

| Cột | Kiểu | Khoá | Null | Default | Mô tả |
|---|---|---|---|---|---|
| `id` | BIGINT | PK | Không | auto | |
| `job_id` | BIGINT | FK → `jobs.id` | Không | — | Tin tuyển dụng sở hữu đề |
| `assigned_application_id` | BIGINT | FK → `applications.id`, UQ | Có | NULL | V43: đề tự động riêng cho hồ sơ; NULL là đề chung trong job. FK RESTRICT, UNIQUE `uk_tests_assigned_application` |
| `title` | VARCHAR(255) | | Không | — | Tên đề thi |
| `description` | TEXT | | Có | NULL | Mô tả |
| `duration_minutes` | INT | | Không | — | Thời lượng (phút) |
| `passing_score` | DECIMAL(10,2) | | Có | NULL | Điểm đạt |
| `status` | VARCHAR(32) | | Không | `'DRAFT'` | `TestStatus`: DRAFT, PUBLISHED, ARCHIVED |
| `origin` | VARCHAR(32) | | Không | `'AUTHORED'` | V58: `TestOrigin`. `AUTHORED` hiện nhãn **Thường** (soạn từ ngân hàng câu hỏi); `GENERATED` hiện nhãn **AI** (Tạo tự động / worker). Không đổi `status` |
| `created_by` | BIGINT | FK → `users.id` | Có | NULL | Người tạo đề (staff); NULL với đề cũ trước V13 |
| `created_at` | TIMESTAMP | | Không | now | |
| `updated_at` | TIMESTAMP | | Có | NULL | Cập nhật lần cuối; backfill = `created_at` ở V13 |
| `objective_duration_minutes` | INT | | Có | NULL | V53: hạn riêng phần trắc nghiệm (phút từ started_at); service kiểm tra nhỏ hơn tổng thời lượng |
| `coding_test_weight_percent` | INT | | Không | 90 | V55: tỉ lệ điểm coding từ hidden tests (0–100); phần còn lại là AI |
| `strict_proctor_enabled` | BOOLEAN | | Không | FALSE | V63: Bật/tắt chế độ giám sát nâng cao yêu cầu ứng viên kết nối Meet qua điện thoại và HR phê duyệt trước khi làm bài |
| `proctor_meet_url` | VARCHAR(512) | | Có | NULL | V63: Đường dẫn phòng Google Meet giám sát mặc định cho đề thi |

**Ràng buộc:** `fk_tests_job`, `fk_tests_created_by`, V43 `fk_tests_assigned_application`, `uk_tests_assigned_application`.

### F.2 `questions` — Câu hỏi

Entity `Question`.

| Cột | Kiểu | Khoá | Null | Default | Mô tả |
|---|---|---|---|---|---|
| `id` | BIGINT | PK | Không | auto | |
| `test_id` | BIGINT | FK → `tests.id` | Có | NULL | V41: NULL cho câu hỏi ngân hàng chung; có giá trị khi thuộc đề thi |
| `question_text` | TEXT | | Không | — | Nội dung câu hỏi |
| `question_type` | VARCHAR(32) | | Không | — | MCQ/MULTIPLE_CHOICE/ESSAY/CODING; VARCHAR, không CHECK SQL |
| `points` | INT | | Không | 1 | Điểm tối đa |
| `question_order` | INT | | Không | 0 | Thứ tự |
| `difficulty` | VARCHAR(16) | | Có | NULL | `Easy` / `Medium` / `Hard` — metadata biên soạn |
| `skill` | VARCHAR(255) | | Có | NULL | Nhãn kỹ năng từ Excel/UI |
| `explanation` | TEXT | | Có | NULL | Giải thích đáp án (chỉ staff; không trả candidate) |
| `authoring_metadata` | JSON | | Có | NULL | V41: metadata bảng soạn, gồm loại tự luận, rubric, đáp án mẫu, snippet/ngôn ngữ và chính sách chấm; chỉ staff |
| `bank_archived` | BOOLEAN | | Không | FALSE | V41: trạng thái lưu trữ câu hỏi độc lập trong ngân hàng chung |
| `rubric_json` | JSON | | Có | NULL | V53: referenceAnswer và criteria(description, weight), tổng weight 100; chỉ staff |

**Ràng buộc:** `fk_questions_test`

### F.2.1 `questionskills` — Kỹ năng của câu hỏi (V22)

Entity `QuestionSkill`; bảng nối N–N giữa `questions` và `skills`.

| Cột | Kiểu | Khóa | Null | Default | Ý nghĩa |
|---|---|---|---|---|---|
| `question_id` | BIGINT | PK kép, FK → `questions.id` | Không | — | Câu hỏi |
| `skill_id` | BIGINT | PK kép, FK → `skills.id`, IDX | Không | — | Kỹ năng |

PK `(question_id, skill_id)` chống liên kết trùng; index `idx_questionskills_skill(skill_id)`
hỗ trợ tìm câu hỏi theo kỹ năng. FK `fk_questionskills_question` và `fk_questionskills_skill`
đều `ON DELETE CASCADE`: chỉ xóa dòng nối khi xóa bản ghi cha, không xóa cha còn lại.
Không có cột id tự tăng. Cột văn bản `questions.skill` vẫn được giữ. Từ API ngân hàng chung V41, thêm/sửa câu hỏi độc lập đồng bộ một nhãn skill vào `skills` và `questionskills` trong cùng transaction. Không backfill dữ liệu cũ; luồng assessment gốc chưa đổi cách ghi skill.

### F.3 `options` — Lựa chọn trả lời

Entity `Option`.

| Cột | Kiểu | Khoá | Null | Default | Mô tả |
|---|---|---|---|---|---|
| `id` | BIGINT | PK | Không | auto | |
| `question_id` | BIGINT | FK → `questions.id` | Không | — | Câu hỏi |
| `option_text` | TEXT | | Không | — | Nội dung lựa chọn |
| `is_correct` | BOOLEAN | | Không | FALSE | **Không lộ cho thí sinh** |

**Ràng buộc:** `fk_options_question`

### F.4 `submissions` — Lượt làm bài

Entity `Submission`. Điểm tổng nằm ngay trên bảng (không còn `attempt_scores`).

| Cột | Kiểu | Khoá | Null | Default | Mô tả |
|---|---|---|---|---|---|
| `id` | BIGINT | PK | Không | auto | |
| `test_id` | BIGINT | FK → `tests.id` | Không | — | Đề thi |
| `candidate_id` | BIGINT | FK → `candidates.id` | Không | — | Ứng viên (V50 đổi đích sang `candidates.id`) |
| `application_id` | BIGINT | FK → `applications.id` | Không | — | Đơn ứng tuyển |
| `started_at` | TIMESTAMP | | Có | NULL | Bắt đầu |
| `submitted_at` | TIMESTAMP | | Có | NULL | Nộp bài |
| `score` | DECIMAL(10,2) | | Có | NULL | Điểm tổng |
| `notes` | TEXT | | Có | NULL | Ghi chú |
| `status` | VARCHAR(32) | | Không | `'NOT_STARTED'` | `TestSubmissionStatus` |
| `created_at` | TIMESTAMP | | Không | now | |
| `objective_completed_at` | TIMESTAMP | | Có | NULL | V53: thời điểm chốt phần Quiz (MCQ/multi/essay); không được sửa câu Quiz sau mốc này; mở phần CODING |
| `proctor_approved` | BOOLEAN | | Không | FALSE | V63: Đã được Giám sát viên phê duyệt góc máy qua Meet (ở chế độ thường tự động = TRUE khi tạo/bắt đầu) |
| `proctor_approved_at` | TIMESTAMP | | Có | NULL | V63: Thời điểm Giám sát viên bấm duyệt |
| `proctor_candidate_ready` | BOOLEAN | | Không | FALSE | V63: Ứng viên đã quét mã QR tham gia phòng Meet và báo đã sẵn sàng |
| `proctor_meet_url` | VARCHAR(512) | | Có | NULL | V63: Đường dẫn phòng Google Meet riêng gắn với lượt làm bài |
| `proctor_violations_count` | INT | | Không | 0 | V63: Số lần ứng viên vi phạm rời tab / thoát toàn màn hình |
| `proctor_terminated_reason` | VARCHAR(255) | | Có | NULL | V63: Lý do Giám sát viên dừng bài thi khẩn cấp nếu phát hiện gian lận |
| `screen_recording_url` | VARCHAR(512) | | Có | NULL | V64: URL video quay màn hình bài làm lưu trên Cloudinary (theo thư mục tenant) |
| `screen_recording_public_id` | VARCHAR(255) | | Có | NULL | V64: Public ID của video trên Cloudinary |
| `screen_recording_duration_seconds` | INT | | Có | NULL | V64: Thời lượng video quay màn hình (giây) |
| `screen_recording_uploaded_at` | TIMESTAMP | | Có | NULL | V64: Thời điểm hoàn tất lưu metadata video quay màn hình |

**Ràng buộc:** `fk_submissions_test`, `fk_submissions_candidate` (`candidates.id`), `fk_submissions_application`

### F.5 `answers` — Câu trả lời trong lượt làm

Entity `Answer`.

| Cột | Kiểu | Khoá | Null | Default | Mô tả |
|---|---|---|---|---|---|
| `id` | BIGINT | PK | Không | auto | |
| `submission_id` | BIGINT | FK → `submissions.id` | Không | — | Lượt làm |
| `question_id` | BIGINT | FK → `questions.id` | Không | — | Câu hỏi |
| `selected_option_id` | BIGINT | FK → `options.id` | Có | NULL | Lựa chọn đã chọn |
| `answer_text` | TEXT | | Có | NULL | Tự luận |
| `is_correct` | BOOLEAN | | Có | NULL | Đúng/sai sau chấm |
| `score` | DECIMAL(10,2) | | Có | NULL | Điểm câu |
| `language` | VARCHAR(32) | | Có | NULL | V53: ngôn ngữ bài code |
| `evaluation_json` | JSON | | Có | NULL | V53: giải trình AI/test case hoặc trạng thái ERROR; chỉ staff |
| `suggested_score` | DECIMAL(10,2) | | Có | NULL | V53: điểm đề xuất, chưa phải điểm chính thức |
| `reviewed_by` | BIGINT | FK → `users.id` | Có | NULL | V53: người duyệt; fk_answer_reviewer, RESTRICT |
| `reviewed_at` | TIMESTAMP | | Có | NULL | V53: thời điểm duyệt điểm |
| `custom_run_count` | INT | | Không | 0 | V55: số lần chạy custom input (anti-cheat nhẹ) |

**Ràng buộc:** `fk_answers_submission`, `fk_answers_question`, `fk_answers_option`

V23: MCQ lưu `selected_option_id`; ESSAY lưu `answer_text` (API tối đa 10.000 ký tự),
điểm/đúng-sai NULL khi chờ chấm. MULTIPLE_CHOICE dùng bảng nối bên dưới, cột lựa chọn đơn NULL.

### F.5.1 `answer_selected_options` — Các lựa chọn của câu trả lời nhiều đáp án

Entity `AnswerSelectedOption` (ánh xạ `Answer.selectedOptions`).

| Cột | Kiểu | Khóa | Null | Default | Ý nghĩa |
|---|---|---|---|---|---|
| `answer_id` | BIGINT | PK kép, FK → answers.id | Không | — | Câu trả lời; DELETE CASCADE |
| `option_id` | BIGINT | PK kép, FK → options.id, IDX | Không | — | Lựa chọn; DELETE RESTRICT |

PK `(answer_id, option_id)`, index `idx_answer_selected_options_option`, FK `fk_aso_answer` / `fk_aso_option`.
Option phải thuộc question của answer: kiểm tra ở service, không phải ràng buộc chéo trong SQL.
`questions.question_type` nhận MCQ/MULTIPLE_CHOICE/ESSAY/CODING qua API; vẫn VARCHAR(32), không SQL CHECK.

### F.6 `coding_problems` — Bài lập trình

Entity `CodingProblem`.

| Cột | Kiểu | Khoá | Null | Default | Mô tả |
|---|---|---|---|---|---|
| `id` | BIGINT | PK | Không | auto | |
| `test_id` | BIGINT | FK → `tests.id` | Có | NULL | V53: NULL cho ngân hàng code độc lập |
| `title` | VARCHAR(255) | | Không | — | Tên bài |
| `prompt` | TEXT | | Không | — | Đề bài |
| `time_limit_ms` | INT | | Không | 2000 | Giới hạn thời gian |
| `memory_mb` | INT | | Không | 256 | Giới hạn bộ nhớ |
| `question_id` | BIGINT | FK → `questions.id`, UQ | Có | NULL | V53: fk_cp_question, uk_cp_question; liên kết tối đa 1 bài code/câu hỏi, giữ NULL cho legacy |
| `category` | VARCHAR(32) | | Không | CODING_ALGORITHM | V53: CODING_ALGORITHM/CODING_OOP/SQL_QUERY; service kiểm tra |
| `starter_code_json` | JSON | | Có | NULL | V53: mã khởi đầu theo ngôn ngữ, candidate được đọc |
| `harness_json` | JSON | | Có | NULL | V53: chương trình kiểm thử chứa {{SOURCE}} theo ngôn ngữ; chỉ staff |
| `constraints_text` | TEXT | | Có | NULL | V56: ràng buộc đề (constraints) hiển thị ứng viên; staff soạn trong form code |
| `verified_at` | TIMESTAMP | | Có | NULL | V55: publish gate — lời giải mẫu đã pass 100% test |
| `verified_language` | VARCHAR(32) | | Có | NULL | V55: ngôn ngữ verify thành công |

**Ràng buộc:** `fk_cp_test`, `fk_cp_question`, `uk_cp_question`

### F.7 `test_cases` — Bộ test

Entity `TestCase`.

| Cột | Kiểu | Khoá | Null | Default | Mô tả |
|---|---|---|---|---|---|
| `id` | BIGINT | PK | Không | auto | |
| `coding_problem_id` | BIGINT | FK → `coding_problems.id` | Không | — | Bài lập trình |
| `input_data` | TEXT | | Không | — | Input |
| `expected_output` | TEXT | | Không | — | Output mong đợi |
| `is_sample` | BOOLEAN | | Không | FALSE | Test mẫu công khai |
| `explanation` | TEXT | | Có | NULL | V56: giải thích ví dụ (sample); ẩn với test ẩn khi trả candidate |
| `weight` | DECIMAL(5,2) | | Không | 1 | Hidden test mới có trọng số dương/tổng 100%, sample 0; service kiểm tra tổng. Bài legacy mặc định 1 giữ tỉ lệ test pass; không đổi schema |

**Ràng buộc:** `fk_tc_cp`

### F.8 `coding_submissions` — Bài nộp code

Entity `CodingSubmission`.

| Cột | Kiểu | Khoá | Null | Default | Mô tả |
|---|---|---|---|---|---|
| `id` | BIGINT | PK | Không | auto | |
| `submission_id` | BIGINT | FK → `submissions.id` | Không | — | Lượt làm bài |
| `coding_problem_id` | BIGINT | FK → `coding_problems.id` | Không | — | Bài lập trình |
| `language` | VARCHAR(32) | | Không | — | Ngôn ngữ |
| `source_code` | LONGTEXT | | Không | — | Mã nguồn |
| `status` | VARCHAR(32) | | Không | `'QUEUED'` | `SubmissionStatus`: `QUEUED`, `RUNNING`, `PASSED`, `PARTIAL` (pass một phần hidden), `FAILED`, `ERROR` |
| `result_json` | JSON | | Có | NULL | Kết quả chấm |
| `created_at` | TIMESTAMP | | Không | now | |

**Ràng buộc:** `fk_cs_submission`, `fk_cs_cp`

### F.9 `proctor_events` — Sự kiện giám sát

Entity `ProctorEvent`.

| Cột | Kiểu | Khoá | Null | Default | Mô tả |
|---|---|---|---|---|---|
| `id` | BIGINT | PK | Không | auto | |
| `submission_id` | BIGINT | FK → `submissions.id` | Không | — | Lượt làm đang giám sát |
| `event_type` | VARCHAR(64) | | Không | — | Loại sự kiện |
| `payload_json` | JSON | | Có | NULL | Payload |
| `created_at` | TIMESTAMP | | Không | now | |

**Ràng buộc:** `fk_pe_submission`

### F.10 `proctor_reports` — Báo cáo rủi ro

Entity `ProctorReport`.

| Cột | Kiểu | Khoá | Null | Default | Mô tả |
|---|---|---|---|---|---|
| `id` | BIGINT | PK | Không | auto | |
| `submission_id` | BIGINT | FK → `submissions.id`, UQ | Không | — | Lượt làm |
| `risk_score` | DECIMAL(5,2) | | Không | — | Điểm rủi ro 0–100 (tổng trọng số `proctor_events`, chặn trần 100); tính lại mỗi khi ghi sự kiện |
| `summary_json` | JSON | | Có | NULL | `{"level":"LOW|MEDIUM|HIGH","counts":{"<event_type>":n}}` |
| `created_at` | TIMESTAMP | | Không | now | |

**Ràng buộc:** `fk_pr_submission`, `uk_pr_submission (submission_id)`

---

## G. Direct Interview

### G.1 `interviews` — Phỏng vấn trực tiếp

Entity `Interview` (kế thừa `BaseEntity`).

| Cột | Kiểu | Khoá | Null | Default | Mô tả |
|---|---|---|---|---|---|
| `id` | BIGINT | PK | Không | auto | |
| `application_id` | BIGINT | FK → `applications.id` | Không | — | Đơn ứng tuyển |
| `interview_type` | VARCHAR(64) | | Không | — | TECHNICAL, HR, BEHAVIORAL… |
| `configuration_json` | JSON | | Có | NULL | V48: rubric, provider, emailTemplate, notes, attachCalendar, rescheduleReason, requestedStart, requestedEnd |
| `mode` | VARCHAR(64) | | Không | — | DIRECT / ONLINE / … |
| `status` | VARCHAR(32) | | Không | `'CREATED'` | `InterviewStatus` |
| `created_at` | TIMESTAMP | | Không | now | |
| `updated_at` | TIMESTAMP | | Không | now on update | |

**Ràng buộc:** `fk_interviews_application`

### G.2 `interview_schedules` — Lịch phỏng vấn

Entity `InterviewSchedule`.

| Cột | Kiểu | Khoá | Null | Default | Mô tả |
|---|---|---|---|---|---|
| `id` | BIGINT | PK | Không | auto | |
| `interview_id` | BIGINT | FK → `interviews.id` | Không | — | Phiên phỏng vấn |
| `scheduled_start` | TIMESTAMP | | Không | — | Bắt đầu |
| `scheduled_end` | TIMESTAMP | | Không | — | Kết thúc |
| `location` | VARCHAR(255) | | Có | NULL | Địa điểm |
| `meeting_url` | VARCHAR(512) | | Có | NULL | Link họp |
| `status` | VARCHAR(32) | | Không | `'PROPOSED'` | `ScheduleStatus`: DRAFT, PROPOSED, CONFIRMED, RESCHEDULE_REQUESTED, CANCELLED, DONE |

**Ràng buộc:** `fk_isched_interview`

### G.3 `interview_participants` — Người tham gia

Entity `InterviewParticipant`. PK kép.

| Cột | Kiểu | Khoá | Null | Default | Mô tả |
|---|---|---|---|---|---|
| `interview_id` | BIGINT | PK, FK → `interviews.id` | Không | — | Phiên |
| `user_id` | BIGINT | PK, FK → `users.id` | Không | — | Người tham gia |
| `participant_role` | VARCHAR(64) | | Không | — | PRIMARY / SECONDARY / OBSERVER… |
| `joined_at` | TIMESTAMP | | Có | NULL | Thời điểm tham gia |

**Ràng buộc:** `fk_ip_interview`, `fk_ip_user`

### G.4 `interview_security_settings` — Cấu hình bảo mật phiên

Entity `InterviewSecuritySetting` (kế thừa `BaseEntity`).

| Cột | Kiểu | Khoá | Null | Default | Mô tả |
|---|---|---|---|---|---|
| `id` | BIGINT | PK | Không | auto | |
| `interview_id` | BIGINT | FK → `interviews.id`, UQ | Không | — | Phiên |
| `camera_required` | BOOLEAN | | Không | FALSE | |
| `microphone_required` | BOOLEAN | | Không | FALSE | |
| `screen_share_required` | BOOLEAN | | Không | FALSE | |
| `fullscreen_required` | BOOLEAN | | Không | FALSE | |
| `browser_restriction` | BOOLEAN | | Không | FALSE | |
| `created_at` | TIMESTAMP | | Không | now | |
| `updated_at` | TIMESTAMP | | Không | now on update | |

**Ràng buộc:** `fk_iss_interview`, `uk_iss_interview (interview_id)`

### G.5 `interview_evaluations` — Đánh giá người phỏng vấn

Entity `InterviewEvaluation`.

| Cột | Kiểu | Khoá | Null | Default | Mô tả |
|---|---|---|---|---|---|
| `id` | BIGINT | PK | Không | auto | |
| `interview_id` | BIGINT | FK → `interviews.id` | Không | — | Phiên |
| `evaluator_id` | BIGINT | FK → `users.id` | Không | — | Người đánh giá |
| `technical_score` | DECIMAL(10,2) | | Có | NULL | |
| `communication_score` | DECIMAL(10,2) | | Có | NULL | |
| `culture_score` | DECIMAL(10,2) | | Có | NULL | |
| `overall_score` | DECIMAL(10,2) | | Có | NULL | |
| `comments` | TEXT | | Có | NULL | |
| `recommendation` | VARCHAR(64) | | Có | NULL | |
| `created_at` | TIMESTAMP | | Không | now | |

**Ràng buộc:** `fk_ie_interview`, `fk_ie_evaluator`

---

## H. AI Interview

### H.1 `ai_interviews` — Phiên phỏng vấn AI

Entity `AiInterview`.

| Cột | Kiểu | Khoá | Null | Default | Mô tả |
|---|---|---|---|---|---|
| `id` | BIGINT | PK | Không | auto | |
| `application_id` | BIGINT | FK → `applications.id` | Không | — | Đơn ứng tuyển |
| `workflow_stage_id` | BIGINT | FK → `recruitment_stages.id` | Có | NULL | Vòng workflow |
| `started_at` | TIMESTAMP | | Có | NULL | |
| `completed_at` | TIMESTAMP | | Có | NULL | |
| `overall_score` | DECIMAL(10,2) | | Có | NULL | Điểm tổng phiên |
| `passing_score_snapshot` | DECIMAL(5,2) | | Có | NULL | Ngưỡng đạt chốt khi bắt đầu (V25) |
| `error_message` | VARCHAR(255) | | Có | NULL | Lỗi đã làm sạch (V25) |
| `config_snapshot_json` | JSON | | Có | NULL | V35. Cấu hình Job chốt khi tạo lần làm; NULL = phiên cũ trước V35 |
| `context_snapshot_json` | JSON | | Có | NULL | V35. Ngữ cảnh Job/Job Skills/CV đã gửi AI khi sinh câu, dùng lại khi chấm |
| `report_json` | JSON | | Có | NULL | V35. Báo cáo: điểm tổng, điểm nhóm năng lực, trọng số đã áp dụng, điểm Job Skill (null = chưa đủ dữ liệu), bằng chứng |
| `attempt_number` | INT | | Không | 1 | V35. Số thứ tự lần làm của application |
| `expires_at` | TIMESTAMP | | Có | NULL | V35. Hạn nộp = min(bắt đầu + thời lượng, `availableUntil`); quá hạn backend tự nộp |
| `screen_recording_url` | VARCHAR(512) | | Có | NULL | V64. URL video quay màn hình phiên phỏng vấn AI lưu trên Cloudinary (theo thư mục tenant) |
| `screen_recording_public_id` | VARCHAR(255) | | Có | NULL | V64. Public ID của video trên Cloudinary |
| `screen_recording_duration_seconds` | INT | | Có | NULL | V64. Thời lượng video quay màn hình (giây) |
| `screen_recording_uploaded_at` | TIMESTAMP | | Có | NULL | V64. Thời điểm lưu metadata video quay màn hình |
| `status` | VARCHAR(32) | | Không | `'CREATED'` | `AiInterviewStatus` |
| `created_at` | TIMESTAMP | | Không | now | |

**Ràng buộc:** `fk_ai_int_application`, `fk_ai_int_stage`; index `idx_ai_interview_expiry (status, expires_at, id)` (V35). Không có UNIQUE trên `application_id`: một application có nhiều lần làm.

### H.2 `ai_questions` — Câu hỏi AI

Entity `AiQuestion`.

| Cột | Kiểu | Khoá | Null | Default | Mô tả |
|---|---|---|---|---|---|
| `id` | BIGINT | PK | Không | auto | |
| `ai_interview_id` | BIGINT | FK → `ai_interviews.id` | Không | — | Phiên |
| `question_text` | TEXT | | Không | — | Nội dung |
| `question_type` | VARCHAR(32) | | Không | — | Loại |
| `question_order` | INT | | Không | 0 | Thứ tự |
| `created_at` | TIMESTAMP | | Không | now | |
| `rubric_json` | JSON | | Có | NULL | V35. Slot kế hoạch: chặng, loại `OPEN`/`MCQ`, nhóm năng lực, Job Skills. Câu hỏi–đáp thêm đáp án mẫu `referenceAnswer` + `keyPoints` (`point`, `target`); câu phiên cũ chỉ có đáp án mẫu, tạo lúc chấm. Chỉ backend giữ, không trả cho candidate |
| `options_json` | JSON | | Có | NULL | V35. 4 lựa chọn của câu trắc nghiệm |
| `correct_option` | INT | | Có | NULL | V35. Chỉ số đáp án đúng 0–3; chỉ backend giữ, không trả cho candidate |
| `explanation` | TEXT | | Có | NULL | V35. Giải thích đáp án trắc nghiệm |

**Ràng buộc:** `fk_ai_q_interview`

### H.3 `ai_answers` — Câu trả lời AI interview

Entity `AiAnswer`.

| Cột | Kiểu | Khoá | Null | Default | Mô tả |
|---|---|---|---|---|---|
| `id` | BIGINT | PK | Không | auto | |
| `ai_question_id` | BIGINT | FK → `ai_questions.id`, UQ | Không | — | Câu hỏi |
| `answer_text` | TEXT | | Có | NULL | Nội dung trả lời |
| `answer_duration` | INT | | Có | NULL | Thời lượng (giây) |
| `speech_metrics_json` | JSON | | Có | NULL | V42: `durationMs`, `voicedMs`, `silenceMs`, `pauseCount`, `responseLatencyMs`; chỉ lưu khi Communication bật Speech Signals, không cộng vào điểm nội dung |
| `answered_at` | TIMESTAMP | | Có | NULL | Thời điểm trả lời |

**Ràng buộc:** `fk_ai_a_question`, `uk_ai_a_question (ai_question_id)`

### H.4 `ai_feedbacks` — Feedback AI theo câu trả lời

Entity `AiFeedback`.

| Cột | Kiểu | Khoá | Null | Default | Mô tả |
|---|---|---|---|---|---|
| `id` | BIGINT | PK | Không | auto | |
| `ai_answer_id` | BIGINT | FK → `ai_answers.id`, UQ | Không | — | Câu trả lời |
| `score` | DECIMAL(10,2) | | Có | NULL | Điểm câu |
| `feedback_text` | TEXT | | Có | NULL | Nhận xét |
| `strengths` | TEXT | | Có | NULL | Điểm mạnh |
| `weaknesses` | TEXT | | Có | NULL | Điểm yếu |
| `created_at` | TIMESTAMP | | Không | now | |
| `evaluation_json` | JSON | | Có | NULL | V35. Điểm 0–100 theo từng nhóm năng lực và Job Skill của câu; câu hỏi–đáp thêm `keyPoints` (điểm + trích dẫn từng ý của đáp án mẫu) và `score` |

**Ràng buộc:** `fk_ai_f_answer`, `uk_ai_f_answer (ai_answer_id)`

### H.5 `ai_interview_logs` — Nhật ký hoạt động AI Interview

Entity `AiInterviewLog`. Bảng chỉ ghi thêm (V26): mỗi bước hệ thống/candidate/recruiter thực hiện trên
một phiên (mời, sinh câu theo lô, bắt đầu, lưu câu trả lời, nộp, chấm theo lô, PASSED/FAILED, đổi trạng thái
đơn, mở Assessment, notification, email, lỗi). `detail` không chứa nội dung câu trả lời hay dữ liệu cá nhân.

| Cột | Kiểu | Khoá | Null | Default | Mô tả |
|---|---|---|---|---|---|
| `id` | BIGINT | PK | Không | auto | |
| `ai_interview_id` | BIGINT | FK → `ai_interviews.id`, IDX | Không | — | Phiên; xoá phiên xoá log (ON DELETE CASCADE) |
| `event` | VARCHAR(64) | | Không | — | Mã sự kiện, ví dụ `INVITED`, `QUESTIONS_BATCH_GENERATED`, `PASSED` |
| `status` | VARCHAR(32) | | Có | NULL | `AiInterviewStatus` của phiên tại thời điểm ghi |
| `detail` | VARCHAR(1000) | | Có | NULL | Mô tả ngắn (số câu, điểm, trạng thái đơn) |
| `created_at` | TIMESTAMP | | Không | now | |

**Ràng buộc:** `fk_ai_log_interview` (ON DELETE CASCADE), index `idx_ai_interview_logs_interview (ai_interview_id, id)`

### H.8 `ai_interview_rag_audits` — Lưu vết đánh giá ngữ nghĩa RAG & Vector DB

Entity `AiInterviewRagAudit` (V60).

| Cột | Kiểu | Khoá | Null | Default | Mô tả |
|---|---|---|---|---|---|
| `id` | BIGINT | PK | Không | auto | Khóa chính |
| `ai_interview_id` | BIGINT | FK → `ai_interviews.id`, IDX | Không | — | Phiên phỏng vấn (ON DELETE CASCADE) |
| `ai_question_id` | BIGINT | FK → `ai_questions.id` | Có | NULL | Câu hỏi liên quan (ON DELETE CASCADE) |
| `candidate_answer` | TEXT | | Có | NULL | Nội dung câu trả lời của ứng viên |
| `similarity_score` | DECIMAL(5, 4) | | Có | NULL | Độ tương đồng Cosine đo được (0.0000 - 1.0000) |
| `threshold_used` | DECIMAL(5, 4) | | Không | 0.6500 | Ngưỡng tương đồng áp dụng (mặc định 0.65) |
| `matched_keypoints_json` | JSON | | Có | NULL | Danh sách các ý chính nói trúng |
| `missing_keypoints_json` | JSON | | Có | NULL | Danh sách các ý chính còn thiếu |
| `created_at` | TIMESTAMP | | Không | now | Thời điểm ghi log |

**Ràng buộc:** `fk_rag_audit_interview` (ON DELETE CASCADE), `fk_rag_audit_question` (ON DELETE CASCADE), index `idx_rag_audit_interview (ai_interview_id)`

---

## I. Notification

### I.1 `notifications` — Thông báo in-app

Entity `Notification`. Từ V50 hỗ trợ dual-actor: đúng một trong hai cột `user_id` hoặc `candidate_id` khác NULL.

| Cột | Kiểu | Khoá | Null | Default | Mô tả |
|---|---|---|---|---|---|
| `id` | BIGINT | PK | Không | auto | |
| `user_id` | BIGINT | FK → `users.id` | Có (từ V50) | NULL | Nhân sự nhận thông báo |
| `candidate_id` | BIGINT | FK → `candidates.id`, IDX | Có (từ V50) | NULL | Ứng viên nhận thông báo (ON DELETE CASCADE) |
| `type` | VARCHAR(64) | | Không | — | Loại |
| `title` | VARCHAR(255) | | Không | — | Tiêu đề |
| `body` | TEXT | | Có | NULL | Nội dung |
| `payload_json` | JSON | | Có | NULL | Payload điều hướng |
| `read_at` | TIMESTAMP | | Có | NULL | NULL = chưa đọc |
| `created_at` | TIMESTAMP | | Không | now | |

**Ràng buộc:** `fk_notif_user`, `fk_notif_candidate` (ON DELETE CASCADE, V50), index `idx_notif_candidate (candidate_id, created_at)` (V50)

### I.2 `email_outbox` — Hàng đợi email

Entity `EmailOutbox`.

| Cột | Kiểu | Khoá | Null | Default | Mô tả |
|---|---|---|---|---|---|
| `id` | BIGINT | PK | Không | auto | |
| `to_email` | VARCHAR(255) | | Không | — | Địa chỉ nhận |
| `subject` | VARCHAR(255) | | Không | — | Tiêu đề |
| `body` | TEXT | | Không | — | Nội dung |
| `status` | VARCHAR(32) | | Không | `'PENDING'` | |
| `attempts` | INT | | Không | 0 | Số lần thử gửi |
| `created_at` | TIMESTAMP | | Không | now | |
| `sent_at` | TIMESTAMP | | Có | NULL | |
| `purpose` | VARCHAR(64) | | Có | NULL | Mục đích: `ASSESSMENT_RESULT`, `ASSESSMENT_INVITATION`, … |
| `reference_key` | VARCHAR(128) | | Có | NULL | V55: khóa idempotent; UNIQUE cùng `purpose` |

**Ràng buộc / index:** `uk_email_outbox_purpose_ref (purpose, reference_key)` (V55)

### I.3 `notification_preferences` — Cài đặt kênh nhận thông báo (V49, mở rộng V50)

Entity `NotificationPreference`. Không có dòng cho một loại nghĩa là người dùng nhận cả web lẫn email. Từ V50 hỗ trợ dual-actor (`user_id` cho nhân sự hoặc `candidate_id` cho ứng viên).

| Cột | Kiểu | Khoá | Null | Default | Mô tả |
|---|---|---|---|---|---|
| `id` | BIGINT | PK | Không | auto | |
| `user_id` | BIGINT | FK → `users.id` | Có (từ V50) | NULL | Nhân sự chủ cài đặt; xóa user thì xóa theo (CASCADE) |
| `candidate_id` | BIGINT | FK → `candidates.id` | Có (từ V50) | NULL | Ứng viên chủ cài đặt; xóa candidate thì xóa theo (CASCADE) |
| `category` | VARCHAR(32) | UQ | Không | — | Enum `NotificationCategory`: `AI_INTERVIEW`, `ASSESSMENT`, `HUMAN_INTERVIEW` |
| `web_enabled` | BOOLEAN | | Không | TRUE | FALSE = không tạo dòng `notifications` cho loại này |
| `email_enabled` | BOOLEAN | | Không | TRUE | FALSE = không gửi/ghi `email_outbox` cho loại này |
| `updated_at` | TIMESTAMP | | Không | now (ON UPDATE) | |

**Ràng buộc:** `fk_notification_preference_user`, `fk_notification_preference_candidate` (ON DELETE CASCADE, V50), `uk_notification_preference_user_category(user_id, category)`, `uk_notification_preference_candidate_category(candidate_id, category)` (V50)

---

## J. Practice

### J.1 `practice_sessions` — Phiên tự luyện

Entity `PracticeSession`.

| Cột | Kiểu | Khoá | Null | Default | Mô tả |
|---|---|---|---|---|---|
| `id` | BIGINT | PK | Không | auto | |
| `candidate_id` | BIGINT | FK → `candidates.id` | Không | — | Ứng viên (V50 đổi đích sang `candidates.id`) |
| `topic` | VARCHAR(255) | | Có | NULL | Chủ đề |
| `started_at` | TIMESTAMP | | Có | NULL | |
| `completed_at` | TIMESTAMP | | Có | NULL | |
| `overall_score` | DECIMAL(10,2) | | Có | NULL | Điểm phiên |
| `status` | VARCHAR(32) | | Không | `'CREATED'` | `PracticeStatus` |
| `created_at` | TIMESTAMP | | Không | now | |

**Ràng buộc:** `fk_ps_candidate` (V50)

### J.2 `practice_answers` — Câu hỏi/trả lời luyện

Entity `PracticeAnswer`.

| Cột | Kiểu | Khoá | Null | Default | Mô tả |
|---|---|---|---|---|---|
| `id` | BIGINT | PK | Không | auto | |
| `session_id` | BIGINT | FK → `practice_sessions.id` | Không | — | Phiên |
| `question_text` | TEXT | | Không | — | Câu hỏi |
| `question_type` | VARCHAR(32) | | Có | NULL | Loại |
| `question_order` | INT | | Có | NULL | Thứ tự |
| `answer_text` | TEXT | | Có | NULL | Trả lời |
| `answer_duration` | INT | | Có | NULL | Thời lượng |
| `audio_url` | VARCHAR(512) | | Có | NULL | File ghi âm |
| `answered_at` | TIMESTAMP | | Có | NULL | |
| `created_at` | TIMESTAMP | | Không | now | |

**Ràng buộc:** `fk_pa_ps`

### J.3 `practice_feedbacks` — Feedback từng câu luyện

Entity `PracticeFeedback`.

| Cột | Kiểu | Khoá | Null | Default | Mô tả |
|---|---|---|---|---|---|
| `id` | BIGINT | PK | Không | auto | |
| `practice_answer_id` | BIGINT | FK → `practice_answers.id` | Không | — | Câu trả lời |
| `score` | DECIMAL(10,2) | | Có | NULL | Điểm |
| `feedback_text` | TEXT | | Có | NULL | Nhận xét |
| `strengths` | TEXT | | Có | NULL | Điểm mạnh |
| `weaknesses` | TEXT | | Có | NULL | Điểm yếu |
| `created_at` | TIMESTAMP | | Không | now | |

**Ràng buộc:** `fk_pf_answer`

---

## J.1 `job_assignments` — Recruiter phụ trách job (V30)

Entity `JobAssignment`.

| Cột | Kiểu | Khoá | Null | Default | Mô tả |
|---|---|---|---|---|---|
| `id` | BIGINT | PK | Không | auto | |
| `job_id` | BIGINT | FK → `jobs.id` | Không | — | Tin tuyển dụng |
| `user_id` | BIGINT | FK → `users.id` | Không | — | Recruiter được giao |
| `assignment_role` | VARCHAR(32) | | Không | — | **Job Role Matrix** (V37): `OWNER` · `COLLABORATOR` · `VIEWER` · `HIRING_MANAGER`. *(Deprecated: `PRIMARY_RECRUITER` → `OWNER`, `CO_RECRUITER` → `COLLABORATOR`)* |
| `can_view` | BOOLEAN | | Không | TRUE | Quyền xem job và ứng viên (V37) |
| `can_edit` | BOOLEAN | | Không | FALSE | Quyền chỉnh sửa nội dung job và pipeline (V37) |
| `assigned_by` | BIGINT | FK → `users.id` | Không | — | Người giao việc |
| `created_at` | TIMESTAMP | | Không | now | |
| `updated_at` | TIMESTAMP | | Không | now on update | |

**Ràng buộc:** `fk_ja_job`, `fk_ja_user`, `fk_ja_assigned_by`, `uk_job_assignments_job_user (job_id, user_id)`, index `idx_job_assignments_user`.

**Business rules (V37):**
- **Phân quyền chi tiết trên từng Job:** Mỗi phân quyền quy định rõ cờ `can_view` (xem) và `can_edit` (sửa).
- `TENANT_ADMIN` / `ADMIN` hoặc Role có tính năng `JOBS_ALL` luôn bypass — xem và quản trị mọi tin tuyển dụng.
- Người tạo tin (`jobs.created_by`) luôn có toàn quyền xem và sửa trên job của mình (không thể gỡ bỏ quyền của người tạo).
- Mỗi job có thể có `OWNER` hoặc gán quyền chi tiết (`can_view`, `can_edit`) cho các nhân viên khác.
- `can_manage_permissions` (quản trị phân quyền trên job) dành cho Admin hoặc Người tạo tin.


## K. Landing Page & Employer Branding

### K.1 `landing_page_settings` — Cấu hình tùy biến Landing Page của Tenant (V32)

Entity `LandingPageSetting` (`com.smarthire.domain.tenant.entity.LandingPageSetting`).

| Cột | Kiểu | Khoá | Null | Default | Mô tả |
|---|---|---|---|---|---|
| `id` | BIGINT | PK | Không | auto | Mã định danh bản ghi |
| `config_json` | JSON | | Không | — | Cấu hình toàn diện: theme, hero, about, benefits, techStack, testimonials, footer, seo |
| `is_published` | BOOLEAN | | Không | `TRUE` | Cờ trạng thái đã xuất bản hay đang là bản nháp |
| `published_at` | TIMESTAMP | | Có | NULL | Thời điểm xuất bản lần cuối |
| `created_at` | TIMESTAMP | | Không | `CURRENT_TIMESTAMP` | Thời điểm tạo |
| `updated_at` | TIMESTAMP | | Không | `CURRENT_TIMESTAMP` | Thời điểm cập nhật cuối |

**Ràng buộc:** Mỗi tenant database chứa 1 bản ghi cấu hình tùy biến duy nhất phục vụ trang Career công khai.

---

## L. Company Email Settings (V50)

### L.1 `company_email_settings` — Cấu hình tài khoản Gmail gửi thư của Tenant (V50)

Entity `CompanyEmailSetting` (`com.smarthire.domain.tenant.entity.CompanyEmailSetting`), kế thừa `BaseEntity`.

| Cột | Kiểu | Khoá | Null | Default | Mô tả |
|---|---|---|---|---|---|
| `id` | BIGINT | PK | Không | auto | Mã định danh bản ghi |
| `provider` | VARCHAR(32) | | Không | `'GMAIL'` | Nhà cung cấp dịch vụ gửi thư |
| `mail_username` | VARCHAR(255) | | Không | — | Địa chỉ Gmail của công ty dùng để gửi thư |
| `mail_password_encrypted` | VARCHAR(512) | | Không | — | Mật khẩu ứng dụng (Google App Password) mã hóa AES-256 GCM |
| `from_name` | VARCHAR(128) | | Có | NULL | Tên người gửi hiển thị (Sender Display Name) |
| `is_active` | BOOLEAN | | Không | `TRUE` | Trạng thái kích hoạt cấu hình |
| `created_at` | TIMESTAMP | | Không | `CURRENT_TIMESTAMP` | Thời điểm tạo |
| `updated_at` | TIMESTAMP | | Không | `CURRENT_TIMESTAMP` | Thời điểm cập nhật cuối |

**Ràng buộc & Nghiệp vụ:**
- Mỗi tenant cấu hình tài khoản Gmail riêng. Mật khẩu ứng dụng 16 ký tự được mã hóa AES-256 GCM bằng `TenantCredentialService` với AAD là `tenantCode`.
- Bắt buộc phải có Gmail được cấu hình thành công thì công ty mới có thể gửi thư mời nhân viên và các email thông báo. Nếu chưa cấu hình, hệ thống sẽ chặn gửi và thông báo yêu cầu cấu hình trên giao diện Company.

---

## M. Candidate Saved Jobs & Job Alerts (V60)

### M.1 `saved_jobs` — Việc làm đã lưu của ứng viên (V60)

Entity `SavedJob`. Mỗi ứng viên có thể lưu một tin tuyển dụng tối đa một lần.

| Cột | Kiểu | Khoá | Null | Mặc định | Ý nghĩa |
|---|---|---|---|---|---|
| `id` | BIGINT | PK | Không | AUTO_INCREMENT | Khoá chính |
| `candidate_id` | BIGINT | FK → `candidates.id`, UQ | Không | — | Ứng viên đã lưu tin (ON DELETE CASCADE) |
| `job_id` | BIGINT | FK → `jobs.id`, UQ, IDX | Không | — | Tin tuyển dụng được lưu (ON DELETE CASCADE) |
| `created_at` | TIMESTAMP | IDX | Không | `CURRENT_TIMESTAMP` | Thời điểm lưu tin |

**Ràng buộc / index:** `fk_saved_jobs_candidate` (ON DELETE CASCADE), `fk_saved_jobs_job` (ON DELETE CASCADE), `uk_saved_jobs_candidate_job (candidate_id, job_id)`, `idx_saved_jobs_candidate (candidate_id, created_at DESC)`, `idx_saved_jobs_job (job_id)`

### M.2 `job_alerts` — Đăng ký nhận thông báo việc làm mới (V60)

Entity `JobAlert`. Lưu bộ lọc tiêu chí nhận thông báo web/email khi doanh nghiệp publish tin tuyển dụng mới phù hợp.

| Cột | Kiểu | Khoá | Null | Mặc định | Ý nghĩa |
|---|---|---|---|---|---|
| `id` | BIGINT | PK | Không | AUTO_INCREMENT | Khoá chính |
| `candidate_id` | BIGINT | FK → `candidates.id`, IDX | Không | — | Ứng viên đăng ký nhận thông báo (ON DELETE CASCADE) |
| `keyword` | VARCHAR(255) | | Có | NULL | Từ khoá tìm kiếm trong tiêu đề/mô tả/kỹ năng |
| `department` | VARCHAR(128) | | Có | NULL | Phòng ban lọc |
| `location` | VARCHAR(255) | | Có | NULL | Địa điểm lọc |
| `work_mode` | VARCHAR(32) | | Có | NULL | Hình thức làm việc (`ONSITE` / `HYBRID` / `REMOTE`) |
| `employment_type` | VARCHAR(32) | | Có | NULL | Loại hình công việc (`FULL_TIME`, v.v.) |
| `web_enabled` | BOOLEAN | | Không | `TRUE` | Bật thông báo in-app (`notifications`) |
| `email_enabled` | BOOLEAN | | Không | `TRUE` | Bật gửi email (`email_outbox`) |
| `active` | BOOLEAN | IDX | Không | `TRUE` | Trạng thái kích hoạt đăng ký |
| `created_at` | TIMESTAMP | | Không | `CURRENT_TIMESTAMP` | Thời điểm tạo |
| `updated_at` | TIMESTAMP | | Không | `CURRENT_TIMESTAMP` | Thời điểm cập nhật cuối |

**Ràng buộc / index:** `fk_job_alerts_candidate` (ON DELETE CASCADE), `idx_job_alerts_candidate (candidate_id)`, `idx_job_alerts_active (active)`

---

## N. Job & Company Knowledge Base RAG (V64)

### N.1 `job_knowledge_documents` — Tài liệu tri thức nội bộ định hướng phỏng vấn & bài test (V64)

Entity `JobKnowledgeDocument`. Lưu trữ metadata và toàn văn tài liệu định hướng phỏng vấn (khung năng lực, coding guidelines, quy chuẩn kiến trúc dự án) của Job hoặc dùng chung toàn công ty.

| Cột | Kiểu | Khoá | Null | Mặc định | Ý nghĩa |
|---|---|---|---|---|---|
| `id` | BIGINT | PK | Không | AUTO_INCREMENT | Khoá chính |
| `job_id` | BIGINT | FK → `jobs.id`, IDX | Có | NULL | Job áp dụng (NULL = áp dụng toàn công ty, ON DELETE CASCADE) |
| `title` | VARCHAR(255) | | Không | — | Tiêu đề tài liệu |
| `file_name` | VARCHAR(255) | | Có | NULL | Tên file gốc tải lên |
| `file_type` | VARCHAR(64) | | Có | NULL | Định dạng MIME file (application/pdf, text/markdown,...) |
| `file_size_bytes` | BIGINT | | Có | NULL | Dung lượng file (bytes) |
| `storage_url` | VARCHAR(1024) | | Có | NULL | Đường dẫn lưu trữ Cloudinary / S3 |
| `raw_text` | MEDIUMTEXT | | Có | NULL | Toàn văn bản trích xuất từ tài liệu |
| `status` | VARCHAR(32) | IDX | Không | `PROCESSED` | Trạng thái xử lý (`PROCESSING`, `PROCESSED`, `ERROR`) |
| `error_message` | TEXT | | Có | NULL | Chi tiết lỗi nếu trích xuất/chunking thất bại |
| `chunk_count` | INT | | Không | `0` | Tổng số đoạn (chunks) đã cắt |
| `created_by` | BIGINT | FK → `users.id` | Không | — | Recruiter / Admin tải lên (ON DELETE CASCADE) |
| `created_at` | TIMESTAMP | | Không | `CURRENT_TIMESTAMP` | Thời điểm tạo |
| `updated_at` | TIMESTAMP | | Không | `CURRENT_TIMESTAMP` | Thời điểm cập nhật cuối |

**Ràng buộc / index:** `fk_knowledge_doc_job` (ON DELETE CASCADE), `fk_knowledge_doc_user` (ON DELETE CASCADE), `idx_knowledge_doc_job (job_id)`, `idx_knowledge_doc_status (status)`

### N.2 `job_knowledge_chunks` — Các đoạn văn bản và Vector Embeddings của tài liệu tri thức (V64)

Entity `JobKnowledgeChunk`. Lưu trữ các đoạn văn bản (~300-500 từ) kèm vector embedding 768 chiều phục vụ Semantic Vector Search (RAG) khi sinh câu hỏi và chấm điểm phỏng vấn.

| Cột | Kiểu | Khoá | Null | Mặc định | Ý nghĩa |
|---|---|---|---|---|---|
| `id` | BIGINT | PK | Không | AUTO_INCREMENT | Khoá chính |
| `document_id` | BIGINT | FK → `job_knowledge_documents.id`, IDX | Không | — | Thuộc tài liệu nào (ON DELETE CASCADE) |
| `job_id` | BIGINT | FK → `jobs.id`, IDX | Có | NULL | Job áp dụng (kế thừa từ tài liệu, ON DELETE CASCADE) |
| `chunk_index` | INT | | Không | — | Thứ tự đoạn trong tài liệu (0, 1, 2...) |
| `chunk_text` | TEXT | | Không | — | Nội dung đoạn trích dẫn kiến thức |
| `embedding_json` | JSON | | Có | NULL | Mảng số thực vector embedding 768 chiều từ Gemini |
| `token_count` | INT | | Có | NULL | Số token ước tính của đoạn |
| `created_at` | TIMESTAMP | | Không | `CURRENT_TIMESTAMP` | Thời điểm tạo |

**Ràng buộc / index:** `fk_knowledge_chunk_doc` (ON DELETE CASCADE), `fk_knowledge_chunk_job` (ON DELETE CASCADE), `idx_knowledge_chunk_doc (document_id)`, `idx_knowledge_chunk_job (job_id)`

## O. Tenant Recruitment Policy (V67)

### O.1 `tenant_recruitment_policies` — Chính sách quy trình tuyển dụng mặc định của Tenant (V67)

Entity `TenantRecruitmentPolicy` (`BaseEntity`). Lưu cấu hình bật/tắt và thứ tự mặc định cho 7 vòng tuyển dụng (`APPLIED`, `SCREENING`, `ASSESSMENT`, `INTERVIEW`, `HUMAN_INTERVIEW`, `OFFER`, `HIRED`) cùng cờ cho phép Recruiter tùy chỉnh riêng trên từng Job.

| Cột | Kiểu | Khoá | Null | Mặc định | Ý nghĩa |
|---|---|---|---|---|---|
| `id` | BIGINT | PK | Không | AUTO_INCREMENT | Khoá chính |
| `stages_json` | JSON | | Không | — | Mảng JSON các đối tượng `{stageCode, sortOrder, active}` theo thứ tự chuẩn |
| `allow_job_override` | TINYINT(1) | | Không | `1` | `1`: cho phép Primary Recruiter/Admin tùy chỉnh `recruitment_stages` riêng cho từng Job; `0`: khóa theo quy trình Tenant |
| `created_at` | TIMESTAMP | | Không | `CURRENT_TIMESTAMP` | Thời điểm tạo |
| `updated_at` | TIMESTAMP | | Không | `CURRENT_TIMESTAMP` | Thời điểm cập nhật cuối |




