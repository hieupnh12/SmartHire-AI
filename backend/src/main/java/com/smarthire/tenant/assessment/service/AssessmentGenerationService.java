package com.smarthire.tenant.assessment.service;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.smarthire.common.exception.BusinessException;
import com.smarthire.domain.enums.*;
import com.smarthire.domain.tenant.entity.*;
import com.smarthire.domain.tenant.repository.*;
import com.smarthire.tenant.assessment.dto.request.AssessmentConfigRequest;
import com.smarthire.tenant.assessment.dto.request.QuestionRequest;
import com.smarthire.tenant.assessment.dto.response.JobTestResponse;
import com.smarthire.tenant.assessment.mapper.AssessmentMapper;
import com.smarthire.tenant.cv.service.CvAccess;
import com.smarthire.tenant.notification.service.NotificationPreferenceService;
import java.math.BigDecimal;
import java.math.RoundingMode;
import java.util.*;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.transaction.annotation.Propagation;

@Service
public class AssessmentGenerationService {
    public record AutomationStatus(int eligible, int generated, int pending, boolean bankReady, String bankError) {}
    private final JobRepository jobs;
    private final JobTestRepository tests;
    private final JobSkillRepository skills;
    private final QuestionRepository questions;
    private final OptionRepository options;
    private final ApplicationRepository applications;
    private final AiInterviewRepository aiInterviews;
    private final NotificationRepository notifications;
    private final EmailOutboxRepository outbox;
    private final CvAccess access;
    private final AssessmentMapper mapper;
    private final ObjectMapper json;
    private final NotificationPreferenceService preferences;

    @org.springframework.beans.factory.annotation.Autowired(required = false)
    private ApplicationStatusHistoryRepository history;
    @org.springframework.beans.factory.annotation.Autowired(required = false)
    private RecruitmentStageRepository stages;
    @org.springframework.beans.factory.annotation.Autowired(required = false)
    private AssessmentGradingService grading;
    @org.springframework.beans.factory.annotation.Autowired(required = false)
    private SubmissionRepository submissions;
    @org.springframework.beans.factory.annotation.Autowired(required = false)
    private com.smarthire.tenant.notification.email.TenantEmailRenderer emailRenderer;
    @org.springframework.beans.factory.annotation.Autowired(required = false)
    private com.smarthire.multitenancy.service.TenantPublicUrlService publicUrls;
    @org.springframework.beans.factory.annotation.Autowired(required = false)
    private com.smarthire.tenant.workflow.service.RecruitmentWorkflowService workflow;
    @org.springframework.beans.factory.annotation.Autowired(required = false)
    private com.smarthire.tenant.auth.service.InviteMailSender mailSender;

    public AssessmentGenerationService(JobRepository jobs, JobTestRepository tests, JobSkillRepository skills,
            QuestionRepository questions, OptionRepository options, ApplicationRepository applications,
            AiInterviewRepository aiInterviews, NotificationRepository notifications, EmailOutboxRepository outbox,
            CvAccess access, AssessmentMapper mapper, ObjectMapper json, NotificationPreferenceService preferences) {
        this.jobs = jobs; this.tests = tests; this.skills = skills; this.questions = questions; this.options = options;
        this.applications = applications; this.aiInterviews = aiInterviews; this.notifications = notifications;
        this.outbox = outbox; this.access = access; this.mapper = mapper; this.json = json; this.preferences = preferences;
    }

    @Transactional(readOnly = true)
    public AssessmentConfigRequest config(long jobId) {
        Job job = staffJob(jobId);
        return readConfig(job);
    }

    @Transactional(readOnly = true)
    public AutomationStatus status(long jobId) {
        Job job = staffJob(jobId);
        var config = readConfig(job);
        var eligible = eligibleApplications(jobId);
        int generated = (int) eligible.stream().filter(tests::existsByAssignedApplication_Id).count();
        String error = null;
        if (config != null) {
            try { select(job, config); } catch (BusinessException ex) { error = ex.getMessage(); }
        }
        return new AutomationStatus(eligible.size(), generated, eligible.size() - generated, config != null && error == null, error);
    }

