package com.smarthire.tenant.job.service;

import com.smarthire.common.exception.BusinessException;
import com.smarthire.domain.enums.ApplicationStatus;
import com.smarthire.domain.enums.JobStatus;
import com.smarthire.domain.enums.RecruitmentStageCode;
import com.smarthire.domain.enums.ScreeningMode;
import com.smarthire.domain.enums.UserRole;
import com.smarthire.domain.tenant.entity.Application;
import com.smarthire.domain.tenant.entity.Job;
import com.smarthire.domain.tenant.entity.JobSkill;
import com.smarthire.domain.tenant.entity.RecruitmentStage;
import com.smarthire.domain.tenant.entity.Skill;
import com.smarthire.domain.tenant.entity.CompanyDirectoryEntry.EntryType;
import com.smarthire.domain.tenant.repository.ApplicationRepository;
import com.smarthire.domain.tenant.repository.JobRepository;
import com.smarthire.domain.tenant.repository.JobSkillRepository;
import com.smarthire.domain.tenant.repository.JobScreeningConfigRepository;
import com.smarthire.domain.tenant.repository.JobTestRepository;
import com.smarthire.domain.tenant.repository.RecruitmentStageRepository;
import com.smarthire.tenant.cv.dto.CvModels.JobCreateRequest;
import com.smarthire.tenant.cv.dto.CvModels.JobOption;
import com.smarthire.tenant.cv.dto.CvModels.JobSkillItem;
import com.smarthire.tenant.cv.dto.CvModels.JobSkillView;
import com.smarthire.tenant.cv.dto.CvModels.JobSkillsRequest;
import com.smarthire.tenant.cv.service.CvAccess;
import com.smarthire.domain.enums.AssignmentRole;
import com.smarthire.tenant.cv.service.CvSkillAnalysisService;
import com.smarthire.tenant.job.dto.JobModels.ApplicationView;
import com.smarthire.tenant.job.dto.JobModels.JobDetail;
import com.smarthire.tenant.job.dto.JobModels.JobListItem;
import com.smarthire.tenant.job.dto.JobModels.FunnelSummary;
import com.smarthire.tenant.job.dto.JobModels.JobPage;
import com.smarthire.tenant.job.dto.JobModels.JobUpsertRequest;
import com.smarthire.tenant.job.dto.JobModels.PublicJob;
import com.smarthire.tenant.job.dto.JobModels.PublishReadiness;
import com.smarthire.tenant.job.dto.JobModels.PublishReadinessItem;
import com.smarthire.tenant.job.dto.JobModels.StageItem;
import com.smarthire.tenant.job.dto.JobModels.StageView;
import com.smarthire.tenant.job.dto.JobModels.StagesRequest;
import com.smarthire.tenant.job.mapper.JobMapper;
import com.smarthire.tenant.job.screening.JobScreeningConfigService;
import com.smarthire.tenant.company.service.CompanyDirectoryService;
import com.smarthire.tenant.company.service.TenantRecruitmentPolicyService;
import com.smarthire.tenant.workflow.service.RecruitmentWorkflowService;
import com.smarthire.tenant.workflow.service.StageCatalogRules;
import java.math.BigDecimal;
import java.time.Instant;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.time.ZoneOffset;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.function.Function;
import java.util.stream.Collectors;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.amqp.AmqpException;
import org.springframework.data.domain.PageRequest;
import org.springframework.data.domain.Sort;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
public class JobService {
    private static final Logger log = LoggerFactory.getLogger(JobService.class);

    private final JobRepository jobs;
    private final JobSkillRepository jobSkills;
    private final RecruitmentStageRepository stages;
    private final ApplicationRepository applications;
    private final CvAccess access;
    private final JobAccess jobAccess;
    private final CvSkillAnalysisService taxonomy;
    private final JobMapper mapper;
    private final JobAssignmentService assignments;
    private final JobScreeningConfigService screening;
    private final JobScreeningConfigRepository screeningConfigs;
    private final JobCloseScreeningService closeScreening;
    private final CompanyDirectoryService companyDirectory;
    private final org.springframework.amqp.rabbit.core.RabbitTemplate rabbitTemplate;
    private final com.smarthire.tenant.applicant.service.ApplicationClosureService closures;
    
    @org.springframework.beans.factory.annotation.Value("${app.rabbitmq.exchanges.job-expiry}")
    private String jobExpiryExchange;

    public JobService(
            JobRepository jobs,
            JobSkillRepository jobSkills,
            RecruitmentStageRepository stages,
            ApplicationRepository applications,
            CvAccess access,
            JobAccess jobAccess,
            CvSkillAnalysisService taxonomy,
            JobMapper mapper,
            JobAssignmentService assignments,
            JobScreeningConfigService screening,
            JobScreeningConfigRepository screeningConfigs,
            JobCloseScreeningService closeScreening,
            CompanyDirectoryService companyDirectory,
            org.springframework.amqp.rabbit.core.RabbitTemplate rabbitTemplate,
            com.smarthire.tenant.applicant.service.ApplicationClosureService closures) {
        this.jobs = jobs;
        this.jobSkills = jobSkills;
        this.stages = stages;
        this.applications = applications;
        this.access = access;
        this.jobAccess = jobAccess;
        this.taxonomy = taxonomy;
        this.mapper = mapper;
        this.assignments = assignments;
        this.screening = screening;
        this.screeningConfigs = screeningConfigs;
        this.closeScreening = closeScreening;
        this.companyDirectory = companyDirectory;
        this.rabbitTemplate = rabbitTemplate;
        this.closures = closures;
    }

    private org.springframework.beans.factory.ObjectProvider<JobAlertService> jobAlerts;
    private com.smarthire.tenant.knowledge.service.JobKnowledgeService jobKnowledgeService;
    private TenantRecruitmentPolicyService recruitmentPolicy;
    private JobTestRepository jobTests;

    @org.springframework.beans.factory.annotation.Autowired(required = false)
    public void setJobTests(JobTestRepository jobTests) {
        this.jobTests = jobTests;
    }

