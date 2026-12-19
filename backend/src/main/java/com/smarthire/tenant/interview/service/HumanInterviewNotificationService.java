package com.smarthire.tenant.interview.service;
import com.fasterxml.jackson.annotation.JsonIgnoreProperties;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.smarthire.domain.enums.NotificationCategory;
import com.smarthire.domain.tenant.entity.*;
import com.smarthire.domain.tenant.repository.*;
import com.smarthire.multitenancy.service.TenantPublicUrlService;
import com.smarthire.tenant.interview.dto.HumanInterviewModels.*;
import com.smarthire.tenant.notification.service.NotificationPreferenceService;
import java.time.*;
import java.time.format.DateTimeFormatter;
import java.util.*;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Service;
import org.springframework.util.StringUtils;
@Service
public class HumanInterviewNotificationService {
    public static final String PURPOSE="HUMAN_INTERVIEW";
    @JsonIgnoreProperties(ignoreUnknown = true)
    public record EmailContent(String text, String calendar, String replyToEmail, String replyToName, String html) {
        public EmailContent(String text, String calendar, String replyToEmail, String replyToName) {
            this(text, calendar, replyToEmail, replyToName, null);
        }
        public EmailContent(String text, String calendar) {
            this(text, calendar, null, null, null);
        }
    }
    private final EmailOutboxRepository outbox;
    private final NotificationRepository notifications;
    private final UserRepository users;
    private final ObjectMapper json;
    private final NotificationPreferenceService preferences;
    private final ObjectProvider<TenantPublicUrlService> publicUrls;

    public HumanInterviewNotificationService(
            EmailOutboxRepository outbox,
            NotificationRepository notifications,
            UserRepository users,
            ObjectMapper json,
            NotificationPreferenceService preferences) {
        this(outbox, notifications, users, json, preferences, null);
    }

    @Autowired
    public HumanInterviewNotificationService(
            EmailOutboxRepository outbox,
            NotificationRepository notifications,
            UserRepository users,
            ObjectMapper json,
            NotificationPreferenceService preferences,
            ObjectProvider<TenantPublicUrlService> publicUrls) {
        this.outbox = outbox;
        this.notifications = notifications;
        this.users = users;
        this.json = json;
        this.preferences = preferences;
        this.publicUrls = publicUrls;
    }

    public EmailPreview preview(InterviewView r) {
        String brand = brandName();
        String time=DateTimeFormatter.ofPattern("HH:mm dd/MM/yyyy").withZone(ZoneId.of("Asia/Bangkok")).format(r.start());
        String heading=switch(r.configuration().emailTemplate()) { case "EXECUTIVE" -> "Executive interview invitation"; case "EXPRESS" -> "Interview appointment"; default -> "Interview invitation"; };
        boolean cancelled=r.status().equals("CANCELLED");
        if (cancelled) heading="Interview cancelled";
        return new EmailPreview(brand+" - "+heading+" - "+r.jobTitle(),"Xin chào / Hello "+r.candidateName()+",\n\n"+
            (cancelled ? "Lịch phỏng vấn đã hủy / Your interview has been cancelled.\n" : "Bạn được mời phỏng vấn trực tiếp / You are invited to a human interview.\n")+r.jobTitle()+"\n"+time+" (GMT+07)\n"+
            (r.mode().equals("ONLINE")?r.meetingUrl():r.location())+"\n\n"+Objects.toString(r.configuration().notes(),"")+(cancelled ? "\n\n"+brand : "\n\nVui lòng xác nhận trong mục Lịch phỏng vấn / Please RSVP in your interview schedule.\n"+brand));
    }
    public void invite(InterviewView r,Candidate candidate) { enqueue(r,candidate,"HUMAN_INTERVIEW_INVITATION","Lời mời phỏng vấn trực tiếp"); }
    public void remind(InterviewView r,Candidate candidate) { enqueue(r,candidate,"HUMAN_INTERVIEW_REMINDER","Nhắc lịch phỏng vấn trực tiếp"); }
    public void cancel(InterviewView r,Candidate candidate) { enqueue(r,candidate,"HUMAN_INTERVIEW_CANCELLED","Lịch phỏng vấn đã hủy"); }
    public void requestChange(InterviewView r) {
        if (staffNotifications != null) {
            String body = r.candidateName() + " đề nghị đổi lịch phỏng vấn vị trí " + r.jobTitle()
                    + (StringUtils.hasText(r.configuration().rescheduleReason()) ? ". Lý do: " + r.configuration().rescheduleReason() : ".");
            notifyPanel(r, "HUMAN_INTERVIEW_RESCHEDULE", "Ứng viên yêu cầu đổi lịch", body);
            return;
        }
        for(var p:r.participants()) if(!preferences.webOff(users.getReferenceById(p.userId()),NotificationCategory.HUMAN_INTERVIEW)) notifications.save(Notification.builder().user(users.getReferenceById(p.userId())).type("HUMAN_INTERVIEW_RESCHEDULE").title("Ứng viên yêu cầu đổi lịch").body(r.configuration().rescheduleReason()).payloadJson("{\"interviewId\":"+r.id()+"}").build());
    }
    public void confirmed(InterviewView r) {
        if (staffNotifications == null) return;
        String time=DateTimeFormatter.ofPattern("HH:mm dd/MM/yyyy").withZone(ZoneId.of("Asia/Bangkok")).format(r.start());
        notifyPanel(r, "HUMAN_INTERVIEW_CONFIRMED", "Ứng viên xác nhận lịch phỏng vấn",
                r.candidateName() + " đã xác nhận tham gia phỏng vấn vị trí " + r.jobTitle() + " lúc " + time + " (GMT+07).");
    }
    private void notifyPanel(InterviewView r, String type, String title, String body) {
        var panel=new ArrayList<User>();
        for(var p:r.participants()) users.findById(p.userId()).ifPresent(panel::add);
        staffNotifications.notifyUsers(panel, NotificationCategory.HUMAN_INTERVIEW, type, title, body,
                r.jobId(), r.jobTitle(), r.applicationId(), "/recruiter/jobs/"+r.jobId()+"/interviews");
    }

