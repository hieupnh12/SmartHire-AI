package com.smarthire.tenant.assessment.service;

import java.util.Map;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.transaction.annotation.Isolation;
import org.springframework.data.domain.PageRequest;
import org.springframework.data.domain.Sort;
import org.springframework.http.HttpStatus;
import com.smarthire.common.exception.BusinessException;
import com.smarthire.domain.enums.TestOrigin;
import com.smarthire.domain.enums.TestStatus;
import com.smarthire.domain.tenant.entity.JobTest;
import com.smarthire.domain.tenant.repository.JobRepository;
import com.smarthire.domain.tenant.repository.JobTestRepository;
import com.smarthire.tenant.cv.service.CvAccess;
import com.smarthire.domain.tenant.entity.Option;
import com.smarthire.domain.tenant.entity.Question;
import com.smarthire.domain.tenant.repository.OptionRepository;
import com.smarthire.domain.tenant.repository.QuestionRepository;
import com.smarthire.tenant.assessment.dto.request.CreateManualTestRequest;
import com.smarthire.tenant.assessment.dto.request.JobTestRequest;
import com.smarthire.tenant.assessment.dto.response.JobTestResponse;
import com.smarthire.tenant.assessment.dto.response.JobTestPage;
import com.smarthire.tenant.assessment.mapper.AssessmentMapper;

@Service
public class AssessmentService {
    private final JobTestRepository tests;
    private final JobRepository jobs;
    private final CvAccess access;
    private final AssessmentMapper mapper;
    private final QuestionRepository questions;
    private final OptionRepository options;

    @org.springframework.beans.factory.annotation.Autowired
    public AssessmentService(JobTestRepository tests, JobRepository jobs, CvAccess access, AssessmentMapper mapper,
            QuestionRepository questions, OptionRepository options) {
        this.tests = tests;
        this.jobs = jobs;
        this.access = access;
        this.mapper = mapper;
        this.questions = questions;
        this.options = options;
    }

    public AssessmentService(JobTestRepository tests, JobRepository jobs, CvAccess access, AssessmentMapper mapper) {
        this(tests, jobs, access, mapper, null, null);
    }

    @Transactional
    public JobTestResponse create(JobTestRequest request) {
        requireStaff();
        var job = jobs.findById(request.jobId()).orElseThrow(() ->
                new BusinessException("Job not found", HttpStatus.NOT_FOUND, "JOB_NOT_FOUND"));
        access.requireJob(job);
        JobTest test = new JobTest();
        test.setJob(job);
        test.setStatus(TestStatus.DRAFT);
        test.setOrigin(TestOrigin.AUTHORED);
        test.setCreatedBy(access.actor());
        apply(test, request);
        return mapper.response(tests.save(test));
    }

    @Transactional
    public JobTestResponse createManual(CreateManualTestRequest request) {
        requireStaff();
        var job = jobs.findById(request.jobId()).orElseThrow(() ->
                new BusinessException("Job not found", HttpStatus.NOT_FOUND, "JOB_NOT_FOUND"));
        access.requireJob(job);
        JobTest test = new JobTest();
        test.setJob(job);
        test.setTitle(request.title().trim());
        test.setDescription(request.description());
        test.setDurationMinutes(request.durationMinutes() > 0 ? request.durationMinutes() : 45);
        test.setPassingScore(request.passingScore());
        test.setStatus(TestStatus.DRAFT);
        test.setOrigin(TestOrigin.AUTHORED);
        test.setCreatedBy(access.actor());
        test = tests.save(test);

        if (request.questionIds() != null && !request.questionIds().isEmpty() && questions != null) {
            int order = 0;
            for (Long qId : request.questionIds()) {
                Question source = questions.findById(qId).orElse(null);
                if (source == null) continue;
                Question copy = new Question();
                copy.setTest(test);
                copy.setQuestionText(source.getQuestionText());
                copy.setQuestionType(source.getQuestionType());
                copy.setPoints(source.getPoints());
                copy.setQuestionOrder(order++);
                copy.setDifficulty(source.getDifficulty());
                copy.setSkill(source.getSkill());
                copy.setExplanation(source.getExplanation());
                copy.setAuthoringMetadata(source.getAuthoringMetadata());
                copy.setRubricJson(source.getRubricJson());
                questions.save(copy);

                if (options != null) {
                    for (var opt : options.findByQuestion_IdOrderByIdAsc(source.getId())) {
                        Option optCopy = new Option();
                        optCopy.setQuestion(copy);
                        optCopy.setOptionText(opt.getOptionText());
                        optCopy.setCorrect(opt.isCorrect());
                        options.save(optCopy);
                    }
                }
            }
        }
        return mapper.response(test);
    }