    @org.springframework.beans.factory.annotation.Autowired(required = false)
    public void setRecruitmentPolicy(TenantRecruitmentPolicyService recruitmentPolicy) {
        this.recruitmentPolicy = recruitmentPolicy;
    }

    @org.springframework.beans.factory.annotation.Autowired
    public void setJobAlerts(org.springframework.beans.factory.ObjectProvider<JobAlertService> jobAlerts) {
        this.jobAlerts = jobAlerts;
    }

    @org.springframework.beans.factory.annotation.Autowired(required = false)
    public void setJobKnowledgeService(com.smarthire.tenant.knowledge.service.JobKnowledgeService jobKnowledgeService) {
        this.jobKnowledgeService = jobKnowledgeService;
    }

    private void syncJobKnowledgeQuietly(Job job) {
        if (jobKnowledgeService == null || job == null) return;
        try {
            jobKnowledgeService.syncJobProfileDocument(job);
        } catch (Exception ex) {
            log.warn("Could not sync RAG knowledge document for job #{}: {}", job.getId(), ex.getMessage());
        }
    }

    public Map<String, String> health() {
        return Map.of("module", "job", "status", "ready");
    }

    @Transactional
    public JobPage search(String query, JobStatus status, String department, int page, int size, String scope) {
        requireStaff();
        closeExpiredJobs();
        int safeSize = Math.min(Math.max(size, 1), 50);
        int safePage = Math.max(page, 0);
        String normalizedScope = scope == null || scope.isBlank()
                ? "my"
                : scope.trim().toLowerCase(Locale.ROOT);
        if (!"my".equals(normalizedScope) && !"all".equals(normalizedScope)) {
            throw new BusinessException("Invalid job scope: " + scope, HttpStatus.BAD_REQUEST, "INVALID_JOB_SCOPE");
        }
        boolean scopeAll = "all".equals(normalizedScope);
        if (scopeAll && !jobAccess.canViewAllJobs()) {
            throw new BusinessException("scope=all requires admin or all-jobs access", HttpStatus.FORBIDDEN, "FORBIDDEN");
        }
        // scope=my filters to jobs created by or assigned to the current actor (even for admins and JOBS_ALL).
        Long scopeUserId = scopeAll ? null : access.actor().getId();
        var result = jobs.search(status, blankToNull(query), blankToNull(department),
                scopeUserId, PageRequest.of(safePage, safeSize, Sort.by(Sort.Direction.DESC, "id")));
        List<Long> ids = result.getContent().stream().map(Job::getId).toList();
        Map<Long, Long> counts = counts(ids);
        Map<Long, FunnelSummary> funnels = funnels(ids);
        Instant now = Instant.now();
        for (Job job : result.getContent()) {
            if ((job.getStatus() == JobStatus.PUBLISHED || job.getStatus() == JobStatus.PAUSED)
                    && job.getHeadcount() != null && job.getHeadcount() > 0
                    && funnels.getOrDefault(job.getId(), emptyFunnel()).filled() >= job.getHeadcount()) {
                job.setStatus(JobStatus.CLOSED);
                job.setClosedAt(now);
                jobs.save(job);
            }
        }
        List<JobListItem> items = result.getContent().stream()
                .filter(job -> status == null || job.getStatus() == status)
                .map(job -> mapper.listItem(job, counts.getOrDefault(job.getId(), 0L),
                        funnels.getOrDefault(job.getId(), emptyFunnel())))
                .toList();
        return new JobPage(items, result.getTotalElements(), safePage, safeSize);
    }

    @Transactional
    public JobDetail get(long id) {
        try {
            Job job = job(id);
            Instant now = Instant.now();
            if ((job.getStatus() == JobStatus.PUBLISHED || job.getStatus() == JobStatus.PAUSED)
                    && job.getDeadline() != null && !job.getDeadline().isAfter(now)) {
                closeExpired(job, now);
            }
            if ((job.getStatus() == JobStatus.PUBLISHED || job.getStatus() == JobStatus.PAUSED)
                    && isHeadcountFilled(job)) {
                job.setStatus(JobStatus.CLOSED);
                job.setClosedAt(now);
                jobs.save(job);
            }
            if (access.candidate()) {
                if (!mapper.accepting(job)) throw notFound();
                return mapper.detail(job, skillViews(id), stageViews(id), applications.countByJob_Id(id),
                        screeningConfigs.findById(id).orElse(null), false, null, false, false);
            }
            access.requireJob(job);
            // Resolve currentUserRole: null means admin (always full access)
            AssignmentRole roleEnum = jobAccess.currentRole(id);
            String currentUserRole = roleEnum == null ? null : roleEnum.name();
            boolean overrideAllowed = recruitmentPolicy == null || recruitmentPolicy.isJobOverrideAllowed();
            long applicationCount = applications.countByJob_Id(id);
            String lockReason = workflowLockReason(job, applicationCount, roleEnum, overrideAllowed);
            boolean canEditWorkflow = "NONE".equals(lockReason);
            boolean canEdit = jobAccess.canEditJob(id);
            boolean canManage = jobAccess.canManagePermissions(id);
            List<JobSkillView> skillList = skillViews(id);
            List<StageView> stageList = stageViews(id);
            PublishReadiness readiness = buildPublishReadiness(job, !skillList.isEmpty(), stageList);
            return mapper.detail(job, skillList, stageList, applicationCount,
                    screeningConfigs.findById(id).orElse(null), canEditWorkflow, currentUserRole,
                    canEdit, canManage, lockReason, readiness);
        } catch (BusinessException ex) {
            throw ex;
        } catch (RuntimeException ex) {
            log.error("Failed to load job {}", id, ex);
            throw new BusinessException(
                    "Failed to load job: " + ex.getClass().getSimpleName() + ": " + ex.getMessage(),
                    HttpStatus.INTERNAL_SERVER_ERROR,
                    "JOB_DETAIL_FAILED");
        }
    }

    public record PublicJobSitemapEntry(long id, Instant lastModified) {}

    @Transactional(readOnly = true)
    public List<PublicJob> publicList(String query) {
        return jobs.publicOpen(Instant.now(), blankToNull(query), JobStatus.PUBLISHED).stream()
                .filter(job -> !isHeadcountFilled(job))
                .map(job -> mapper.publicJob(job, jobSkills.findByJob_IdOrderByIdAsc(job.getId())))
                .toList();
    }

