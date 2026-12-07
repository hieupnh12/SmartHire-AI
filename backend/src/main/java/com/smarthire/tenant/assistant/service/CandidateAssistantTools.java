package com.smarthire.tenant.assistant.service;

import com.fasterxml.jackson.databind.JsonNode;
import com.smarthire.domain.enums.JobStatus;
import com.smarthire.domain.tenant.entity.AiInterview;
import com.smarthire.domain.tenant.entity.Application;
import com.smarthire.domain.tenant.entity.Cv;
import com.smarthire.domain.tenant.entity.Interview;
import com.smarthire.domain.tenant.entity.Job;
import com.smarthire.domain.tenant.entity.JobSkill;
import com.smarthire.domain.tenant.entity.Notification;
import com.smarthire.domain.tenant.entity.SavedJob;
import com.smarthire.domain.tenant.repository.AiInterviewRepository;
import com.smarthire.domain.tenant.repository.ApplicationRepository;
import com.smarthire.domain.tenant.repository.CvRepository;
import com.smarthire.domain.tenant.repository.InterviewRepository;
import com.smarthire.domain.tenant.repository.JobRepository;
import com.smarthire.domain.tenant.repository.JobSkillRepository;
import com.smarthire.domain.tenant.repository.NotificationRepository;
import com.smarthire.domain.tenant.repository.SavedJobRepository;
import com.smarthire.master.assistant.dto.AssistantActionLink;
import com.smarthire.multitenancy.context.TenantContext;
import java.text.Normalizer;
import java.util.*;
import java.util.concurrent.ConcurrentHashMap;
import java.util.regex.Pattern;
import lombok.RequiredArgsConstructor;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.data.domain.PageRequest;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
@RequiredArgsConstructor
public class CandidateAssistantTools {

    private static final Logger log = LoggerFactory.getLogger(CandidateAssistantTools.class);
    private static final int MAX_LIST_LIMIT = 6;
    private static final long OPEN_JOBS_CACHE_TTL_MS = 30_000L;
    private static final Pattern DIACRITICS = Pattern.compile("\\p{InCombiningDiacriticalMarks}+");

    private record CachedOpenJob(
            Job job,
            List<String> skills,
            String searchableText
    ) {}

    private record OpenJobsSnapshot(
            List<CachedOpenJob> jobs,
            long expiresAtMs
    ) {}

    private final Map<String, OpenJobsSnapshot> openJobsCache = new ConcurrentHashMap<>();

    private final JobRepository jobs;
    private final JobSkillRepository jobSkills;
    private final SavedJobRepository savedJobs;
    private final ApplicationRepository applications;
    private final CvRepository cvs;
    private final AiInterviewRepository aiInterviews;
    private final InterviewRepository interviews;
    private final NotificationRepository notifications;

    public record ToolExecutionResult(
            Map<String, Object> data,
            List<AssistantActionLink> actions,
            String autoNavigatePath,
            String autoNavigateLabel
    ) {
        public static ToolExecutionResult of(Map<String, Object> data, List<AssistantActionLink> actions) {
            return new ToolExecutionResult(data, actions, null, null);
        }

        public static ToolExecutionResult navigate(Map<String, Object> data, String path, String label) {
            return new ToolExecutionResult(data, List.of(new AssistantActionLink(label, path)), path, label);
        }
    }

    private record RouteTarget(String path, String label) {}