    /** Optional in unit tests; sends staff events on web + Gmail. */
    @Autowired(required = false)
    private com.smarthire.tenant.notification.service.StaffNotificationService staffNotifications;
    @Autowired(required = false)
    private com.smarthire.tenant.notification.email.TenantEmailRenderer emailRenderer;
    @Autowired(required = false)
    private ObjectProvider<HumanInterviewEmailService> emailSender;
    private void enqueue(InterviewView r,Candidate candidate,String type,String title) {
        var recipients=new LinkedHashMap<Long,User>();
        for(var p:r.participants()) recipients.put(p.userId(),users.getReferenceById(p.userId()));
        User replyUser = resolveReplyToUser(r, recipients);
        String replyToEmail = replyUser != null ? replyUser.getEmail() : null;
        String replyToName = replyUser != null ? replyUser.getFullName() : null;
        var preview=preview(r);
        String htmlContent = null;
        if (emailRenderer != null) {
            java.time.format.DateTimeFormatter dtf = java.time.format.DateTimeFormatter.ofPattern("HH:mm dd/MM/yyyy").withZone(java.time.ZoneId.of("Asia/Bangkok"));
            String timeStr = (r.start() != null ? dtf.format(r.start()) : "") + (r.end() != null ? " - " + dtf.format(r.end()) : "");
            var details = new java.util.ArrayList<com.smarthire.tenant.notification.email.TenantEmailModel.DetailRow>();
            details.add(new com.smarthire.tenant.notification.email.TenantEmailModel.DetailRow("Vị trí tuyển dụng", r.jobTitle()));
            details.add(new com.smarthire.tenant.notification.email.TenantEmailModel.DetailRow("Ứng viên", r.candidateName()));
            details.add(new com.smarthire.tenant.notification.email.TenantEmailModel.DetailRow("Thời gian", timeStr + " (GMT+07)"));
            if (StringUtils.hasText(r.meetingUrl())) {
                details.add(new com.smarthire.tenant.notification.email.TenantEmailModel.DetailRow("Liên kết phỏng vấn", r.meetingUrl()));
            }
            if (StringUtils.hasText(r.location())) {
                details.add(new com.smarthire.tenant.notification.email.TenantEmailModel.DetailRow("Địa điểm", r.location()));
            }
            boolean isCancel = "HUMAN_INTERVIEW_CANCELLED".equals(type);
            var model = com.smarthire.tenant.notification.email.TenantEmailModel.builder()
                    .brand(brandName())
                    .title(title + " - " + r.jobTitle())
                    .badgeText(isCancel ? "Lịch Phỏng Vấn Bị Hủy" : "Phỏng Vấn Trực Tiếp")
                    .badgeColor(isCancel ? "red" : "blue")
                    .headline(title)
                    .paragraphs(java.util.List.of(preview.body()))
                    .details(details)
                    .ctaLabel("Xem Lịch Phỏng Vấn")
                    .ctaUrl(r.meetingUrl())
                    .securityNote("Vui lòng có mặt đúng giờ hoặc thông báo sớm nếu có thay đổi.")
                    .build();
            htmlContent = emailRenderer.renderHtml("tenant-interview-schedule.html", model);
        }

        EmailContent content = new EmailContent(
                title+"\n\n"+preview.body(),
                r.configuration().attachCalendar()?HumanInterviewCalendar.export(List.of(r)):null,
                replyToEmail,
                replyToName,
                htmlContent);
        String body;
        try {
            body=json.writeValueAsString(content);
        } catch(Exception ex) { throw new IllegalStateException("Cannot queue interview email",ex); }
        String subject = title+" - "+r.jobTitle();
        if (candidate != null) {
            String candidatePath="/interview-schedules";
            if(!preferences.webOff(candidate,NotificationCategory.HUMAN_INTERVIEW)) {
                notifications.save(Notification.builder().candidate(candidate).type(type).title(title).body(r.jobTitle()).payloadJson("{\"interviewId\":"+r.id()+",\"path\":\""+candidatePath+"\"}").build());
            }
            if(!preferences.emailOff(candidate,NotificationCategory.HUMAN_INTERVIEW)) {
                saveAndSendImmediate(candidate.getEmail(), subject, body, content);
            }
        }
        for(var user:recipients.values()) {
            String path="/recruiter/jobs/"+r.jobId()+"/interviews";
            if(!preferences.webOff(user,NotificationCategory.HUMAN_INTERVIEW)) notifications.save(Notification.builder().user(user).type(type).title(title).body(r.jobTitle()).payloadJson("{\"interviewId\":"+r.id()+",\"path\":\""+path+"\"}").build());
            if(preferences.emailOff(user,NotificationCategory.HUMAN_INTERVIEW)) continue;
            saveAndSendImmediate(user.getEmail(), subject, body, content);
        }
    }

