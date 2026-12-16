package com.smarthire.common.export;

import static org.assertj.core.api.Assertions.assertThat;

import com.smarthire.common.export.ExcelExportBuilder.SheetSpec;
import java.io.ByteArrayInputStream;
import java.math.BigDecimal;
import java.nio.charset.StandardCharsets;
import java.time.Instant;
import java.util.List;
import org.apache.poi.xssf.usermodel.XSSFWorkbook;
import org.junit.jupiter.api.Test;

class ExportBuildersTest {

    @Test
    void csvWriterAddsUtf8BomEscapesQuotesAndNeutralizesFormulas() {
        byte[] bytes = CsvExportWriter.write(
                List.of("Tên ứng viên", "Ghi chú", "Điểm"),
                List.of(
                        List.of("Nguyễn Văn A", "=HYPERLINK(\"http://evil\")", new BigDecimal("88.5")),
                        List.of("Trần, \"Bình\"", "-12.5", -5)));

        assertThat(bytes[0]).isEqualTo((byte) 0xEF);
        assertThat(bytes[1]).isEqualTo((byte) 0xBB);
        assertThat(bytes[2]).isEqualTo((byte) 0xBF);

        String text = new String(bytes, 3, bytes.length - 3, StandardCharsets.UTF_8);
        assertThat(text)
                .contains("Tên ứng viên,Ghi chú,Điểm")
                .contains("\"'=HYPERLINK(\"\"http://evil\"\")\"")
                .contains("\"Trần, \"\"Bình\"\"\",-12.5,-5");
    }

    @Test
    void excelBuilderWritesValidMultiSheetWorkbookAndNeutralizesFormulas() throws Exception {
        byte[] bytes = ExcelExportBuilder.build(List.of(
                new SheetSpec(
                        "Invalid:Sheet/Name*LongerThan31Characters",
                        "Summary Title",
                        "Subtitle text",
                        List.of("Name", "Formula", "Score", "At"),
                        List.of(List.of(
                                "Ứng viên A",
                                "+cmd|' /C calc'!A0",
                                new BigDecimal("91.2"),
                                Instant.parse("2026-06-01T08:00:00Z"))))));

        try (XSSFWorkbook wb = new XSSFWorkbook(new ByteArrayInputStream(bytes))) {
            assertThat(wb.getNumberOfSheets()).isEqualTo(1);
            assertThat(wb.getSheetName(0).length()).isLessThanOrEqualTo(31);
            var sheet = wb.getSheetAt(0);
            assertThat(sheet.getRow(0).getCell(0).getStringCellValue()).isEqualTo("Summary Title");
            assertThat(sheet.getRow(3).getCell(0).getStringCellValue()).isEqualTo("Name");
            assertThat(sheet.getRow(4).getCell(0).getStringCellValue()).isEqualTo("Ứng viên A");
            assertThat(sheet.getRow(4).getCell(1).getStringCellValue()).isEqualTo("'+cmd|' /C calc'!A0");
            assertThat(sheet.getRow(4).getCell(2).getNumericCellValue()).isEqualTo(91.2);
            assertThat(sheet.getRow(4).getCell(3).getStringCellValue()).matches("\\d{4}-\\d{2}-\\d{2} \\d{2}:\\d{2}");
        }
    }
}