    @Transactional
    public AssessmentConfigRequest saveConfig(long jobId, AssessmentConfigRequest config) {
        Job job = staffJob(jobId);
        validate(job, config);
        if (config.objectiveDurationMinutes() != null && config.objectiveDurationMinutes() >= config.durationMinutes()) throw invalid("Objective duration must be less than total duration");
        // The configuration acts as a template/rule; question availability is validated during actual test generation
        // or reported via automation_status.
        job.setAssessmentConfigJson(json.valueToTree(config));

        if (config.autoGradingEnabled() != null || config.strictProctorEnabled() != null) {
            var jobTests = tests.findByJob_IdOrderByIdDesc(jobId);
            String cleanMeetUrl = blankToNull(config.proctorMeetUrl());
            for (var t : jobTests) {
                if (config.autoGradingEnabled() != null) {
                    t.setAutoGradingEnabled(config.autoGradingEnabled());
                }
                if (config.strictProctorEnabled() != null && !AssessmentDemoSeedService.isDemoPaper(t)) {
                    boolean alreadyStarted = submissions != null
                            && submissions.existsByTest_IdAndStatusNot(t.getId(), TestSubmissionStatus.NOT_STARTED);
                    if (!alreadyStarted) {
                        t.setStrictProctorEnabled(config.strictProctorEnabled());
                        t.setProctorMeetUrl(cleanMeetUrl);
                    }
                }
            }
            tests.saveAll(jobTests);

            if (Boolean.TRUE.equals(config.autoGradingEnabled()) && grading != null) {
                grading.autoGradeJobSubmissions(jobId);
            }
        }
        return config;
    }

    @Transactional
    public JobTestResponse generate(long jobId) {
        Job job = staffJob(jobId);
        var config = readConfig(job);
        if (config == null) throw invalid("Save the assessment structure first");
        return mapper.response(create(job, config, null, access.actor()));
    }

    @Transactional
    public JobTestResponse generateForApplicationExplicit(long jobId, long applicationId) {
        return generateForApplicationExplicit(jobId, applicationId, null);
    }

