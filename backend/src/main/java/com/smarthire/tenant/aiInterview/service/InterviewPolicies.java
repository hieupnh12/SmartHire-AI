package com.smarthire.tenant.aiInterview.service;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.DeserializationFeature;
import com.smarthire.common.exception.BusinessException;
import com.smarthire.domain.tenant.entity.AiInterview;
import com.smarthire.domain.tenant.entity.Job;
import com.smarthire.tenant.aiInterview.dto.request.AiInterviewConfigRequest;
import com.smarthire.tenant.aiInterview.dto.request.InterviewPolicy;
import java.time.Instant;
import java.util.*;
import org.springframework.http.HttpStatus;

/** Versioned configuration is stored as a complete snapshot on each new attempt. */
public final class InterviewPolicies {
    public static final List<String> COMPETENCIES = List.of("TECHNICAL_KNOWLEDGE", "PROBLEM_SOLVING",
            "PRACTICAL_EXPERIENCE", "COMMUNICATION", "BEHAVIORAL_SITUATIONAL");
    private static final ObjectMapper JSON = new ObjectMapper().findAndRegisterModules()
            .enable(DeserializationFeature.USE_BIG_DECIMAL_FOR_FLOATS)
            .disable(DeserializationFeature.FAIL_ON_UNKNOWN_PROPERTIES);
    private InterviewPolicies() {}

