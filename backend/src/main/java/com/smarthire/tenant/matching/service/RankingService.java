package com.smarthire.tenant.matching.service;

import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.smarthire.common.exception.BusinessException;
import com.smarthire.domain.enums.*;
import com.smarthire.domain.tenant.entity.*;
import com.smarthire.domain.tenant.repository.RankingDataRepository;
import com.smarthire.multitenancy.context.TenantContext;
import com.smarthire.tenant.cv.service.CvAccess;
import com.smarthire.tenant.matching.dto.RankingModels.*;
import com.smarthire.tenant.matching.realtime.RankingWebSocketHandler;
import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.Instant;
import java.time.YearMonth;
import java.time.ZoneOffset;
import java.util.*;
import java.util.function.Function;
import java.util.stream.Collectors;
import org.springframework.http.HttpStatus;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
@Transactional
public class RankingService {
    private final RankingDataRepository data;
    private final RankingCalculator calculator;
    private final SkillScoringService skills;
    private final ExperienceScoringService experience;
    private final ObjectMapper mapper;
    private final RankingWebSocketHandler realtime;
    private final CvAccess access;
    private com.smarthire.tenant.workflow.service.RecruitmentWorkflowService workflow;
    private com.smarthire.tenant.applicant.service.ApplicantService applicantService;
    @org.springframework.beans.factory.annotation.Autowired
    public RankingService(RankingDataRepository data, RankingCalculator calculator, SkillScoringService skills,
                          ExperienceScoringService experience, ObjectMapper mapper,
                          org.springframework.beans.factory.ObjectProvider<RankingWebSocketHandler> realtime,
                          org.springframework.beans.factory.ObjectProvider<CvAccess> access) {
        this.data = data; this.calculator = calculator; this.skills = skills; this.experience = experience; this.mapper = mapper;
        this.realtime = realtime.getIfAvailable();
        this.access = access.getIfAvailable();
    }
    public RankingService(RankingDataRepository data, RankingCalculator calculator, SkillScoringService skills,
                          ExperienceScoringService experience, ObjectMapper mapper) {
        this.data = data; this.calculator = calculator; this.skills = skills; this.experience = experience; this.mapper = mapper; this.realtime = null; this.access = null;
    }
    @org.springframework.beans.factory.annotation.Autowired(required = false)
    public void setWorkflow(com.smarthire.tenant.workflow.service.RecruitmentWorkflowService workflow) {
        this.workflow = workflow;
    }
    @org.springframework.beans.factory.annotation.Autowired(required = false)
    public void setApplicantService(com.smarthire.tenant.applicant.service.ApplicantService applicantService) {
        this.applicantService = applicantService;
    }
    /** The evaluation flow finishes as PASSED/FAILED; both carry the official overall score. */
    private static final Set<AiInterviewStatus> INTERVIEW_SCORED = Set.of(
            AiInterviewStatus.SCORED, AiInterviewStatus.PASSED, AiInterviewStatus.FAILED);
    private static final Set<String> STAFF = Set.of(
            "ROLE_STAFF", "ROLE_RECRUITER", "ROLE_HR", "ROLE_ADMIN", "ROLE_TENANT_ADMIN");

