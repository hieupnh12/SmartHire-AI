package com.smarthire.master.notification.messaging;

import com.smarthire.common.redis.RedisService;
import com.smarthire.domain.master.entity.Invoice;
import com.smarthire.domain.master.entity.MasterNotificationLog;
import com.smarthire.domain.master.entity.SubscriptionPlan;
import com.smarthire.domain.master.entity.TenantInfo;
import com.smarthire.domain.master.repository.MasterNotificationLogRepository;
import com.smarthire.domain.master.repository.TenantInfoRepository;
import com.smarthire.master.lead.dto.SendQuotationRequest;
import com.smarthire.master.notification.dto.MasterEmailPayload;
import com.smarthire.master.notification.service.MasterNotificationService;
import jakarta.mail.internet.MimeMessage;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.ArgumentCaptor;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.mail.javamail.JavaMailSenderImpl;
import org.springframework.test.util.ReflectionTestUtils;
import org.thymeleaf.TemplateEngine;
import org.thymeleaf.spring6.SpringTemplateEngine;
import org.thymeleaf.templatemode.TemplateMode;
import org.thymeleaf.templateresolver.ClassLoaderTemplateResolver;

import java.math.BigDecimal;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.time.LocalDateTime;
import java.util.Optional;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.*;

@ExtendWith(MockitoExtension.class)
class QuotationProposalEmailTest {

    @Mock
    private MasterNotificationLogRepository logRepository;

    @Mock
    private MasterNotificationPublisher publisher;

    @Mock
    private TenantInfoRepository tenantRepository;

    @Mock
    private RedisService redisService;

    private JavaMailSenderImpl mailSenderSpy;
    private TemplateEngine templateEngine;
    private MasterNotificationWorker worker;
    private MasterNotificationService notificationService;

    @BeforeEach
    void setUp() {
        ClassLoaderTemplateResolver resolver = new ClassLoaderTemplateResolver();
        resolver.setPrefix("templates/");
        resolver.setSuffix(".html");
        resolver.setTemplateMode(TemplateMode.HTML);
        resolver.setCharacterEncoding("UTF-8");
        resolver.setCacheable(false);

        SpringTemplateEngine engine = new SpringTemplateEngine();
        engine.setTemplateResolver(resolver);
        this.templateEngine = engine;

        JavaMailSenderImpl realMailSender = new JavaMailSenderImpl();
        this.mailSenderSpy = spy(realMailSender);
        doNothing().when(mailSenderSpy).send(any(MimeMessage.class));

        this.worker = new MasterNotificationWorker(mailSenderSpy, templateEngine, logRepository);
        ReflectionTestUtils.setField(worker, "mailFrom", "noreply@smarthire.top");
        ReflectionTestUtils.setField(worker, "mailFromName", "SmartHire-AI Platform");
        ReflectionTestUtils.setField(worker, "mailReplyTo", "support@smarthire.top");

        this.notificationService = new MasterNotificationService(publisher, tenantRepository, redisService);
    }

    @Test
    @DisplayName("Render and send B2B commercial quotation email (quotation-proposal.html)")
    void testSendAndProcessQuotationProposalEmail() {
        SendQuotationRequest request = SendQuotationRequest.builder()
                .companyName("Công ty Cổ phần Giải pháp Tài chính FinCore Việt Nam")
                .contactName("Trần Hoàng Nam")
                .recipientEmail("  nam.tran@fincore.vn  ")
                .phoneNumber("0918765432")
                .planId(5L)
                .platformFee(BigDecimal.valueOf(10_000_000))
                .addonFee(BigDecimal.valueOf(45_000_000))
                .discount(BigDecimal.valueOf(5_000_000))
                .totalQuote(BigDecimal.valueOf(50_000_000))
                .pricingMode("FROM_SCRATCH")
                .build();

        SubscriptionPlan plan = SubscriptionPlan.builder()
                .id(5L)
                .name("Enterprise Custom — FinCore 2026")
                .maxJobs(60)
                .maxCvParses(1500)
                .maxAiInterviewHours(10)
                .maxStorageGb(80)
                .build();

        notificationService.sendQuotationProposal(request, plan);

        ArgumentCaptor<MasterEmailPayload> payloadCaptor = ArgumentCaptor.forClass(MasterEmailPayload.class);
        verify(publisher, times(1)).publishEmail(payloadCaptor.capture());

        MasterEmailPayload payload = payloadCaptor.getValue();
        assertThat(payload.getToEmail()).isEqualTo("nam.tran@fincore.vn");

        org.thymeleaf.context.Context ctx = new org.thymeleaf.context.Context();
        ctx.setVariables(payload.getTemplateVariables());
        String renderedHtml = templateEngine.process("emails/" + payload.getTemplateName(), ctx);
        assertThat(renderedHtml).contains("mailto:support@smarthire.top?subject=X%C3%A1c%20nh%E1%BA%ADn%20b%C3%A1o%20gi%C3%A1%20SmartHire-AI");
        assertThat(renderedHtml).contains("50.000.000");

        worker.processEmail(payload);

        verify(mailSenderSpy, times(1)).send(any(MimeMessage.class));

        ArgumentCaptor<MasterNotificationLog> logCaptor = ArgumentCaptor.forClass(MasterNotificationLog.class);
        verify(logRepository, times(1)).save(logCaptor.capture());
        assertThat(logCaptor.getValue().getStatus()).isEqualTo("SUCCESS");
        assertThat(logCaptor.getValue().getType()).isEqualTo("QUOTATION_PROPOSAL");
        assertThat(logCaptor.getValue().getToEmail()).isEqualTo("nam.tran@fincore.vn");
    }