    @Transactional
    public JobTestResponse generateForApplicationExplicit(long jobId, long applicationId, String displayTimeNote) {
        Job job = staffJob(jobId);
        var config = readConfig(job);
        if (config == null) throw invalid("Cần cấu hình bài tập cho vị trí trước khi tạo đề");
        var application = applications.findById(applicationId)
                .orElseThrow(() -> new BusinessException("Không tìm thấy hồ sơ", HttpStatus.NOT_FOUND, "APPLICATION_NOT_FOUND"));
        if (application.getJob().getId() != jobId) {
            throw invalid("Hồ sơ ứng viên không thuộc vị trí này");
        }
        if (application.getArchivedAt() != null || application.getWithdrawnAt() != null
                || com.smarthire.tenant.applicant.service.ApplicationClosureService.closed(application.getStatus())) {
            throw new BusinessException("Hồ sơ không đủ điều kiện để giao bài Assessment", HttpStatus.CONFLICT, "APPLICATION_NOT_ELIGIBLE");
        }
        if (workflow != null) {
            workflow.requirePrerequisites(application, RecruitmentStageCode.ASSESSMENT);
        } else if (application.getCvScreeningStatus() != CvScreeningStatus.PASSED) {
            throw new BusinessException("Ứng viên phải vượt qua vòng lọc CV trước khi giao bài Assessment", HttpStatus.CONFLICT, "CV_SCREENING_NOT_PASSED");
        }
        if (application.getStatus() != ApplicationStatus.ASSESSMENT) {
            throw new BusinessException("Hồ sơ chưa ở vòng Assessment", HttpStatus.CONFLICT, "APPLICATION_NOT_ELIGIBLE");
        }
        if (tests.existsByAssignedApplication_Id(applicationId)) {
            throw invalid("Ứng viên này đã có bài đánh giá riêng");
        }
        JobTest test = create(job, config, application, access.actor());
        if (displayTimeNote != null && !displayTimeNote.trim().isEmpty()) {
            String note = displayTimeNote.trim();
            test.setDisplayTimeNote(note.length() > 255 ? note.substring(0, 255) : note);
            tests.save(test);
        }
        if (application.getStatus() != ApplicationStatus.ASSESSMENT) {
            if (history != null) {
                var row = new ApplicationStatusHistory();
                row.setApplication(application);
                row.setFromStatus(application.getStatus().name());
                row.setToStatus(ApplicationStatus.ASSESSMENT.name());
                row.setChangedBy(access.actor().getId());
                row.setNote("Assessment generated: " + test.getTitle());
                history.save(row);
            }
            application.setStatus(ApplicationStatus.ASSESSMENT);
            if (stages != null) {
                stages.findByJob_IdOrderBySortOrderAsc(jobId).stream()
                        .filter(stage -> "Assessment".equalsIgnoreCase(stage.getName())).findFirst()
                        .ifPresent(application::setStage);
            }
            applications.save(application);
        }
        String path = "/assessments?applicationId=" + applicationId;
        String title = "Bài Assessment đã sẵn sàng";
        String body = "Bạn đã được giao bài đánh giá năng lực cho vị trí " + test.getJob().getTitle()
                + ". Bài \"" + test.getTitle() + "\" đã được tạo riêng cho bạn. Thời gian làm bài "
                + test.getDurationMinutes() + " phút, tính từ lúc bắt đầu."
                + (test.getDisplayTimeNote() != null && !test.getDisplayTimeNote().isBlank()
                        ? " Thời gian / hạn tham gia: " + test.getDisplayTimeNote() + "."
                        : "")
                + (test.isStrictProctorEnabled()
                        ? " Lưu ý: Bài thi áp dụng Giám sát trực tiếp (Strict Live Proctoring) — bạn cần quét mã QR mở camera giám sát trực tiếp bằng điện thoại phụ góc 45° và chờ Giám sát viên duyệt trước khi bắt đầu."
                        : "");
        if (!preferences.webOff(application.getCandidate(), NotificationCategory.ASSESSMENT)) {
            notifications.save(Notification.builder().candidate(application.getCandidate()).type("ASSESSMENT_INVITATION")
                    .title(title).body(body).payloadJson("{\"testId\":" + test.getId() + ",\"applicationId\":" + applicationId
                            + ",\"path\":\"" + path + "\"}").build());
        }
        sendAssessmentInvitationEmail(application, test, title, body, path);
        return mapper.response(test);
    }

    @Transactional(readOnly = true)
    public List<Long> eligibleApplications(long jobId) {
        return applications.findByJob_IdOrderByIdDesc(jobId).stream()
                .filter(a -> a.getStatus() == ApplicationStatus.ASSESSMENT
                        && a.getArchivedAt() == null && a.getWithdrawnAt() == null
                        && (workflow != null
                                ? workflow.areAllPrerequisitesMet(a, RecruitmentStageCode.ASSESSMENT)
                                : a.getCvScreeningStatus() == CvScreeningStatus.PASSED))
                .map(Application::getId)
                .toList();
    }

    @Transactional(readOnly = true)
    public List<Long> pending() {
        var ids = new ArrayList<Long>();
        for (var job : jobs.findByDeletedAtIsNullOrderByIdDesc()) {
            var config = readConfig(job);
            if (config == null || !config.autoAssign()) continue;
            for (var id : eligibleApplications(job.getId())) {
                if (!tests.existsByAssignedApplication_Id(id)) ids.add(id);
                if (ids.size() == 50) return ids;
            }
        }
        return ids;
    }

