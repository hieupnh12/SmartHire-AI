package com.smarthire.common.export;

import com.lowagie.text.Document;
import com.lowagie.text.Element;
import com.lowagie.text.Font;
import com.lowagie.text.PageSize;
import com.lowagie.text.Paragraph;
import com.lowagie.text.Phrase;
import com.lowagie.text.Rectangle;
import com.lowagie.text.pdf.BaseFont;
import com.lowagie.text.pdf.ColumnText;
import com.lowagie.text.pdf.PdfContentByte;
import com.lowagie.text.pdf.PdfPCell;
import com.lowagie.text.pdf.PdfPTable;
import com.lowagie.text.pdf.PdfPageEventHelper;
import com.lowagie.text.pdf.PdfWriter;
import com.smarthire.common.exception.BusinessException;
import java.awt.Color;
import java.io.ByteArrayOutputStream;
import java.io.InputStream;
import java.util.List;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.core.io.ClassPathResource;
import org.springframework.http.HttpStatus;

/**
 * In-process OpenPDF fallback renderer for analytics reports when Gotenberg is unavailable.
 */
public final class AnalyticsOpenPdfRenderer {
    private static final Logger log = LoggerFactory.getLogger(AnalyticsOpenPdfRenderer.class);

    private static final Color PRIMARY = new Color(0, 88, 190);
    private static final Color INK = new Color(15, 23, 42);
    private static final Color BODY = new Color(30, 41, 59);
    private static final Color MUTED = new Color(100, 116, 139);
    private static final Color HEADER_BG = new Color(242, 245, 255);
    private static final Color CARD_BG = new Color(248, 249, 255);
    private static final Color BORDER = new Color(226, 232, 240);

    private AnalyticsOpenPdfRenderer() {}

    public record KpiCard(String label, String value, String sub) {}

    public record TableSection(
            String title,
            List<String> headers,
            List<List<String>> rows,
            List<Boolean> rightAlign,
            String emptyMessage,
            String note) {}

    public record ReportDocument(
            String brandEyebrow,
            String reportTitle,
            String scopeTitle,
            String privacyBadge,
            List<String> metadataItems,
            String footerLeft,
            List<KpiCard> kpis,
            List<TableSection> sections) {}

    public static byte[] render(ReportDocument report) {
        try (ByteArrayOutputStream out = new ByteArrayOutputStream()) {
            BaseFont regular = loadFont(false);
            BaseFont bold = loadFont(true);

            Font eyebrowFont = new Font(bold, 8.5f, Font.NORMAL, PRIMARY);
            Font titleFont = new Font(bold, 16f, Font.NORMAL, INK);
            Font scopeFont = new Font(bold, 10.5f, Font.NORMAL, BODY);
            Font badgeFont = new Font(bold, 8f, Font.NORMAL, PRIMARY);
            Font metaFont = new Font(regular, 8.5f, Font.NORMAL, MUTED);
            Font sectionFont = new Font(bold, 11f, Font.NORMAL, INK);
            Font kpiLabelFont = new Font(regular, 8.5f, Font.NORMAL, MUTED);
            Font kpiValueFont = new Font(bold, 13.5f, Font.NORMAL, INK);
            Font kpiSubFont = new Font(regular, 8f, Font.NORMAL, BODY);
            Font thFont = new Font(bold, 8.5f, Font.NORMAL, BODY);
            Font tdFont = new Font(regular, 8.5f, Font.NORMAL, BODY);
            Font footerFont = new Font(regular, 8f, Font.NORMAL, MUTED);

            Document doc = new Document(PageSize.A4, 34, 34, 34, 42);
            PdfWriter writer = PdfWriter.getInstance(doc, out);
            writer.setPageEvent(new FooterEvent(report.footerLeft(), footerFont));
            doc.open();

            addHeaderCard(doc, report, eyebrowFont, titleFont, scopeFont, badgeFont, metaFont);

            if (report.kpis() != null && !report.kpis().isEmpty()) {
                addKpis(doc, report.kpis(), kpiLabelFont, kpiValueFont, kpiSubFont);
            }

            if (report.sections() != null) {
                for (TableSection section : report.sections()) {
                    addTableSection(doc, section, sectionFont, thFont, tdFont, metaFont);
                }
            }

            doc.close();
            return out.toByteArray();
        } catch (Exception ex) {
            log.error("OpenPDF analytics fallback rendering failed", ex);
            throw new BusinessException("Cannot render analytics PDF", HttpStatus.INTERNAL_SERVER_ERROR, "ANALYTICS_PDF_FAILED");
        }
    }