    @Test
    @DisplayName("Render and send B2B invoice email with VietQR, bank info, and PDF attachment (invoice-created.html)")
    void testSendAndProcessInvoiceCreatedEmailWithVietQrAndPdf() {
        TenantInfo tenant = TenantInfo.builder()
                .id(10L)
                .code("fincore")
                .name("FinCore Việt Nam")
                .companyLegalName("CÔNG TY CỔ PHẦN GIẢI PHÁP TÀI CHÍNH FINCORE VIỆT NAM")
                .taxCode("0109876543")
                .billingEmail("ketoan@fincore.vn")
                .build();

        Invoice invoice = Invoice.builder()
                .id(88L)
                .invoiceNumber("INV-202612-0088")
                .tenantId(10L)
                .amount(BigDecimal.valueOf(50_000_000))
                .currency("VND")
                .dueDate(LocalDateTime.of(2026, 12, 20, 23, 59))
                .build();

        when(redisService.setIfAbsent(anyString(), eq("1"), any(Duration.class))).thenReturn(true);
        when(tenantRepository.findByCode("fincore")).thenReturn(Optional.of(tenant));

        byte[] fakePdf = "%PDF-1.4 sample invoice bytes".getBytes(StandardCharsets.UTF_8);
        notificationService.sendInvoiceCreated("fincore", invoice, "Enterprise Custom — FinCore 2026", fakePdf);

        ArgumentCaptor<MasterEmailPayload> payloadCaptor = ArgumentCaptor.forClass(MasterEmailPayload.class);
        verify(publisher, times(1)).publishEmail(payloadCaptor.capture());

        MasterEmailPayload payload = payloadCaptor.getValue();
        assertThat(payload.getToEmail()).isEqualTo("ketoan@fincore.vn");
        assertThat(payload.getAttachmentFilename()).isEqualTo("Hoa don INV-202612-0088.pdf");
        assertThat(payload.getAttachmentData()).isEqualTo(fakePdf);

        org.thymeleaf.context.Context ctx = new org.thymeleaf.context.Context();
        ctx.setVariables(payload.getTemplateVariables());
        String renderedHtml = templateEngine.process("emails/" + payload.getTemplateName(), ctx);
        assertThat(renderedHtml).contains("INV-202612-0088");
        assertThat(renderedHtml).contains("50.000.000");
        assertThat(renderedHtml).contains("img.vietqr.io");
        assertThat(renderedHtml).contains("SH INV-202612-0088");
        assertThat(renderedHtml).doesNotContain("/admin/billing");
        assertThat(renderedHtml).doesNotContain("/checkout");

        worker.processEmail(payload);

        verify(mailSenderSpy, times(1)).send(any(MimeMessage.class));
        ArgumentCaptor<MasterNotificationLog> logCaptor = ArgumentCaptor.forClass(MasterNotificationLog.class);
        verify(logRepository, times(1)).save(logCaptor.capture());
        assertThat(logCaptor.getValue().getStatus()).isEqualTo("SUCCESS");
        assertThat(logCaptor.getValue().getType()).isEqualTo("INVOICE_CREATED");
    }
}
