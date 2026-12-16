package com.smarthire.common.export;

import com.smarthire.common.exception.BusinessException;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.math.BigDecimal;
import java.time.Instant;
import java.util.List;
import org.apache.poi.ss.usermodel.BorderStyle;
import org.apache.poi.ss.usermodel.Cell;
import org.apache.poi.ss.usermodel.CellStyle;
import org.apache.poi.ss.usermodel.FillPatternType;
import org.apache.poi.ss.usermodel.Font;
import org.apache.poi.ss.usermodel.HorizontalAlignment;
import org.apache.poi.ss.usermodel.IndexedColors;
import org.apache.poi.ss.usermodel.Row;
import org.apache.poi.ss.usermodel.Sheet;
import org.apache.poi.ss.usermodel.VerticalAlignment;
import org.apache.poi.ss.util.CellRangeAddress;
import org.apache.poi.xssf.usermodel.XSSFWorkbook;
import org.springframework.http.HttpStatus;

/**
 * Builds multi-sheet XLSX workbooks with consistent enterprise styling and safe column sizing.
 */
public final class ExcelExportBuilder {
    private ExcelExportBuilder() {}

    public record SheetSpec(
            String name,
            String title,
            String subtitle,
            List<String> headers,
            List<List<Object>> rows) {}

    public static byte[] build(List<SheetSpec> sheets) {
        try (XSSFWorkbook workbook = new XSSFWorkbook(); ByteArrayOutputStream out = new ByteArrayOutputStream()) {
            CellStyle titleStyle = createTitleStyle(workbook);
            CellStyle subtitleStyle = createSubtitleStyle(workbook);
            CellStyle headerStyle = createHeaderStyle(workbook);
            CellStyle textStyle = createBodyStyle(workbook, HorizontalAlignment.LEFT);
            CellStyle numberStyle = createBodyStyle(workbook, HorizontalAlignment.RIGHT);

            for (SheetSpec spec : sheets) {
                Sheet sheet = workbook.createSheet(sanitizeSheetName(spec.name()));
                int colCount = Math.max(1, spec.headers().size());
                int[] maxLengths = new int[colCount];
                int rowIdx = 0;

                if (spec.title() != null && !spec.title().isBlank()) {
                    Row titleRow = sheet.createRow(rowIdx++);
                    Cell cell = titleRow.createCell(0);
                    cell.setCellValue(spec.title());
                    cell.setCellStyle(titleStyle);
                    if (colCount > 1) {
                        sheet.addMergedRegion(new CellRangeAddress(0, 0, 0, colCount - 1));
                    }
                }

                if (spec.subtitle() != null && !spec.subtitle().isBlank()) {
                    Row subRow = sheet.createRow(rowIdx++);
                    Cell cell = subRow.createCell(0);
                    cell.setCellValue(spec.subtitle());
                    cell.setCellStyle(subtitleStyle);
                    if (colCount > 1) {
                        sheet.addMergedRegion(new CellRangeAddress(subRow.getRowNum(), subRow.getRowNum(), 0, colCount - 1));
                    }
                    rowIdx++;
                }

                int headerRowIdx = rowIdx;
                Row headerRow = sheet.createRow(rowIdx++);
                headerRow.setHeightInPoints(24f);
                for (int c = 0; c < spec.headers().size(); c++) {
                    String headerText = spec.headers().get(c) == null ? "" : spec.headers().get(c);
                    Cell cell = headerRow.createCell(c);
                    cell.setCellValue(headerText);
                    cell.setCellStyle(headerStyle);
                    maxLengths[c] = Math.max(maxLengths[c], headerText.length());
                }

                for (List<Object> rowValues : spec.rows()) {
                    Row row = sheet.createRow(rowIdx++);
                    row.setHeightInPoints(20f);
                    for (int c = 0; c < spec.headers().size(); c++) {
                        Object value = c < rowValues.size() ? rowValues.get(c) : null;
                        Cell cell = row.createCell(c);
                        int len = writeCell(cell, value, textStyle, numberStyle);
                        maxLengths[c] = Math.max(maxLengths[c], len);
                    }
                }

                sheet.createFreezePane(0, headerRowIdx + 1);
                if (!spec.headers().isEmpty() && !spec.rows().isEmpty()) {
                    sheet.setAutoFilter(new CellRangeAddress(headerRowIdx, rowIdx - 1, 0, colCount - 1));
                }

                // Deterministic width avoids AWT/fontconfig dependencies in slim Linux containers.
                for (int c = 0; c < colCount; c++) {
                    int charWidth = Math.min(48, Math.max(12, maxLengths[c] + 4));
                    sheet.setColumnWidth(c, charWidth * 256);
                }
            }

            workbook.write(out);
            return out.toByteArray();
        } catch (IOException ex) {
            throw new BusinessException("Failed to build Excel export", HttpStatus.INTERNAL_SERVER_ERROR, "EXPORT_XLSX_FAILED");
        }
    }