    private String actor() {
        var auth = SecurityContextHolder.getContext().getAuthentication();
        String tenant = TenantContext.getCurrentTenant();
        if (tenant == null || tenant.isBlank() || tenant.equals("smarthire_master") || auth == null
                || !auth.isAuthenticated() || !tenant.equals(auth.getDetails())
                || auth.getAuthorities().stream().map(a -> a.getAuthority()).noneMatch(STAFF::contains))
            throw new BusinessException("Recruiter tenant access required", HttpStatus.FORBIDDEN, "RANKING_FORBIDDEN");
        return auth.getName();
    }
    private Job authorize(long jobId, boolean lock) {
        actor();
        Job job = data.job(jobId, lock);
        if (job == null || job.getDeletedAt() != null)
            throw new BusinessException("Job not found", HttpStatus.NOT_FOUND, "JOB_NOT_FOUND");
        if (access != null) {
            access.requireJob(job);
            return job;
        }
        if (!job.getCreatedBy().getEmail().equalsIgnoreCase(actor()))
            throw new BusinessException("Job not found", HttpStatus.NOT_FOUND, "JOB_NOT_FOUND");
        return job;
    }
    private Application application(long id) {
        actor();
        Application app = data.application(id);
        if (app == null) throw new BusinessException("Application not found", HttpStatus.NOT_FOUND, "APPLICATION_NOT_FOUND");
        authorize(app.getJob().getId(), false);
        return app;
    }
    @Transactional(readOnly = true)
    public List<JobOption> jobs() {
        String email = actor();
        if (access != null && UserRole.isCompanyAdmin(access.actor().getRole())) {
            return data.activeJobs().stream().map(j -> new JobOption(j.getId(), j.getTitle())).toList();
        }
        if (access != null) {
            return data.assignedJobs(access.actor().getId()).stream().map(j -> new JobOption(j.getId(), j.getTitle())).toList();
        }
        return data.jobs(email).stream().map(j -> new JobOption(j.getId(), j.getTitle())).toList();
    }
    private Config configuration(Job job, List<JobSkill> requirements) {
        RankingConfig stored = data.config(job.getId());
        if (stored != null) {
            Config decoded = decode(stored.getConfigJson(), Config.class);
            Weights effective = effectiveWeights(job, decoded.weights());
            return effective.equals(decoded.weights())
                    ? decoded
                    : new Config(effective, decoded.groups(), decoded.requiredExperienceMonths(), decoded.revision());
        }
        List<String> categories = requirements.stream().map(r -> skills.category(r.getSkill())).distinct().sorted().toList();
        if (categories.isEmpty()) categories = List.of("other");
        Map<String, Integer> groups = new TreeMap<>();
        for (int i = 0; i < categories.size(); i++) groups.put(categories.get(i), 100 / categories.size() + (i < 100 % categories.size() ? 1 : 0));
        int requiredExperienceMonths = job.getMinYearsExperience() == null ? 0
                : job.getMinYearsExperience().multiply(BigDecimal.valueOf(12))
                        .setScale(0, RoundingMode.HALF_UP).intValueExact();
        JobScreeningConfig screening = data.screeningConfig(job.getId());
        Weights weights = effectiveWeights(job, screening == null ? new Weights(40, 0, 25, 35) : gateWeights(screening));
        return new Config(weights, groups, requiredExperienceMonths, 0);
    }

    private Weights effectiveWeights(Job job, Weights raw) {
        if (workflow == null || job == null || raw == null) return raw;
        boolean assessmentActive = workflow.isEnabled(job, com.smarthire.domain.enums.RecruitmentStageCode.ASSESSMENT);
        boolean interviewActive = workflow.isEnabled(job, com.smarthire.domain.enums.RecruitmentStageCode.INTERVIEW);
        int sk = Math.max(0, raw.skills());
        int ex = Math.max(0, raw.experience());
        int as = assessmentActive ? Math.max(0, raw.assessment()) : 0;
        int iv = interviewActive ? Math.max(0, raw.interview()) : 0;
        int sum = sk + ex + as + iv;
        if (sum == 100) {
            return new Weights(sk, ex, as, iv);
        }
        if (sum == 0) {
            return new Weights(100, 0, 0, 0);
        }
        int[] vals = {sk, ex, as, iv};
        int[] scaled = new int[4];
        int scaledSum = 0;
        int maxIdx = 0;
        for (int i = 0; i < 4; i++) {
            scaled[i] = (int) Math.round(vals[i] * 100.0 / sum);
            scaledSum += scaled[i];
            if (vals[i] > vals[maxIdx]) maxIdx = i;
        }
        scaled[maxIdx] += (100 - scaledSum);
        return new Weights(scaled[0], scaled[1], scaled[2], scaled[3]);
    }
    private Weights gateWeights(JobScreeningConfig screening) {
        int cv = roundWeight(screening.getGateCvWeight());
        int assessment = roundWeight(screening.getGateAssessmentWeight());
        BigDecimal interviewRaw = screening.getGateInterviewWeight();
        if (cv == 0 && assessment == 0 && (interviewRaw == null || interviewRaw.signum() == 0)) {
            return new Weights(0, 0, 0, 0);
        }
        int interview = interviewRaw == null ? Math.max(0, 100 - cv - assessment) : roundWeight(interviewRaw);
        int sum = cv + assessment + interview;
        if (sum != 100 && sum > 0) {
            int diff = 100 - sum;
            if (cv >= assessment && cv >= interview && cv > 0) cv += diff;
            else if (assessment >= interview && assessment > 0) assessment += diff;
            else if (interview > 0) interview += diff;
        }
        return new Weights(cv, 0, assessment, interview);
    }

