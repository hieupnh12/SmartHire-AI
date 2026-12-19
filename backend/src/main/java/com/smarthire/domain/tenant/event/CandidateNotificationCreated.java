package com.smarthire.domain.tenant.event;

/**
 * Published by {@code Notification} on save when the recipient is a candidate and the notification is unread.
 */
public record CandidateNotificationCreated(
        Long candidateId,
        String type,
        String title,
        String body,
        String payloadJson) {}