    private static void addHeaderCard(
            Document doc,
            ReportDocument report,
            Font eyebrowFont,
            Font titleFont,
            Font scopeFont,
            Font badgeFont,
            Font metaFont) throws Exception {
        PdfPTable card = new PdfPTable(new float[] {72, 28});
        card.setWidthPercentage(100);
        card.setSpacingAfter(12);

        PdfPCell left = new PdfPCell();
        left.setBackgroundColor(HEADER_BG);
        left.setBorderColor(BORDER);
        left.setBorderWidth(0.75f);
        left.setPadding(12);
        left.setBorder(Rectangle.TOP | Rectangle.LEFT | Rectangle.BOTTOM);
        left.addElement(line(report.brandEyebrow(), eyebrowFont, 0));
        left.addElement(line(report.reportTitle(), titleFont, 2));
        if (hasText(report.scopeTitle())) {
            left.addElement(line(report.scopeTitle(), scopeFont, 2));
        }

        PdfPCell right = new PdfPCell();
        right.setBackgroundColor(HEADER_BG);
        right.setBorderColor(BORDER);
        right.setBorderWidth(0.75f);
        right.setPadding(12);
        right.setHorizontalAlignment(Element.ALIGN_RIGHT);
        right.setBorder(Rectangle.TOP | Rectangle.RIGHT | Rectangle.BOTTOM);
        if (hasText(report.privacyBadge())) {
            Paragraph badge = new Paragraph(report.privacyBadge(), badgeFont);
            badge.setAlignment(Element.ALIGN_RIGHT);
            right.addElement(badge);
        }

        card.addCell(left);
        card.addCell(right);

        if (report.metadataItems() != null && !report.metadataItems().isEmpty()) {
            PdfPCell metaCell = new PdfPCell(new Phrase(String.join("   |   ", report.metadataItems()), metaFont));
            metaCell.setColspan(2);
            metaCell.setBackgroundColor(Color.WHITE);
            metaCell.setBorderColor(BORDER);
            metaCell.setBorderWidth(0.75f);
            metaCell.setPaddingTop(6);
            metaCell.setPaddingBottom(6);
            metaCell.setPaddingLeft(12);
            metaCell.setPaddingRight(12);
            card.addCell(metaCell);
        }

        doc.add(card);
    }

    private static void addKpis(
            Document doc,
            List<KpiCard> kpis,
            Font labelFont,
            Font valueFont,
            Font subFont) throws Exception {
        int cols = Math.min(4, kpis.size());
        PdfPTable grid = new PdfPTable(cols);
        grid.setWidthPercentage(100);
        grid.setSpacingAfter(12);

        for (KpiCard kpi : kpis) {
            PdfPCell cell = new PdfPCell();
            cell.setBackgroundColor(CARD_BG);
            cell.setBorderColor(BORDER);
            cell.setBorderWidth(0.6f);
            cell.setPadding(8);
            cell.addElement(line(kpi.label(), labelFont, 0));
            cell.addElement(line(kpi.value(), valueFont, 2));
            if (hasText(kpi.sub())) {
                cell.addElement(line(kpi.sub(), subFont, 2));
            }
            grid.addCell(cell);
        }
        int remainder = kpis.size() % cols;
        if (remainder > 0) {
            for (int i = remainder; i < cols; i++) {
                PdfPCell empty = new PdfPCell();
                empty.setBorder(Rectangle.NO_BORDER);
                grid.addCell(empty);
            }
        }
        doc.add(grid);
    }

