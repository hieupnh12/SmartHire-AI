# BỘ KHUNG TÀI LIỆU ĐỊNH HƯỚNG PHỎNG VẤN & TRI THỨC NỘI BỘ (RAG KNOWLEDGE TEMPLATE)
> **Mục đích:** Cung cấp tri thức nghiệp vụ, tiêu chuẩn kỹ thuật và tình huống thực tế của công ty để AI Interviewer:
> 1. Sinh bộ câu hỏi phỏng vấn bám sát thực tế dự án (thay vì hỏi lý thuyết chung chung).
> 2. Chấm điểm câu trả lời đối chiếu chuẩn xác theo tiêu chuẩn nội bộ của doanh nghiệp.
>
> **Định dạng hỗ trợ:** File `.pdf`, `.docx`, `.txt`, `.md` hoặc copy-paste trực tiếp vào ô *"Nhập văn bản trực tiếp"*.

---

## PHẦN 1: FORM MẪU ĐIỀN THÔNG TIN (BLANK TEMPLATE)
*(Copy phần này, điền thông tin tương ứng với vị trí tuyển dụng của team bạn và nạp vào hệ thống)*

```markdown
# TÀI LIỆU ĐỊNH HƯỚNG PHỎNG VẤN NỘI BỘ

## 1. THÔNG TIN VỊ TRÍ & BỐI CẢNH DỰ ÁN
- Vị trí tuyển dụng: [Ví dụ: Senior Backend Engineer / Fullstack Developer / DevOps Specialist]
- Cấp bậc (Level): [Ví dụ: Middle, Senior, Lead, Tech Lead]
- Dự án / Sản phẩm: [Tên dự án hoặc mô tả sản phẩm: SaaS, E-commerce, FinTech, ERP...]
- Quy mô hệ thống & Tải trọng thực tế:
  * Số lượng người dùng / giao dịch: [Ví dụ: 50.000 DAU, 1.000 QPS đỉnh điểm...]
  * Yêu cầu SLA / Hiệu năng: [Ví dụ: Response time P99 < 200ms, Uptime 99.9%...]
  * Dữ liệu & Lưu trữ: [Ví dụ: 100M+ records, Database separate per tenant...]

## 2. TECH STACK & TIÊU CHUẨN KIẾN TRÚC BẮT BUỘC
- Ngôn ngữ & Framework chính: [Ví dụ: Java 21, Spring Boot 3.3, Hibernate 6, Vite + React 19...]
- Cơ sở dữ liệu & Caching: [Ví dụ: PostgreSQL (Master), MySQL 8 (Tenant), Redis Cluster...]
- Message Queue & Async Processing: [Ví dụ: RabbitMQ, Apache Kafka, Celery...]
- Kiến trúc hệ thống: [Ví dụ: Microservices, Modular Monolith, Multi-Tenant Database per Tenant, Clean Architecture, DDD...]
- Tiêu chuẩn Coding & Security nội bộ:
  * [Tiêu chuẩn 1: Bắt buộc dùng Controller Advice, ApiResponse chuẩn, không để lộ Entity]
  * [Tiêu chuẩn 2: Mọi câu query DB phải có index, không dùng SELECT *, phân trang bắt buộc]
  * [Tiêu chuẩn 3: Bảo mật OWASP: chống SQL Injection, rate limiting bằng Redis, JWT cách ly Tenant]

## 3. KHUNG NĂNG LỰC TRỌNG TÂM CẦN ĐÁNH GIÁ (COMPETENCY MATRIX)
1. Kỹ năng 1 - [Tên kỹ năng, ví dụ: Xử lý Concurrency & Transaction]:
   * Yêu cầu: Hiểu sâu Pessimistic Locking, Optimistic Locking, Distributed Lock với Redis/Redisson.
2. Kỹ năng 2 - [Tên kỹ năng, ví dụ: Tối ưu hóa Database & Query]:
   * Yêu cầu: Kỹ năng đọc EXPLAIN query plan, xử lý N+1 trong JPA, thiết kế Index phức hợp (Composite Index).
3. Kỹ năng 3 - [Tên kỹ năng, ví dụ: Kiến trúc Async & Hệ thống Phân tán]:
   * Yêu cầu: Thiết kế cơ chế Retry, Idempotent Consumer, Dead Letter Queue (DLQ).
4. Kỹ năng 4 - [Kỹ năng mềm / Văn hóa kỹ thuật]:
   * Yêu cầu: Văn hóa Code Review, tư duy bảo vệ dữ liệu khách hàng, giải quyết xung đột ý kiến kỹ thuật.

## 4. KỊCH BẢN TÌNH HUỐNG THỰC TẾ (REAL-WORLD SCENARIOS / CASE STUDIES)
*AI sẽ dùng các tình huống này để đặt câu hỏi kịch bản thực chiến cho ứng viên:*

- Tình huống 1 (Bài toán nghẽn hiệu năng / Concurrency):
  * Mô tả: [Ví dụ: Hệ thống bị race condition khi 2000 người dùng bấm nộp đơn hoặc tranh chấp voucher cùng một giây dẫn đến số lượng voucher bị âm.]
  * Hướng giải quyết kỳ vọng: [Ứng viên phải nêu được cách dùng Redis Lua script / Distributed Lock hoặc DB Optimistic Lock có retry, không chấp nhận giải pháp synchronized đơn luồng.]

- Tình huống 2 (Bài toán mở rộng kiến trúc / Multi-Tenancy):
  * Mô tả: [Ví dụ: Một tenant lớn có khối lượng dữ liệu đột biến làm chiếm dụng toàn bộ kết nối của HikariCP connection pool, gây ảnh hưởng đến các tenant khác.]
  * Hướng giải quyết kỳ vọng: [Ứng viên nêu giải pháp phân tách pool riêng, dynamic datasource routing, thiết lập max pool size & timeout hợp lý.]

- Tình huống 3 (Sự cố Production):
  * Mô tả: [Ví dụ: Sau khi release phiên bản mới lúc 18h, CPU database tăng vọt lên 100%, hàng đợi RabbitMQ bị dồn ứ hàng chục nghìn message.]
  * Hướng giải quyết kỳ vọng: [Quy trình debug: Kiểm tra log/APM, xác định slow query mới hoặc thiếu index, rollback khẩn cấp nếu cần, xử lý unacknowledged messages trong RabbitMQ.]

## 5. BỘ TIÊU CHÍ CHẤM ĐIỂM & ĐỐI SOÁT (RUBRIC & RED FLAGS)
- Điểm Xuất sắc (9 - 10 điểm):
  * Nắm vững bản chất nguyên lý, đưa ra giải pháp đúng với tech stack của công ty.
  * Phân tích rõ ràng Trade-off (được gì, mất gì về chi phí, tốc độ, tính phức tạp).
  * Chú trọng bảo mật dữ liệu, tính toàn vẹn (data consistency) và khả năng mở rộng.
- Điểm Đạt (7 - 8 điểm):
  * Trả lời đúng trọng tâm kỹ thuật, giải quyết được bài toán chính.
  * Biết cách xử lý ngoại lệ và lỗi thường gặp, tuy nhiên chưa tối ưu sâu về performance.
- Điểm Yếu / Không đạt (< 6 điểm):
  * Trả lời lý thuyết chung chung, không bám sát kịch bản thực tế.
  * Đề xuất các giải pháp nguy hiểm (ví dụ: dùng synchronized trong môi trường đa server, bỏ qua transaction, lưu plain password...).
- CỜ ĐỎ (RED FLAGS - ĐIỂM LIỆT):
  * Thiếu tư duy bảo mật (không validate input, SQL injection).
  * Tư duy bảo thủ, không thừa nhận nhược điểm của công nghệ mình đề xuất.
```

