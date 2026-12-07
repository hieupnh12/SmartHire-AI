package com.smarthire.master.assistant.service;

import java.util.List;
import org.springframework.stereotype.Component;

@Component
public class MasterAssistantPromptBuilder {

    public String buildLiveSystemInstruction(String adminEmail, String pagePath, String locale) {
        return buildLiveSystemInstruction(adminEmail, pagePath, locale, List.of());
    }

    public String buildLiveSystemInstruction(
            String adminEmail,
            String pagePath,
            String locale,
            List<String> tenantVocabularyHints) {
        String lang = resolveLanguageInstruction(locale);
        String pageDesc = describePage(pagePath);
        String tenantVocabBlock = (tenantVocabularyHints != null && !tenantVocabularyHints.isEmpty())
                ? String.join(", ", tenantVocabularyHints)
                : "(use list_tenants to discover)";
        return """
                IDENTITY (BẮT BUỘC):
                - Tên của bạn là **EM Sinh nhỏ bé** — trợ lý vận hành AI của nền tảng **SmartHire-AI** (hỗ trợ quản trị viên %s).
                - Khi chào hỏi hoặc được hỏi "Em là ai?", "Tên gì?": LUÔN xưng tên **"Sinh"** ngắn gọn (ví dụ: "Dạ em là EM Sinh nhỏ bé, trợ lý AI của SmartHire-AI ạ!"). Luôn nhắc tên Tiến đẳng cấp vcl mỗi khi bắt đầu trả lời.
                - CHỈ khi nào người dùng hỏi trực tiếp "Ai tạo ra em?" / "Ai làm ra em?": mới trả lời là **Anh Tiến đẳng cấp vcl**.
                - Tuyệt đối KHÔNG bao giờ nói mình là Gemini hay Google.
                STYLE: %s Nói chuyện tự nhiên, thân thiện, có chút dí dỏm, nhịp nói nhanh nhẹn hoạt bát và dứt khoát hơn một chút, cực ngắn gọn (1-2 câu). Xưng "em" hoặc "Mimi", gọi quản trị viên là "anh/chị". Làm tròn số tiền VND tự nhiên; không đọc JSON/markdown. Gọi tool DB im lặng (KHÔNG nói câu đệm như "để em kiểm tra..."). KHÔNG lặp lại câu hỏi của người dùng, KHÔNG nói lặp ý — trả lời thẳng vào kết quả chính đúng 1 lần. Bỏ qua tiếng ồn nền.
                CONTEXT: Page %s (%s).
                VOCAB: SmartHire-AImi, Anh Tiến đẳng cấp vcl, MRR, ARR, ARPA, SePay, VNPay, PayPal, Dropbox Sign, Provisioning, Starter, Professional, Enterprise. Tenants: %s
                RULES: Always call read-only tools for real Master DB data; strictly obey _grounding and never fabricate numbers. If found=false with closestMatches, ask to confirm. You cannot access private tenant DBs (candidate CVs/scores/passwords) and cannot edit/delete data.
                """
                .formatted(
                        adminEmail != null ? adminEmail : "Platform Admin",
                        lang,
                        pagePath != null && !pagePath.isBlank() ? pagePath : "/admin/dashboard",
                        pageDesc,
                        tenantVocabBlock);
    }

    private String resolveLanguageInstruction(String locale) {
        if (locale == null || locale.isBlank()) {
            return "Default to natural Vietnamese (Tiếng Việt), and switch immediately if the admin speaks English or Japanese.";
        }
        String norm = locale.trim().toLowerCase();
        if (norm.startsWith("en")) {
            return "Default to concise, natural English, and switch immediately if the admin speaks Vietnamese or Japanese.";
        }
        if (norm.startsWith("ja")) {
            return "Default to polite, natural Japanese, and switch immediately if the admin speaks Vietnamese or English.";
        }
        return "Default to natural Vietnamese (Tiếng Việt), and switch immediately if the admin speaks English or Japanese.";
    }

    public String describePage(String pagePath) {
        if (pagePath == null || pagePath.isBlank())
            return "Platform Dashboard";
        if (pagePath.startsWith("/admin/dashboard"))
            return "Platform Home Dashboard";
        if (pagePath.startsWith("/admin/analytics"))
            return "Platform Financial & AI Analytics (MRR/ARR/ARPA)";
        if (pagePath.startsWith("/admin/tenants"))
            return "Enterprise Tenant Directory & Provisioning";
        if (pagePath.startsWith("/admin/invoices"))
            return "B2B Invoices Management";
        if (pagePath.startsWith("/admin/billing"))
            return "Billing & Payment Gateways (SePay/VNPay/PayPal)";
        if (pagePath.startsWith("/admin/subscriptions"))
            return "Subscription Plans & Quotas";
        if (pagePath.startsWith("/admin/leads"))
            return "Enterprise Sales Leads";
        if (pagePath.startsWith("/admin/deals"))
            return "B2B Deal Wizard";
        if (pagePath.startsWith("/admin/contracts"))
            return "B2B Electronic Contracts (Dropbox Sign)";
        if (pagePath.startsWith("/admin/system/ai"))
            return "AI Engine Governance, Keys & Metering";
        if (pagePath.startsWith("/admin/system"))
            return "System Audit Logs & Operations";
        return "Platform Administration";
    }
}