    @Transactional(readOnly = true)
    public List<PublicJobSitemapEntry> publicSitemapEntries() {
        return jobs.publicOpen(Instant.now(), null, JobStatus.PUBLISHED).stream()
                .filter(job -> !isHeadcountFilled(job))
                .map(job -> new PublicJobSitemapEntry(
                        job.getId(),
                        job.getUpdatedAt() != null ? job.getUpdatedAt() : job.getPublishedAt()))
                .toList();
    }

    @Transactional(readOnly = true)
    public PublicJob publicGet(long id) {
        Job job = job(id);
        if (!mapper.accepting(job) || isHeadcountFilled(job)) throw notFound();
        return mapper.publicJob(job, jobSkills.findByJob_IdOrderByIdAsc(id));
    }

    private boolean isHeadcountFilled(Job job) {
        if (job == null || job.getId() == null || job.getHeadcount() == null || job.getHeadcount() <= 0) {
            return false;
        }
        return applications.countByJob_IdAndStatusAndArchivedAtIsNull(job.getId(), ApplicationStatus.HIRED) >= job.getHeadcount();
    }

    @Transactional(readOnly = true)
    public List<JobOption> published() {
        var actor = access.actor();
        Long scope = UserRole.isRecruiterStaff(actor.getRole()) ? actor.getId() : null;
        return jobs.findVisible(JobStatus.PUBLISHED, scope).stream()
                .map(mapper::option)
                .toList();
    }

    @Transactional(readOnly = true)
    public List<JobOption> options() {
        requireStaff();
        return jobs.findVisible(null, access.jobScopeUserId()).stream().map(mapper::option).toList();
    }

    @Transactional
    public JobOption createQuick(JobCreateRequest request) {
        JobDetail created = create(new JobUpsertRequest(
                request.title(),
                request.description(),
                null, null, null, "FULL_TIME", "HYBRID", null, ScreeningMode.MANUAL, 1, null,
                null, null, "VND", true, null, null,
                skillsOrDefault(request.skills()), null, null, null));
        JobDetail published = publishInternal(created.id(), false);
        return new JobOption(published.id(), published.title(), published.status());
    }

    @Transactional
    public JobDetail create(JobUpsertRequest request) {
        requireStaff();
        jobAccess.requireCreateJob();
        Job job = new Job();
        job.setCreatedBy(access.actor());
        job.setStatus(JobStatus.DRAFT);
        apply(job, request);
        jobs.saveAndFlush(job);
        assignments.assignCreator(job);
        if (request.skills() != null && !request.skills().isEmpty()) {
            replaceSkillsInternal(job, request.skills());
        }
        List<StageItem> initialStages = stagesOrDefault(request.stages());
        replaceStagesInternal(job, initialStages);
        jobs.save(job);
        screening.saveForJob(job, request.cvScreening(), request.gateScreening(), initialStages);
        screening.syncGateWeightsForStages(job, initialStages);
        syncJobKnowledgeQuietly(job);
        return get(job.getId());
    }

    @Transactional
    public JobDetail update(long id, JobUpsertRequest request) {
        jobAccess.requireOwnerOrCollaborator(id);
        Job job = managed(id);
        if (job.getStatus() == JobStatus.CLOSED || job.getStatus() == JobStatus.ARCHIVED) {
            throw new BusinessException("Closed jobs cannot be edited", HttpStatus.CONFLICT, "JOB_LOCKED");
        }
        apply(job, request);
        if (request.skills() != null) replaceSkillsInternal(job, request.skills());
        List<StageItem> currentStages = stages.findByJob_IdOrderBySortOrderAsc(job.getId()).stream()
                .map(s -> new StageItem(s.getStageCode(), s.getSortOrder(), s.isActive()))
                .toList();
        List<StageItem> activeStages = currentStages;
        if (request.stages() != null) {
            List<StageItem> requestedNormalized = StageCatalogRules.validateAndNormalize(request.stages());
            List<StageItem> existingNormalized = StageCatalogRules.normalizeWithFallback(currentStages);
            if (!existingNormalized.equals(requestedNormalized)) {
                if (isWorkflowLocked(job)) {
                    throw new BusinessException(
                            "Quy trình vòng tuyển dụng đã được cố định sau khi xuất bản tin hoặc có ứng viên, không thể thay đổi",
                            HttpStatus.CONFLICT,
                            "JOB_STAGES_LOCKED");
                }
                // Only OWNER (or admin) may reconfigure recruitment stages when tenant allows job override.
                jobAccess.requireOwner(id);
                if (recruitmentPolicy != null && !recruitmentPolicy.isJobOverrideAllowed()) {
                    throw new BusinessException(
                            "Công ty không cho phép chỉnh sửa quy trình tuyển dụng riêng cho từng vị trí",
                            HttpStatus.CONFLICT,
                            "JOB_STAGE_OVERRIDE_DISABLED");
                }
                activeStages = replaceStagesInternal(job, requestedNormalized);
            }
        }
        jobs.save(job);
        screening.saveForJob(job, request.cvScreening(), request.gateScreening(), activeStages);
        screening.syncGateWeightsForStages(job, activeStages);
        if (job.getStatus() == JobStatus.PUBLISHED) {
            scheduleJobExpiry(job);
        }
        syncJobKnowledgeQuietly(job);
        return get(id);
    }

    @Transactional
    public void delete(long id) {
        // Only OWNER or admin can delete.
        jobAccess.requireOwner(id);
        Job job = managed(id);
        job.setDeletedAt(Instant.now());
        job.setStatus(JobStatus.ARCHIVED);
        jobs.save(job);
        closures.closeForRemovedJob(job);
    }