    private static final Map<String, RouteTarget> STATIC_ROUTES = Map.ofEntries(
            Map.entry("career", new RouteTarget("/career", "Trang tuyển dụng")),
            Map.entry("jobs", new RouteTarget("/jobs", "Danh sách việc làm")),
            Map.entry("saved_jobs", new RouteTarget("/saved-jobs", "Việc làm đã lưu")),
            Map.entry("applications", new RouteTarget("/applications", "Đơn ứng tuyển của tôi")),
            Map.entry("cv", new RouteTarget("/cv", "Quản lý CV")),
            Map.entry("cv_builder", new RouteTarget("/cv/builder", "Tạo CV trực tuyến")),
            Map.entry("cv_templates", new RouteTarget("/cv-templates", "Mẫu CV")),
            Map.entry("cv_guide", new RouteTarget("/cv-guide", "Hướng dẫn viết CV")),
            Map.entry("cover_letter_guide", new RouteTarget("/cover-letter-guide", "Hướng dẫn Cover Letter")),
            Map.entry("assessments", new RouteTarget("/assessments", "Bài kiểm tra đánh giá")),
            Map.entry("assessment_sample", new RouteTarget("/assessments/sample", "Bài kiểm tra mẫu")),
            Map.entry("interviews", new RouteTarget("/interviews", "Phỏng vấn AI")),
            Map.entry("schedules", new RouteTarget("/schedules", "Lịch phỏng vấn")),
            Map.entry("notifications", new RouteTarget("/notifications", "Thông báo")),
            Map.entry("account", new RouteTarget("/account", "Tài khoản cá nhân"))
    );

    public List<Map<String, Object>> getGeminiFunctionDeclarations() {
        return List.of(
                func("navigate_to_page",
                        "Navigate the candidate's browser immediately to a specific page in the SmartHire-AI candidate portal.",
                        Map.of(
                                "destination", prop("string",
                                        "Target page key: career, jobs, saved_jobs, applications, cv, cv_builder, cv_templates, cv_guide, cover_letter_guide, assessments, assessment_sample, interviews, schedules, notifications, account."),
                                "jobId", prop("integer", "Optional job ID to open a specific job detail page (/jobs/{jobId})."),
                                "applicationId", prop("integer", "Optional application ID to open a specific application detail page (/applications/{applicationId}).")
                        ),
                        List.of("destination")),
                func("list_open_jobs",
                        "List or recommend currently published open job postings at this company. Matches Vietnamese accent-insensitive keywords across required SKILLS (e.g., Java, Spring Boot, React, Python, SQL), job title, department, location, and job description. Always call this when the candidate asks for job recommendations based on their skills or background.",
                        Map.of(
                                "search", prop("string", "Optional keyword(s) matching required skill (e.g. java, react, backend), job title, department, location, or description."),
                                "limit", prop("integer", "Max items to return (1-10, default 6).")
                        ),
                        List.of()),
                func("get_my_saved_jobs",
                        "Get the list of jobs saved/bookmarked by the currently logged-in candidate.",
                        Map.of("limit", prop("integer", "Max items to return (1-10, default 8).")),
                        List.of()),
                func("get_my_applications",
                        "Get the currently logged-in candidate's job applications, statuses, and screening progress.",
                        Map.of("limit", prop("integer", "Max items to return (1-10, default 8).")),
                        List.of()),
                func("get_my_interviews_and_schedules",
                        "Get the currently logged-in candidate's AI interview sessions and direct/human interview schedules.",
                        Map.of(),
                        List.of()),
                func("get_my_cvs",
                        "Get the list of CVs uploaded or created by the currently logged-in candidate.",
                        Map.of(),
                        List.of()),
                func("get_my_notifications",
                        "Get recent notifications and unread count for the currently logged-in candidate.",
                        Map.of("unreadOnly", prop("boolean", "If true, only list unread notifications.")),
                        List.of())
        );
    }

    @Transactional(readOnly = true)
    public ToolExecutionResult execute(Long candidateId, String toolName, JsonNode args) {
        try {
            return switch (toolName) {
                case "navigate_to_page" -> navigateToPage(args);
                case "list_open_jobs" -> listOpenJobs(args);
                case "get_my_saved_jobs" -> getMySavedJobs(candidateId, args);
                case "get_my_applications" -> getMyApplications(candidateId, args);
                case "get_my_interviews_and_schedules" -> getMyInterviewsAndSchedules(candidateId);
                case "get_my_cvs" -> getMyCvs(candidateId);
                case "get_my_notifications" -> getMyNotifications(candidateId, args);
                default -> ToolExecutionResult.of(Map.of("error", "Unknown tool: " + toolName), List.of());
            };
        } catch (Exception ex) {
            log.warn("Candidate assistant tool '{}' failed: {}", toolName, ex.getMessage());
            return ToolExecutionResult.of(Map.of("error", "Không thể tra cứu lúc này."), List.of());
        }
    }

