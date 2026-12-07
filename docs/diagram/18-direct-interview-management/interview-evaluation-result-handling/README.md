# FE18-F03 — Human Interview Evaluation & Hiring Decision Finalization

- **Feature:** `18 / direct-interview-management` (Human Interview Management)
- **Function:** `interview-evaluation-result-handling`
- **Góc nhìn:** Application Design (Thiết kế chi tiết theo mã nguồn thực tế)
- **Trạng thái:** `Complete`

---

## 1. Mục đích và phạm vi

Thành viên trong hội đồng phỏng vấn (Panel Interviewers) nhập bảng điểm đánh giá (Scorecard) cho ứng viên theo 3 trụ cột kỹ năng: **Technical** (chuyên môn), **Communication** (giao tiếp), và **Culture** (văn hóa phù hợp). Hệ thống tự động tính điểm tổng quát (`overallScore`). Đặc biệt, nếu người chấm là **Lead Interviewer**, họ có quyền kích hoạt cờ `finalizeDecision` để hệ thống tự động cập nhật trạng thái đơn ứng tuyển (`Application`) sang **`OFFER`** (nếu đạt) hoặc **`REJECTED`** (nếu trượt).

### Trong phạm vi
- `POST /api/v1/interviews/{id}/evaluations`: Chấm điểm đánh giá và chốt quyết định tuyển dụng.
- `GET /api/v1/interviews/{id}`: Xem chi tiết thông tin phỏng vấn và các bảng điểm đã chấm.
- Phân quyền hội đồng: `LEAD`, `CO_INTERVIEWER`, `NOTE_TAKER`.
- Tự động đóng lịch (`ScheduleStatus.DONE`) và chuyển trạng thái phỏng vấn (`InterviewStatus.EVALUATED`).
- Chuyển trạng thái đơn ứng tuyển (`ApplicationStatus.OFFER` / `REJECTED`) qua `ApplicantService`.

### Ngoài phạm vi
- Lên lịch phỏng vấn ban đầu (`save` / `availability` - F02).
- Luồng phỏng vấn AI (`AiInterview` - FE-07 / FE-08).
- Gửi email thông báo Offer chính thức (WF-03).

---

## 2. Nguồn tài liệu và mã nguồn đã đối chiếu

- **Controller:** `backend/src/main/java/com/smarthire/tenant/interview/controller/InterviewController.java` (`evaluate` endpoint).
- **Service:** `backend/src/main/java/com/smarthire/tenant/interview/service/InterviewService.java` (dòng 290–330).
- **Service liên kết:** `backend/src/main/java/com/smarthire/tenant/applicant/service/ApplicantService.java`.
- **DTOs:** `backend/src/main/java/com/smarthire/tenant/interview/dto/HumanInterviewModels.java` (`EvaluationRequest`, `InterviewView`, `EvaluationView`, `ParticipantView`).
- **Domain Entities:**
  - `backend/src/main/java/com/smarthire/domain/tenant/entity/Interview.java`
  - `backend/src/main/java/com/smarthire/domain/tenant/entity/InterviewSchedule.java`
  - `backend/src/main/java/com/smarthire/domain/tenant/entity/InterviewParticipant.java`
  - `backend/src/main/java/com/smarthire/domain/tenant/entity/InterviewEvaluation.java`
  - `backend/src/main/java/com/smarthire/domain/tenant/entity/Application.java`
- **Flyway Migrations:** Schema các bảng `interviews`, `interview_schedules`, `interview_participants`, `interview_evaluations`, `applications` trong Dedicated Tenant DB.

---

## 3. Actor, điều kiện và kết quả

