package com.smarthire.domain.tenant.entity;

import com.smarthire.domain.enums.TestOrigin;
import com.smarthire.domain.enums.TestStatus;
import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.FetchType;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.JoinColumn;
import jakarta.persistence.ManyToOne;
import jakarta.persistence.PrePersist;
import jakarta.persistence.PreUpdate;
import jakarta.persistence.Table;
import java.math.BigDecimal;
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
@Table(name = "tests")
public class JobTest {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    Long id;

    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "job_id", nullable = false)
    Job job;

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "assigned_application_id", unique = true)
    Application assignedApplication;

    @Column(nullable = false)
    String title;

    @Column(columnDefinition = "TEXT")
    String description;

    @Column(name = "objective_duration_minutes")
    Integer objectiveDurationMinutes;

    @Column(name = "duration_minutes", nullable = false)
    int durationMinutes;

    @Column(name = "passing_score", precision = 10, scale = 2)
    BigDecimal passingScore;

    /** Share of coding score from hidden tests (0–100); AI review gets the remainder. */
    @Builder.Default
    @Column(name = "coding_test_weight_percent", nullable = false)
    int codingTestWeightPercent = 90;

    /** When true, AI/sandbox grades are automatically approved and emailed to candidate without manual review. */
    @Builder.Default
    @Column(name = "auto_grading_enabled", nullable = false)
    boolean autoGradingEnabled = false;

    /** When true, candidate must connect phone to Google Meet and get staff approval before starting. */
    @Builder.Default
    @Column(name = "strict_proctor_enabled", nullable = false)
    boolean strictProctorEnabled = false;

    /** Google Meet or conference URL for secondary device monitoring. */
    @Column(name = "proctor_meet_url", length = 512)
    String proctorMeetUrl;

    /** Informational schedule/deadline note shown in invitation emails and candidate card; does not enforce timing. */
    @Column(name = "display_time_note", length = 255)
    String displayTimeNote;

    @Builder.Default
    @Enumerated(EnumType.STRING)
    @Column(nullable = false, length = 32)
    TestStatus status = TestStatus.DRAFT;

    /** AUTHORED = recruiter wrote the paper. GENERATED = drawn from the question bank. */
    @Builder.Default
    @Enumerated(EnumType.STRING)
    @Column(nullable = false, length = 32)
    TestOrigin origin = TestOrigin.AUTHORED;

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "created_by")
    User createdBy;

    @Column(name = "created_at", nullable = false, updatable = false)
    Instant createdAt;

    @Column(name = "updated_at")
    Instant updatedAt;

    @PrePersist
    void onCreate() {
        Instant now = Instant.now();
        createdAt = now;
        if (updatedAt == null) {
            updatedAt = now;
        }
    }

    @PreUpdate
    void onUpdate() {
        updatedAt = Instant.now();
    }
}
