package com.smarthire.tenant.notification;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.smarthire.domain.enums.UserStatus;
import com.smarthire.domain.tenant.entity.Application;
import com.smarthire.domain.tenant.entity.Job;
import com.smarthire.domain.tenant.entity.JobAssignment;
import com.smarthire.domain.tenant.entity.User;
import com.smarthire.domain.tenant.repository.EmailOutboxRepository;
import com.smarthire.domain.tenant.repository.JobAssignmentRepository;
import com.smarthire.domain.tenant.repository.NotificationRepository;
import com.smarthire.tenant.notification.service.NotificationPreferenceService;
import com.smarthire.tenant.notification.service.StaffNotificationService;
import java.util.List;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.ObjectProvider;

class StaffNotificationServiceTest {

    private JobAssignmentRepository assignments;
    private StaffNotificationService service;

    @BeforeEach
    @SuppressWarnings("unchecked")
    void setUp() {
        assignments = mock(JobAssignmentRepository.class);
        service = new StaffNotificationService(
                assignments,
                mock(NotificationRepository.class),
                mock(EmailOutboxRepository.class),
                mock(NotificationPreferenceService.class),
                new ObjectMapper(),
                mock(ObjectProvider.class),
                mock(ObjectProvider.class));
    }

    @Test
    void jobRecipients_ExcludesTenantAdminCreatorUnlessDirectAssignee() {
        User tenantAdmin = new User();
        tenantAdmin.setId(1L);
        tenantAdmin.setRole("TENANT_ADMIN");
        tenantAdmin.setStatus(UserStatus.ACTIVE);
        User recruiter = new User();
        recruiter.setId(2L);
        recruiter.setRole("RECRUITER");
        recruiter.setStatus(UserStatus.ACTIVE);

        Job job = new Job();
        job.setId(10L);
        job.setCreatedBy(tenantAdmin);

        JobAssignment assignment = new JobAssignment();
        assignment.setJob(job);
        assignment.setUser(recruiter);
        assignment.setCanView(true);
        when(assignments.findByJob_IdOrderByIdAsc(10L)).thenReturn(List.of(assignment));

        Application appWithoutAdminAssignee = new Application();
        appWithoutAdminAssignee.setId(100L);
        assertThat(service.jobRecipients(job, appWithoutAdminAssignee))
                .extracting(User::getId)
                .containsExactly(2L);

        Application appWithAdminAssignee = new Application();
        appWithAdminAssignee.setId(101L);
        appWithAdminAssignee.setAssignee(tenantAdmin);
        assertThat(service.jobRecipients(job, appWithAdminAssignee))
                .extracting(User::getId)
                .containsExactly(2L, 1L);
    }
}