---

## PHẦN 2: BẢN MẪU HOÀN CHỈNH THỰC TẾ (SAMPLE VÍ DỤ ĐIỀN SẴN)
*(Dưới đây là một ví dụ thực tế đã được điền đầy đủ cho vị trí **Senior Backend Engineer** trên nền tảng **SmartHire-AI**. Bạn có thể dùng ngay văn bản này để nạp thử nghiệm)*

```markdown
# TÀI LIỆU ĐỊNH HƯỚNG PHỎNG VẤN NỘI BỘ: SENIOR BACKEND ENGINEER (SMARTHIRE-AI)

## 1. THÔNG TIN VỊ TRÍ & BỐI CẢNH DỰ ÁN
- Vị trí: Senior Java Backend Engineer
- Cấp bậc: Senior (Kinh nghiệm 4+ năm)
- Sản phẩm: SmartHire-AI - Nền tảng tuyển dụng thông minh SaaS Enterprise Multi-Tenant.
- Quy mô kỹ thuật:
  * Phục vụ hàng trăm doanh nghiệp lớn đồng thời, mỗi doanh nghiệp sở hữu một cơ sở dữ liệu riêng biệt (Separate Database per Tenant).
  * Xử lý lượng lớn CV PDF, tính toán matching AI, sinh đề thi & chấm điểm phỏng vấn âm thanh/video thời gian thực.
  * Yêu cầu SLA: API response < 150ms cho các truy vấn dữ liệu chính; hệ thống Worker xử lý bất đồng bộ không bị rò rỉ Tenant Context.

## 2. TECH STACK & TIÊU CHUẨN KIẾN TRÚC BẮT BUỘC
- Backend Core: Java 21 LTS, Spring Boot 3.3.x, Spring Data JPA, Hibernate 6 Multi-Tenancy.
- Cơ sở dữ liệu:
  * Master Database: PostgreSQL (quản lý Landlord, thông tin Workspace, gói cước Subscription).
  * Tenant Databases: MySQL 8 (mỗi công ty 1 database riêng, quản lý Job, CV, Candidate, Interview).
  * Connection Pool: HikariCP quản lý động qua DynamicMultiTenantConnectionProvider.
- Cache & Rate Limiting: Redis (RedisKeys quản lý namespace rõ ràng).
- Hàng đợi bất đồng bộ: RabbitMQ (Queue + Worker Pool, bắt buộc đính kèm header X-Tenant-ID trong message header để cô lập tenant).
- Quy chuẩn thiết kế:
  * Controller mỏng, không chứa business logic; DTO bắt buộc có Bean Validation.
  * Mọi bảng Flyway migration mới phải đi kèm Entity JPA tương ứng (quy ước snake_case).
  * Tuyệt đối không log thông tin nhạy cảm (PII, password, JWT).

## 3. KHUNG NĂNG LỰC TRỌNG TÂM CẦN ĐÁNH GIÁ
1. Khả năng thiết kế Multi-Tenant Architecture (Cô lập dữ liệu doanh nghiệp):
   * Đánh giá cách ứng viên hiểu về TenantContext (ThreadLocal), rủi ro rò rỉ dữ liệu khi tái sử dụng thread pool hoặc async task, và cách xử lý chuyển đổi dynamic datasource.
2. Quản lý Giao dịch & Concurrency (Transaction & Locking):
   * Phân biệt khi nào dùng Optimistic Lock (@Version) vs Pessimistic Lock (SELECT FOR UPDATE).
   * Cơ chế chống Race Condition trong bài toán đặt lịch phỏng vấn và chấm điểm đồng thời.
3. Tối ưu hóa Truy vấn Cơ sở dữ liệu & JPA/Hibernate:
   * Xử lý triệt để bài toán N+1 query (JOIN FETCH, EntityGraph).
   * Kỹ năng phân tích execution plan (EXPLAIN ANALYZE), tối ưu B-Tree index cho các trường lọc theo trạng thái và thời gian.
4. Xử lý Bất đồng bộ & Message Queue:
   * Cách thiết kế Message Consumer đảm bảo tính Idempotency (xử lý trùng lặp message).
   * Chiến lược Retry, Dead Letter Exchange (DLX) khi các worker xử lý AI CV hoặc chấm điểm gặp timeout/lỗi mạng.

## 4. KỊCH BẢN TÌNH HUỐNG THỰC TẾ (CASE STUDIES)
- Tình huống 1 (Rò rỉ dữ liệu giữa các doanh nghiệp - Multi-tenant Isolation Leak):
  * Bài toán: "Trong một dịch vụ async sử dụng @Async hoặc RabbitMQ listener để xử lý bóc tách CV, làm thế nào để đảm bảo worker ghi dữ liệu vào đúng MySQL database của Tenant mà không bị lấy nhầm context của Tenant trước đó?"
  * Kỳ vọng: Ứng viên phải nhắc đến việc propagate Tenant ID qua message header hoặc TaskDecorator, thiết lập TenantContext ở đầu worker execution và BẮT BUỘC phải gọi `TenantContext.clear()` trong khối `finally` để tránh Memory Leak hoặc rò rỉ giữa các thread trong thread pool.

- Tình huống 2 (Xử lý trùng lặp lịch phỏng vấn / Race Condition):
  * Bài toán: "Hai ứng viên cùng lúc xác nhận chọn cùng một khung giờ phỏng vấn còn trống duy nhất của một Interviewer. Hệ thống làm sao để chỉ 1 người thành công và người kia nhận thông báo lịch đã được chọn?"
  * Kỳ vọng: Đề xuất giải pháp dùng Distributed Lock qua Redis (với Redisson / SETNX + TTL) hoặc Database Unique Constraint / Pessimistic Write Lock. Không chấp nhận giải pháp chỉ kiểm tra `if (!isBooked) book()` trong bộ nhớ ứng dụng.

- Tình huống 3 (Xử lý nghẽn hàng đợi chấm điểm AI):
  * Bài toán: "Vào đợt tuyển dụng cao điểm, 500 bài phỏng vấn kết thúc cùng lúc. Hàng đợi RabbitMQ bị ứ đọng, worker xử lý gọi sang mô hình AI mất 5-10s mỗi bài làm cạn kiệt tài nguyên kết nối database."
  * Kỳ vọng: Ứng viên đề xuất giới hạn concurrency của worker listener (prefetch count), áp dụng Circuit Breaker / Rate Limiter khi gọi bên thứ 3, tách riêng connection pool của worker khỏi web API để không làm treo trang web của người dùng khác.

## 5. THANG ĐIỂM ĐÁNH GIÁ & RED FLAGS
- Điểm Cao (8 - 10 điểm):
  * Trả lời có chiều sâu kiến trúc, phân tích rõ được điểm mạnh/điểm yếu của từng phương án.
  * Nhắc đến xử lý lỗi ngoại lệ, dọn dẹp tài nguyên (clean-up in finally), bảo mật thông tin tenant.
  * Tự tin đưa ra giải pháp dựa trên kinh nghiệm thực chiến đã từng gặp sự cố.
- Điểm Trung bình (6 - 7.5 điểm):
  * Nắm được cú pháp Spring Boot và các annotation cơ bản (@Transactional, @Async).
  * Biết cách dùng Redis, RabbitMQ nhưng chưa tính đến các trường hợp biên (edge cases) như mạng chập chờn, duplicate message, thread reuse.
- Điểm Không đạt (< 6 điểm):
  * Chỉ nhắc lại lý thuyết sách vở (nhắc định nghĩa ACID, OOP nhưng không áp dụng được vào tình huống).
  * Đề xuất lưu trữ dữ liệu các công ty chung mà không có cơ chế phân quyền, hoặc đề xuất đồng bộ hóa bằng `synchronized` trong kiến trúc đa server.
- RED FLAGS (LOẠI TRỰC TIẾP):
  * Không nắm được nguyên lý cơ bản về bảo vệ dữ liệu (bỏ qua SQL Injection, Hardcode secret trong code).
  * Thái độ tiêu cực khi thảo luận về giải pháp thay thế.
```