    @Transactional
    public JobDetail cloneJob(long id) {
        jobAccess.requireCreateJob();
        Job source = managed(id);
        Job copy = new Job();
        copy.setCreatedBy(access.actor());
        copy.setStatus(JobStatus.DRAFT);
        copy.setTitle(source.getTitle() + " (copy)");
        copy.setDescription(source.getDescription());
        copy.setResponsibilities(source.getResponsibilities());
        copy.setBenefits(source.getBenefits());
        copy.setLocation(source.getLocation());
        copy.setEmploymentType(source.getEmploymentType());
        copy.setWorkMode(source.getWorkMode());
        copy.setScreeningMode(source.getScreeningMode());
        copy.setDepartment(source.getDepartment());
        copy.setHeadcount(source.getHeadcount());
        copy.setDeadline(source.getDeadline());
        copy.setSalaryMin(source.getSalaryMin());
        copy.setSalaryMax(source.getSalaryMax());
        copy.setSalaryCurrency(source.getSalaryCurrency());
        copy.setSalaryVisible(source.isSalaryVisible());
        copy.setMinYearsExperience(source.getMinYearsExperience());
        copy.setEducationLevel(source.getEducationLevel());
        jobs.saveAndFlush(copy);
        assignments.assignCreator(copy);
        replaceSkillsInternal(copy, jobSkills.findViewRowsByJobId(id).stream()
                .map(row -> new JobSkillItem(
                        (String) row[1],
                        (String) row[2],
                        asBool(row[3]),
                        row[4] instanceof BigDecimal weight ? weight : BigDecimal.ONE,
                        (String) row[5]))
                .toList());
        copyStagesFromJob(source, copy);
        screening.copyTo(copy, screeningConfigs.findById(id).orElse(null));
        List<StageItem> clonedStages = stages.findByJob_IdOrderBySortOrderAsc(copy.getId()).stream()
                .map(s -> new StageItem(s.getStageCode(), s.getSortOrder(), s.isActive()))
                .toList();
        screening.syncGateWeightsForStages(copy, clonedStages);
        syncJobKnowledgeQuietly(copy);
        return get(copy.getId());
    }

    @Transactional
    public JobDetail publish(long id) {
        return publishInternal(id, true);
    }

    private JobDetail publishInternal(long id, boolean enforceReadinessBlockers) {
        jobAccess.requireOwnerOrCollaborator(id);
        Job job = managed(id);
        if (job.getStatus() == JobStatus.PUBLISHED) {
            return get(id);
        }
        if (job.getStatus() != JobStatus.DRAFT && job.getStatus() != JobStatus.PAUSED) {
            throw new BusinessException("Only draft or paused jobs can be published", HttpStatus.CONFLICT, "JOB_BAD_STATE");
        }
        if (job.getTitle() == null || job.getTitle().isBlank()
                || job.getDescription() == null || job.getDescription().isBlank()) {
            throw new BusinessException("Title and description are required to publish", HttpStatus.UNPROCESSABLE_ENTITY, "JOB_NOT_READY");
        }
        List<JobSkill> requiredSkills = jobSkills.findByJob_IdOrderByIdAsc(id);
        if (requiredSkills.isEmpty()) {
            throw new BusinessException("Add at least one skill before publishing", HttpStatus.UNPROCESSABLE_ENTITY, "JOB_SKILLS_REQUIRED");
        }
        if (stages.findByJob_IdOrderBySortOrderAsc(id).isEmpty()) {
            // Ensure stages before first publish; only OWNER (or admin) can implicitly init them.
            jobAccess.requireOwner(id);
        }
        ensureCatalogStages(job);
        if (enforceReadinessBlockers) {
            PublishReadiness readiness = buildPublishReadiness(job, !requiredSkills.isEmpty(), stageViews(id));
            if (readiness.hasBlockers()) {
                PublishReadinessItem blocker = readiness.items().stream()
                        .filter(item -> !item.ready() && "BLOCKER".equals(item.severity()))
                        .findFirst()
                        .orElseThrow();
                String code = "ASSESSMENT_CONFIG".equals(blocker.code())
                        ? "ASSESSMENT_NOT_CONFIGURED"
                        : blocker.code() + "_REQUIRED";
                throw new BusinessException(blocker.message(), HttpStatus.UNPROCESSABLE_ENTITY, code);
            }
        }
        boolean firstPublish = job.getPublishedAt() == null;
        job.setStatus(JobStatus.PUBLISHED);
        job.setPublishedAt(firstPublish ? Instant.now() : job.getPublishedAt());
        job.setPausedAt(null);
        job.setClosedAt(null);
        jobs.save(job);
        scheduleJobExpiry(job);
        if (firstPublish && jobAlerts != null) {
            JobAlertService alertService = jobAlerts.getIfAvailable();
            if (alertService != null) {
                alertService.notifyMatchingSubscribers(job, requiredSkills);
            }
        }
        return get(id);
    }

    @Transactional
    public JobDetail unpublish(long id) {
        Job job = managed(id);
        if (job.getStatus() != JobStatus.PUBLISHED) {
            throw new BusinessException("Only published jobs can be unpublished", HttpStatus.CONFLICT, "JOB_BAD_STATE");
        }
        job.setStatus(JobStatus.DRAFT);
        jobs.save(job);
        return get(id);
    }

    @Transactional
    public JobDetail pause(long id) {
        Job job = managed(id);
        if (job.getStatus() != JobStatus.PUBLISHED) {
            throw new BusinessException("Only published jobs can be paused", HttpStatus.CONFLICT, "JOB_BAD_STATE");
        }
        job.setStatus(JobStatus.PAUSED);
        job.setPausedAt(Instant.now());
        jobs.save(job);
        return get(id);
    }

    @Transactional
    public JobDetail close(long id) {
        Job job = managed(id);
        if (job.getStatus() != JobStatus.PUBLISHED && job.getStatus() != JobStatus.PAUSED) {
            throw new BusinessException("Only published or paused jobs can be closed", HttpStatus.CONFLICT, "JOB_BAD_STATE");
        }
        job.setStatus(JobStatus.CLOSED);
        job.setClosedAt(Instant.now());
        jobs.save(job);
        closeScreening.enqueueUnscreened(job);
        return get(id);
    }

    @Transactional
    public int closeExpiredJobs() {
        Instant now = Instant.now();
        int closed = 0;
        for (Job job : jobs.dueToClose(now, List.of(JobStatus.PUBLISHED, JobStatus.PAUSED))) {
            closeExpired(job, now);
            closed++;
        }
        return closed;
    }

