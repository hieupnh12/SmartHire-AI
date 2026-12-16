package com.smarthire.common.export;

import java.io.ByteArrayOutputStream;
import java.math.BigDecimal;
import java.nio.charset.StandardCharsets;
import java.time.Instant;
import java.util.List;

/**
 * Writes RFC 4180 CSV files prefixed with UTF-8 BOM for clean Vietnamese rendering in Excel.
 */
public final class CsvExportWriter {
    private static final byte[] UTF8_BOM = new byte[] {(byte) 0xEF, (byte) 0xBB, (byte) 0xBF};

    private CsvExportWriter() {}

    public static byte[] write(List<String> headers, List<List<Object>> rows) {
        StringBuilder sb = new StringBuilder();
        appendRow(sb, headers);
        for (List<Object> row : rows) {
            appendRow(sb, row);
        }
        byte[] content = sb.toString().getBytes(StandardCharsets.UTF_8);
        ByteArrayOutputStream out = new ByteArrayOutputStream(UTF8_BOM.length + content.length);
        out.writeBytes(UTF8_BOM);
        out.writeBytes(content);
        return out.toByteArray();
    }

    private static void appendRow(StringBuilder sb, List<?> values) {
        for (int i = 0; i < values.size(); i++) {
            if (i > 0) sb.append(',');
            sb.append(escapeCell(formatValue(values.get(i))));
        }
        sb.append("\r\n");
    }

    private static String formatValue(Object value) {
        if (value == null) return "";
        if (value instanceof BigDecimal decimal) return decimal.toPlainString();
        if (value instanceof Instant instant) return SpreadsheetSanitizer.formatTimestamp(instant);
        return String.valueOf(value);
    }

    private static String escapeCell(String raw) {
        String safe = SpreadsheetSanitizer.neutralizeFormula(raw);
        boolean needsQuotes = safe.indexOf(',') >= 0
                || safe.indexOf('"') >= 0
                || safe.indexOf('\n') >= 0
                || safe.indexOf('\r') >= 0;
        if (!needsQuotes) return safe;
        return "\"" + safe.replace("\"", "\"\"") + "\"";
    }
}