    @Transactional(propagation = Propagation.REQUIRES_NEW)
    public boolean generateForApplication(long id) {
        var application = applications.findByIdForUpdate(id).orElse(null);
        boolean prereqMet = application != null && (workflow != null
                ? workflow.areAllPrerequisitesMet(application, RecruitmentStageCode.ASSESSMENT)
                : application.getCvScreeningStatus() == CvScreeningStatus.PASSED);
        if (application == null || application.getStatus() != ApplicationStatus.ASSESSMENT
                || !prereqMet
                || application.getArchivedAt() != null || application.getWithdrawnAt() != null
                || application.getJob().getDeletedAt() != null || tests.existsByAssignedApplication_Id(id)) return false;
        var config = readConfig(application.getJob());
        if (config == null || !config.autoAssign()) return false;
        JobTest test = create(application.getJob(), config, application, application.getJob().getCreatedBy());
        String path = "/assessments?applicationId=" + id;
        String title = "Bài Assessment đã sẵn sàng";
        String body = "Bạn đã vượt qua vòng Lọc CV cho vị trí " + test.getJob().getTitle()
                + ". Bài \"" + test.getTitle() + "\" đã được tạo riêng cho bạn. Thời gian làm bài "
                + test.getDurationMinutes() + " phút, tính từ lúc bắt đầu.";
        if (!preferences.webOff(application.getCandidate(), NotificationCategory.ASSESSMENT)) {
            notifications.save(Notification.builder().candidate(application.getCandidate()).type("ASSESSMENT_INVITATION")
                    .title(title).body(body).payloadJson("{\"testId\":" + test.getId() + ",\"applicationId\":" + id
                            + ",\"path\":\"" + path + "\"}").build());
        }
        sendAssessmentInvitationEmail(application, test, title, body, path);
        return true;
    }

    private void sendAssessmentInvitationEmail(Application application, JobTest test, String title, String body, String path) {
        if (application.getCandidate().getEmail() == null || application.getCandidate().getEmail().isBlank()
                || preferences.emailOff(application.getCandidate(), NotificationCategory.ASSESSMENT)) {
            return;
        }
        String toEmail = application.getCandidate().getEmail().trim();
        String subject = title + " — " + test.getJob().getTitle();
        String link = publicUrls != null ? publicUrls.path(path) : null;
        String textFallback = body + "\n\nĐăng nhập vào workspace để mở mục Bài đánh giá.";
        String htmlBody = null;
        if (emailRenderer != null) {
            String brand = com.smarthire.multitenancy.service.TenantPublicUrlService.brandOrDefault(publicUrls);
            var model = com.smarthire.tenant.notification.email.TenantEmailModel.builder()
                    .brand(brand)
                    .title(subject)
                    .badgeText("Vòng Đánh Giá Chuyên Môn")
                    .badgeColor("blue")
                    .headline("Bài Đánh Giá Năng Lực Đã Sẵn Sàng")
                    .recipientName(application.getCandidate().getFullName())
                    .paragraphs(java.util.List.of(body))
                    .details(buildDetails(test))
                    .ctaLabel("Làm Bài Assessment")
                    .ctaUrl(link)
                    .build();
            htmlBody = emailRenderer.renderHtml("tenant-invitation.html", model);
        }
        boolean sent = false;
        if (mailSender != null) {
            try {
                sent = htmlBody != null
                        ? mailSender.send(toEmail, subject, textFallback, htmlBody)
                        : mailSender.send(toEmail, subject, textFallback);
            } catch (Exception ignored) {
                // Keep PENDING in EmailOutbox for background retry if immediate send fails
            }
        }
        outbox.save(EmailOutbox.builder().purpose("ASSESSMENT_INVITATION")
                .toEmail(toEmail).subject(subject)
                .body(htmlBody != null ? htmlBody : textFallback)
                .status(sent ? NotificationStatus.SENT : NotificationStatus.PENDING)
                .attempts(sent ? 1 : 0)
                .sentAt(sent ? java.time.Instant.now() : null)
                .build());
    }

    private static List<com.smarthire.tenant.notification.email.TenantEmailModel.DetailRow> buildDetails(JobTest test) {
        var rows = new ArrayList<com.smarthire.tenant.notification.email.TenantEmailModel.DetailRow>();
        rows.add(new com.smarthire.tenant.notification.email.TenantEmailModel.DetailRow("Vị trí tuyển dụng", test.getJob().getTitle()));
        rows.add(new com.smarthire.tenant.notification.email.TenantEmailModel.DetailRow("Tên bài đánh giá", test.getTitle()));
        rows.add(new com.smarthire.tenant.notification.email.TenantEmailModel.DetailRow("Thời gian làm bài", test.getDurationMinutes() + " phút"));
        if (test.getDisplayTimeNote() != null && !test.getDisplayTimeNote().isBlank()) {
            rows.add(new com.smarthire.tenant.notification.email.TenantEmailModel.DetailRow(
                    "Thời gian / Hạn tham gia", test.getDisplayTimeNote()));
        }
        return rows;
    }

