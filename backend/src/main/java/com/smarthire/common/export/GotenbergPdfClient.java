package com.smarthire.common.export;

import com.smarthire.common.exception.BusinessException;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.util.List;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.core.io.ByteArrayResource;
import org.springframework.core.io.ClassPathResource;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.client.SimpleClientHttpRequestFactory;
import org.springframework.stereotype.Component;
import org.springframework.util.LinkedMultiValueMap;
import org.springframework.web.client.RestClient;
import org.springframework.web.client.RestClientException;

/**
 * Shared client for rendering HTML + CSS documents into vector A4 PDFs via Gotenberg (headless Chromium).
 */
@Component
public class GotenbergPdfClient {
    private static final Logger log = LoggerFactory.getLogger(GotenbergPdfClient.class);

    public static final List<String> BUNDLED_FONT_FILES = List.of(
            "Arial.ttf",
            "Arial-Bold.ttf",
            "Times-New-Roman.ttf",
            "Times-New-Roman-Bold.ttf");

    public static final String BUNDLED_FONT_FACES = """
            @font-face { font-family: "Arial"; src: url("Arial.ttf"); font-weight: 400; }
            @font-face { font-family: "Arial"; src: url("Arial-Bold.ttf"); font-weight: 700; }
            @font-face { font-family: "Times New Roman"; src: url("Times-New-Roman.ttf"); font-weight: 400; }
            @font-face { font-family: "Times New Roman"; src: url("Times-New-Roman-Bold.ttf"); font-weight: 700; }
            @font-face { font-family: "Tahoma"; src: local("Tahoma"), url("Arial.ttf"); font-weight: 400; }
            @font-face { font-family: "Tahoma"; src: local("Tahoma Bold"), local("Tahoma-Bold"), url("Arial-Bold.ttf"); font-weight: 700; }
            @font-face { font-family: "Georgia"; src: local("Georgia"), url("Times-New-Roman.ttf"); font-weight: 400; }
            @font-face { font-family: "Georgia"; src: local("Georgia Bold"), local("Georgia-Bold"), url("Times-New-Roman-Bold.ttf"); font-weight: 700; }
            """;

    public record PdfPageOptions(
            String paperWidth,
            String paperHeight,
            String marginTop,
            String marginBottom,
            String marginLeft,
            String marginRight,
            boolean preferCssPageSize,
            boolean printBackground) {

        public static PdfPageOptions a4ZeroMargin() {
            return new PdfPageOptions("8.27", "11.7", "0", "0", "0", "0", true, true);
        }

        public static PdfPageOptions a4Report() {
            return new PdfPageOptions("8.27", "11.7", "0.45", "0.5", "0.45", "0.45", true, true);
        }
    }

    private final RestClient http;
    private final String gotenbergUrl;

    public GotenbergPdfClient(@Value("${app.cv.gotenberg-url:http://localhost:3000}") String gotenbergUrl) {
        this.gotenbergUrl = gotenbergUrl.replaceAll("/+$", "");
        var factory = new SimpleClientHttpRequestFactory();
        factory.setConnectTimeout(Duration.ofSeconds(5));
        factory.setReadTimeout(Duration.ofSeconds(45));
        this.http = RestClient.builder().requestFactory(factory).build();
    }

    public byte[] renderHtmlToPdf(String fullHtml, PdfPageOptions options) {
        return renderHtmlToPdf(fullHtml, options, BUNDLED_FONT_FILES, "CV_PDF_UNAVAILABLE");
    }

    public byte[] renderHtmlToPdf(
            String fullHtml,
            PdfPageOptions options,
            List<String> fontFiles,
            String unavailableErrorCode) {
        var form = new LinkedMultiValueMap<String, Object>();
        form.add("files", namedBytes("index.html", fullHtml.getBytes(StandardCharsets.UTF_8)));
        if (fontFiles != null) {
            for (String font : fontFiles) {
                form.add("files", namedBytes(font, fontBytes(font)));
            }
        }
        form.add("paperWidth", options.paperWidth());
        form.add("paperHeight", options.paperHeight());
        form.add("marginTop", options.marginTop());
        form.add("marginBottom", options.marginBottom());
        form.add("marginLeft", options.marginLeft());
        form.add("marginRight", options.marginRight());
        form.add("preferCssPageSize", String.valueOf(options.preferCssPageSize()));
        form.add("printBackground", String.valueOf(options.printBackground()));
        form.add("skipNetworkIdleEvent", "false");

        try {
            byte[] pdf = http.post()
                    .uri(gotenbergUrl + "/forms/chromium/convert/html")
                    .contentType(MediaType.MULTIPART_FORM_DATA)
                    .body(form)
                    .retrieve()
                    .body(byte[].class);
            if (pdf == null || pdf.length == 0) {
                throw new RestClientException("Empty PDF");
            }
            return pdf;
        } catch (RestClientException ex) {
            log.error("Gotenberg PDF export failed: {}", ex.getMessage());
            throw new BusinessException(
                    "PDF service is unavailable, please try again later",
                    HttpStatus.SERVICE_UNAVAILABLE,
                    unavailableErrorCode);
        }
    }

    private static ByteArrayResource namedBytes(String name, byte[] content) {
        return new ByteArrayResource(content) {
            @Override
            public String getFilename() {
                return name;
            }
        };
    }

    private static byte[] fontBytes(String name) {
        try (var in = new ClassPathResource("/fonts/" + name).getInputStream()) {
            return in.readAllBytes();
        } catch (IOException ex) {
            throw new BusinessException("Cannot load PDF font: " + name, HttpStatus.INTERNAL_SERVER_ERROR, "PDF_FONT_FAILED");
        }
    }
}