    public static String json(Object value) {
        try { return JSON.writeValueAsString(value); }
        catch (Exception ex) { throw invalidData("serialize", ex); }
    }
    public static <T> T read(String value, Class<T> type) {
        try { return JSON.readValue(value, type); }
        catch (Exception ex) { throw invalidData("deserialize " + type.getSimpleName(), ex); }
    }
    public static JsonNode tree(String value) { return value == null ? null : read(value, JsonNode.class); }
    public static InterviewPolicy defaults() {
        return new InterviewPolicy(30, 1, true, 3, 30, 0,
                Map.of(COMPETENCIES.get(0), 35, COMPETENCIES.get(1), 25, COMPETENCIES.get(2), 20,
                        COMPETENCIES.get(3), 10, COMPETENCIES.get(4), 10), List.of(), List.of());
    }
    public static boolean enabled(Job job) {
        return job.getAiInterviewPolicyJson() == null || job.isAiInterviewEnabled();
    }
    public static AiInterviewConfigRequest config(Job job) {
        var policy = communicationPolicy(job.getAiInterviewPolicyJson() == null ? defaults() : read(job.getAiInterviewPolicyJson(), InterviewPolicy.class));
        if (policy.availability() == null && job.getAiInterviewAvailableFrom() == null && job.getAiInterviewAvailableUntil() == null)
            policy = policy.withAvailability(new InterviewPolicy.Availability("RELATIVE", 0, 24));
        int count = policy.processes().stream().filter(InterviewPolicy.Process::enabled).mapToInt(process -> InterviewProcessSettings.questionCount(process.config())).sum();
        return new AiInterviewConfigRequest(enabled(job), job.getAiInterviewPassingScore(),
                count, relativeAvailability(policy) ? null : job.getAiInterviewAvailableFrom(),
                relativeAvailability(policy) ? null : job.getAiInterviewAvailableUntil(),
                policy);
    }
    public static InterviewPolicy communicationPolicy(InterviewPolicy source) {
        var communication = source.processes() == null ? null : source.processes().stream()
                .filter(process -> "COMMUNICATION".equals(process.key())).findFirst().orElse(null);
        var settings = InterviewProcessSettings.config(communication == null
                ? new InterviewPolicy.Process("COMMUNICATION", true, 1, 100, Map.of("questionCount", 3)) : communication);
        if (InterviewProcessSettings.integer(settings, "maxFollowUp", 2) < 2) settings.put("maxFollowUp", 2);
        if (InterviewProcessSettings.integer(settings, "followUpSettingVersion", 0) < 1) settings.put("followUpEnabled", true);
        settings.put("followUpSettingVersion", 1);
        settings.put("questionCount", InterviewProcessSettings.conversationQuestionCount(settings));
        var processes = new ArrayList<InterviewPolicy.Process>();
        if (source.processes() != null) source.processes().stream().filter(process -> !"COMMUNICATION".equals(process.key()))
                .forEach(process -> processes.add(new InterviewPolicy.Process(process.key(), false, processes.size() + 1, 0, process.config())));
        processes.add(new InterviewPolicy.Process("COMMUNICATION", true, processes.size() + 1, 100, settings));
        return new InterviewPolicy(InterviewProcessSettings.questionCount(settings) * InterviewProcessSettings.MINUTES_PER_QUESTION,
                source.maxAttempts(), false, 3, 0, 0,
                communicationWeights(), source.selectedSkills(), List.of(), 2,
                "speech".equals(settings.get("responseMode")) ? "VOICE" : "TEXT", source.review(),
                new InterviewPolicy.Voice("speech".equals(settings.get("responseMode")), settings.get("language").toString(),
                        "speech".equals(settings.get("responseMode")) && InterviewProcessSettings.bool(settings, "recordAudio", true), true, true, false), processes, source.availability(),
                source.resolvedHybridScoring());
    }
    public static Map<String, Integer> communicationWeights() {
        var weights = new LinkedHashMap<String, Integer>();
        COMPETENCIES.forEach(key -> weights.put(key, "COMMUNICATION".equals(key) ? 100 : 0));
        return weights;
    }
    public static boolean communicationOnly(InterviewPolicy policy) {
        return isV2(policy) && !policy.miniAssessmentEnabled()
                && policy.processes().stream().filter(InterviewPolicy.Process::enabled).allMatch(process -> "COMMUNICATION".equals(process.key()))
                && policy.processes().stream().anyMatch(process -> process.enabled() && "COMMUNICATION".equals(process.key()));
    }
    public static void requireCommunicationOnly(InterviewPolicy policy) {
        if (!communicationOnly(policy)) {
            throw new BusinessException("Chỉ Communication đang hoạt động. Các quy trình khác sẽ được phát triển trong tương lai; hãy tạo phiên Communication mới.",
                    HttpStatus.CONFLICT, "AI_INTERVIEW_PROCESS_UNAVAILABLE");
        }
    }
    public static void requireCommunicationOnly(AiInterview interview) {
        requireCommunicationOnly(interview.getConfigSnapshotJson() == null ? null : config(interview).policy());
    }
    public static AiInterviewConfigRequest config(AiInterview interview) {
        return interview.getConfigSnapshotJson() == null ? config(interview.getApplication().getJob())
                : read(interview.getConfigSnapshotJson(), AiInterviewConfigRequest.class);
    }
    public static void snapshot(AiInterview interview) {
        snapshot(interview, Instant.now());
    }
    public static void snapshot(AiInterview interview, Instant invitedAt) {
        if (interview.getConfigSnapshotJson() == null) {
            var config = resolveAvailability(config(interview.getApplication().getJob()), invitedAt);
            var snapshot = (com.fasterxml.jackson.databind.node.ObjectNode) tree(json(config));
            snapshot.put("conversationVersion", 1);
            snapshot.put("questionBudgetVersion", 3);
            interview.setConfigSnapshotJson(snapshot.toString());
            interview.setPassingScoreSnapshot(config.passingScore());
        }
    }
    public static boolean relativeAvailability(InterviewPolicy policy) {
        return policy != null && policy.availability() != null && "RELATIVE".equals(policy.availability().mode());
    }
    public static AiInterviewConfigRequest resolveAvailability(AiInterviewConfigRequest config, Instant invitedAt) {
        if (!relativeAvailability(config.policy())) return config;
        validateAvailability(config);
        var availability = config.policy().availability();
        var from = invitedAt.plus(java.time.Duration.ofHours(availability.startDelayHours()));
        return withWindow(config, from, from.plus(java.time.Duration.ofHours(availability.completionWindowHours())));
    }
    public static AiInterviewConfigRequest withWindow(AiInterviewConfigRequest config, Instant from, Instant until) {
        return new AiInterviewConfigRequest(config.enabled(), config.passingScore(), config.questionCount(), from, until, config.policy());
    }
    private static void validateAvailability(AiInterviewConfigRequest config) {
        var availability = config.policy().availability();
        if (availability == null) return;
        if ("RELATIVE".equals(availability.mode())) {
            if (availability.startDelayHours() == null || availability.startDelayHours() < 0 || availability.startDelayHours() > 8760
                    || availability.completionWindowHours() == null || availability.completionWindowHours() < 1
                    || availability.completionWindowHours() > 8760) fail("Giờ mở phải từ 0–8760; hạn hoàn thành phải cách giờ mở 1–8760 giờ.");
        } else if (!"ABSOLUTE".equals(availability.mode()) || config.availableFrom() == null || config.availableUntil() == null
                || !config.availableUntil().isAfter(config.availableFrom()))
            fail("Chọn ngày giờ bắt đầu và hạn hoàn thành sau thời gian bắt đầu.");
    }
    public static boolean canRetry(AiInterview interview, Instant now) {
        if (com.smarthire.tenant.aiInterview.mapper.AiInterviewMapper.isProctorTerminated(interview)) return false;
        if (interview.getConfigSnapshotJson() == null || interview.getStatus() != com.smarthire.domain.enums.AiInterviewStatus.FAILED) return false;
        var c = config(interview);
        return interview.getAttemptNumber() < c.policy().maxAttempts()
                && (c.availableUntil() == null || now.isBefore(c.availableUntil()));
    }
    public static boolean expired(AiInterview interview) {
        return interview.getExpiresAt() != null && !Instant.now().isBefore(interview.getExpiresAt());
    }
    public static boolean totalQuestionBudget(AiInterview interview) {
        return interview.getConfigSnapshotJson() != null && tree(interview.getConfigSnapshotJson()).path("questionBudgetVersion").asInt() >= 2;
    }
    public static boolean isConversation(AiInterview interview) {
        return interview.getConfigSnapshotJson() != null && tree(interview.getConfigSnapshotJson()).path("conversationVersion").asInt() == 1;
    }
    public static boolean isV2(AiInterview interview) { return interview.getConfigSnapshotJson() != null && isV2(config(interview).policy()); }
    public static boolean isV2(InterviewPolicy policy) {
        return policy != null && policy.schemaVersion() != null && policy.schemaVersion() >= 2
                && policy.processes() != null && !policy.processes().isEmpty();
    }
    public static boolean voiceEnabled(AiInterview interview) {
        var voice = config(interview).policy().voice();
        return voice != null && voice.enabled();
    }
    public static void validate(AiInterviewConfigRequest c, Set<String> jobSkills, boolean requireRoadmap) {
        var p = c.policy();
        if (p != null) validateAvailability(c);
        if (p == null || p.weights() == null || !p.weights().keySet().equals(new HashSet<>(COMPETENCIES))
                || p.weights().values().stream().anyMatch(w -> w == null || w < 0 || w > 100)
                || p.weights().values().stream().mapToInt(Integer::intValue).sum() != 100) fail("Tổng trọng số phải bằng 100%.");
        if (p.selectedSkills() == null || new HashSet<>(p.selectedSkills()).size() != p.selectedSkills().size()
                || !jobSkills.containsAll(p.selectedSkills())) fail("Chỉ chọn kỹ năng thuộc Job.");
        if (isV2(p)) {
            validateV2(p, jobSkills);
            int total = p.processes().stream().filter(InterviewPolicy.Process::enabled).mapToInt(process -> InterviewProcessSettings.questionCount(process.config())).sum();
            if (total < 1 || total > 30 || total != c.questionCount()) fail("Tổng số câu hỏi của các bài tập bật phải bằng số câu chung (1–30).");
            if (p.processes().stream().filter(InterviewPolicy.Process::enabled).noneMatch(process -> p.weights().getOrDefault(InterviewProcessSettings.competency(process.key()), 0) > 0))
                fail("Cần ít nhất một bài tập bật có trọng số năng lực lớn hơn 0%.");
            return;
        }
        if (p.miniAssessmentEnabled() && (p.weights().get("TECHNICAL_KNOWLEDGE") == 0 || p.selectedSkills().isEmpty()))
            fail("Mini Assessment cần Technical Knowledge và ít nhất một Job Skill.");
        if (p.stages() == null || p.miniAfterStage() > p.stages().size()) fail("Vị trí Mini Assessment không hợp lệ.");
        if (p.stages().isEmpty() && !requireRoadmap) return;
        if (p.stages().isEmpty() || p.stages().stream().mapToInt(InterviewPolicy.Stage::questionCount).sum() != c.questionCount())
            fail("Tổng số câu của lộ trình phải bằng số câu phỏng vấn.");
        // Communication is attached to every stage by InterviewRubric.plan.
        Set<String> covered = new HashSet<>(Set.of("COMMUNICATION")), skills = new HashSet<>();
        for (var stage : p.stages()) {
            if (stage.competencies() == null || stage.competencies().isEmpty()
                    || new HashSet<>(stage.competencies()).size() != stage.competencies().size()
                    || !COMPETENCIES.containsAll(stage.competencies()) || stage.competencies().stream().anyMatch(k -> p.weights().get(k) == 0)
                    || stage.skills() == null || new HashSet<>(stage.skills()).size() != stage.skills().size()
                    || !p.selectedSkills().containsAll(stage.skills())) fail("Năng lực hoặc kỹ năng của chặng không hợp lệ.");
            covered.addAll(stage.competencies()); skills.addAll(stage.skills());
        }
        if (!skills.containsAll(p.selectedSkills()) || p.weights().entrySet().stream().anyMatch(e -> e.getValue() > 0 && !covered.contains(e.getKey())))
            fail("Lộ trình phải bao phủ mọi năng lực có trọng số và kỹ năng đã chọn.");
    }
    private static void validateV2(InterviewPolicy p, Set<String> jobSkills) {
        if (p.processes().size() > 6 || p.processes().stream().map(InterviewPolicy.Process::key).distinct().count() != p.processes().size()
                || p.processes().stream().mapToInt(InterviewPolicy.Process::order).distinct().count() != p.processes().size()) {
            fail("Mỗi quy trình AI Interview phải có khóa và thứ tự duy nhất.");
        }
        for (var process : p.processes()) {
            if (!COMPETENCIES.contains(process.key()) && !"TECHNICAL_REASONING".equals(process.key())) fail("Quy trình AI Interview không hợp lệ.");
            if (process.enabled() && process.config().isEmpty()) fail("Quy trình bật phải có cấu hình.");
            if (process.enabled()) {
                try {
                    var settings = InterviewProcessSettings.config(process);
                    int count = InterviewProcessSettings.questionCount(settings);
                    if (count < 1 || count > ("COMMUNICATION".equals(process.key()) ? 11 : 10)) fail("Số câu hỏi vượt giới hạn của bài tập.");
                    int followUp = InterviewProcessSettings.followUpLimit(settings);
                    if ("COMMUNICATION".equals(process.key())) {
                        String topic = settings.get("topic").toString();
                        if (!"JOB_REQUIREMENTS".equals(topic) && !jobSkills.contains(topic)) fail("Chỉ chọn chủ đề từ kỹ năng của Job.");
                        if ((InterviewProcessSettings.integer(settings, "followUpSettingVersion", 0) < 1
                                || InterviewProcessSettings.bool(settings, "followUpEnabled", true))
                                && (followUp < 2 || followUp > 10)) fail("Giới hạn hỏi thêm phải từ 2–10 câu.");
                    } else if (followUp < 0 || followUp > 3) fail("Giới hạn hỏi bồi phải từ 0–3.");
                    for (String key : List.of("difficulty", "questionFormat", "problemStyle", "complexity", "scenarioComplexity", "experienceDepth", "responseMode", "language")) {
                        if (!settings.containsKey(key)) continue;
                        var allowed = switch (key) {
                            case "difficulty" -> Set.of("easy", "medium", "hard", "adaptive");
                            case "questionFormat" -> Set.of("single", "multiple", "mixed");
                            case "problemStyle" -> Set.of("scenario", "coding", "debugging", "mixed");
                            case "complexity", "scenarioComplexity" -> Set.of("short", "medium", "complex");
                            case "experienceDepth" -> Set.of("basic", "standard", "deep");
                            case "responseMode" -> Set.of("text", "speech");
                            default -> Set.of("English", "Vietnamese", "Japanese");
                        };
                        if (!allowed.contains(settings.get(key).toString())) fail("Giá trị cấu hình không hợp lệ: " + key);
                    }
                    if ("multiple".equals(settings.get("questionFormat")) && !InterviewProcessSettings.bool(settings, "allowMultipleCorrectAnswers", true))
                        fail("Định dạng Multiple cần bật Allow Multiple Correct Answers.");
                    if (InterviewProcessSettings.bool(settings, "realTimeInteraction", false))
                        fail("Streaming hai chiều chưa khả dụng. Communication hoạt động theo lượt.");
                } catch (IllegalStateException ex) { fail("Cấu hình bài tập không hợp lệ: " + process.key()); }
            }
            Object selected = process.config().get("selectedSkills");
            if (selected instanceof Collection<?> values && values.stream().map(String::valueOf).anyMatch(skill -> !jobSkills.contains(skill))) {
                fail("Chỉ chọn kỹ năng thuộc Job.");
            }
        }
    }
    public static String language(AiInterview interview) {
        if (interview == null || interview.getConfigSnapshotJson() == null || interview.getConfigSnapshotJson().isBlank()) {
            return "Vietnamese";
        }
        try {
            var policy = config(interview).policy();
            if (policy == null) return "Vietnamese";
            if (policy.processes() != null) {
                for (var process : policy.processes()) {
                    if (process.enabled() && "COMMUNICATION".equals(process.key()) && process.config() != null) {
                        Object raw = process.config().get("language");
                        if (raw != null && !raw.toString().isBlank()) {
                            return normalizeLanguage(raw.toString());
                        }
                    }
                }
            }
            if (policy.voice() != null && policy.voice().language() != null && !policy.voice().language().isBlank()) {
                return normalizeLanguage(policy.voice().language());
            }
        } catch (Exception ignored) {
        }
        return "Vietnamese";
    }

    private static String normalizeLanguage(String raw) {
        String trimmed = raw.trim();
        return switch (trimmed.toLowerCase(Locale.ROOT)) {
            case "en", "english" -> "English";
            case "vi", "vietnamese" -> "Vietnamese";
            case "ja", "jp", "japanese" -> "Japanese";
            default -> trimmed;
        };
    }

    private static void fail(String message) { throw new BusinessException(message, HttpStatus.BAD_REQUEST, "AI_INTERVIEW_BAD_CONFIG"); }

    private static IllegalStateException invalidData(String operation, Exception cause) {
        return new IllegalStateException("Invalid interview data (" + operation + "): "
                + cause.getClass().getSimpleName(), cause);
    }
}