    private static int writeCell(Cell cell, Object value, CellStyle textStyle, CellStyle numberStyle) {
        if (value == null) {
            cell.setCellValue("");
            cell.setCellStyle(textStyle);
            return 0;
        }
        if (value instanceof BigDecimal decimal) {
            cell.setCellValue(decimal.doubleValue());
            cell.setCellStyle(numberStyle);
            return decimal.toPlainString().length();
        }
        if (value instanceof Number num) {
            cell.setCellValue(num.doubleValue());
            cell.setCellStyle(numberStyle);
            return num.toString().length();
        }
        if (value instanceof Instant instant) {
            String formatted = SpreadsheetSanitizer.formatTimestamp(instant);
            cell.setCellValue(formatted);
            cell.setCellStyle(textStyle);
            return formatted.length();
        }
        String str = String.valueOf(value);
        cell.setCellValue(SpreadsheetSanitizer.neutralizeFormula(str));
        cell.setCellStyle(textStyle);
        return str.length();
    }

    private static String sanitizeSheetName(String raw) {
        String cleaned = (raw == null || raw.isBlank() ? "Sheet" : raw)
                .replaceAll("[\\\\/?*\\[\\]:]", " ")
                .trim();
        return cleaned.length() > 31 ? cleaned.substring(0, 31) : cleaned;
    }

    private static CellStyle createTitleStyle(XSSFWorkbook wb) {
        Font font = wb.createFont();
        font.setBold(true);
        font.setFontHeightInPoints((short) 13);
        font.setColor(IndexedColors.DARK_BLUE.getIndex());
        CellStyle style = wb.createCellStyle();
        style.setFont(font);
        return style;
    }

    private static CellStyle createSubtitleStyle(XSSFWorkbook wb) {
        Font font = wb.createFont();
        font.setFontHeightInPoints((short) 10);
        font.setColor(IndexedColors.GREY_50_PERCENT.getIndex());
        CellStyle style = wb.createCellStyle();
        style.setFont(font);
        return style;
    }

    private static CellStyle createHeaderStyle(XSSFWorkbook wb) {
        Font font = wb.createFont();
        font.setBold(true);
        font.setFontHeightInPoints((short) 10);
        font.setColor(IndexedColors.WHITE.getIndex());
        CellStyle style = wb.createCellStyle();
        style.setFont(font);
        style.setFillForegroundColor(IndexedColors.ROYAL_BLUE.getIndex());
        style.setFillPattern(FillPatternType.SOLID_FOREGROUND);
        style.setAlignment(HorizontalAlignment.LEFT);
        style.setVerticalAlignment(VerticalAlignment.CENTER);
        style.setBorderBottom(BorderStyle.THIN);
        return style;
    }

    private static CellStyle createBodyStyle(XSSFWorkbook wb, HorizontalAlignment alignment) {
        Font font = wb.createFont();
        font.setFontHeightInPoints((short) 10);
        CellStyle style = wb.createCellStyle();
        style.setFont(font);
        style.setAlignment(alignment);
        style.setVerticalAlignment(VerticalAlignment.CENTER);
        style.setBorderBottom(BorderStyle.HAIR);
        style.setBottomBorderColor(IndexedColors.GREY_25_PERCENT.getIndex());
        return style;
    }
}