    private void closeExpired(Job job, Instant now) {
        job.setStatus(JobStatus.CLOSED);
        job.setClosedAt(now);
        jobs.save(job);
        closeScreening.enqueueUnscreened(job);
    }

    @Transactional
    public JobDetail reopen(long id) {
        Job job = managed(id);
        if (job.getStatus() != JobStatus.CLOSED && job.getStatus() != JobStatus.PAUSED) {
            throw new BusinessException("Only closed or paused jobs can be reopened", HttpStatus.CONFLICT, "JOB_BAD_STATE");
        }
        job.setStatus(JobStatus.PUBLISHED);
        job.setPublishedAt(job.getPublishedAt() == null ? Instant.now() : job.getPublishedAt());
        job.setPausedAt(null);
        job.setClosedAt(null);
        jobs.save(job);
        scheduleJobExpiry(job);
        return get(id);
    }

    @Transactional(readOnly = true)
    public List<JobSkillView> skills(long jobId) {
        Job job = job(jobId);
        if (!access.candidate()) access.requireJob(job);
        return skillViews(jobId);
    }

    @Transactional
    public List<JobSkillView> replaceSkills(long jobId, JobSkillsRequest request) {
        Job job = managed(jobId);
        replaceSkillsInternal(job, request.skills());
        return skillViews(jobId);
    }

    @Transactional
    public List<StageView> listStages(long jobId) {
        Job job = job(jobId);
        if (!access.candidate()) access.requireJob(job);
        return stageViews(jobId);
    }

    @Transactional
    public List<StageView> replaceStages(long jobId, StagesRequest request) {
        // Only OWNER (or admin) may replace the full stage configuration while job is unpublished and has no applicants.
        jobAccess.requireOwner(jobId);
        Job job = managed(jobId);
        if (isWorkflowLocked(job)) {
            throw new BusinessException(
                    "Quy trình vòng tuyển dụng đã được cố định sau khi xuất bản tin hoặc có ứng viên, không thể thay đổi",
                    HttpStatus.CONFLICT,
                    "JOB_STAGES_LOCKED");
        }
        if (recruitmentPolicy != null && !recruitmentPolicy.isJobOverrideAllowed()) {
            throw new BusinessException(
                    "Công ty không cho phép chỉnh sửa quy trình tuyển dụng riêng cho từng vị trí",
                    HttpStatus.CONFLICT,
                    "JOB_STAGE_OVERRIDE_DISABLED");
        }
        List<StageItem> normalized = replaceStagesInternal(job, request.stages());
        jobs.save(job);
        screening.syncGateWeightsForStages(job, normalized);
        return stageViews(jobId);
    }

    @Transactional
    public ApplicationView apply(long jobId, String source) {
        if (!access.candidate()) {
            throw new BusinessException("Only candidates can apply", HttpStatus.FORBIDDEN, "CV_FORBIDDEN");
        }
        Job job = job(jobId);
        if (!mapper.accepting(job)) {
            throw new BusinessException("Job is not open for applications", HttpStatus.BAD_REQUEST, "JOB_NOT_PUBLISHED");
        }
        var actor = access.candidateActor();
        var existing = applications.findByJob_IdAndCandidate_Id(jobId, actor.getId());
        if (existing.isPresent()) return mapper.application(existing.get());
        Application application = new Application();
        application.setJob(job);
        application.setCandidate(actor);
        application.setStatus(ApplicationStatus.NEW);
        application.setSource(source == null || source.isBlank() ? "CAREER" : source);
        var first = firstActiveStage(jobId);
        application.setStage(first);
        applications.save(application);
        return mapper.application(application);
    }

    @Transactional(readOnly = true)
    public List<ApplicationView> applications(long jobId) {
        access.requireJob(job(jobId));
        return applications.findByJob_IdOrderByIdDesc(jobId).stream().map(mapper::application).toList();
    }

    private void apply(Job job, JobUpsertRequest request) {
        companyDirectory.requireEntry(EntryType.DEPARTMENT, request.department());
        companyDirectory.requireEntry(EntryType.LOCATION, request.location());
        job.setTitle(request.title().trim());
        job.setDescription(blankToValue(request.description(), request.title().trim()));
        job.setResponsibilities(blankToNull(request.responsibilities()));
        job.setBenefits(blankToNull(request.benefits()));
        job.setLocation(blankToNull(request.location()));
        job.setEmploymentType(blankToNull(request.employmentType()));
        job.setWorkMode(blankToNull(request.workMode()));
        job.setScreeningMode(request.screeningMode() == null ? ScreeningMode.MANUAL : request.screeningMode());
        job.setDepartment(blankToNull(request.department()));
        job.setHeadcount(request.headcount());
        job.setDeadline(parseDeadline(request.deadline()));
        job.setSalaryMin(request.salaryMin());
        job.setSalaryMax(request.salaryMax());
        job.setSalaryCurrency(blankToNull(request.salaryCurrency()));
        job.setSalaryVisible(request.salaryVisible() == null || request.salaryVisible());
        job.setMinYearsExperience(request.minYearsExperience());
        job.setEducationLevel(blankToNull(request.educationLevel()));
    }

    private void scheduleJobExpiry(Job job) {
        if (job.getDeadline() == null || job.getStatus() != JobStatus.PUBLISHED) return;
        long delay = job.getDeadline().toEpochMilli() - Instant.now().toEpochMilli();
        if (delay <= 0) {
            closeIfExpired(job.getId());
            return;
        }
        try {
            rabbitTemplate.convertAndSend(jobExpiryExchange, com.smarthire.config.RabbitMqConfig.RK, job.getId(), message -> {
                message.getMessageProperties().setDelayLong(Math.min(delay, (long) Integer.MAX_VALUE));
                message.getMessageProperties().setHeader("X-Tenant-ID", com.smarthire.multitenancy.context.TenantContext.getCurrentTenant());
                return message;
            });
        } catch (AmqpException ex) {
            // Expired jobs are still closed lazily when recruiters load the job list, job detail or dashboard.
            log.warn("Could not schedule expiry for job {} via RabbitMQ: {}", job.getId(), ex.getMessage());
        }
    }

