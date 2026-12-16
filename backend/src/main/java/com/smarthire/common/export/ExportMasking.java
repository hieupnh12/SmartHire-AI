package com.smarthire.common.export;

/**
 * Shared PII masking helpers for exported reports.
 */
public final class ExportMasking {
    private ExportMasking() {}

    public static String maskEmail(String email, boolean fullMask, String fullMaskLabel) {
        if (fullMask || email == null || email.isBlank()) {
            return fullMaskLabel;
        }
        int at = email.indexOf('@');
        if (at <= 1) {
            return "***" + (at >= 0 ? email.substring(at) : "");
        }
        return email.charAt(0) + "***" + email.substring(at);
    }
}