    private JobTest create(Job job, AssessmentConfigRequest config, Application application, User creator) {
        var selected = select(job, config);
        int total = config.sections().stream().mapToInt(s -> s.count() * s.points()).sum();
        var test = JobTest.builder().job(job).assignedApplication(application).createdBy(creator)
                .title(shortTitle(job.getTitle()))
                .description("Tạo tự động từ ngân hàng câu hỏi theo cấu hình của job.")
                .durationMinutes(config.durationMinutes()).objectiveDurationMinutes(config.objectiveDurationMinutes())
                .passingScore(BigDecimal.valueOf(total).multiply(BigDecimal.valueOf(config.passingPercent()))
                        .divide(BigDecimal.valueOf(100), 2, RoundingMode.HALF_UP))
                .codingTestWeightPercent(config.codingTestWeightPercent() != null ? config.codingTestWeightPercent() : 80)
                .autoGradingEnabled(Boolean.TRUE.equals(config.autoGradingEnabled()))
                .strictProctorEnabled(Boolean.TRUE.equals(config.strictProctorEnabled()))
                .proctorMeetUrl(blankToNull(config.proctorMeetUrl()))
                .origin(TestOrigin.GENERATED)
                .status(application == null ? TestStatus.DRAFT : TestStatus.PUBLISHED).build();
        tests.save(test);
        int order = 0;
        for (var selection : selected) {
            var source = selection.source();
            var copy = Question.builder().test(test).questionText(source.getQuestionText())
                    .questionType(source.getQuestionType()).difficulty(source.getDifficulty()).skill(source.getSkill())
                    .explanation(source.getExplanation()).points(selection.points()).questionOrder(order++)
                    .authoringMetadata(source.getAuthoringMetadata() == null ? null : source.getAuthoringMetadata().deepCopy()).build();
            QuestionContent.apply(copy, new QuestionRequest(source.getQuestionText(), selection.points(), copy.getQuestionOrder(),
                    source.getDifficulty(), source.getSkill(), source.getExplanation(), List.of(),
                    QuestionType.valueOf(source.getQuestionType()), source.getRubricJson(),
                    com.smarthire.tenant.assessment.dto.request.CodingRequest.from(source.getCodingProblem(), false)));
            questions.save(copy);
            for (var option : options.findByQuestion_IdOrderByIdAsc(source.getId())) {
                options.save(Option.builder().question(copy).optionText(option.getOptionText()).correct(option.isCorrect()).build());
            }
        }
        return test;
    }

    /** Short display title from job name only (no Assessment/HS/timestamp suffix). */
    static String shortTitle(String jobTitle) {
        String base = jobTitle == null || jobTitle.isBlank() ? "Bài đánh giá" : jobTitle.trim();
        String withoutParen = base.replaceAll("\\s*\\([^)]*\\)\\s*$", "").trim();
        if (!withoutParen.isBlank()) base = withoutParen;
        return base.length() <= 180 ? base : base.substring(0, 180).trim();
    }

    private record Selected(Question source, int points) {}