    private static int roundWeight(BigDecimal weight) {
        return weight == null ? 0 : Math.max(0, weight.setScale(0, RoundingMode.HALF_UP).intValue());
    }
    public Board configure(long jobId, Config request) {
        Job job = authorize(jobId, true);
        if (workflow != null) {
            if (request.weights().assessment() > 0
                    && !workflow.isEnabled(job, com.smarthire.domain.enums.RecruitmentStageCode.ASSESSMENT)) {
                throw new BusinessException("Không thể đặt trọng số cho vòng Bài kiểm tra khi vòng này đang tắt",
                        HttpStatus.CONFLICT, "STAGE_DISABLED");
            }
            if (request.weights().interview() > 0
                    && !workflow.isEnabled(job, com.smarthire.domain.enums.RecruitmentStageCode.INTERVIEW)) {
                throw new BusinessException("Không thể đặt trọng số cho vòng Phỏng vấn AI khi vòng này đang tắt",
                        HttpStatus.CONFLICT, "STAGE_DISABLED");
            }
        }
        calculator.validate(request);
        Set<String> categories = data.requirements(jobId).stream().map(r -> skills.category(r.getSkill())).collect(Collectors.toSet());
        if ((request.weights().skills() > 0 || request.weights().experience() > 0) && categories.isEmpty())
            throw new IllegalArgumentException("Add job skill requirements before enabling skill scoring");
        if (!categories.isEmpty() && !request.groups().keySet().equals(categories))
            throw new IllegalArgumentException("Groups must match the job skill categories; refresh the board");
        RankingConfig stored = data.config(jobId);
        long revision = stored == null ? 0 : stored.getRevision();
        if (request.revision() != revision)
            throw new BusinessException("Configuration changed; refresh before saving", HttpStatus.CONFLICT, "RANKING_CONFLICT");
        Config config = new Config(request.weights(), request.groups(), request.requiredExperienceMonths(), revision + 1);
        RankingConfig entity = stored == null ? new RankingConfig() : stored;
        entity.setJobId(jobId); entity.setRevision(revision + 1); entity.setConfigJson(encode(config)); data.save(entity);
        return notifyUpdated(compute(job, true));
    }
    @Transactional(readOnly = true)
    public Board board(long jobId) { return compute(authorize(jobId, false), false); }
    @Transactional(readOnly = true)
    public BoardPage page(long jobId, int page, int size, String search, String status, String cohort,
                          BigDecimal minScore, String sort) {
        if (page < 0 || !Set.of(20, 50, 100).contains(size))
            throw new IllegalArgumentException("Page must be non-negative and size must be 20, 50 or 100");
        if (!Set.of("score", "skills", "experience", "assessment", "interview").contains(sort))
            throw new IllegalArgumentException("Unsupported ranking sort");
        Board board = compute(authorize(jobId, false), false);
        List<Row> all = board.rows();
        Set<String> terminal = Set.of("REJECTED", "WITHDRAWN", "HIRED");
        String term = search == null ? "" : search.trim().toLowerCase(Locale.ROOT);
        Comparator<Row> byScore = Comparator.comparing((Row row) -> sortScore(row, sort), Comparator.nullsLast(Comparator.reverseOrder()))
                .thenComparing(Row::applicationId);
        // Active/hired candidates always rank above rejected/failed/withdrawn; within active, complete leads.
        Comparator<Row> ordered = "ALL".equals(cohort)
                ? Comparator.comparing((Row row) -> terminal.contains(row.status()))
                        .thenComparing(Comparator.comparing((Row row) -> row.result().complete()).reversed())
                        .thenComparing(byScore)
                : Comparator.comparing((Row row) -> terminal.contains(row.status())).thenComparing(byScore);
        List<Row> filtered = all.stream()
                .filter(row -> term.isEmpty() || row.candidateName().toLowerCase(Locale.ROOT).contains(term))
                .filter(row -> "ALL".equals(status) || ("ACTIVE".equals(status) ? !terminal.contains(row.status()) : row.status().equals(status)))
                .filter(row -> "ALL".equals(cohort) || ("COMPLETE".equals(cohort) ? row.result().complete() : row.result().cohort().equals(cohort)))
                .filter(row -> minScore == null || row.result().score() != null && row.result().score().compareTo(minScore) >= 0)
                .sorted(ordered)
                .toList();
        if ("ALL".equals(cohort)) filtered = assignCompleteRanks(filtered, terminal);
        int from = Math.min(page * size, filtered.size());
        int to = Math.min(from + size, filtered.size());
        List<Row> items = filtered.subList(from, to).stream().map(this::lightweight).toList();
        List<Row> scored = all.stream().filter(row -> row.result().score() != null).toList();
        Row top = scored.stream().filter(row -> row.result().complete() && !terminal.contains(row.status()))
                .max(Comparator.comparing(row -> row.result().score()))
                .orElse(null);
        BigDecimal average = scored.isEmpty() ? null : scored.stream().map(row -> row.result().score())
                .reduce(BigDecimal.ZERO, BigDecimal::add).divide(BigDecimal.valueOf(scored.size()), 2, java.math.RoundingMode.HALF_UP);
        Summary summary = new Summary(all.size(), all.stream().filter(row -> !terminal.contains(row.status())).count(), scored.size(),
                average, top == null ? null : top.candidateName(), top == null ? null : top.result().score(),
                all.stream().filter(row -> row.result().complete()).count());
        return new BoardPage(board.jobId(), board.jobTitle(), board.config(), board.rankingVersion(), board.calculatedAt(),
                items, board.skillCategories(), all.stream().map(row -> row.result().cohort()).filter(value -> !value.isBlank()).distinct().sorted().toList(), summary,
                new PageInfo(page, size, filtered.size(), filtered.isEmpty() ? 0 : (filtered.size() + size - 1) / size));
    }

