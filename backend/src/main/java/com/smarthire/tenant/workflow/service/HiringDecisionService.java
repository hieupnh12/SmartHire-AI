package com.smarthire.tenant.workflow.service;

import com.smarthire.common.exception.BusinessException;
import com.smarthire.domain.enums.ApplicationStatus;
import com.smarthire.domain.enums.HiringDecisionType;
import com.smarthire.domain.enums.NotificationCategory;
import com.smarthire.domain.tenant.entity.Application;
import com.smarthire.domain.tenant.entity.EmailOutbox;
import com.smarthire.domain.tenant.entity.HiringDecision;
import com.smarthire.domain.tenant.entity.Notification;
import com.smarthire.domain.tenant.entity.User;
import com.smarthire.domain.tenant.repository.ApplicationRepository;
import com.smarthire.domain.tenant.repository.EmailOutboxRepository;
import com.smarthire.domain.tenant.repository.HiringDecisionRepository;
import com.smarthire.domain.tenant.repository.NotificationRepository;
import com.smarthire.domain.tenant.repository.UserRepository;
import com.smarthire.tenant.applicant.dto.ApplicantModels.ApplicationDetail;
import com.smarthire.tenant.applicant.service.ApplicantService;
import com.smarthire.tenant.applicant.service.ApplicationClosureService;
import com.smarthire.tenant.cv.service.CvAccess;
import com.smarthire.tenant.notification.service.NotificationPreferenceService;
import com.smarthire.tenant.workflow.dto.HiringDecisionModels.DecisionRequest;
import com.smarthire.tenant.workflow.dto.HiringDecisionModels.DecisionView;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.function.Function;
import java.util.stream.Collectors;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/** WF-03: formal hiring decisions by the job owner and the candidate's answer to an offer. */
@Service
public class HiringDecisionService {
    private static final String EMAIL_PURPOSE = ApplicationClosureService.EMAIL_PURPOSE;
    private static final Set<ApplicationStatus> HIRE_FROM = Set.of(ApplicationStatus.HUMAN_INTERVIEW, ApplicationStatus.OFFER);

    private final ApplicationRepository applications;
    private final HiringDecisionRepository decisions;
    private final UserRepository users;
    private final ApplicantService applicants;
    private final CvAccess access;
    private final NotificationRepository notifications;
    private final EmailOutboxRepository emails;
    private final NotificationPreferenceService preferences;

    @org.springframework.beans.factory.annotation.Autowired(required = false)
    private com.smarthire.tenant.notification.email.TenantEmailRenderer emailRenderer;
    @org.springframework.beans.factory.annotation.Autowired(required = false)
    private com.smarthire.multitenancy.service.TenantPublicUrlService publicUrls;
    @org.springframework.beans.factory.annotation.Autowired(required = false)
    private RecruitmentWorkflowService workflow;
    @org.springframework.beans.factory.annotation.Autowired(required = false)
    private com.smarthire.tenant.auth.service.InviteMailSender mailSender;

    public HiringDecisionService(ApplicationRepository applications, HiringDecisionRepository decisions,
            UserRepository users, ApplicantService applicants, CvAccess access, NotificationRepository notifications,
            EmailOutboxRepository emails, NotificationPreferenceService preferences) {
        this.applications = applications;
        this.decisions = decisions;
        this.users = users;
        this.applicants = applicants;
        this.access = access;
        this.notifications = notifications;
        this.emails = emails;
        this.preferences = preferences;
    }