    private ToolExecutionResult navigateToPage(JsonNode args) {
        String dest = args != null ? args.path("destination").asText("").trim().toLowerCase(Locale.ROOT) : "";
        long jobId = args != null && args.hasNonNull("jobId") ? args.path("jobId").asLong(0) : 0;
        long appId = args != null && args.hasNonNull("applicationId") ? args.path("applicationId").asLong(0) : 0;

        if ("jobs".equals(dest) && jobId > 0) {
            String path = "/jobs/" + jobId;
            return ToolExecutionResult.navigate(Map.of("navigated", true, "path", path), path, "Chi tiết việc làm #" + jobId);
        }
        if ("applications".equals(dest) && appId > 0) {
            String path = "/applications/" + appId;
            return ToolExecutionResult.navigate(Map.of("navigated", true, "path", path), path, "Chi tiết đơn #" + appId);
        }

        RouteTarget target = STATIC_ROUTES.get(dest);
        if (target == null) {
            return ToolExecutionResult.of(
                    Map.of("navigated", false, "supportedDestinations", STATIC_ROUTES.keySet()),
                    List.of(new AssistantActionLink("Trang tuyển dụng", "/career"))
            );
        }
        return ToolExecutionResult.navigate(
                Map.of("navigated", true, "path", target.path(), "label", target.label()),
                target.path(),
                target.label()
        );
    }

    private List<CachedOpenJob> loadOpenJobsSnapshot() {
        String tenantKey = TenantContext.getCurrentTenant();
        String cacheKey = (tenantKey == null || tenantKey.isBlank()) ? "_default" : tenantKey;
        long now = System.currentTimeMillis();
        OpenJobsSnapshot cached = openJobsCache.get(cacheKey);
        if (cached != null && now < cached.expiresAtMs()) {
            return cached.jobs();
        }

        List<Job> open = jobs.findByStatusAndDeletedAtIsNullOrderByIdDesc(JobStatus.PUBLISHED);
        Map<Long, List<String>> skillsByJobId = new HashMap<>();
        if (!open.isEmpty()) {
            List<Long> jobIds = open.stream().map(Job::getId).filter(Objects::nonNull).toList();
            if (!jobIds.isEmpty()) {
                List<JobSkill> rows = jobSkills.findByJob_IdIn(jobIds);
                if (rows != null) {
                    for (JobSkill js : rows) {
                        if (js.getJob() != null && js.getJob().getId() != null
                                && js.getSkill() != null && js.getSkill().getName() != null) {
                            skillsByJobId
                                    .computeIfAbsent(js.getJob().getId(), k -> new ArrayList<>())
                                    .add(js.getSkill().getName());
                        }
                    }
                }
            }
        }

        List<CachedOpenJob> snapshot = open.stream().map(j -> {
            List<String> skillNames = skillsByJobId.getOrDefault(j.getId(), List.of());
            String searchable = normalize(j.getTitle()) + " "
                    + normalize(j.getDepartment()) + " "
                    + normalize(j.getLocation()) + " "
                    + normalize(String.join(" ", skillNames)) + " "
                    + normalize(j.getDescription()) + " "
                    + normalize(j.getResponsibilities());
            return new CachedOpenJob(j, skillNames, searchable);
        }).toList();

        openJobsCache.put(cacheKey, new OpenJobsSnapshot(snapshot, now + OPEN_JOBS_CACHE_TTL_MS));
        return snapshot;
    }

