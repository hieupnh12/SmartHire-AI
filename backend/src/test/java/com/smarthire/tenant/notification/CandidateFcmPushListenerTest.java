package com.smarthire.tenant.notification;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.anyMap;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.smarthire.domain.tenant.event.CandidateNotificationCreated;
import com.smarthire.tenant.notification.service.CandidateFcmPushListener;
import com.smarthire.tenant.notification.service.FcmPushService;
import java.util.Map;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;
import org.springframework.beans.factory.ObjectProvider;

class CandidateFcmPushListenerTest {

    @SuppressWarnings("unchecked")
    private static ObjectProvider<FcmPushService> providerOf(FcmPushService service) {
        ObjectProvider<FcmPushService> provider = mock(ObjectProvider.class);
        when(provider.getIfAvailable()).thenReturn(service);
        return provider;
    }

    @Test
    void forwardsNotificationAndExtractedPathToFcm() {
        FcmPushService fcmPush = mock(FcmPushService.class);
        when(fcmPush.isConfigured()).thenReturn(true);
        CandidateFcmPushListener listener = new CandidateFcmPushListener(providerOf(fcmPush), new ObjectMapper());

        listener.onCandidateNotification(new CandidateNotificationCreated(
                42L,
                "HUMAN_INTERVIEW_INVITATION",
                "Lời mời phỏng vấn",
                "Backend Java",
                "{\"interviewId\":12,\"path\":\"/interview-schedules\"}"
        ));

        @SuppressWarnings("unchecked")
        ArgumentCaptor<Map<String, String>> dataCaptor = ArgumentCaptor.forClass(Map.class);
        verify(fcmPush).sendToCandidate(
                eq(42L),
                eq("Lời mời phỏng vấn"),
                eq("Backend Java"),
                dataCaptor.capture()
        );
        assertThat(dataCaptor.getValue())
                .containsEntry("type", "HUMAN_INTERVIEW_INVITATION")
                .containsEntry("path", "/interview-schedules")
                .containsEntry("interviewId", "12")
                .containsEntry("payloadJson", "{\"interviewId\":12,\"path\":\"/interview-schedules\"}");
    }

    @Test
    void skipsWhenFcmIsNotConfigured() {
        FcmPushService fcmPush = mock(FcmPushService.class);
        when(fcmPush.isConfigured()).thenReturn(false);
        CandidateFcmPushListener listener = new CandidateFcmPushListener(providerOf(fcmPush), new ObjectMapper());

        listener.onCandidateNotification(new CandidateNotificationCreated(
                42L,
                "ASSESSMENT_INVITATION",
                "Bài test",
                "Nội dung",
                null
        ));

        verify(fcmPush, never()).sendToCandidate(eq(42L), eq("Bài test"), eq("Nội dung"), anyMap());
    }
}