    /** Global competition ranks among complete candidates only; incomplete rows stay unranked. */
    private List<Row> assignCompleteRanks(List<Row> rows, Set<String> terminal) {
        int seen = 0;
        Integer lastRank = null;
        BigDecimal previous = null;
        List<Row> ranked = new ArrayList<>(rows.size());
        for (Row row : rows) {
            if (!row.result().complete() || row.result().score() == null || terminal.contains(row.status())) {
                ranked.add(row.withRank(null));
                continue;
            }
            seen++;
            if (previous == null || previous.compareTo(row.result().score()) != 0) lastRank = seen;
            previous = row.result().score();
            ranked.add(row.withRank(lastRank));
        }
        return ranked;
    }

    private BigDecimal sortScore(Row row, String key) {
        if ("score".equals(key)) return row.result().score();
        return row.result().components().stream().filter(component -> component.key().equals(key))
                .map(Component::score).findFirst().orElse(null);
    }

    private Row lightweight(Row row) {
        return new Row(row.applicationId(), row.candidateName(), row.status(), row.rank(), row.result(), List.of(), List.of(),
                row.experienceMonths(), List.of(), row.notices(), row.sources(), null, List.of(), null);
    }
    public Board recompute(long jobId) { return notifyUpdated(compute(authorize(jobId, true), true)); }

