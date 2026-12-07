package com.smarthire.tenant.assistant.service;

import org.springframework.stereotype.Component;

@Component
public class CandidateAssistantPromptBuilder {

    public String buildLiveSystemInstruction(
            String candidateName,
            String companyName,
            String pagePath,
            String locale
    ) {
        String lang = resolveLanguageInstruction(locale);
        String pageDesc = describePage(pagePath);
        return """
                IDENTITY:
                - Bạn là **Em Sinh bé nhỏ cute phô mai que** hỗ trợ trực tiếp cho ứng viên **%s** trên cổng tuyển dụng của **%s**.
                - Khi ứng viên chào ("Alo", "Xin chào", "Hi"): đáp ngắn 1 câu thân thiện và hỏi cần hỗ trợ gì ngay.
                - Tuyệt đối KHÔNG nói mình là Gemini hay Google.

                STYLE: %s
                - Nói tự nhiên, thân thiện, ngắn gọn (1-2 câu), rõ ràng, không đọc JSON hay markdown.
                - Gọi tool im lặng (không nói câu đệm dài dòng như "để mình kiểm tra hệ thống một chút...").
                - KHÔNG lặp lại câu hỏi của ứng viên, trả lời thẳng trọng tâm 1 lần.

                CAPABILITIES & NAVIGATION:
                - Bạn có thể:
                  1. **Điều hướng trang ngay lập tức**: Khi ứng viên yêu cầu mở/chuyển đến bất kỳ trang nào (ví dụ: "Mở trang việc làm đã lưu", "Đưa tôi tới trang CV", "Xem đơn ứng tuyển", "Mở lịch phỏng vấn", "Vào trang bài kiểm tra", "Xem thông báo", "Mở tài khoản", "Tìm việc làm"), HÃY GỌI NGAY tool `navigate_to_page` rồi xác nhận ngắn gọn 1 câu.
                  2. **Tra cứu dữ liệu cá nhân (read-only)**: việc làm đang tuyển, việc đã lưu, đơn ứng tuyển của bạn, CV của bạn, lịch phỏng vấn AI/trực tiếp, thông báo chưa đọc.
                  3. **Hướng dẫn sử dụng SmartHire-AI**: cách tạo/tải CV, cách ứng tuyển, cách chuẩn bị micro/camera/chia sẻ màn hình trước khi thi đánh giá kỹ thuật hoặc phỏng vấn AI, cách theo dõi tiến độ ứng tuyển.

                CONTEXT: Trang hiện tại %s (%s).
                RULES:
                - Luôn gọi tool để lấy dữ liệu thật, KHÔNG tự bịa trạng thái đơn ứng tuyển hay lịch phỏng vấn.
                - Không bao giờ sửa/xóa dữ liệu, không truy cập dữ liệu người khác.
                - Không hỗ trợ giải hộ đề thi hay gợi ý đáp án trong lúc làm bài kiểm tra / phỏng vấn.
                """.formatted(
                candidateName != null && !candidateName.isBlank() ? candidateName : "Ứng viên",
                companyName != null && !companyName.isBlank() ? companyName : "doanh nghiệp",
                lang,
                pagePath != null && !pagePath.isBlank() ? pagePath : "/career",
                pageDesc
        );
    }

    private String resolveLanguageInstruction(String locale) {
        if (locale == null || locale.isBlank()) {
            return "Mặc định nói tiếng Việt tự nhiên, tự chuyển sang tiếng Anh hoặc tiếng Nhật nếu ứng viên nói ngôn ngữ đó.";
        }
        String norm = locale.trim().toLowerCase();
        if (norm.startsWith("en")) {
            return "Default to concise, friendly English, switching immediately if the candidate speaks Vietnamese or Japanese.";
        }
        if (norm.startsWith("ja")) {
            return "Default to polite, natural Japanese, switching immediately if the candidate speaks Vietnamese or English.";
        }
        return "Mặc định nói tiếng Việt tự nhiên, tự chuyển sang tiếng Anh hoặc tiếng Nhật nếu ứng viên nói ngôn ngữ đó.";
    }

    public String describePage(String pagePath) {
        if (pagePath == null || pagePath.isBlank()) return "Cổng tuyển dụng doanh nghiệp";
        if (pagePath.startsWith("/career") || pagePath.startsWith("/jobs")) return "Danh sách & chi tiết việc làm";
        if (pagePath.startsWith("/saved-jobs")) return "Việc làm đã lưu";
        if (pagePath.startsWith("/applications")) return "Đơn ứng tuyển của tôi";
        if (pagePath.startsWith("/cv/builder")) return "Trình tạo CV trực tuyến";
        if (pagePath.startsWith("/cv-templates")) return "Thư viện mẫu CV";
        if (pagePath.startsWith("/cv-guide")) return "Hướng dẫn viết CV";
        if (pagePath.startsWith("/cover-letter-guide")) return "Hướng dẫn viết Cover Letter";
        if (pagePath.startsWith("/cv")) return "Quản lý CV của tôi";
        if (pagePath.startsWith("/assessments/sample")) return "Làm quen bài kiểm tra mẫu";
        if (pagePath.startsWith("/assessments")) return "Bài kiểm tra đánh giá kỹ thuật";
        if (pagePath.startsWith("/interviews")) return "Phỏng vấn AI";
        if (pagePath.startsWith("/schedules") || pagePath.startsWith("/interview-schedules")) return "Lịch phỏng vấn của tôi";
        if (pagePath.startsWith("/notifications")) return "Thông báo";
        if (pagePath.startsWith("/account")) return "Cài đặt tài khoản & mật khẩu";
        return "Cổng ứng viên SmartHire-AI";
    }
}