    private List<Selected> select(Job job, AssessmentConfigRequest config) {
        validate(job, config);
        if (config.objectiveDurationMinutes() != null && config.objectiveDurationMinutes() >= config.durationMinutes()) throw invalid("Objective duration must be less than total duration");
        var pool = new ArrayList<>(questions.findAll().stream()
                .filter(q -> !q.isBankArchived())
                .filter(q -> q.getTest() != null && q.getTest().getJob() != null && q.getTest().getJob().getId().equals(job.getId()))
                .filter(q -> q.getTest().getStatus() == TestStatus.PUBLISHED)
                .filter(q -> q.getTest().getAssignedApplication() == null)
                .toList());
        Collections.shuffle(pool);
        var selected = new ArrayList<Selected>();
        var used = new HashSet<String>();
        for (var section : config.sections()) {
            int count = 0;
            for (var question : pool) {
                String content = question.getQuestionText().trim().toLowerCase(Locale.ROOT);
                if (used.contains(content) || !section.skill().trim().equalsIgnoreCase(question.getSkill())
                        || !section.difficulty().equalsIgnoreCase(question.getDifficulty())
                        || !section.questionType().name().equals(question.getQuestionType())) continue;
                var choices = options.findByQuestion_IdOrderByIdAsc(question.getId()).stream()
                        .map(o -> new QuestionRequest.OptionRequest(o.getOptionText(), o.isCorrect())).toList();
                try {
                    QuestionService.validateOptions(new QuestionRequest(question.getQuestionText(), section.points(), 0,
                            question.getDifficulty(), question.getSkill(), question.getExplanation(), choices, section.questionType(),
                            question.getRubricJson(), com.smarthire.tenant.assessment.dto.request.CodingRequest.from(question.getCodingProblem(), false)));
                } catch (BusinessException invalidSource) { continue; }
                used.add(content); selected.add(new Selected(question, section.points()));
                if (++count == section.count()) break;
            }
            if (count < section.count()) throw new BusinessException("Not enough questions: " + section.skill()
                    + " / " + section.questionType() + " / " + section.difficulty() + " (" + count + "/" + section.count() + ")",
                    HttpStatus.CONFLICT, "ASSESSMENT_BANK_INSUFFICIENT");
        }
        return selected;
    }

    private void validate(Job job, AssessmentConfigRequest config) {
        if (config.autoAssign() && Boolean.TRUE.equals(config.strictProctorEnabled())) {
            throw invalid("Không thể bật đồng thời Tự động giao đề và Giám sát trực tiếp (Strict Live Proctoring). "
                    + "Chế độ Giám sát trực tiếp yêu cầu nhà tuyển dụng chủ động giao đề theo khung giờ đã hẹn.");
        }
        var names = skills.findByJob_IdOrderByIdAsc(job.getId()).stream().map(s -> s.getSkill().getName().trim().toLowerCase(Locale.ROOT)).toList();
        if (config.sections() == null || config.sections().isEmpty()
                || config.sections().stream().mapToInt(AssessmentConfigRequest.Section::count).sum() > 100) {
            throw invalid("Assessment requires 1 to 100 questions");
        }
        for (var section : config.sections()) {
            if (!names.contains(section.skill().trim().toLowerCase(Locale.ROOT))) throw invalid("Skill does not belong to job: " + section.skill());
        }
        if (config.codingTestWeightPercent() != null && config.codingAiWeightPercent() != null) {
            if (config.codingTestWeightPercent() + config.codingAiWeightPercent() != 100) {
                throw invalid("Coding weights must total 100% (test cases + AI review)");
            }
        }
        if (config.essayCriteria() != null && !config.essayCriteria().isEmpty()) {
            int totalRubric = config.essayCriteria().stream().mapToInt(AssessmentConfigRequest.RubricCriterionConfig::weight).sum();
            if (totalRubric != 100) {
                throw invalid("Essay rubric criteria weights must total 100%");
            }
        }
    }

    private AssessmentConfigRequest readConfig(Job job) {
        return job.getAssessmentConfigJson() == null ? null : json.convertValue(job.getAssessmentConfigJson(), AssessmentConfigRequest.class);
    }

    private Job staffJob(long id) {
        if (!access.staff()) throw new BusinessException("Staff access required", HttpStatus.FORBIDDEN, "ASSESSMENT_FORBIDDEN");
        access.actor();
        var job = jobs.findById(id).orElseThrow(() -> new BusinessException("Job not found", HttpStatus.NOT_FOUND, "JOB_NOT_FOUND"));
        access.requireJob(job);
        if (job.getDeletedAt() != null) throw invalid("Job is unavailable");
        return job;
    }

    private static String blankToNull(String value) {
        return value == null || value.isBlank() ? null : value.trim();
    }

    private BusinessException invalid(String message) {
        return new BusinessException(message, HttpStatus.BAD_REQUEST, "ASSESSMENT_CONFIG_INVALID");
    }
}
