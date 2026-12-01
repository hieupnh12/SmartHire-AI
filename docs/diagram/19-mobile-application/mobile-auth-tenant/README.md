# 3.19.1 Mobile Authentication, Secure Token & Tenant Selection

## 1. Mục đích và phạm vi
Tài liệu mô tả thiết kế tĩnh (Class Diagram) và tương tác runtime (Sequence Diagram) cho chức năng xác thực, lưu trữ token bảo mật trên thiết bị di động và chọn không gian làm việc (Multi-Tenant Workspace) trong ứng dụng **smarthire-app**.

## 2. Nguồn tham chiếu
- Tài liệu thiết kế hệ thống: `Report4 - Software Design Document` (Mục 3.19.1)
- Kiến trúc Multi-Tenant của dự án: `AGENTS.md`, `X-Tenant-ID` header & JWT authentication

## 3. Actor và thành phần tham gia
- **Candidate:** Ứng viên đăng nhập trên ứng dụng di động.
- **TenantSelectScreen / MobileLoginScreen:** Màn hình chọn công ty/workspace và nhập thông tin đăng nhập.
- **AuthStore & SecureStorageService:** Quản lý trạng thái đăng nhập trong bộ nhớ và lưu trữ an toàn JWT / `tenantCode` vào Keychain (iOS) / Keystore (Android).
- **MobileApiClient:** HTTP client tự động đính kèm `Authorization: Bearer <token>` và `X-Tenant-ID`, đồng thời xử lý tự động làm mới token khi gặp HTTP 401.
- **Backend API (`PublicTenantController`, `TenantAuthController`):** Kiểm tra trạng thái tenant và cấp/làm mới JWT.

## 4. Điều kiện tiên quyết và hậu điều kiện
- **Preconditions:** Ứng dụng có kết nối mạng; tenant tồn tại và đang ở trạng thái `ACTIVE`.
- **Postconditions:** Access/Refresh token và `tenantCode` được lưu an toàn trong SecureStorage; mọi request tiếp theo tự động đính kèm đủ header xác thực và tenant.

## 5. Luồng hoạt động (Sequence Walkthrough)
1. **Bước 1–5:** Ứng viên nhập mã workspace (`tenantCode`), app gọi `GET /api/v1/public/tenants/{code}` để xác nhận tenant hợp lệ và đang `ACTIVE`.
2. **Bước 6–15:** App gửi `POST /api/v1/tenant/auth/login` kèm header `X-Tenant-ID`. Nếu sai thông tin (`alt` đỏ), hiển thị lỗi; nếu thành công (`alt` xanh), lưu `accessToken`, `refreshToken`, `tenantCode` vào `SecureStorage` và chuyển vào màn hình chính.
3. **Bước 16–26 (Refresh tự động):** Khi API trả `401 Unauthorized` do access token hết hạn, `MobileApiClient` đọc `refreshToken` từ `SecureStorage`, gọi `/api/v1/tenant/auth/refresh`, cập nhật token mới và gọi lại request ban đầu (hoặc đăng xuất nếu refresh token cũng hết hạn).

## 6. Giải thích Class Diagram
- **Mobile UI & Navigation (`TenantSelectScreen`, `MobileLoginScreen`):** Thu nhận thao tác chọn tenant và đăng nhập, gọi `MobileAuthService` (association) và cập nhật `AuthStore`.
- **State & Storage (`AuthStore`, `SecureStorageService`):** `AuthStore` giữ trạng thái phiên hiện tại và ủy quyền lưu trữ bền vững cho `SecureStorageService`.
- **Network (`MobileApiClient`, `MobileAuthService`):** `MobileApiClient` đọc token/tenant từ `AuthStore` để gắn header và gọi trực tiếp REST endpoint của Backend (`dependency`).

## 7. Giả định (Assumptions)
- Backend sử dụng chung endpoint `/api/v1/tenant/auth/login`, `/api/v1/tenant/auth/refresh` và `/api/v1/public/tenants/{code}` cho cả Web và Mobile.
- Trạng thái review: `Source complete — awaiting rendering decision`