    @Transactional
    public void closeIfExpired(long id) {
        Job job = jobs.findById(id).orElse(null);
        if (job == null || job.getStatus() != JobStatus.PUBLISHED) return;
        if (job.getDeadline() != null) {
            if (!job.getDeadline().isAfter(Instant.now())) {
                job.setStatus(JobStatus.CLOSED);
                job.setClosedAt(Instant.now());
                jobs.save(job);
                closeScreening.enqueueUnscreened(job);
            } else {
                scheduleJobExpiry(job);
            }
        }
    }

    private void replaceSkillsInternal(Job job, List<JobSkillItem> items) {
        jobSkills.deleteAll(jobSkills.findByJob_IdOrderByIdAsc(job.getId()));
        jobSkills.flush();
        Map<Long, JobSkill> unique = new LinkedHashMap<>();
        for (JobSkillItem item : items) {
            if (item.name() == null || item.name().isBlank()) continue;
            Skill skill = taxonomy.resolve(item.name());
            if (item.category() != null && !item.category().isBlank() && skill.getCategory() == null) {
                skill.setCategory(item.category());
            }
            if (skill.getId() != null && unique.containsKey(skill.getId())) continue;
            JobSkill row = new JobSkill();
            row.setJob(job);
            row.setSkill(skill);
            row.setRequired(item.required());
            row.setWeight(item.weight() == null ? BigDecimal.ONE : item.weight());
            row.setMinLevel(item.minLevel());
            unique.put(skill.getId(), row);
        }
        jobSkills.saveAll(unique.values());
    }

    private List<StageItem> replaceStagesInternal(Job job, List<StageItem> items) {
        ensureCatalogStages(job);
        List<StageItem> normalized = StageCatalogRules.validateAndNormalize(items);
        Map<String, RecruitmentStage> existing = stages.findByJob_IdOrderBySortOrderAsc(job.getId()).stream()
                .collect(Collectors.toMap(
                        row -> row.getStageCode().trim().toUpperCase(Locale.ROOT),
                        Function.identity(),
                        (left, right) -> left,
                        LinkedHashMap::new));
        for (StageItem item : normalized) {
            RecruitmentStageCode code = RecruitmentStageCode.fromCode(item.stageCode()).orElseThrow();
            RecruitmentStage stage = existing.get(code.name());
            if (stage == null) {
                throw new BusinessException(
                        "Missing recruitment stage " + code.name(),
                        HttpStatus.UNPROCESSABLE_ENTITY,
                        "STAGE_CATALOG_INCOMPLETE");
            }
            if (code.locked() && !item.active()) {
                throw new BusinessException(
                        code.defaultName() + " cannot be hidden",
                        HttpStatus.UNPROCESSABLE_ENTITY,
                        "STAGE_LOCKED");
            }
            ApplicationStatus mappedStatus = RecruitmentWorkflowService.statusForStage(code);
            boolean hasApplicants = applications.countByStage_Id(stage.getId()) > 0
                    || (mappedStatus != null && applications.countByJob_IdAndStatusAndArchivedAtIsNull(job.getId(), mappedStatus) > 0);
            if (!item.active() && stage.isActive() && hasApplicants) {
                throw new BusinessException(
                        "Cannot hide a stage that still has applicants",
                        HttpStatus.CONFLICT,
                        "STAGE_HAS_APPLICANTS");
            }
            stage.setSortOrder(item.sortOrder());
            stage.setActive(item.active());
            stage.setName(code.defaultName());
            stage.setTerminal(code.terminal());
            stages.save(stage);
            if (code == RecruitmentStageCode.INTERVIEW) {
                job.setAiInterviewEnabled(item.active());
            }
        }
        return normalized;
    }

    private void ensureCatalogStages(Job job) {
        Map<String, RecruitmentStage> byCode = stages.findByJob_IdOrderBySortOrderAsc(job.getId()).stream()
                .filter(row -> row.getStageCode() != null && !row.getStageCode().isBlank())
                .collect(Collectors.toMap(
                        row -> row.getStageCode().trim().toUpperCase(Locale.ROOT),
                        Function.identity(),
                        (left, right) -> left));
        List<StageItem> defaults = recruitmentPolicy != null
                ? recruitmentPolicy.getPolicy().stages()
                : StageCatalogRules.defaultCatalog();
        Map<String, StageItem> defaultByCode = defaults.stream()
                .collect(Collectors.toMap(StageItem::stageCode, Function.identity(), (a, b) -> a));
        for (StageItem def : defaults) {
            RecruitmentStageCode code = RecruitmentStageCode.fromCode(def.stageCode()).orElse(null);
            if (code == null) continue;
            RecruitmentStage stage = byCode.get(code.name());
            if (stage == null) {
                stage = new RecruitmentStage();
                stage.setJob(job);
                stage.setStageCode(code.name());
                stage.setName(code.defaultName());
                stage.setSortOrder(def.sortOrder());
                stage.setTerminal(code.terminal());
                stage.setActive(def.active());
                stages.save(stage);
            } else {
                stage.setStageCode(code.name());
                if (stage.getName() == null || stage.getName().isBlank()) {
                    stage.setName(code.defaultName());
                }
                stage.setTerminal(code.terminal());
                if (code.locked()) {
                    stage.setActive(true);
                }
                stages.save(stage);
            }
        }
        // Keep existing relative order if any stage was missing; ensure defaults are respected if needed.
        defaultByCode.size();
    }

