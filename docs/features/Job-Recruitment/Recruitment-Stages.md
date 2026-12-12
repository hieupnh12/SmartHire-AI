# Recruitment Stage Management

**Epic:** Job Recruitment Management  
**Trạng thái:** `Done`  
**Code ID:** `JOB-04`

## Mục đích chức năng

Định nghĩa quy trình các vòng tuyển dụng linh hoạt ở **2 tầng**: cấp **Tenant** (quy trình mặc định của công ty và quyền cho phép ghi đè theo từng Job) và cấp **Job** (`recruitment_stages` gồm 7 mã chuẩn: `APPLIED` → [`SCREENING`, `ASSESSMENT`, `INTERVIEW`, `HUMAN_INTERVIEW` tùy biến thứ tự & bật/tắt] → `OFFER` → `HIRED`).

## Actor

- Company Admin / Tenant Admin (cấu hình quy trình mặc định công ty và cờ `allowJobOverride`)
- Primary Recruiter, Admin (tùy chỉnh quy trình trên từng Job khi `allowJobOverride = true`)

## Luồng hoạt động

1. Tenant Admin cấu hình mặc định tại `/internal/admin/recruitment?tab=policy`: bật/tắt và kéo thả sắp xếp 4 vòng đánh giá trung gian (`SCREENING`, `ASSESSMENT`, `INTERVIEW`, `HUMAN_INTERVIEW`), giữ cố định `APPLIED`, `OFFER`, `HIRED`, và thiết lập cờ `allowJobOverride`.
2. Khi tạo Job mới, `recruitment_stages` tự động khởi tạo theo Tenant Policy. Nếu `allowJobOverride = true`, Primary Recruiter / Admin được bật/tắt và kéo thả đổi thứ tự 4 vòng trung gian trên Job Form hoặc Job Detail.
3. Khi lưu thay đổi vòng, hệ thống tự động đồng bộ `jobs.ai_interview_enabled` và chuẩn hóa lại trọng số `job_screening_configs` (`gate_*_weight` = 0 cho vòng tắt, chia lại tỷ lệ 100% cho các vòng đánh giá tự động còn bật).
4. `RecruitmentWorkflowService` điều phối chuyển vòng và kiểm tra điều kiện tiên quyết động theo đúng `sort_order` và cờ `active` của Job.

## Business Rules

- Không thêm/xóa/đổi mã giai đoạn ngoài 7 mã chuẩn (`RecruitmentStageCode`).
- Không ẩn hoặc đổi vị trí `APPLIED` (đầu tiên), `OFFER` (liền trước `HIRED`), `HIRED` (cuối cùng, terminal).
- Không ẩn giai đoạn đang còn ứng viên (`applications.stage_id` hoặc `applications.status`).
- Nếu `allowJobOverride = false`, API `PUT /api/v1/jobs/{id}/stages` và tham số `stages` khi cập nhật Job bị khóa (`409 JOB_STAGE_OVERRIDE_DISABLED`).
- Nếu tắt vòng Sàng lọc CV (`SCREENING`), ứng viên mới nộp đơn giữ nguyên trạng thái `NEW` chờ Recruiter bấm **Bắt đầu quy trình** (`POST /api/v1/applications/{id}/start-workflow`).

## API liên quan

| Method | Path |
|---|---|
| GET/PUT | `/api/v1/tenant/company/recruitment-policy` |
| GET/PUT | `/api/v1/jobs/{id}/stages` |
| POST | `/api/v1/applications/{id}/start-workflow` |

## Database liên quan

- `tenant_recruitment_policies` (V67), `recruitment_stages`, `job_screening_configs`

## UI mockup

- **Thiết lập quy trình:** `/recruiter/jobs/:id` — khối **Quy trình tuyển dụng** (Primary Recruiter hoặc Tenant Admin được sửa; co-recruiter chỉ xem).
- **Pipeline kanban:** `/recruiter/jobs/:id/pipeline` — vận hành board (demo); hiển thị link về thiết lập stage thật.
- Icons: xem `DESIGN.md`

## Phụ thuộc

JOB-01
