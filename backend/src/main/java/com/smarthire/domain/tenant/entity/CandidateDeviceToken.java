package com.smarthire.domain.tenant.entity;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.FetchType;
import jakarta.persistence.JoinColumn;
import jakarta.persistence.ManyToOne;
import jakarta.persistence.Table;
import java.time.Instant;
import lombok.AccessLevel;
import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;
import lombok.experimental.FieldDefaults;

@Getter
@Setter
@Builder
@NoArgsConstructor
@AllArgsConstructor
@FieldDefaults(level = AccessLevel.PRIVATE)
@Entity
@Table(name = "candidate_device_tokens")
public class CandidateDeviceToken extends BaseEntity {

    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "candidate_id", nullable = false)
    Candidate candidate;

    @Column(name = "fcm_token", nullable = false, unique = true, length = 512)
    String fcmToken;

    @Column(length = 32)
    String platform;

    @Column(name = "device_model", length = 128)
    String deviceModel;

    @Column(name = "app_version", length = 64)
    String appVersion;

    @Column(name = "last_seen_at", nullable = false)
    @Builder.Default
    Instant lastSeenAt = Instant.now();
}