    @Transactional(readOnly = true)
    public JobTestPage list(Long jobId, int page, int size) {
        requireStaff();
        int safePage = Math.max(page, 0);
        int safeSize = Math.min(Math.max(size, 1), 100);
        org.springframework.data.domain.Page<JobTest> result;
        if (jobId != null) {
            result = tests.findByJob_Id(jobId, PageRequest.of(safePage, safeSize, Sort.by(Sort.Direction.DESC, "id")));
        } else {
            result = tests.findAll(PageRequest.of(safePage, safeSize, Sort.by(Sort.Direction.DESC, "id")));
        }
        return new JobTestPage(result.map(mapper::response).getContent(), result.getTotalElements(), safePage, safeSize);
    }

    @Transactional(readOnly = true)
    public JobTestPage list(int page, int size) {
        return list(null, page, size);
    }

    @Transactional(readOnly = true)
    public JobTestResponse get(long id) {
        requireStaff();
        return mapper.response(find(id));
    }

    @Transactional(isolation = Isolation.READ_COMMITTED)
    public JobTestResponse update(long id, JobTestRequest request) {
        requireStaff();
        JobTest test = tests.findLockedById(id).orElseThrow(() ->
                new BusinessException("Test not found", HttpStatus.NOT_FOUND, "TEST_NOT_FOUND"));
        access.requireJob(test.getJob());
        if (test.getStatus() != TestStatus.DRAFT) {
            throw new BusinessException("Only draft tests can be edited", HttpStatus.CONFLICT, "TEST_LOCKED");
        }
        if (!test.getJob().getId().equals(request.jobId())) {
            throw new BusinessException("The test job cannot be changed", HttpStatus.CONFLICT, "TEST_JOB_IMMUTABLE");
        }
        apply(test, request);
        return mapper.response(tests.save(test));
    }

    private JobTest find(long id) {
        return tests.findById(id).orElseThrow(() ->
                new BusinessException("Test not found", HttpStatus.NOT_FOUND, "TEST_NOT_FOUND"));
    }

    private void requireStaff() {
        if (!access.staff()) {
            throw new BusinessException("Staff access required", HttpStatus.FORBIDDEN, "ASSESSMENT_FORBIDDEN");
        }
        access.actor();
    }

    private void apply(JobTest test, JobTestRequest request) {
        test.setTitle(request.title().trim());
        test.setDescription(request.description());
        if (request.objectiveDurationMinutes() != null && request.objectiveDurationMinutes() >= request.durationMinutes()) {
            throw new BusinessException("Objective duration must be less than total duration", HttpStatus.BAD_REQUEST, "INVALID_TEST");
        }
        test.setObjectiveDurationMinutes(request.objectiveDurationMinutes());
        test.setDurationMinutes(request.durationMinutes());
        test.setPassingScore(request.passingScore());
        if (request.codingTestWeightPercent() != null) test.setCodingTestWeightPercent(request.codingTestWeightPercent());
        if (request.autoGradingEnabled() != null) test.setAutoGradingEnabled(request.autoGradingEnabled());
        if (request.strictProctorEnabled() != null) test.setStrictProctorEnabled(request.strictProctorEnabled());
        test.setProctorMeetUrl(request.proctorMeetUrl() == null || request.proctorMeetUrl().isBlank() ? null : request.proctorMeetUrl().trim());
    }

    public Map<String, String> health() {
        return Map.of("module", "assessment", "status", "scaffold");
    }
}