    private static void addTableSection(
            Document doc,
            TableSection section,
            Font sectionFont,
            Font thFont,
            Font tdFont,
            Font noteFont) throws Exception {
        Paragraph heading = new Paragraph(section.title(), sectionFont);
        heading.setSpacingBefore(6);
        heading.setSpacingAfter(5);
        heading.setKeepTogether(true);
        doc.add(heading);

        if (section.rows() == null || section.rows().isEmpty()) {
            if (hasText(section.emptyMessage())) {
                Paragraph empty = new Paragraph(section.emptyMessage(), noteFont);
                empty.setSpacingAfter(8);
                doc.add(empty);
            }
            return;
        }

        int colCount = Math.max(1, section.headers().size());
        PdfPTable table = new PdfPTable(colCount);
        table.setWidthPercentage(100);
        table.setHeaderRows(1);
        table.setSpacingAfter(hasText(section.note()) ? 4 : 10);

        for (int c = 0; c < colCount; c++) {
            boolean right = section.rightAlign() != null && c < section.rightAlign().size() && Boolean.TRUE.equals(section.rightAlign().get(c));
            PdfPCell th = new PdfPCell(new Phrase(section.headers().get(c), thFont));
            th.setBackgroundColor(HEADER_BG);
            th.setBorderColor(BORDER);
            th.setBorderWidth(0.6f);
            th.setBorder(Rectangle.TOP | Rectangle.BOTTOM);
            th.setPadding(5.5f);
            th.setHorizontalAlignment(right ? Element.ALIGN_RIGHT : Element.ALIGN_LEFT);
            table.addCell(th);
        }

        for (List<String> row : section.rows()) {
            for (int c = 0; c < colCount; c++) {
                boolean right = section.rightAlign() != null && c < section.rightAlign().size() && Boolean.TRUE.equals(section.rightAlign().get(c));
                String val = c < row.size() && row.get(c) != null ? row.get(c) : "";
                PdfPCell td = new PdfPCell(new Phrase(val, tdFont));
                td.setBorderColor(BORDER);
                td.setBorderWidth(0.4f);
                td.setBorder(Rectangle.BOTTOM);
                td.setPadding(5f);
                td.setHorizontalAlignment(right ? Element.ALIGN_RIGHT : Element.ALIGN_LEFT);
                table.addCell(td);
            }
        }

        doc.add(table);
        if (hasText(section.note())) {
            Paragraph note = new Paragraph(section.note(), noteFont);
            note.setSpacingAfter(8);
            doc.add(note);
        }
    }

    private static Paragraph line(String text, Font font, float spacingBefore) {
        Paragraph p = new Paragraph(text == null ? "" : text, font);
        p.setSpacingBefore(spacingBefore);
        p.setLeading(font.getSize() * 1.3f);
        return p;
    }

    private static BaseFont loadFont(boolean bold) throws Exception {
        String name = bold ? "Arial-Bold.ttf" : "Arial.ttf";
        ClassPathResource resource = new ClassPathResource("/fonts/" + name);
        if (resource.exists()) {
            try (InputStream in = resource.getInputStream()) {
                return BaseFont.createFont(name, BaseFont.IDENTITY_H, BaseFont.EMBEDDED, true, in.readAllBytes(), null);
            }
        }
        return BaseFont.createFont(bold ? BaseFont.HELVETICA_BOLD : BaseFont.HELVETICA, BaseFont.WINANSI, BaseFont.NOT_EMBEDDED);
    }

    private static boolean hasText(String s) {
        return s != null && !s.isBlank();
    }

    private static final class FooterEvent extends PdfPageEventHelper {
        private final String left;
        private final Font font;

        FooterEvent(String left, Font font) {
            this.left = left == null ? "SmartHire-AI" : left;
            this.font = font;
        }

        @Override
        public void onEndPage(PdfWriter writer, Document document) {
            PdfContentByte canvas = writer.getDirectContent();
            float y = document.bottom() - 18;
            canvas.saveState();
            canvas.setColorStroke(BORDER);
            canvas.setLineWidth(0.5f);
            canvas.moveTo(document.left(), y + 10);
            canvas.lineTo(document.right(), y + 10);
            canvas.stroke();
            canvas.restoreState();
            ColumnText.showTextAligned(canvas, Element.ALIGN_LEFT, new Phrase(left, font), document.left(), y, 0);
            ColumnText.showTextAligned(canvas, Element.ALIGN_RIGHT, new Phrase(String.valueOf(writer.getPageNumber()), font), document.right(), y, 0);
        }
    }
}

