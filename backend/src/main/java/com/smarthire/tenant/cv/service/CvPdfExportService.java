package com.smarthire.tenant.cv.service;

import com.smarthire.common.export.GotenbergPdfClient;
import com.smarthire.common.export.GotenbergPdfClient.PdfPageOptions;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Service;

/**
 * Converts the CV Builder's rendered A4 sheet (HTML + CSS captured in the browser) into a vector PDF through a
 * Gotenberg (headless Chromium) container, so the download looks exactly like the editor.
 */
@Service
public class CvPdfExportService {
    private final GotenbergPdfClient gotenbergClient;

    @Autowired
    public CvPdfExportService(GotenbergPdfClient gotenbergClient) {
        this.gotenbergClient = gotenbergClient;
    }

    public CvPdfExportService(String gotenbergUrl) {
        this(new GotenbergPdfClient(gotenbergUrl));
    }

    public byte[] export(String html, String css) {
        return gotenbergClient.renderHtmlToPdf(
                documentFor(html, css),
                PdfPageOptions.a4ZeroMargin(),
                GotenbergPdfClient.BUNDLED_FONT_FILES,
                "CV_PDF_UNAVAILABLE");
    }

    public String documentFor(String html, String css) {
        return "<!doctype html><html><head><meta charset=\"utf-8\"><style>"
                + GotenbergPdfClient.BUNDLED_FONT_FACES
                + "</style><style>"
                + (css == null ? "" : css.replace("</style", "<\\/style"))
                + "</style></head><body>" + html + "</body></html>";
    }
}
