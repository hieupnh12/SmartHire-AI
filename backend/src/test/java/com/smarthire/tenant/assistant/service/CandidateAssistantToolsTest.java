package com.smarthire.tenant.assistant.service;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.smarthire.domain.enums.ApplicationStatus;
import com.smarthire.domain.enums.JobStatus;
import com.smarthire.domain.tenant.entity.*;
import com.smarthire.domain.tenant.repository.*;
import java.util.List;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.Mockito.*;

class CandidateAssistantToolsTest {

    private final ObjectMapper mapper = new ObjectMapper();
    private JobRepository jobs;
    private SavedJobRepository savedJobs;
    private ApplicationRepository applications;
    private CandidateAssistantTools tools;

    @BeforeEach
    void setUp() {
        jobs = mock(JobRepository.class);
        savedJobs = mock(SavedJobRepository.class);
        applications = mock(ApplicationRepository.class);
        tools = new CandidateAssistantTools(
                jobs,
                savedJobs,
                applications,
                mock(CvRepository.class),
                mock(AiInterviewRepository.class),
                mock(InterviewRepository.class),
                mock(NotificationRepository.class)
        );
    }

    @Test
    void navigateToPageReturnsAutoNavigatePathForValidDestination() throws Exception {
        var args = mapper.readTree("{\"destination\":\"saved_jobs\"}");
        var result = tools.execute(10L, "navigate_to_page", args);

        assertThat(result.autoNavigatePath()).isEqualTo("/saved-jobs");
        assertThat(result.data()).containsEntry("navigated", true);
        assertThat(result.actions()).hasSize(1);
        assertThat(result.actions().getFirst().path()).isEqualTo("/saved-jobs");
    }

    @Test
    void navigateToPageSupportsSpecificJobId() throws Exception {
        var args = mapper.readTree("{\"destination\":\"jobs\",\"jobId\":42}");
        var result = tools.execute(10L, "navigate_to_page", args);

        assertThat(result.autoNavigatePath()).isEqualTo("/jobs/42");
    }

    @Test
    void navigateToPageRejectsUnknownDestinationWithoutAutoNavigate() throws Exception {
        var args = mapper.readTree("{\"destination\":\"admin_secret\"}");
        var result = tools.execute(10L, "navigate_to_page", args);

        assertThat(result.autoNavigatePath()).isNull();
        assertThat(result.data()).containsEntry("navigated", false);
    }

    @Test
    void getMySavedJobsAndApplicationsAreScopedToCandidate() throws Exception {
        Job job = new Job();
        job.setId(5L);
        job.setTitle("Backend Java Engineer");
        job.setStatus(JobStatus.PUBLISHED);

        SavedJob saved = new SavedJob();
        saved.setJob(job);
        when(savedJobs.findDetailedByCandidateId(99L)).thenReturn(List.of(saved));

        Application app = new Application();
        app.setId(77L);
        app.setJob(job);
        app.setStatus(ApplicationStatus.NEW);
        when(applications.findByCandidate_IdOrderByIdDesc(99L)).thenReturn(List.of(app));

        var savedRes = tools.execute(99L, "get_my_saved_jobs", mapper.readTree("{}"));
        assertThat(savedRes.data()).containsEntry("totalSaved", 1);

        var appRes = tools.execute(99L, "get_my_applications", mapper.readTree("{}"));
        assertThat(appRes.data()).containsEntry("totalApplications", 1);
    }
}
