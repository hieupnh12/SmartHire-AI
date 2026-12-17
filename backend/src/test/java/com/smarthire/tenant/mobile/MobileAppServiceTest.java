package com.smarthire.tenant.mobile;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.anyMap;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

import com.smarthire.domain.tenant.entity.Candidate;
import com.smarthire.domain.tenant.entity.CandidateDeviceToken;
import com.smarthire.domain.tenant.repository.CandidateDeviceTokenRepository;
import com.smarthire.tenant.applicant.service.ApplicantService;
import com.smarthire.tenant.cv.service.CvAccess;
import com.smarthire.tenant.interview.service.InterviewService;
import com.smarthire.tenant.mobile.service.MobileAppService;
import com.smarthire.tenant.notification.service.FcmPushService;
import com.smarthire.tenant.notification.service.NotificationService;
import java.util.List;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.ObjectProvider;

class MobileAppServiceTest {

    @SuppressWarnings("unchecked")
    private static ObjectProvider<FcmPushService> providerOf(FcmPushService service) {
        ObjectProvider<FcmPushService> provider = mock(ObjectProvider.class);
        when(provider.getIfAvailable()).thenReturn(service);
        return provider;
    }

    @Test
    void testPushReportsNotConfiguredWhenFirebaseDisabled() {
        CvAccess access = mock(CvAccess.class);
        Candidate candidate = new Candidate();
        candidate.setId(7L);
        when(access.candidateActor()).thenReturn(candidate);

        CandidateDeviceTokenRepository tokenRepo = mock(CandidateDeviceTokenRepository.class);
        when(tokenRepo.findByCandidate_Id(7L)).thenReturn(List.of(new CandidateDeviceToken()));

        FcmPushService fcmPush = mock(FcmPushService.class);
        when(fcmPush.isConfigured()).thenReturn(false);

        MobileAppService service = new MobileAppService(
                access,
                mock(ApplicantService.class),
                mock(InterviewService.class),
                mock(NotificationService.class),
                tokenRepo,
                providerOf(fcmPush)
        );

        var result = service.sendTestPushNotification();

        assertThat(result)
                .containsEntry("firebaseConfigured", false)
                .containsEntry("registeredTokens", 1)
                .containsEntry("sentCount", 0);
    }

    @Test
    void testPushDelegatesToFcmPushServiceWhenConfigured() {
        CvAccess access = mock(CvAccess.class);
        Candidate candidate = new Candidate();
        candidate.setId(7L);
        when(access.candidateActor()).thenReturn(candidate);

        CandidateDeviceTokenRepository tokenRepo = mock(CandidateDeviceTokenRepository.class);
        FcmPushService fcmPush = mock(FcmPushService.class);
        when(fcmPush.isConfigured()).thenReturn(true);
        when(fcmPush.sendToCandidateWithReport(eq(7L), anyString(), anyString(), anyMap()))
                .thenReturn(new FcmPushService.FcmSendReport(true, 2, 2, 0, List.of()));

        MobileAppService service = new MobileAppService(
                access,
                mock(ApplicantService.class),
                mock(InterviewService.class),
                mock(NotificationService.class),
                tokenRepo,
                providerOf(fcmPush)
        );

        var result = service.sendTestPushNotification();

        assertThat(result)
                .containsEntry("firebaseConfigured", true)
                .containsEntry("registeredTokens", 2)
                .containsEntry("sentCount", 2)
                .containsEntry("failedCount", 0);
    }
}