    private void copyStagesFromJob(Job source, Job target) {
        ensureCatalogStages(target);
        if (recruitmentPolicy != null && !recruitmentPolicy.isJobOverrideAllowed()) {
            stages.findByJob_IdOrderBySortOrderAsc(target.getId()).stream()
                    .filter(s -> RecruitmentStageCode.INTERVIEW.name().equalsIgnoreCase(s.getStageCode()))
                    .findFirst()
                    .ifPresent(s -> {
                        target.setAiInterviewEnabled(s.isActive());
                        jobs.save(target);
                    });
            return;
        }
        Map<String, RecruitmentStage> targetByCode = stages.findByJob_IdOrderBySortOrderAsc(target.getId()).stream()
                .collect(Collectors.toMap(
                        row -> row.getStageCode().trim().toUpperCase(Locale.ROOT),
                        Function.identity()));
        for (RecruitmentStage src : stages.findByJob_IdOrderBySortOrderAsc(source.getId())) {
            if (src.getStageCode() == null || src.getStageCode().isBlank()) continue;
            RecruitmentStage dst = targetByCode.get(src.getStageCode().trim().toUpperCase(Locale.ROOT));
            if (dst == null) continue;
            dst.setSortOrder(src.getSortOrder());
            dst.setActive(src.isActive());
            dst.setName(src.getName());
            dst.setTerminal(src.isTerminal());
            stages.save(dst);
            if (RecruitmentStageCode.INTERVIEW.name().equalsIgnoreCase(src.getStageCode())) {
                target.setAiInterviewEnabled(src.isActive());
                jobs.save(target);
            }
        }
    }

    private RecruitmentStage firstActiveStage(long jobId) {
        return stages.findByJob_IdOrderBySortOrderAsc(jobId).stream()
                .filter(RecruitmentStage::isActive)
                .findFirst()
                .orElse(null);
    }

    private List<JobSkillItem> skillsOrDefault(List<JobSkillItem> skills) {
        if (skills != null && !skills.isEmpty()) return skills;
        return List.of(
                new JobSkillItem("Java", "backend", true, new BigDecimal("30"), null),
                new JobSkillItem("Spring Boot", "backend", true, new BigDecimal("25"), null),
                new JobSkillItem("React", "frontend", true, new BigDecimal("25"), null),
                new JobSkillItem("SQL", "database", true, new BigDecimal("20"), null));
    }

    private List<StageItem> stagesOrDefault(List<StageItem> items) {
        if (recruitmentPolicy != null && !recruitmentPolicy.isJobOverrideAllowed()) {
            return recruitmentPolicy.getPolicy().stages();
        }
        if (items != null && !items.isEmpty()) {
            return items;
        }
        return recruitmentPolicy != null
                ? recruitmentPolicy.getPolicy().stages()
                : StageCatalogRules.defaultCatalog();
    }

    private List<JobSkillView> skillViews(long jobId) {
        return jobSkills.findViewRowsByJobId(jobId).stream().map(this::skillView).toList();
    }

    private JobSkillView skillView(Object[] row) {
        return new JobSkillView(
                ((Number) row[0]).longValue(),
                (String) row[1],
                (String) row[2],
                asBool(row[3]),
                row[4] instanceof BigDecimal weight ? weight : BigDecimal.ONE,
                (String) row[5]);
    }

    private static boolean asBool(Object value) {
        if (value instanceof Boolean flag) return flag;
        return value instanceof Number number && number.intValue() != 0;
    }

    private List<StageView> stageViews(long jobId) {
        ensureCatalogStages(job(jobId));
        return stages.findByJob_IdOrderBySortOrderAsc(jobId).stream().map(mapper::stage).toList();
    }

    private Map<Long, Long> counts(List<Long> ids) {
        Map<Long, Long> map = new HashMap<>();
        if (ids.isEmpty()) return map;
        for (Object[] row : applications.countGroupedByJobIds(ids)) {
            map.put((Long) row[0], (Long) row[1]);
        }
        return map;
    }

    @Transactional(readOnly = true)
    public List<String> departments() {
        requireStaff();
        return jobs.findDepartments();
    }

    private Map<Long, FunnelSummary> funnels(List<Long> ids) {
        Map<Long, long[]> values = new HashMap<>();
        if (ids.isEmpty()) return Map.of();
        for (Object[] row : applications.countStatusesGroupedByJobIds(ids)) {
            long jobId = ((Number) row[0]).longValue();
            ApplicationStatus status = (ApplicationStatus) row[1];
            long count = ((Number) row[2]).longValue();
            long[] funnel = values.computeIfAbsent(jobId, ignored -> new long[5]);
            if (status != ApplicationStatus.NEW) funnel[0] += count;
            if (status == ApplicationStatus.ASSESSMENT || status == ApplicationStatus.INTERVIEW
                    || status == ApplicationStatus.HUMAN_INTERVIEW
                    || status == ApplicationStatus.OFFER || status == ApplicationStatus.HIRED) funnel[1] += count;
            if (status == ApplicationStatus.ASSESSMENT) funnel[2] += count;
            if (status == ApplicationStatus.INTERVIEW || status == ApplicationStatus.HUMAN_INTERVIEW) funnel[3] += count;
            if (status == ApplicationStatus.HIRED) funnel[4] += count;
        }
        Map<Long, FunnelSummary> result = new HashMap<>();
        values.forEach((jobId, value) -> result.put(jobId,
                new FunnelSummary(value[0], value[1], value[2], value[3], value[4])));
        return result;
    }

    private static FunnelSummary emptyFunnel() {
        return new FunnelSummary(0, 0, 0, 0, 0);
    }

    private Job managed(long id) {
        Job job = job(id);
        // Any assignment (OWNER / COLLABORATOR / VIEWER / HIRING_MANAGER) or admin is allowed to load the job.
        // Finer-grained checks are done in each operation before calling managed().
        if (!access.companyAdmin() && !access.candidate()) {
            access.requireJob(job);
        }
        return job;
    }

    private Job job(long id) {
        Job job = jobs.findWithOwnerById(id).orElseThrow(this::notFound);
        if (job.getDeletedAt() != null) throw notFound();
        return job;
    }

    private void requireStaff() {
        access.actor();
        if (!access.staff()) {
            throw new BusinessException("Recruiter access required", HttpStatus.FORBIDDEN, "CV_FORBIDDEN");
        }
    }

    private BusinessException notFound() {
        return new BusinessException("Job not found", HttpStatus.NOT_FOUND, "JOB_NOT_FOUND");
    }