- **Actor:** 
  - `LEAD`: Trưởng hội đồng, có quyền chấm điểm và chốt quyết định tuyển dụng cuối cùng.
  - `CO_INTERVIEWER`: Người cùng phỏng vấn, có quyền chấm điểm nhưng không được chốt quyết định đơn ứng tuyển.
  - `NOTE_TAKER`: Người ghi chú, không được phép chấm điểm (bị chặn 403 Forbidden).
  - `CANDIDATE`: Ứng viên tuyệt đối không được gọi endpoint này (403 Forbidden).
- **Tiền điều kiện:** 
  - Người dùng đã xác thực với vai trò nhân sự hợp lệ.
  - Cuộc phỏng vấn phải ở trạng thái hợp lệ (không phải `DRAFT` hoặc `CANCELLED`).
  - Buổi phỏng vấn đã bắt đầu: `s.scheduledStart <= now()` (Scorecard chỉ mở từ khi bắt đầu cuộc gọi phỏng vấn trở đi).
- **Hậu điều kiện:**
  - Bản ghi `InterviewEvaluation` được tạo mới hoặc cập nhật điểm số, nhận xét và recommendation.
  - Nếu hết giờ hoặc có finalize: `InterviewSchedule` chuyển `DONE`, `Interview` chuyển `EVALUATED`.
  - Nếu `finalizeDecision = true`: Đơn ứng tuyển `Application` tự động chuyển trạng thái `OFFER` hoặc `REJECTED`.

---

## 4. Giải thích chi tiết Sequence Diagram

1. **Gửi đánh giá (Bước 1–2):** Evaluator nhập điểm chuyên môn, giao tiếp, văn hóa, nhận xét minh chứng bắt buộc, đề xuất (`HIRE`, `STRONG_HIRE`, `NO_HIRE`, `STRONG_NO_HIRE`) và tùy chọn `finalizeDecision`.
2. **Xác thực & Tenant Isolation (Bước 3–5):** `TenantWebInterceptor` trích xuất `X-Tenant-ID` từ header, nạp vào `TenantContext` của luồng xử lý và kiểm tra quyền cơ bản. Ứng viên gọi API sẽ bị từ chối ngay lập tức (401/403).
3. **Kiểm tra trạng thái & Thời gian (Bước 6–9):** `InterviewService` nạp buổi phỏng vấn và lịch hẹn từ cơ sở dữ liệu. Nếu lịch ở trạng thái nháp, đã hủy, hoặc chưa đến giờ bắt đầu phỏng vấn, hệ thống trả về lỗi 400 Bad Request ("Scorecard opens when interview starts").
4. **Kiểm tra phân công Hội đồng (Bước 10–12):** Nạp danh sách `InterviewParticipant`. Nếu người gọi không có tên trong hội đồng hoặc có vai trò là `NOTE_TAKER`, hệ thống chặn với mã lỗi 403 Forbidden.
5. **Kiểm tra quyền Lead (Bước 13–15):** Nếu cờ `finalizeDecision` được bật, hệ thống kiểm tra người chấm có phải vai trò `LEAD` hay không. Người không phải Lead sẽ bị chặn với mã 403 Forbidden ("Chỉ Lead Interviewer được ra quyết định").
6. **Tính điểm & Lưu trữ (Bước 16–19):** Điểm tổng quát được tính tự động theo công thức trung bình cộng: `(technicalScore + communicationScore + cultureScore) / 3`. Lưu hoặc cập nhật `InterviewEvaluation`.
7. **Đóng lịch phỏng vấn (Bước 20–21):** Nếu đã finalize hoặc thời gian hiện tại đã vượt qua `scheduledEnd`, lịch hẹn chuyển sang `DONE` và phỏng vấn chuyển sang `EVALUATED`.
8. **Chốt kết quả Đơn ứng tuyển (Bước 22–24):** Khi Lead bật finalize, Service gọi sang `ApplicantService.changeStatus()` để cập nhật `Application.status`:
   - Đề xuất `HIRE` hoặc `STRONG_HIRE`: chuyển thành **`OFFER`**.
   - Đề xuất `NO_HIRE` hoặc `STRONG_NO_HIRE`: chuyển thành **`REJECTED`**.