    @Transactional
    public DecisionView decide(long applicationId, DecisionRequest request) {
        Application application = staffApplication(applicationId, true);
        access.requirePrimaryRecruiter(application.getJob());
        if (application.getArchivedAt() != null || application.getStatus() == ApplicationStatus.HIRED
                || ApplicationClosureService.closed(application.getStatus())) {
            throw new BusinessException("Application is closed", HttpStatus.CONFLICT, "APPLICATION_CLOSED");
        }
        String reason = request.reason() == null || request.reason().isBlank() ? null : request.reason().trim();
        HiringDecisionType type = request.decision();
        if (type != HiringDecisionType.HIRE && reason == null) {
            throw new BusinessException("A reason is required", HttpStatus.BAD_REQUEST, "DECISION_REASON_REQUIRED");
        }
        switch (type) {
            case HIRE -> {
                boolean allowed = workflow != null
                        ? workflow.canExtendOffer(application)
                        : HIRE_FROM.contains(application.getStatus());
                if (!allowed) {
                    throw new BusinessException("Ứng viên cần hoàn thành các vòng đánh giá trước khi gửi Offer",
                            HttpStatus.CONFLICT, "DECISION_NOT_ALLOWED");
                }
                if (application.getStatus() != ApplicationStatus.OFFER) {
                    var job = application.getJob();
                    if (job != null && job.getHeadcount() != null && job.getHeadcount() > 0) {
                        long hired = applications.countByJob_IdAndStatusAndArchivedAtIsNull(job.getId(), ApplicationStatus.HIRED);
                        if (hired >= job.getHeadcount()) {
                            throw new BusinessException(
                                    "Vị trí này đã tuyển đủ số lượng yêu cầu (" + hired + "/" + job.getHeadcount() + "), không thể gửi thêm Offer",
                                    HttpStatus.CONFLICT,
                                    "JOB_HEADCOUNT_FILLED");
                        }
                    }
                    applicants.changeStatus(applicationId, ApplicationStatus.OFFER.name(),
                            reason == null ? "Hiring decision: offer extended" : reason);
                }
                notifyOffer(application);
            }
            case REJECT -> applicants.changeStatus(applicationId, ApplicationStatus.REJECTED.name(), reason);
            case HOLD -> { }
        }
        User actor = access.actor();
        HiringDecision saved = decisions.save(HiringDecision.builder()
                .application(application).decision(type).reason(reason).decidedBy(actor.getId()).build());
        return view(saved, Map.of(actor.getId(), actor));
    }

    @Transactional(readOnly = true)
    public List<DecisionView> list(long applicationId) {
        staffApplication(applicationId, false);
        List<HiringDecision> rows = decisions.findByApplication_IdOrderByIdDesc(applicationId);
        Map<Long, User> deciders = users.findAllById(rows.stream().map(HiringDecision::getDecidedBy).distinct().toList())
                .stream().collect(Collectors.toMap(User::getId, Function.identity()));
        return rows.stream().map(row -> view(row, deciders)).toList();
    }

    @Transactional
    public ApplicationDetail respondToOffer(long applicationId, boolean accept, String reason) {
        ApplicationDetail detail = applicants.respondToOffer(applicationId, accept, reason);
        Application application = applications.findById(applicationId).orElseThrow();
        notifyRecruiters(application, accept);
        return detail;
    }

    private Application staffApplication(long id, boolean lock) {
        if (!access.staff()) {
            throw new BusinessException("Recruiter access required", HttpStatus.FORBIDDEN, "APPLICATION_FORBIDDEN");
        }
        Application application = (lock ? applications.findByIdForUpdate(id) : applications.findById(id))
                .orElseThrow(() -> new BusinessException("Application not found", HttpStatus.NOT_FOUND,
                        "APPLICATION_NOT_FOUND"));
        access.requireJob(application.getJob());
        return application;
    }

    private void notifyOffer(Application application) {
        var candidate = application.getCandidate();
        String title = "Bạn nhận được offer: " + application.getJob().getTitle();
        String body = "Chúc mừng! Nhà tuyển dụng đã gửi offer cho vị trí " + application.getJob().getTitle()
                + ". Vui lòng vào trang Đơn ứng tuyển để chấp nhận hoặc từ chối.";
        if (!preferences.webOff(candidate, NotificationCategory.APPLICATION)) {
            notifications.save(Notification.builder().candidate(candidate).type("APPLICATION_OFFER").title(title).body(body)
                    .payloadJson(payload("/applications/" + application.getId(), application.getId())).build());
        }
        if (!preferences.emailOff(candidate, NotificationCategory.APPLICATION)) {
            String emailBody = body;
            if (emailRenderer != null) {
                String brand = com.smarthire.multitenancy.service.TenantPublicUrlService.brandOrDefault(publicUrls);
                String portalUrl = publicUrls != null ? publicUrls.path("/applications/" + application.getId()) : null;
                var model = com.smarthire.tenant.notification.email.TenantEmailModel.builder()
                        .brand(brand)
                        .title(title)
                        .badgeText("Thư Mời Nhận Việc (Offer)")
                        .badgeColor("green")
                        .headline("Chúc Mừng Bạn Đã Nhận Được Thư Mời Nhận Việc!")
                        .recipientName(candidate.getFullName())
                        .paragraphs(java.util.List.of(
                                "Chúng tôi vô cùng ấn tượng với năng lực và hành trình thể hiện của bạn qua các vòng tuyển dụng cho vị trí " + application.getJob().getTitle() + ".",
                                "Ban Tuyển dụng trân trọng gửi tới bạn lời mời gia nhập đội ngũ. Vui lòng truy cập cổng thông tin ứng viên để xem chi tiết lời mời và phản hồi."))
                        .details(java.util.List.of(
                                new com.smarthire.tenant.notification.email.TenantEmailModel.DetailRow("Vị trí tuyển dụng", application.getJob().getTitle()),
                                new com.smarthire.tenant.notification.email.TenantEmailModel.DetailRow("Trạng thái", "Đã gửi Offer")))
                        .ctaLabel("Xem Thư Mời Nhận Việc")
                        .ctaUrl(portalUrl)
                        .securityNote("Vui lòng phản hồi trước thời hạn quy định trong chi tiết thư mời.")
                        .build();
                emailBody = emailRenderer.renderOrFallback("tenant-general.html", model);
            }
            emails.save(mailSender != null
                    ? mailSender.sendAndBuildOutbox(EMAIL_PURPOSE, null, candidate.getEmail(), title, emailBody)
                    : EmailOutbox.builder().purpose(EMAIL_PURPOSE).toEmail(candidate.getEmail()).subject(title).body(emailBody).build());
        }
    }