    /**
     * AUTO-mode only: advances the top-ranked complete candidates from the Ranking board
     * into HUMAN_INTERVIEW, respecting the job's remaining headcount (or explicit limit).
     * Candidates ranked below the cut-off remain in the waitlist instead of being rejected.
     */
    public ShortlistTopResult shortlistTop(long jobId, Integer requestedLimit) {
        Job job = authorize(jobId, true);
        if (job.getScreeningMode() != com.smarthire.domain.enums.ScreeningMode.AUTO) {
            throw new BusinessException(
                    "Chức năng tự động chốt Top ứng viên chỉ áp dụng cho vị trí ở chế độ Tự động (AUTO)",
                    HttpStatus.CONFLICT,
                    "RANKING_AUTO_ONLY");
        }
        if (workflow != null && !workflow.isEnabled(job, com.smarthire.domain.enums.RecruitmentStageCode.HUMAN_INTERVIEW)) {
            throw new BusinessException(
                    "Vị trí này không bật vòng Phỏng vấn trực tiếp. Vui lòng gửi Offer trực tiếp cho các ứng viên Top đầu",
                    HttpStatus.CONFLICT,
                    "STAGE_DISABLED");
        }
        if (applicantService == null) {
            throw new IllegalStateException("ApplicantService is not available");
        }
        Board board = compute(job, false);
        long hiredCount = board.rows().stream().filter(r -> "HIRED".equals(r.status())).count();
        int headcount = job.getHeadcount() == null ? 0 : job.getHeadcount();
        if (headcount > 0 && hiredCount >= headcount) {
            throw new BusinessException(
                    "Vị trí này đã tuyển đủ số lượng yêu cầu (" + hiredCount + "/" + headcount + ")",
                    HttpStatus.CONFLICT,
                    "JOB_HEADCOUNT_FILLED");
        }
        int remainingSlots = headcount > 0 ? Math.max(0, headcount - (int) hiredCount) : 5;
        int limit = requestedLimit != null && requestedLimit > 0 ? requestedLimit : Math.max(1, remainingSlots);
        Set<String> excludedStatuses = Set.of("HUMAN_INTERVIEW", "OFFER", "HIRED", "REJECTED", "FAILED", "WITHDRAWN");
        List<Row> candidates = board.rows().stream()
                .filter(r -> r.result().complete() && r.rank() != null && !excludedStatuses.contains(r.status()))
                .sorted(Comparator.comparingInt(Row::rank).thenComparingLong(Row::applicationId))
                .limit(limit)
                .toList();
        List<Long> advancedIds = new ArrayList<>();
        String note = "Tự động chọn vào Top " + limit + " từ Bảng xếp hạng để phỏng vấn trực tiếp";
        for (Row candidate : candidates) {
            applicantService.changeStatus(candidate.applicationId(), com.smarthire.domain.enums.ApplicationStatus.HUMAN_INTERVIEW.name(), note);
            advancedIds.add(candidate.applicationId());
        }
        if (!advancedIds.isEmpty()) {
            notifyUpdated(compute(job, true));
        }
        return new ShortlistTopResult(jobId, limit, advancedIds.size(), List.copyOf(advancedIds), remainingSlots, "HUMAN_INTERVIEW");
    }
    public Board recomputeFromWorker(long jobId) {
        Job job = data.job(jobId, true);
        if (job == null || job.getDeletedAt() != null)
            throw new BusinessException("Job not found", HttpStatus.NOT_FOUND, "JOB_NOT_FOUND");
        return notifyUpdated(compute(job, true));
    }
    @Transactional(readOnly = true)
    public Row overall(long appId) {
        Application app = application(appId);
        Row row = compute(app.getJob(), false).rows().stream().filter(r -> r.applicationId() == appId).findFirst().orElseThrow();
        // Incomplete / temporary scores are not ranked for hiring decisions.
        return row.result().complete() ? row : row.withRank(null);
    }
    @Transactional(readOnly = true)
    public Sources sources(long appId) {
        application(appId);
        List<Cv> cvs = data.cvs(appId);
        List<Submission> submissions = data.submissions(appId);
        List<AiInterview> aiInterviews = data.aiInterviews(appId);
        Selection saved = selection(appId);
        Cv cv = chooseCv(cvs, saved.cvId());
        Submission submission = chooseSubmission(submissions, saved.submissionId());
        AiInterview aiInterview = chooseAiInterview(aiInterviews, saved.aiInterviewId());
        Selection effective = new Selection(
                cv == null ? null : cv.getId(),
                submission == null ? null : submission.getId(),
                aiInterview == null ? null : aiInterview.getId());
        return new Sources(cvs.stream().map(c -> new SourceOption(c.getId(), c.getOriginalFilename(), c.getStatus().name())).toList(),
                submissions.stream().map(s -> new SourceOption(s.getId(), "Test #" + s.getId(), s.getStatus().name())).toList(),
                aiInterviews.stream().map(i -> new SourceOption(i.getId(), "AI Interview #" + i.getId(), i.getStatus().name())).toList(), effective);
    }
    public Board select(long appId, Selection selected) {
        Application app = application(appId);
        Job job = authorize(app.getJob().getId(), true);
        if (selected.cvId() != null) choose(data.cvs(appId), selected.cvId(), Cv::getId);
        if (selected.submissionId() != null) choose(data.submissions(appId), selected.submissionId(), Submission::getId);
        if (selected.aiInterviewId() != null) choose(data.aiInterviews(appId), selected.aiInterviewId(), AiInterview::getId);
        RankingSource source = new RankingSource();
        source.setApplicationId(appId); source.setCvId(selected.cvId()); source.setSubmissionId(selected.submissionId()); source.setAiInterviewId(selected.aiInterviewId());
        data.save(source);
        return notifyUpdated(compute(job, true));
    }
    private Board notifyUpdated(Board board) {
        if (realtime != null) {
            String tenant = TenantContext.getCurrentTenant();
            org.springframework.transaction.support.TransactionSynchronizationManager.registerSynchronization(
                    new org.springframework.transaction.support.TransactionSynchronization() {
                        @Override public void afterCommit() { realtime.rankingUpdated(tenant, board.jobId(), board.rankingVersion()); }
                    });
        }
        return board;
    }
    private Selection selection(long appId) {
        RankingSource selected = data.source(appId);
        return selected == null ? new Selection(null, null, null) : new Selection(selected.getCvId(), selected.getSubmissionId(), selected.getAiInterviewId());
    }
    private <T> T choose(List<T> options, Long selected, Function<T, Long> id) {
        if (selected != null) return options.stream().filter(o -> id.apply(o).equals(selected)).findFirst()
                .orElseThrow(() -> new IllegalArgumentException("Selected source does not belong to this application"));
        return options.isEmpty() ? null : options.getFirst();
    }
    private Cv chooseCv(List<Cv> cvs, Long selected) {
        if (selected != null) return cvs.stream().filter(c -> c.getId().equals(selected)).findFirst().orElse(null);
        if (cvs == null || cvs.isEmpty()) return null;
        return cvs.stream().filter(c -> c.getStatus() == CvStatus.ANALYZED)
                .max(Comparator.comparing(Cv::getId))
                .orElse(cvs.getFirst());
    }
    private Submission chooseSubmission(List<Submission> submissions, Long selected) {
        if (selected != null) return submissions.stream().filter(s -> s.getId().equals(selected)).findFirst().orElse(null);
        if (submissions == null || submissions.isEmpty()) return null;
        return submissions.stream().filter(s -> s.getStatus() == TestSubmissionStatus.GRADED)
                .max(Comparator.comparing(Submission::getId))
                .orElse(submissions.getFirst());
    }
    private AiInterview chooseAiInterview(List<AiInterview> aiInterviews, Long selected) {
        if (selected != null) return aiInterviews.stream().filter(i -> i.getId().equals(selected)).findFirst().orElse(null);
        if (aiInterviews == null || aiInterviews.isEmpty()) return null;
        return aiInterviews.stream().filter(i -> INTERVIEW_SCORED.contains(i.getStatus()) || i.getOverallScore() != null)
                .max(Comparator.comparing(AiInterview::getId))
                .orElse(aiInterviews.getFirst());
    }
    private Board compute(Job job, boolean persist) {
        List<JobSkill> requirements = data.requirements(job.getId());
        Config config = configuration(job, requirements);
        List<Application> applications = data.applications(job.getId());
        List<Row> rows = calculator.rank(applications.stream().map(a -> row(a, config, requirements)).toList());
        String version = RankingCalculator.VERSION + ":" + config.revision();
        if (persist) {
            data.replaceSnapshots(job.getId());
            Map<Long, Application> byId = applications.stream().collect(Collectors.toMap(Application::getId, Function.identity()));
            for (Row row : rows) {
                if (row.result().score() == null) continue;
                OverallScore overall = new OverallScore();
                overall.setApplication(byId.get(row.applicationId())); overall.setOverall(row.result().score());
                overall.setBreakdownJson(encode(row)); overall.setRankingVersion(version); data.save(overall);
                data.saveQualitySnapshot(row.applicationId(), row.result().score(), version, encode(row));
                if (row.rank() != null) {
                    CandidateRanking rank = new CandidateRanking(); rank.setJob(job); rank.setApplication(byId.get(row.applicationId()));
                    rank.setRankPosition(row.rank()); rank.setScore(row.result().score()); rank.setRankingVersion(version); data.save(rank);
                }
            }
        }
        return new Board(job.getId(), job.getTitle(), config, version, Instant.now(), rows,
                requirements.stream().map(r -> skills.category(r.getSkill())).distinct().sorted().toList());
    }
    private Row row(Application app, Config config, List<JobSkill> requirements) {
        long id = app.getId();
        Selection selected = selection(id);
        List<Cv> cvs = data.cvs(id); List<Submission> submissions = data.submissions(id); List<AiInterview> aiInterviews = data.aiInterviews(id);
        Cv cv = chooseCv(cvs, selected.cvId());
        Submission submission = chooseSubmission(submissions, selected.submissionId());
        AiInterview aiInterview = chooseAiInterview(aiInterviews, selected.aiInterviewId());
        Map<String, BigDecimal> scores = new HashMap<>(); Map<String, String> states = new HashMap<>();
        List<String> notices = new ArrayList<>(); List<GroupScore> groups = List.of();
        ExperienceScoringService.Result exp = new ExperienceScoringService.Result(null, null, List.of(), "MISSING");
        boolean configurationCurrent = config.groups().keySet().equals(requirements.stream().map(r -> skills.category(r.getSkill())).collect(Collectors.toSet()));
        if (!configurationCurrent) notices.add("JOB_SKILLS_CHANGED");
        if (cv != null && cv.getStatus() == CvStatus.ANALYZED) {
            groups = skills.score(requirements, data.skills(cv.getId()), config.groups());
            BigDecimal screeningScore = data.matchScore(app.getJob().getId(), cv.getId());
            if (screeningScore != null) scores.put("skills", screeningScore);
            else if (configurationCurrent && !requirements.isEmpty()) scores.put("skills", skills.overall(groups));
            exp = experience.score(data.extraction(cv.getId()), requirements.stream().map(r -> skills.normalize(r.getSkill().getName())).collect(Collectors.toSet()),
                    config.requiredExperienceMonths(), YearMonth.now(ZoneOffset.UTC));
            scores.put("experience", exp.score()); states.put("experience", exp.state());
        } else {
            String state = cv == null ? "MISSING" : cv.getStatus() == CvStatus.FAILED ? "FAILED" : "PROCESSING";
            states.put("skills", state); states.put("experience", state);
        }
        states.putIfAbsent("skills", "NEEDS_REVIEW");
        if (config.requiredExperienceMonths() == 0 && config.weights().experience() > 0) states.put("experience", "NEEDS_REVIEW");
        BigDecimal testScore = submission != null && submission.getStatus().isFinished() ? data.assessmentPercent(submission) : null;
        BigDecimal interviewScore = aiInterview != null && INTERVIEW_SCORED.contains(aiInterview.getStatus()) ? aiInterview.getOverallScore() : null;
        addScore(scores, states, "assessment", testScore,
                submission == null ? "MISSING" : "PROCESSING");
        addScore(scores, states, "interview", interviewScore,
                aiInterview == null ? "MISSING"
                        : aiInterview.getStatus() == AiInterviewStatus.FAILED || aiInterview.getStatus() == AiInterviewStatus.ERROR ? "FAILED" : "PROCESSING");
        List<String> missing = groups.stream().flatMap(g -> g.matches().stream()).filter(m -> m.required() && m.similarity().compareTo(BigDecimal.ONE) < 0)
                .map(SkillMatch::requiredSkill).toList();
        List<TimelineEvent> timeline = new ArrayList<>();
        timeline.add(new TimelineEvent("APPLICATION_RECEIVED", app.getCreatedAt()));
        data.history(id).forEach(item -> timeline.add(new TimelineEvent("STATUS_" + item.getToStatus(), item.getCreatedAt())));
        if (cv != null && cv.getStatus() == CvStatus.ANALYZED) timeline.add(new TimelineEvent("CV_ANALYZED", cv.getUpdatedAt()));
        if (testScore != null) timeline.add(new TimelineEvent("ASSESSMENT_GRADED", submission.getSubmittedAt()));
        if (interviewScore != null) timeline.add(new TimelineEvent("INTERVIEW_SCORED", aiInterview.getCompletedAt()));
        timeline.sort(Comparator.comparing(TimelineEvent::occurredAt, Comparator.nullsLast(Comparator.naturalOrder())));
        return new Row(id, app.getCandidate().getFullName(), app.getStatus().name(), null,
                calculator.calculate(config.weights(), scores, states), groups, missing, exp.months(), exp.evidence(), notices,
                new Selection(cv == null ? null : cv.getId(), submission == null ? null : submission.getId(), aiInterview == null ? null : aiInterview.getId()),
                null, timeline,
                insight(calculator.calculate(config.weights(), scores, states), missing));
    }
    private Insight insight(Calculation result, List<String> missing) {
        BigDecimal score = result.score();
        String recommendation = score == null ? "WAIT_FOR_DATA" : score.compareTo(BigDecimal.valueOf(80)) >= 0
                ? "ADVANCE" : score.compareTo(BigDecimal.valueOf(60)) >= 0 ? "REVIEW" : "HOLD";
        List<String> strengths = result.components().stream().filter(component -> component.score() != null && component.score().compareTo(BigDecimal.valueOf(75)) >= 0)
                .map(component -> "STRONG_" + component.key().toUpperCase(Locale.ROOT)).toList();
        List<String> risks = new ArrayList<>();
        if (!missing.isEmpty()) risks.add("MISSING_REQUIRED_SKILLS");
        result.components().stream()
                .filter(component -> component.score() == null && component.weight() > 0)
                .map(component -> "MISSING_" + component.key().toUpperCase(Locale.ROOT))
                .forEach(risks::add);
        List<String> questions = missing.stream().limit(3).map(skill -> "VERIFY_SKILL:" + skill).toList();
        return new Insight(recommendation, strengths, risks, questions);
    }
    private void addScore(Map<String, BigDecimal> scores, Map<String, String> states, String key, BigDecimal value, String absent) {
        if (value != null && (value.signum() < 0 || value.compareTo(BigDecimal.valueOf(100)) > 0)) states.put(key, "NEEDS_REVIEW");
        else { scores.put(key, value); states.put(key, absent); }
    }
    private String encode(Object value) {
        try { return mapper.writeValueAsString(value); }
        catch (JsonProcessingException e) { throw new IllegalStateException("Cannot serialize ranking data", e); }
    }
    private <T> T decode(String value, Class<T> type) {
        try { return mapper.readValue(value, type); }
        catch (JsonProcessingException e) { throw new IllegalStateException("Invalid stored ranking configuration", e); }
    }
}
