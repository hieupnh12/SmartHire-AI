package com.smarthire.tenant.aiInterview.service;

import com.smarthire.common.exception.BusinessException;
import com.smarthire.common.storage.FileStorageService;
import com.smarthire.common.storage.SaveScreenRecordingRequest;
import com.smarthire.domain.enums.AiInterviewStatus;
import com.smarthire.domain.tenant.entity.AiInterview;
import com.smarthire.domain.tenant.entity.Application;
import com.smarthire.domain.tenant.entity.Candidate;
import com.smarthire.domain.tenant.entity.Job;
import com.smarthire.domain.tenant.repository.*;
import com.smarthire.multitenancy.context.TenantContext;
import com.smarthire.tenant.aiInterview.mapper.AiInterviewMapper;
import com.smarthire.tenant.cv.service.CvAccess;
import java.time.Instant;
import java.util.Optional;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import static org.assertj.core.api.Assertions.*;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.*;

class AiInterviewScreenRecordingTest {
    AiInterviewRepository interviews = mock(AiInterviewRepository.class);
    AiInterviewActivityLog activity = mock(AiInterviewActivityLog.class);
    CvAccess access = mock(CvAccess.class);
    AiInterviewService service;
    Candidate candidate;
    AiInterview interview;

    @BeforeEach
    void setup() {
        service = new AiInterviewService(
                interviews, mock(AiQuestionRepository.class), mock(AiAnswerRepository.class),
                mock(AiFeedbackRepository.class), mock(ApplicationRepository.class), mock(RecruitmentStageRepository.class),
                new AiInterviewMapper(), access, mock(AiInterviewInvitationService.class),
                activity, mock(AiInterviewLogRepository.class), mock(AiInterviewProcessEngine.class),
                mock(AiInterviewProcessRunRepository.class), mock(AiInterviewConsentRepository.class),
                mock(AiInterviewEvaluationService.class), mock(InterviewConversationService.class));
        service.setStorage(new FileStorageService("mycloud", "123", "secret"));

        candidate = new Candidate();
        candidate.setId(33L);
        Job job = new Job();
        job.setId(2L);
        job.setTitle("Backend Engineer");
        Application app = new Application();
        app.setId(88L);
        app.setCandidate(candidate);
        app.setJob(job);

        interview = AiInterview.builder()
                .id(15L)
                .application(app)
                .status(AiInterviewStatus.IN_PROGRESS)
                .startedAt(Instant.now().minusSeconds(45))
                .build();

        TenantContext.setCurrentTenant("globex");
        when(access.candidate()).thenReturn(true);
        when(access.candidateActor()).thenReturn(candidate);
        when(interviews.findById(15L)).thenReturn(Optional.of(interview));
        when(interviews.findByIdForUpdate(15L)).thenReturn(Optional.of(interview));
        when(interviews.save(any())).thenAnswer(inv -> inv.getArgument(0));
    }

    @AfterEach
    void cleanup() {
        TenantContext.clear();
    }

    @Test
    void signsAndSavesScreenRecordingAndLogsActivity() {
        var signed = service.createScreenRecordingUploadSignature(15L);
        assertThat(signed.folder()).isEqualTo("smarthire/globex/ai-interviews");
        assertThat(signed.publicId()).startsWith("ai-interviews_15_");

        String url = "https://res.cloudinary.com/mycloud/video/upload/v1/smarthire/globex/ai-interviews/ai-interviews_15_1.webm";
        var saved = service.saveScreenRecording(15L, new SaveScreenRecordingRequest(url, "smarthire/globex/ai-interviews/ai-interviews_15_1", 210));
        assertThat(saved.screenRecordingUrl()).isEqualTo(url);
        assertThat(saved.screenRecordingDurationSeconds()).isEqualTo(210);
        verify(activity).record(eq(interview), eq("SCREEN_RECORDING_SAVED"), contains("210s"));
    }

    @Test
    void rejectsUntrustedVideoUrl() {
        assertThatThrownBy(() -> service.saveScreenRecording(
                15L, new SaveScreenRecordingRequest("http://bad.local/x.webm", "p", 10)))
                .isInstanceOf(BusinessException.class)
                .hasMessageContaining("URL video không hợp lệ");
    }
}
