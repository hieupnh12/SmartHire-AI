package com.smarthire.domain.tenant.entity;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.FetchType;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.JoinColumn;
import jakarta.persistence.ManyToOne;
import jakarta.persistence.PrePersist;
import jakarta.persistence.Table;
import java.time.Instant;
import lombok.AccessLevel;
import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;
import lombok.experimental.FieldDefaults;
import com.smarthire.domain.tenant.event.CandidateNotificationCreated;
import com.smarthire.domain.tenant.event.NotificationChanged;
import org.hibernate.annotations.JdbcTypeCode;
import org.hibernate.type.SqlTypes;
import org.springframework.data.domain.DomainEvents;

@Getter
@Setter
@Builder
@NoArgsConstructor
@AllArgsConstructor
@FieldDefaults(level = AccessLevel.PRIVATE)
@Entity
@Table(name = "notifications")
public class Notification {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    Long id;

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "user_id")
    User user;

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "candidate_id")
    Candidate candidate;

    @Column(nullable = false, length = 64)
    String type;

    @Column(nullable = false)
    String title;

    @Column(columnDefinition = "TEXT")
    String body;

    @JdbcTypeCode(SqlTypes.JSON)
    @Column(name = "payload_json", columnDefinition = "json")
    String payloadJson;

    @Column(name = "read_at")
    Instant readAt;

    @Column(name = "created_at", nullable = false, updatable = false)
    Instant createdAt;

    @PrePersist
    void onCreate() { createdAt = Instant.now(); }

    @DomainEvents
    java.util.List<Object> changed() {
        var events = new java.util.ArrayList<Object>(2);
        events.add(new NotificationChanged(user == null ? null : user.getId(), candidate == null ? null : candidate.getId()));
        if (candidate != null && candidate.getId() != null && readAt == null) {
            events.add(new CandidateNotificationCreated(candidate.getId(), type, title, body, payloadJson));
        }
        return events;
    }
}
