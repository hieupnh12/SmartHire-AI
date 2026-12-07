package com.smarthire.tenant.assessment.service;

import com.smarthire.common.exception.BusinessException;
import com.smarthire.common.storage.FileStorageService;
import com.smarthire.common.storage.SaveScreenRecordingRequest;
import com.smarthire.domain.enums.TestSubmissionStatus;
import com.smarthire.domain.tenant.entity.*;
import com.smarthire.domain.tenant.repository.*;
import com.smarthire.multitenancy.context.TenantContext;
import com.smarthire.tenant.assessment.mapper.AssessmentMapper;
import com.smarthire.tenant.cv.service.CvAccess;
import java.time.Instant;
import java.util.List;
import java.util.Optional;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.test.util.ReflectionTestUtils;
import static org.assertj.core.api.Assertions.*;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.*;

class SubmissionScreenRecordingTest {
    SubmissionRepository submissions = mock(SubmissionRepository.class);
    QuestionRepository questions = mock(QuestionRepository.class);
    AnswerRepository answers = mock(AnswerRepository.class);
    OptionRepository options = mock(OptionRepository.class);
    CvAccess access = mock(CvAccess.class);
    SubmissionService service;
    FileStorageService storage;
    Candidate candidate;
    Submission submission;

    @BeforeEach
    void setup() {
        @SuppressWarnings("unchecked")
        ObjectProvider<com.smarthire.tenant.applicant.service.ApplicantService> applicants = mock(ObjectProvider.class);
        service = new SubmissionService(
                mock(JobTestRepository.class), mock(ApplicationRepository.class), submissions,
                questions, options, answers, mock(CodingProblemRepository.class),
                access, mock(AssessmentMapper.class), mock(AiInterviewRepository.class),
                mock(JobRepository.class), applicants);
        storage = spy(new FileStorageService("mycloud", "123", "secret"));
        ReflectionTestUtils.setField(service, "storage", storage);

        candidate = new Candidate();
        candidate.setId(55L);
        Job job = new Job();
        job.setId(1L);
        JobTest test = new JobTest();
        test.setId(10L);
        test.setJob(job);
        test.setTitle("Java Assessment");
        test.setDurationMinutes(30);
        Application app = new Application();
        app.setId(99L);
        app.setCandidate(candidate);
        app.setJob(job);

        submission = new Submission();
        submission.setId(7L);
        submission.setTest(test);
        submission.setCandidate(candidate);
        submission.setApplication(app);
        submission.setStatus(TestSubmissionStatus.IN_PROGRESS);
        submission.setStartedAt(Instant.now().minusSeconds(60));

        TenantContext.setCurrentTenant("acme");
        when(access.candidate()).thenReturn(true);
        when(access.candidateActor()).thenReturn(candidate);
        when(submissions.findOwned(7L, 55L)).thenReturn(Optional.of(submission));
        when(submissions.findOwnedLocked(7L, 55L)).thenReturn(Optional.of(submission));
        when(questions.findByTest_IdOrderByQuestionOrderAscIdAsc(10L)).thenReturn(List.of());
        when(answers.findBySubmission_IdOrderByQuestion_QuestionOrderAscQuestion_IdAsc(7L)).thenReturn(List.of());
        when(submissions.save(any())).thenAnswer(inv -> inv.getArgument(0));
    }

    @AfterEach
    void cleanup() {
        TenantContext.clear();
    }

    @Test
    void signsAndSavesScreenRecordingForStartedSubmission() {
        var signed = service.createScreenRecordingUploadSignature(7L);
        assertThat(signed.folder()).isEqualTo("smarthire/acme/assessments");
        assertThat(signed.publicId()).startsWith("assessments_7_");
        verify(submissions).findOwned(7L, 55L);
        verify(submissions, never()).findOwnedLocked(7L, 55L);

        String url = "https://res.cloudinary.com/mycloud/video/upload/v1/smarthire/acme/assessments/assessments_7_1.webm";
        var saved = service.saveScreenRecording(7L, new SaveScreenRecordingRequest(url, "smarthire/acme/assessments/assessments_7_1", 125));
        assertThat(saved.screenRecordingUrl()).isEqualTo(url);
        assertThat(saved.screenRecordingDurationSeconds()).isEqualTo(125);
        assertThat(saved.screenRecordingUploadedAt()).isNotNull();
    }

    @Test
    void rejectsScreenRecordingForDemoPaper() {
        submission.getTest().setTitle("[Thi thử] Java Assessment");

        assertThatThrownBy(() -> service.createScreenRecordingUploadSignature(7L))
                .isInstanceOf(BusinessException.class)
                .extracting(ex -> ((BusinessException) ex).getCode())
                .isEqualTo("SCREEN_RECORDING_DISABLED_FOR_DEMO");

        String url = "https://res.cloudinary.com/mycloud/video/upload/v1/smarthire/acme/assessments/assessments_7_1.webm";
        assertThatThrownBy(() -> service.saveScreenRecording(
                7L, new SaveScreenRecordingRequest(url, "smarthire/acme/assessments/assessments_7_1", 30)))
                .isInstanceOf(BusinessException.class)
                .extracting(ex -> ((BusinessException) ex).getCode())
                .isEqualTo("SCREEN_RECORDING_DISABLED_FOR_DEMO");

        verifyNoInteractions(storage);
        verify(submissions, never()).save(any());
    }

    @Test
    void rejectsUntrustedVideoUrl() {
        assertThatThrownBy(() -> service.saveScreenRecording(
                7L, new SaveScreenRecordingRequest("https://evil.example/video.webm", "p", 10)))
                .isInstanceOf(BusinessException.class)
                .hasMessageContaining("URL video không hợp lệ");
    }
}
