package com.smarthire.common.export;

import java.time.Instant;
import java.time.ZoneId;
import java.time.format.DateTimeFormatter;

/**
 * Shared formatting and formula-injection protection helpers for tabular exports.
 */
final class SpreadsheetSanitizer {
    static final DateTimeFormatter TIMESTAMP_FMT =
            DateTimeFormatter.ofPattern("yyyy-MM-dd HH:mm").withZone(ZoneId.of("Asia/Ho_Chi_Minh"));

    private SpreadsheetSanitizer() {}

    static String formatTimestamp(Instant instant) {
        return instant == null ? "" : TIMESTAMP_FMT.format(instant);
    }

    static String neutralizeFormula(String input) {
        if (input == null || input.isEmpty()) return "";
        char first = input.charAt(0);
        if ((first == '=' || first == '+' || first == '@' || first == '\t' || first == '\r')
                || (first == '-' && !isNumericLiteral(input))) {
            return "'" + input;
        }
        return input;
    }

    private static boolean isNumericLiteral(String s) {
        try {
            Double.parseDouble(s);
            return true;
        } catch (NumberFormatException ex) {
            return false;
        }
    }
}