    private ToolExecutionResult listOpenJobs(JsonNode args) {
        String search = args != null ? normalize(args.path("search").asText("")) : "";
        List<String> tokens = search.isEmpty()
                ? List.of()
                : Arrays.stream(search.split("[\\s,;]+")).filter(t -> !t.isBlank()).toList();
        int limit = clampLimit(args != null ? args.path("limit").asInt(6) : 6);

        List<CachedOpenJob> open = loadOpenJobsSnapshot();
        List<CachedOpenJob> matched = open.stream()
                .filter(item -> tokens.isEmpty() || tokens.stream().anyMatch(item.searchableText()::contains))
                .limit(limit)
                .toList();

        List<Map<String, Object>> items = new ArrayList<>();
        List<AssistantActionLink> actions = new ArrayList<>();
        actions.add(new AssistantActionLink("Xem tất cả việc làm", "/jobs"));
        for (CachedOpenJob entry : matched) {
            Job j = entry.job();
            Map<String, Object> m = new LinkedHashMap<>();
            m.put("id", j.getId());
            m.put("title", j.getTitle());
            if (j.getDepartment() != null) m.put("department", j.getDepartment());
            if (j.getLocation() != null) m.put("location", j.getLocation());
            if (j.getWorkMode() != null) m.put("workMode", j.getWorkMode());
            if (!entry.skills().isEmpty()) {
                m.put("skills", entry.skills().stream().limit(6).toList());
            }
            if (j.isSalaryVisible() && (j.getSalaryMin() != null || j.getSalaryMax() != null)) {
                m.put("salaryMin", j.getSalaryMin());
                m.put("salaryMax", j.getSalaryMax());
                if (j.getSalaryCurrency() != null) m.put("salaryCurrency", j.getSalaryCurrency());
            }
            if (j.getMinYearsExperience() != null) {
                m.put("minYearsExperience", j.getMinYearsExperience());
            }
            items.add(m);
            if (actions.size() < 4) {
                actions.add(new AssistantActionLink(j.getTitle(), "/jobs/" + j.getId()));
            }
        }
        return ToolExecutionResult.of(
                Map.of("totalOpenJobs", open.size(), "matchedCount", items.size(), "jobs", items),
                actions
        );
    }

    private ToolExecutionResult getMySavedJobs(Long candidateId, JsonNode args) {
        int limit = clampLimit(args != null ? args.path("limit").asInt(8) : 8);
        List<SavedJob> all = savedJobs.findDetailedByCandidateId(candidateId);
        List<Map<String, Object>> items = all.stream().limit(limit).map(s -> {
            Map<String, Object> m = new LinkedHashMap<>();
            m.put("jobId", s.getJob().getId());
            m.put("title", s.getJob().getTitle());
            m.put("status", s.getJob().getStatus().name());
            if (s.getJob().getLocation() != null) m.put("location", s.getJob().getLocation());
            return m;
        }).toList();
        return ToolExecutionResult.of(
                Map.of("totalSaved", all.size(), "savedJobs", items),
                List.of(new AssistantActionLink("Mở việc làm đã lưu", "/saved-jobs"))
        );
    }

    private ToolExecutionResult getMyApplications(Long candidateId, JsonNode args) {
        int limit = clampLimit(args != null ? args.path("limit").asInt(8) : 8);
        List<Application> all = applications.findByCandidate_IdOrderByIdDesc(candidateId);
        List<Map<String, Object>> items = all.stream().limit(limit).map(a -> {
            Map<String, Object> m = new LinkedHashMap<>();
            m.put("applicationId", a.getId());
            m.put("jobTitle", a.getJob() != null ? a.getJob().getTitle() : "N/A");
            m.put("status", a.getStatus() != null ? a.getStatus().name() : "UNKNOWN");
            if (a.getCvScreeningStatus() != null) m.put("cvScreeningStatus", a.getCvScreeningStatus().name());
            return m;
        }).toList();
        return ToolExecutionResult.of(
                Map.of("totalApplications", all.size(), "applications", items),
                List.of(new AssistantActionLink("Mở đơn ứng tuyển", "/applications"))
        );
    }