    private void saveAndSendImmediate(String toEmail, String subject, String body, EmailContent content) {
        boolean sent = false;
        HumanInterviewEmailService senderService = emailSender != null ? emailSender.getIfAvailable() : null;
        if (senderService != null && StringUtils.hasText(toEmail)) {
            try {
                sent = senderService.sendContent(toEmail, subject, content);
            } catch (Exception ignored) {
                // Keep PENDING in EmailOutbox for background retry if immediate send fails
            }
        }
        outbox.save(EmailOutbox.builder()
                .toEmail(toEmail)
                .subject(subject)
                .body(body)
                .purpose(PURPOSE)
                .status(sent ? com.smarthire.domain.enums.NotificationStatus.SENT : com.smarthire.domain.enums.NotificationStatus.PENDING)
                .attempts(sent ? 1 : 0)
                .sentAt(sent ? Instant.now() : null)
                .build());
    }

    private String brandName() {
        if (publicUrls == null) {
            return "SmartHire";
        }
        try {
            return TenantPublicUrlService.brandOrDefault(publicUrls.getIfAvailable());
        } catch (Exception ignored) {
            return "SmartHire";
        }
    }

    private static User resolveReplyToUser(InterviewView r, Map<Long, User> recipients) {
        try {
            if (r.participants() != null) {
                for (var p : r.participants()) {
                    if ("LEAD".equalsIgnoreCase(p.role())) {
                        User lead = recipients.get(p.userId());
                        if (lead != null && StringUtils.hasText(lead.getEmail())) {
                            return lead;
                        }
                    }
                }
            }
            for (User u : recipients.values()) {
                if (u != null && StringUtils.hasText(u.getEmail())) {
                    return u;
                }
            }
        } catch (Exception ignored) {
            // Ignore proxy errors
        }
        return null;
    }
}
