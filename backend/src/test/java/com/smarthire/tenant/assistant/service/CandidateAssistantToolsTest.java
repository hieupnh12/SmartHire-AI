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
    private JobSkillRepository jobSkills;
    private SavedJobRepository savedJobs;
    private ApplicationRepository applications;
    private CandidateAssistantTools tools;

    @BeforeEach
    void setUp() {
        jobs = mock(JobRepository.class);
        jobSkills = mock(JobSkillRepository.class);
        savedJobs = mock(SavedJobRepository.class);
        applications = mock(ApplicationRepository.class);
        tools = new CandidateAssistantTools(
                jobs,
                jobSkills,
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

    @Test
    void listOpenJobsMatchesRequiredSkillsEvenWhenNotInTitle() throws Exception {
        Job job = new Job();
        job.setId(32L);
        job.setTitle("Nhân viên Phát triển Phần mềm (Junior / Fresher)");
        job.setStatus(JobStatus.PUBLISHED);
        job.setLocation("Đà Nẵng");

        Skill javaSkill = new Skill();
        javaSkill.setName("java");
        JobSkill js = new JobSkill();
        js.setJob(job);
        js.setSkill(javaSkill);

        when(jobs.findByStatusAndDeletedAtIsNullOrderByIdDesc(JobStatus.PUBLISHED)).thenReturn(List.of(job));
        when(jobSkills.findByJob_IdOrderByIdAsc(32L)).thenReturn(List.of(js));

        var res = tools.execute(10L, "list_open_jobs", mapper.readTree("{\"search\":\"java\"}"));
        assertThat(res.data()).containsEntry("matchedCount", 1);
        assertThat(res.actions()).anyMatch(a -> a.path().equals("/jobs/32"));
    }
}