    public static Instant parseDeadline(String raw) {
        if (raw == null || raw.isBlank()) return null;
        String value = raw.trim();
        if (value.length() == 10) {
            return LocalDate.parse(value).atTime(23, 59, 59).toInstant(ZoneOffset.UTC);
        }
        if (value.length() == 16) {
            return LocalDateTime.parse(value).toInstant(ZoneOffset.UTC);
        }
        if (value.length() == 19 && !value.contains("T")) {
            return LocalDateTime.parse(value.replace(" ", "T")).toInstant(ZoneOffset.UTC);
        }
        if (value.length() == 19 && value.contains("T") && !value.endsWith("Z") && !value.contains("+")) {
            return LocalDateTime.parse(value).toInstant(ZoneOffset.UTC);
        }
        return Instant.parse(value);
    }

    private boolean isWorkflowLocked(Job job) {
        return isWorkflowLocked(job, job == null || job.getId() == null ? 0 : applications.countByJob_Id(job.getId()));
    }

    private boolean isWorkflowLocked(Job job, long applicationCount) {
        if (job == null || job.getId() == null) return false;
        return job.getPublishedAt() != null
                || job.getStatus() == JobStatus.PUBLISHED
                || job.getStatus() == JobStatus.PAUSED
                || job.getStatus() == JobStatus.CLOSED
                || job.getStatus() == JobStatus.ARCHIVED
                || applicationCount > 0;
    }

    private String workflowLockReason(Job job, long applicationCount, AssignmentRole roleEnum, boolean overrideAllowed) {
        if (job.getStatus() == JobStatus.CLOSED || job.getStatus() == JobStatus.ARCHIVED) {
            return "JOB_CLOSED";
        }
        if (job.getPublishedAt() != null
                || job.getStatus() == JobStatus.PUBLISHED
                || job.getStatus() == JobStatus.PAUSED) {
            return "JOB_PUBLISHED";
        }
        if (applicationCount > 0) {
            return "JOB_HAS_APPLICANTS";
        }
        if (!overrideAllowed) {
            return "TENANT_POLICY_LOCKED";
        }
        if (!jobAccess.isAdmin() && roleEnum != AssignmentRole.OWNER) {
            return "NO_PERMISSION";
        }
        return "NONE";
    }

    private PublishReadiness buildPublishReadiness(Job job, boolean hasRequiredSkills, List<StageView> stageViews) {
        if (job == null || job.getId() == null) {
            return new PublishReadiness(false, true, false, List.of());
        }
        long jobId = job.getId();
        List<PublishReadinessItem> items = new ArrayList<>();

        boolean basicReady = job.getTitle() != null && !job.getTitle().isBlank()
                && job.getDescription() != null && !job.getDescription().isBlank();
        items.add(new PublishReadinessItem(
                "BASIC_INFO",
                null,
                "BLOCKER",
                basicReady,
                basicReady ? "Đã có tiêu đề và mô tả công việc" : "Cần nhập đầy đủ tiêu đề và mô tả công việc",
                "/recruiter/jobs/" + jobId + "/edit"));

        items.add(new PublishReadinessItem(
                "SKILLS",
                null,
                "BLOCKER",
                hasRequiredSkills,
                hasRequiredSkills ? "Đã thiết lập kỹ năng yêu cầu" : "Cần thêm ít nhất 1 kỹ năng yêu cầu trước khi xuất bản",
                "/recruiter/jobs/" + jobId + "/edit"));

        if (isStageEnabledInViews(stageViews, RecruitmentStageCode.ASSESSMENT)) {
            boolean assessmentReady = job.getAssessmentConfigJson() != null
                    || (jobTests != null && !jobTests.findByJob_IdOrderByIdDesc(jobId).isEmpty());
            items.add(new PublishReadinessItem(
                    "ASSESSMENT_CONFIG",
                    RecruitmentStageCode.ASSESSMENT.name(),
                    "BLOCKER",
                    assessmentReady,
                    assessmentReady
                            ? "Đã cấu hình bài đánh giá kỹ thuật (Assessment)"
                            : "Vòng Đánh giá kỹ thuật đang bật nhưng chưa cấu hình đề thi/cấu trúc bài test",
                    "/recruiter/jobs/" + jobId + "/assessments?tab=config"));
        }

        if (isStageEnabledInViews(stageViews, RecruitmentStageCode.INTERVIEW)) {
            boolean interviewConfigured = job.getAiInterviewPolicyJson() != null;
            items.add(new PublishReadinessItem(
                    "AI_INTERVIEW_CONFIG",
                    RecruitmentStageCode.INTERVIEW.name(),
                    "WARNING",
                    interviewConfigured,
                    interviewConfigured
                            ? "Đã thiết lập chính sách Phỏng vấn AI"
                            : "Vòng Phỏng vấn AI chưa tùy chỉnh chính sách riêng (sẽ dùng mặc định 5 câu hỏi, điểm đạt 70)",
                    "/recruiter/jobs/" + jobId + "/ai-interviews?tab=config"));
        }

        boolean hasBlockers = items.stream().anyMatch(item -> !item.ready() && "BLOCKER".equals(item.severity()));
        boolean hasWarnings = items.stream().anyMatch(item -> !item.ready() && "WARNING".equals(item.severity()));
        return new PublishReadiness(!hasBlockers, hasBlockers, hasWarnings, List.copyOf(items));
    }

    private boolean isStageEnabledInViews(List<StageView> stageViews, RecruitmentStageCode code) {
        if (stageViews != null && !stageViews.isEmpty()) {
            return stageViews.stream()
                    .filter(s -> code.name().equalsIgnoreCase(s.stageCode()))
                    .findFirst()
                    .map(StageView::active)
                    .orElse(true);
        }
        List<StageItem> fallback = recruitmentPolicy != null
                ? recruitmentPolicy.getPolicy().stages()
                : StageCatalogRules.defaultCatalog();
        return fallback.stream()
                .filter(s -> code.name().equalsIgnoreCase(s.stageCode()))
                .findFirst()
                .map(StageItem::active)
                .orElse(true);
    }

    private static String blankToNull(String value) {
        return value == null || value.isBlank() ? null : value.trim();
    }

    private static String blankToValue(String value, String fallback) {
        return value == null || value.isBlank() ? fallback : value.trim();
    }
}