9. **Trả kết quả & Dọn dẹp Context (Bước 25–28):** Ánh xạ sang `InterviewView` và trả về mã HTTP 200 OK. Luồng `finally` dọn dẹp `TenantContext.clear()`.

---

## 5. Giải thích chi tiết Class Diagram

### Phân tầng kiến trúc
- **Controller Layer:** `InterviewController` tiếp nhận request, ủy nhiệm xử lý nghiệp vụ cho `InterviewService`.
- **DTO Layer:** `HumanInterviewModels` chứa các bản ghi (Java records) chuẩn hóa:
  - `EvaluationRequest`: DTO đầu vào đóng gói 3 đầu điểm, nhận xét, đề xuất và cờ chốt kết quả.
  - `InterviewView`, `EvaluationView`, `ParticipantView`: DTO đầu ra phục vụ hiển thị chi tiết mà không làm lộ các thuộc tính nhạy cảm của Entity.
- **Service Layer:** 
  - `InterviewService`: Nắm giữ toàn bộ nghiệp vụ kiểm tra quyền, tính điểm và cập nhật trạng thái.
  - `ApplicantService`: Xử lý chuyển đổi trạng thái của đơn ứng tuyển (`ApplicationStatus`).
  - `HumanInterviewMapper`: Ánh xạ an toàn từ Entity sang DTO.
- **Repository Layer:** Các interface Spring Data JPA thực hiện thao tác trên cơ sở dữ liệu Tenant.
- **Domain Entity Layer:** Các thực thể JPA khớp 100% với schema cơ sở dữ liệu: `Interview`, `InterviewSchedule`, `InterviewParticipant`, `InterviewEvaluation`, `Application`, `User`.
- **Infrastructure:** `TenantMySQL` đại diện cho cơ sở dữ liệu riêng biệt của từng doanh nghiệp (*Dedicated Tenant DB*), được định tuyến thông qua `TenantContext`.

### Quan hệ giữa các thành phần (UML Relationships)
- `InterviewController --> InterviewService`: Association / Dependency (`delegates >`).
- `InterviewService --> ApplicantService`: Dependency (`triggers status change >`).
- `Interview "1" *-- "0..*" InterviewSchedule`: Composition — Lịch hẹn gắn chặt với vòng đời cuộc phỏng vấn.
- `Interview "1" *-- "1..*" InterviewParticipant`: Composition — Một cuộc phỏng vấn bắt buộc có ít nhất một người tham gia.
- `Interview "1" *-- "0..*" InterviewEvaluation`: Composition — Bảng điểm đánh giá thuộc sở hữu của cuộc phỏng vấn.
- `Interview "0..*" --> "1" Application`: Association — Cuộc phỏng vấn được tổ chức cho một đơn ứng tuyển cụ thể.
- `InterviewEvaluation "0..*" --> "1" User`: Association — Bảng điểm được ghi nhận cho người chấm cụ thể.

---

## 6. Bảo mật và Multi-Tenancy

- **Database-per-Tenant Isolation:** Toàn bộ truy vấn phỏng vấn và đánh giá được thực hiện trên cơ sở dữ liệu độc lập của doanh nghiệp tương ứng.
- **Role-based Access Control (RBAC):** Chặn ứng viên xem hoặc chỉnh sửa bảng điểm nội bộ.
- **Fine-grained Panel Authorization:** Phân quyền theo vai trò cụ thể trong từng buổi phỏng vấn (`LEAD` vs `CO_INTERVIEWER` vs `NOTE_TAKER`).

---

## 7. Kết quả kết xuất ảnh (Rendered Artifacts)

- `class-diagram.png`: Ảnh PNG độ phân giải cao 300 DPI của Class Diagram.
- `sequence-diagram.png`: Ảnh PNG độ phân giải cao 300 DPI của Sequence Diagram.