    private ToolExecutionResult getMyInterviewsAndSchedules(Long candidateId) {
        List<AiInterview> aiList = aiInterviews.findByApplication_Candidate_IdOrderByIdDesc(candidateId);
        List<Interview> humanList = interviews.findByApplication_Candidate_IdAndInterviewTypeStartingWithOrderByIdDesc(candidateId, "HUMAN");

        List<Map<String, Object>> aiItems = aiList.stream().limit(5).map(ai -> {
            Map<String, Object> m = new LinkedHashMap<>();
            m.put("id", ai.getId());
            m.put("jobTitle", ai.getApplication() != null && ai.getApplication().getJob() != null
                    ? ai.getApplication().getJob().getTitle() : "N/A");
            m.put("status", ai.getStatus() != null ? ai.getStatus().name() : "UNKNOWN");
            return m;
        }).toList();

        List<Map<String, Object>> humanItems = humanList.stream().limit(5).map(iv -> {
            Map<String, Object> m = new LinkedHashMap<>();
            m.put("id", iv.getId());
            m.put("jobTitle", iv.getApplication() != null && iv.getApplication().getJob() != null
                    ? iv.getApplication().getJob().getTitle() : "N/A");
            m.put("status", iv.getStatus() != null ? iv.getStatus().name() : "UNKNOWN");
            return m;
        }).toList();

        return ToolExecutionResult.of(
                Map.of(
                        "aiInterviewCount", aiList.size(),
                        "aiInterviews", aiItems,
                        "humanInterviewCount", humanList.size(),
                        "humanInterviews", humanItems
                ),
                List.of(
                        new AssistantActionLink("Mở Phỏng vấn AI", "/interviews"),
                        new AssistantActionLink("Mở Lịch phỏng vấn", "/schedules")
                )
        );
    }

    private ToolExecutionResult getMyCvs(Long candidateId) {
        List<Cv> all = cvs.findByCandidate_IdAndApplicationCopyFalseOrderByIdDesc(candidateId);
        List<Map<String, Object>> items = all.stream().limit(6).map(cv -> {
            Map<String, Object> m = new LinkedHashMap<>();
            m.put("id", cv.getId());
            m.put("filename", cv.getOriginalFilename());
            return m;
        }).toList();
        return ToolExecutionResult.of(
                Map.of("totalCvs", all.size(), "cvs", items),
                List.of(
                        new AssistantActionLink("Quản lý CV", "/cv"),
                        new AssistantActionLink("Tạo CV mới", "/cv/builder")
                )
        );
    }

    private ToolExecutionResult getMyNotifications(Long candidateId, JsonNode args) {
        boolean unreadOnly = args != null && args.path("unreadOnly").asBoolean(false);
        List<Notification> recent = notifications
                .findByCandidate_IdOrderByIdDesc(candidateId, PageRequest.of(0, 10))
                .getContent();
        long unreadCount = recent.stream().filter(n -> n.getReadAt() == null).count();
        List<Map<String, Object>> items = recent.stream()
                .filter(n -> !unreadOnly || n.getReadAt() == null)
                .limit(5)
                .map(n -> {
                    Map<String, Object> m = new LinkedHashMap<>();
                    m.put("title", n.getTitle());
                    m.put("unread", n.getReadAt() == null);
                    return m;
                }).toList();
        return ToolExecutionResult.of(
                Map.of("unreadCountInLatest10", unreadCount, "notifications", items),
                List.of(new AssistantActionLink("Mở Thông báo", "/notifications"))
        );
    }

    private static int clampLimit(int value) {
        return Math.max(1, Math.min(MAX_LIST_LIMIT, value));
    }

    private static String normalize(String input) {
        if (input == null || input.isBlank()) return "";
        String decomposed = Normalizer.normalize(input, Normalizer.Form.NFD);
        return DIACRITICS.matcher(decomposed).replaceAll("")
                .replace('đ', 'd')
                .replace('Đ', 'd')
                .toLowerCase(Locale.ROOT)
                .trim();
    }

    private static Map<String, Object> func(String name, String desc, Map<String, Object> properties, List<String> required) {
        Map<String, Object> schema = new LinkedHashMap<>();
        schema.put("type", "OBJECT");
        schema.put("properties", properties);
        if (!required.isEmpty()) {
            schema.put("required", required);
        }
        Map<String, Object> fn = new LinkedHashMap<>();
        fn.put("name", name);
        fn.put("description", desc);
        fn.put("parameters", schema);
        return fn;
    }

    private static Map<String, Object> prop(String type, String description) {
        return Map.of("type", type.toUpperCase(Locale.ROOT), "description", description);
    }
}
