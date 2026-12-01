package com.smarthire.tenant.assessment.service;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

import com.smarthire.domain.enums.TestSubmissionStatus;
import com.smarthire.domain.tenant.entity.Answer;
import com.smarthire.domain.tenant.entity.Candidate;
import com.smarthire.domain.tenant.entity.Job;
import com.smarthire.domain.tenant.entity.JobTest;
import com.smarthire.domain.tenant.entity.Question;
import com.smarthire.domain.tenant.entity.Submission;
import com.smarthire.domain.tenant.repository.AnswerRepository;
import com.smarthire.domain.tenant.repository.JobRepository;
import com.smarthire.domain.tenant.repository.ProctorEventRepository;
import com.smarthire.domain.tenant.repository.QuestionRepository;
import com.smarthire.domain.tenant.repository.SubmissionRepository;
import com.smarthire.tenant.cv.service.CvAccess;
import java.math.BigDecimal;
import java.time.Instant;
import java.util.List;
import java.util.Optional;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

class AssessmentJobReportServiceTest {
    private JobRepository jobs;
    private SubmissionRepository submissions;
    private QuestionRepository questions;
    private AnswerRepository answers;
    private ProctorEventRepository proctorEvents;
    private CvAccess access;
    private AssessmentJobReportService service;
    private Job job;
    private JobTest test;
    private Submission submission;

    @BeforeEach
    void setup() {
        jobs = mock(JobRepository.class);
        submissions = mock(SubmissionRepository.class);
        questions = mock(QuestionRepository.class);
        answers = mock(AnswerRepository.class);
        proctorEvents = mock(ProctorEventRepository.class);
        access = mock(CvAccess.class);
        service = new AssessmentJobReportService(jobs, submissions, questions, answers, proctorEvents, access);

        job = new Job();
        job.setId(32L);
        test = new JobTest();
        test.setId(10L);
        test.setJob(job);
        test.setTitle("Backend Assessment");

        Candidate candidate = new Candidate();
        candidate.setId(7L);
        candidate.setFullName("Nguyen Van A");

        submission = new Submission();
        submission.setId(100L);
        submission.setTest(test);
        submission.setCandidate(candidate);
        submission.setStatus(TestSubmissionStatus.GRADED);
        submission.setStartedAt(Instant.parse("2026-12-01T10:00:00Z"));
        submission.setSubmittedAt(Instant.parse("2026-12-01T10:15:00Z"));
        submission.setScore(new BigDecimal("10.00"));

        when(access.staff()).thenReturn(true);
        when(jobs.findById(32L)).thenReturn(Optional.of(job));
        when(submissions.findByJobId(32L)).thenReturn(List.of(submission));
        when(proctorEvents.countBySubmission_Id(100L)).thenReturn(2L);
    }

    @Test
    void computesQuestionAndAttemptStats() {
        Question q = new Question();
        q.setId(5L);
        q.setQuestionType("MCQ");
        q.setPoints(10);

        Answer a = new Answer();
        a.setQuestion(q);
        a.setScore(new BigDecimal("10.00"));
        a.setCustomRunCount(3);

        when(questions.findByTest_IdOrderByQuestionOrderAscIdAsc(10L)).thenReturn(List.of(q));
        when(answers.findBySubmission_IdOrderByQuestion_QuestionOrderAscQuestion_IdAsc(100L)).thenReturn(List.of(a));

        var report = service.report(32L);

        assertThat(report.jobId()).isEqualTo(32L);
        assertThat(report.attempts()).hasSize(1);
        assertThat(report.attempts().get(0).durationSeconds()).isEqualTo(900L);
        assertThat(report.attempts().get(0).customRunCount()).isEqualTo(3);
        assertThat(report.attempts().get(0).proctorEventCount()).isEqualTo(2);
        assertThat(report.questions()).hasSize(1);
        assertThat(report.questions().get(0).passRatePercent()).isEqualTo(100.0);
        assertThat(report.questions().get(0).avgScorePercent()).isEqualTo(100.0);
    }

    @Test
    void handlesZeroPointQuestionWithoutDivisionByZero() {
        Question zeroPointQuestion = new Question();
        zeroPointQuestion.setId(6L);
        zeroPointQuestion.setQuestionType("ESSAY");
        zeroPointQuestion.setPoints(0);

        Answer a = new Answer();
        a.setQuestion(zeroPointQuestion);
        a.setScore(BigDecimal.ZERO);

        when(questions.findByTest_IdOrderByQuestionOrderAscIdAsc(10L)).thenReturn(List.of(zeroPointQuestion));
        when(answers.findBySubmission_IdOrderByQuestion_QuestionOrderAscQuestion_IdAsc(100L)).thenReturn(List.of(a));

        var report = service.report(32L);

        assertThat(report.questions()).hasSize(1);
        assertThat(report.questions().get(0).avgScorePercent()).isNull();
    }
}
