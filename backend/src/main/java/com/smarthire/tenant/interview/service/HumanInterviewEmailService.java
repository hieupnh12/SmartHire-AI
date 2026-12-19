package com.smarthire.tenant.interview.service;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.smarthire.domain.enums.NotificationStatus;
import com.smarthire.domain.tenant.repository.EmailOutboxRepository;
import com.smarthire.multitenancy.service.TenantRegistryService;
import com.smarthire.tenant.auth.service.InviteMailSender;
import com.smarthire.tenant.company.service.CompanyEmailSettingService;
import java.nio.charset.StandardCharsets;
import java.time.Instant;
import java.util.List;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.core.io.ByteArrayResource;
import org.springframework.mail.javamail.*;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.util.StringUtils;
@Service
public class HumanInterviewEmailService {
    private static final Logger log = LoggerFactory.getLogger(HumanInterviewEmailService.class);
    private final EmailOutboxRepository outbox;
    private final ObjectProvider<JavaMailSender> sender;
    private final ObjectMapper json;
    private final String from;
    private final ObjectProvider<TenantRegistryService> tenantRegistry;

    @Autowired(required = false)
    private ObjectProvider<CompanyEmailSettingService> companyEmailSettings;

    public HumanInterviewEmailService(
            EmailOutboxRepository outbox,
            ObjectProvider<JavaMailSender> sender,
            ObjectMapper json,
            String from) {
        this(outbox, sender, json, from, null);
    }

    @Autowired
    public HumanInterviewEmailService(
            EmailOutboxRepository outbox,
            ObjectProvider<JavaMailSender> sender,
            ObjectMapper json,
            @Value("${spring.mail.username:}") String from,
            ObjectProvider<TenantRegistryService> tenantRegistry) {
        this.outbox = outbox;
        this.sender = sender;
        this.json = json;
        this.from = from;
        this.tenantRegistry = tenantRegistry;
    }

    @Transactional(readOnly=true)
    public List<Long> pending() { return outbox.findTop50ByPurposeAndStatusInAndAttemptsLessThanOrderByIdAsc(HumanInterviewNotificationService.PURPOSE,List.of(NotificationStatus.PENDING,NotificationStatus.FAILED),5).stream().map(e -> e.getId()).toList(); }
    @Transactional
    public void send(long id) {
        var e=outbox.findLockedById(id).orElse(null);
        if(e==null || !HumanInterviewNotificationService.PURPOSE.equals(e.getPurpose()) || e.getStatus()==NotificationStatus.SENT || e.getAttempts()>=5) return;

        if (!isAnyMailerConfigured()) {
            log.warn("Skip human interview email id={} — neither company Gmail nor platform JavaMailSender is configured", id);
            return;
        }
        e.setAttempts(e.getAttempts()+1);
        try {
            var content=json.readValue(e.getBody(),HumanInterviewNotificationService.EmailContent.class);
            if (sendContent(e.getToEmail(), e.getSubject(), content)) {
                e.setStatus(NotificationStatus.SENT);
                e.setSentAt(Instant.now());
            } else {
                e.setStatus(NotificationStatus.FAILED);
            }
        } catch(Exception ex) {
            e.setStatus(NotificationStatus.FAILED);
            log.warn("Failed human interview email id={} to={}: {}", id, e.getToEmail(), ex.toString());
        }
    }

    public boolean isAnyMailerConfigured() {
        CompanyEmailSettingService companyMail = companyEmailSettings != null ? companyEmailSettings.getIfAvailable() : null;
        try {
            if (companyMail != null && companyMail.isConfigured()) {
                return true;
            }
        } catch (Exception ex) {
            log.warn("Could not check company mail settings: {}", ex.getMessage());
        }
        var mail = sender.getIfAvailable();
        return mail != null && !from.isBlank();
    }

    public boolean sendContent(String toEmail, String subject, HumanInterviewNotificationService.EmailContent content) {
        if (!StringUtils.hasText(toEmail) || content == null) {
            return false;
        }
        var identity = InviteMailSender.resolveSenderIdentity(
                tenantRegistry, content.replyToEmail(), content.replyToName());
        byte[] icsBytes = content.calendar() != null ? content.calendar().getBytes(StandardCharsets.UTF_8) : null;

        CompanyEmailSettingService companyMail = companyEmailSettings != null ? companyEmailSettings.getIfAvailable() : null;
        if (companyMail != null) {
            try {
                if (companyMail.isConfigured() && companyMail.sendMail(
                        toEmail,
                        subject,
                        content.text(),
                        content.html(),
                        identity.replyToEmail(),
                        identity.replyToName(),
                        icsBytes != null ? "interview.ics" : null,
                        icsBytes,
                        "text/calendar")) {
                    return true;
                }
            } catch (Exception ex) {
                log.warn("Company Gmail human interview delivery failed for {}: {}", toEmail, ex.getMessage());
            }
        }

        var mail = sender.getIfAvailable();
        if (mail == null || from.isBlank()) {
            return false;
        }
        try {
            var message = mail.createMimeMessage();
            var helper = new MimeMessageHelper(message, true, StandardCharsets.UTF_8.name());
            helper.setFrom(from.trim(), identity.fromName());
            if (StringUtils.hasText(identity.replyToEmail())) {
                if (StringUtils.hasText(identity.replyToName())) {
                    helper.setReplyTo(identity.replyToEmail(), identity.replyToName());
                } else {
                    helper.setReplyTo(identity.replyToEmail());
                }
            }
            helper.setTo(toEmail);
            helper.setSubject(subject);
            if (StringUtils.hasText(content.html())) {
                helper.setText(content.text(), content.html());
            } else {
                helper.setText(content.text());
            }
            if (icsBytes != null) {
                helper.addAttachment("interview.ics", new ByteArrayResource(icsBytes), "text/calendar");
            }
            mail.send(message);
            return true;
        } catch (Exception ex) {
            log.warn("Platform SMTP human interview email failed to {}: {}", toEmail, ex.getMessage());
            return false;
        }
    }
}
