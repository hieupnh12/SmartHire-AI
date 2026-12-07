# Thư mục Xuất File SQL — SmartHire-AI Database

Thư mục này chứa các file SQL hợp nhất (consolidated) được xuất từ toàn bộ pipeline Flyway migrations của hệ thống SmartHire-AI, phục vụ cho việc:
1. Cài đặt nhanh Database dưới môi trường Local/Staging/Production mà không cần chạy lẻ từng file Flyway.
2. Kiểm tra schema toàn diện cho DBA, DevOps và Developers.
3. Backup/Restore hoặc đối chiếu cấu trúc bảng.

---

## 1. Danh sách file SQL được xuất

| Tên file | Hệ quản trị CSDL | Mô tả | Nguồn gốc |
|---|---|---|---|
| [`01_master_database_postgresql.sql`](01_master_database_postgresql.sql) | **PostgreSQL 16+** | Toàn bộ schema, index, bảng AI registry, hợp đồng B2B, thanh toán và seeds gói dịch vụ của Master DB (`smarthire_master`). | Hợp nhất 40 migrations (`V1` → `V41`) từ `backend/src/main/resources/db/migration/master/` |
| [`02_tenant_database_mysql.sql`](02_tenant_database_mysql.sql) | **MySQL 8.4+** | Toàn bộ 75 bảng nghiệp vụ tuyển dụng (Users, Candidates, Jobs, CV Screening, Assessments, AI Interviews, Proctoring, Human Interview, Notifications). | Hợp nhất 56 migrations (`V1` → `V63`) từ `backend/src/main/resources/db/migration/tenant/` |

---

## 2. Hướng dẫn chạy & khởi tạo CSDL

### A. Khởi tạo Master Database (PostgreSQL)

```bash
# 1. Tạo database trên PostgreSQL (nếu chưa có)
psql -U postgres -h localhost -p 5432 -c "CREATE DATABASE smarthire_master;"

# 2. Thực thi file SQL hợp nhất
psql -U postgres -h localhost -p 5432 -d smarthire_master -f docs/database/export/01_master_database_postgresql.sql
```

*(Lưu ý: Master DB có sử dụng extension `vector` cho tính năng RAG Evaluation. Đảm bảo PostgreSQL đã cài đặt extension `pgvector` nếu sử dụng tính năng này).*

---

### B. Khởi tạo Tenant Database (MySQL)

Hệ thống SmartHire-AI dùng kiến trúc **Separate Database per Tenant**. Mỗi doanh nghiệp có 1 DB riêng với định dạng `smarthire_tenant_<tenant_code>` (ví dụ: `smarthire_tenant_acme` hoặc `smarthire_tenant_ttqt`).

```bash
# 1. Tạo database riêng cho tenant trên MySQL
mysql -u root -p -h 127.0.0.1 -P 3306 -e "CREATE DATABASE IF NOT EXISTS \`smarthire_tenant_sample\` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;"

# 2. Thực thi file SQL hợp nhất vào database vừa tạo
mysql -u root -p -h 127.0.0.1 -P 3306 --default-character-set=utf8mb4 smarthire_tenant_sample < docs/database/export/02_tenant_database_mysql.sql
```

---

## 3. Kiến trúc Database tổng quan

- **Chi tiết bảng & thuộc tính:** Xem [`docs/database/DATA_DICTIONARY_MASTER.md`](../DATA_DICTIONARY_MASTER.md) và [`docs/database/DATA_DICTIONARY_TENANT.md`](../DATA_DICTIONARY_TENANT.md).
- **Sơ đồ ERD & Nguyên tắc nghiệp vụ:** Xem [`docs/database/README.md`](../README.md).
