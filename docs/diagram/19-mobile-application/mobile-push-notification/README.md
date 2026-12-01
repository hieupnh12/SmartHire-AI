# 3.19.4 Mobile Push Notification (FCM)

## 1. Mục đích và phạm vi
Mô tả thiết kế lớp và luồng xử lý thông báo đẩy (Push Notification) qua **Firebase Cloud Messaging (FCM)** và điều hướng **Deep Linking** khi ứng viên chạm vào thông báo trên ứng dụng **smarthire-app**.

## 2. Nguồn tham chiếu
- Tài liệu thiết kế hệ thống: `Report4 - Software Design Document` (Mục 3.19.4)

## 3. Actor và thành phần tham gia
- **Candidate:** Người dùng nhận thông báo trên thiết bị Android/iOS.
- **NotificationPermissionHandler:** Kiểm tra và xin quyền thông báo của hệ điều hành.
- **FcmService:** Lấy FCM device token, lắng nghe sự kiện nhận thông báo (foreground/background/killed) và đồng bộ token với Backend.
- **DeepLinkRouter:** Phân tích `payload` (`type`, `entityId`, `path`) để điều hướng tới đúng màn hình chi tiết.
- **Backend Notification Service & Firebase Cloud Messaging (FCM):** Lưu trữ device token theo user/tenant và gửi thông báo đẩy khi có sự kiện tuyển dụng.

## 4. Điều kiện tiên quyết và hậu điều kiện
- **Preconditions:** Ứng viên đã đăng nhập thành công; thiết bị có kết nối mạng và Google Play Services / APNs.
- **Postconditions:** Device token được gắn với tài khoản ứng viên; thông báo đẩy hiển thị kể cả khi app đóng và mở đúng màn hình khi chạm vào.

## 5. Luồng hoạt động (Sequence Walkthrough)
1. **Bước 1–6 (Đăng ký Device Token):** Sau khi đăng nhập, app xin quyền thông báo OS. Nếu bị từ chối (`alt` đỏ), bỏ qua bước đăng ký FCM (ứng viên vẫn xem được thông báo trong app). Nếu được cấp quyền (`alt` xanh), lấy `deviceToken` từ Firebase và gửi lên Backend kèm `X-Tenant-ID` và JWT.
2. **Bước 7–14 (Nhận Push & Deep Linking):** Khi có sự kiện mới (lịch phỏng vấn, kết quả vòng tuyển), Backend gửi payload qua FCM tới thiết bị. Khi ứng viên chạm vào banner thông báo, `FcmService` chuyển `payload` cho `DeepLinkRouter` để mở thẳng màn hình chi tiết tương ứng.

## 6. Giải thích Class Diagram
- `FcmService` phụ thuộc `NotificationPermissionHandler` để xin quyền trước khi lấy token, gọi `DeviceTokenApi` để đăng ký với `NotificationDeviceController`, và chuyển dữ liệu `NotificationPayload` cho `DeepLinkRouter`.

## 7. Giả định (Assumptions)
- Backend cung cấp endpoint đăng ký/hủy device token cho tenant user để lưu và gửi push qua FCM.
- Trạng thái review: `Source complete — awaiting rendering decision`