    private void notifyRecruiters(Application application, boolean accepted) {
        Map<Long, User> recipients = new LinkedHashMap<>();
        if (application.getJob().getCreatedBy() != null) recipients.put(application.getJob().getCreatedBy().getId(), application.getJob().getCreatedBy());
        if (application.getAssignee() != null) recipients.put(application.getAssignee().getId(), application.getAssignee());
        String title = (accepted ? "Ứng viên đã chấp nhận offer: " : "Ứng viên đã từ chối offer: ") + application.getJob().getTitle();
        String body = application.getCandidate().getFullName() + (accepted
                ? " đã chấp nhận offer và được chuyển sang trạng thái Đã tuyển."
                : " đã từ chối offer." + (application.getWithdrawReason() == null ? "" : " Lý do: " + application.getWithdrawReason()));
        String path = "/recruiter/jobs/" + application.getJob().getId() + "/applicants";
        for (User user : recipients.values()) {
            if (!preferences.webOff(user, NotificationCategory.APPLICATION)) {
                notifications.save(Notification.builder().user(user).type(accepted ? "OFFER_ACCEPTED" : "OFFER_DECLINED")
                        .title(title).body(body).payloadJson(payload(path, application.getId())).build());
            }
            if (!preferences.emailOff(user, NotificationCategory.APPLICATION)) {
                String emailBody = body;
                if (emailRenderer != null) {
                    String brand = com.smarthire.multitenancy.service.TenantPublicUrlService.brandOrDefault(publicUrls);
                    String adminUrl = publicUrls != null ? publicUrls.path(path) : null;
                    var model = com.smarthire.tenant.notification.email.TenantEmailModel.builder()
                            .brand(brand)
                            .title(title)
                            .badgeText(accepted ? "Offer Được Chấp Nhận" : "Offer Bị Từ Chối")
                            .badgeColor(accepted ? "green" : "amber")
                            .headline(title)
                            .recipientName(user.getFullName())
                            .paragraphs(java.util.List.of(
                                    body,
                                    "Vui lòng truy cập trang quản trị ứng viên để theo dõi tiến độ."))
                            .details(java.util.List.of(
                                    new com.smarthire.tenant.notification.email.TenantEmailModel.DetailRow("Ứng viên", application.getCandidate().getFullName()),
                                    new com.smarthire.tenant.notification.email.TenantEmailModel.DetailRow("Vị trí tuyển dụng", application.getJob().getTitle()),
                                    new com.smarthire.tenant.notification.email.TenantEmailModel.DetailRow("Trạng thái", accepted ? "ĐÃ TUYỂN (Hired)" : "TỪ CHỐI OFFER")))
                            .ctaLabel("Quản Lý Ứng Viên")
                            .ctaUrl(adminUrl)
                            .build();
                    emailBody = emailRenderer.renderOrFallback("tenant-staff-alert.html", model);
                }
                emails.save(mailSender != null
                        ? mailSender.sendAndBuildOutbox(EMAIL_PURPOSE, null, user.getEmail(), title, emailBody)
                        : EmailOutbox.builder().purpose(EMAIL_PURPOSE).toEmail(user.getEmail()).subject(title).body(emailBody).build());
            }
        }
    }

    private static String payload(String path, long applicationId) {
        return "{\"path\":\"" + path + "\",\"applicationId\":" + applicationId + "}";
    }

    private static DecisionView view(HiringDecision row, Map<Long, User> deciders) {
        User decider = deciders.get(row.getDecidedBy());
        return new DecisionView(row.getId(), row.getApplication().getId(), row.getDecision(), row.getReason(),
                row.getDecidedBy(), decider == null ? null : decider.getFullName(), row.getCreatedAt());
    }
}
