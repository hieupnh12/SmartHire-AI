# 3.19.5 Mobile AI Practice / Interview & Device Permissions

## 1. Mục đích và phạm vi
Mô tả thiết kế lớp và luồng tương tác cho chức năng luyện phỏng vấn AI / phỏng vấn trực tuyến trên di động, trọng tâm vào việc kiểm tra quyền thiết bị (Microphone, Camera), thu âm và truyền dữ liệu giọng nói để hiển thị transcript trực tiếp trong **smarthire-app**.

## 2. Nguồn tham chiếu
- Tài liệu thiết kế hệ thống: `Report4 - Software Design Document` (Mục 3.19.5)
- Thiết kế Voice WebSocket của Backend: `InterviewVoiceWebSocketHandler`, `InterviewVoiceTickets`

## 3. Actor và thành phần tham gia
- **Candidate:** Ứng viên thực hiện phỏng vấn AI / luyện tập trên điện thoại.
- **AiPracticeScreen / LiveInterviewScreen:** Giao diện phòng phỏng vấn trên di động, hiển thị câu hỏi AI và live transcript.
- **DevicePermissionGuard:** Kiểm tra và xin quyền Microphone/Camera của hệ điều hành; cung cấp fallback mở Settings nếu bị từ chối.
- **MobileAudioRecorder:** Thu âm thanh từ micro thiết bị theo chunk hoặc file.
- **MobileVoiceClient & Backend Voice/STT Service:** Kết nối WebSocket qua voice ticket, truyền audio để nhận diện giọng nói (STT) và nhận phản hồi câu hỏi tiếp theo.

## 4. Điều kiện tiên quyết và hậu điều kiện
- **Preconditions:** Ứng viên đã đăng nhập hợp lệ vào phiên phỏng vấn/luyện tập; thiết bị có micro (và camera nếu là Live Interview).
- **Postconditions:** Quyền thiết bị được xác nhận trước khi tính giờ; âm thanh được truyền qua WebSocket và transcript hiển thị trực tiếp trên màn hình.

## 5. Luồng hoạt động (Sequence Walkthrough)
1. **Bước 1–5 (Kiểm tra quyền thiết bị):** Khi ứng viên bấm bắt đầu, `DevicePermissionGuard` kiểm tra quyền Microphone (và Camera nếu là phòng Live). Nếu bị từ chối (`alt` đỏ), màn hình hiển thị thông báo hướng dẫn mở Cài đặt hệ thống để cấp quyền.
2. **Bước 6–14 (Kết nối & Live Transcript):** Sau khi được cấp quyền (`alt` xanh), `MobileVoiceClient` xin voice ticket và mở WebSocket tới Backend. Trong lúc ứng viên nói (`loop`), `MobileAudioRecorder` gửi audio chunk lên Backend STT và nhận lại transcript từng phần để hiển thị ngay trên màn hình.
3. **Bước 15–19 (Kết thúc lượt nói):** Khi ứng viên hoàn thành câu trả lời, recorder dừng thu, Backend chốt lượt nói và trả về câu hỏi AI tiếp theo.

## 6. Giải thích Class Diagram
- `AiPracticeScreen` và `LiveInterviewScreen` đều dùng `DevicePermissionGuard` để kiểm tra quyền phần cứng trước khi kích hoạt `MobileAudioRecorder` và `MobileVoiceClient`.
- `MobileVoiceClient` giao tiếp trực tiếp với `InterviewVoiceBackend` qua REST (lấy ticket) và WebSocket (truyền audio/transcript).

## 7. Giả định (Assumptions)
- Mobile sử dụng chung cơ chế voice ticket & WebSocket STT của Backend như Web client.
- Trạng thái review: `Source complete — awaiting rendering decision`

