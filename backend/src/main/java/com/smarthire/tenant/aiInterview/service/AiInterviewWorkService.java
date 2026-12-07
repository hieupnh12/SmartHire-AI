package com.smarthire.tenant.aiInterview.service;

import com.smarthire.domain.enums.AiInterviewStatus;
import com.smarthire.domain.enums.NotificationStatus;
import com.smarthire.domain.tenant.repository.AiInterviewRepository;
import com.smarthire.domain.tenant.repository.EmailOutboxRepository;
import com.smarthire.tenant.applicant.service.ApplicationClosureService;
import com.smarthire.tenant.auth.service.InviteMailSender;
import com.smarthire.tenant.job.service.JobAlertService;
import com.smarthire.tenant.notification.service.StaffNotificationService;
import java.time.Instant;
import java.util.ArrayList;
import java.util.List;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
public class AiInterviewWorkService {
    public record Pending(long id, String kind) {}
    private static final List<String> EMAIL_PURPOSES = List.of(
            "AI_INTERVIEW_RESULT",
            "ASSESSMENT_INVITATION",
            ApplicationClosureService.EMAIL_PURPOSE,
            "ASSESSMENT_RESULT",
            StaffNotificationService.EMAIL_PURPOSE,
            com.smarthire.tenant.notification.service.CandidateNotificationService.EMAIL_PURPOSE,
            JobAlertService.EMAIL_PURPOSE);
    private final AiInterviewRepository interviews;
    private final EmailOutboxRepository emails;
    private final InviteMailSender mail;
    public AiInterviewWorkService(AiInterviewRepository interviews, EmailOutboxRepository emails, InviteMailSender mail) {
        this.interviews = interviews; this.emails = emails; this.mail = mail;
    }
    @Transactional(readOnly = true)
    public List<Pending> pending() {
        var result = new ArrayList<Pending>();
        interviews.findTop50ByStatusInOrderByIdAsc(List.of(AiInterviewStatus.GENERATING, AiInterviewStatus.SCORING))
                .forEach(i -> result.add(new Pending(i.getId(), i.getStatus().name())));
        interviews.findByStatusAndApplication_StatusOrderByIdAsc(AiInterviewStatus.IN_PROGRESS,
                        com.smarthire.domain.enums.ApplicationStatus.INTERVIEW).stream()
                .filter(i -> i.getStartedAt() == null && i.getCompletedAt() == null && InterviewPolicies.isConversation(i))
                .limit(50).forEach(i -> result.add(new Pending(i.getId(), "GENERATING")));
        emails.findTop50ByPurposeAndStatusInAndAttemptsLessThanOrderByIdAsc("AI_INTERVIEW_RESULT", List.of(NotificationStatus.PENDING, NotificationStatus.FAILED), 3)
                .forEach(e -> result.add(new Pending(e.getId(), "EMAIL")));
        emails.findTop50ByPurposeAndStatusInAndAttemptsLessThanOrderByIdAsc("ASSESSMENT_INVITATION", List.of(NotificationStatus.PENDING, NotificationStatus.FAILED), 3)
                .forEach(e -> result.add(new Pending(e.getId(), "EMAIL")));
        emails.findTop50ByPurposeAndStatusInAndAttemptsLessThanOrderByIdAsc(ApplicationClosureService.EMAIL_PURPOSE, List.of(NotificationStatus.PENDING, NotificationStatus.FAILED), 3)
                .forEach(e -> result.add(new Pending(e.getId(), "EMAIL")));
        emails.findTop50ByPurposeAndStatusInAndAttemptsLessThanOrderByIdAsc("ASSESSMENT_RESULT", List.of(NotificationStatus.PENDING, NotificationStatus.FAILED), 3)
                .forEach(e -> result.add(new Pending(e.getId(), "EMAIL")));
        emails.findTop50ByPurposeAndStatusInAndAttemptsLessThanOrderByIdAsc(StaffNotificationService.EMAIL_PURPOSE, List.of(NotificationStatus.PENDING, NotificationStatus.FAILED), 3).forEach(e -> result.add(new Pending(e.getId(), "EMAIL")));
        emails.findTop50ByPurposeAndStatusInAndAttemptsLessThanOrderByIdAsc(com.smarthire.tenant.notification.service.CandidateNotificationService.EMAIL_PURPOSE, List.of(NotificationStatus.PENDING, NotificationStatus.FAILED), 3).forEach(e -> result.add(new Pending(e.getId(), "EMAIL")));
        emails.findTop50ByPurposeAndStatusInAndAttemptsLessThanOrderByIdAsc(JobAlertService.EMAIL_PURPOSE, List.of(NotificationStatus.PENDING, NotificationStatus.FAILED), 3).forEach(e -> result.add(new Pending(e.getId(), "EMAIL")));
        return result;
    }
    @Transactional(noRollbackFor = RuntimeException.class)
    public void sendEmail(long id) {
        var email = emails.findLockedById(id).orElse(null);
        if (email == null || !EMAIL_PURPOSES.contains(email.getPurpose()) || email.getStatus() == NotificationStatus.SENT || email.getAttempts() >= 3) return;
        email.setAttempts(email.getAttempts() + 1);
        boolean sent = false;
        try {
            sent = mail.send(email.getToEmail(), email.getSubject(), email.getBody());
        } catch (RuntimeException ex) {
            email.setStatus(NotificationStatus.FAILED);
            return;
        }
        email.setStatus(sent ? NotificationStatus.SENT : NotificationStatus.FAILED);
        if (sent) email.setSentAt(Instant.now());
    }
}
