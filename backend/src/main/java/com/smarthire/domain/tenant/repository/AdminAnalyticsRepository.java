package com.smarthire.domain.tenant.repository;

import jakarta.persistence.EntityManager;
import jakarta.persistence.Query;
import java.time.Instant;
import java.util.List;
import org.springframework.stereotype.Repository;

/**
 * Read-only tenant-wide aggregate queries for Tenant Admin analytics exports.
 */
@Repository
public class AdminAnalyticsRepository {
    private static final String JOB_PIPELINE_QUERY = """
            SELECT j.id,
                   j.title,
                   j.department,
                   j.status,
                   j.headcount,
                   COUNT(a.id) AS total_applicants,
                   SUM(CASE WHEN a.status IN ('IN_REVIEW','ASSESSMENT','INTERVIEW','HUMAN_INTERVIEW','OFFER','HIRED') THEN 1 ELSE 0 END) AS screened_count,
                   SUM(CASE WHEN a.status IN ('INTERVIEW','HUMAN_INTERVIEW') THEN 1 ELSE 0 END) AS interviewing_count,
                   SUM(CASE WHEN a.status = 'HIRED' THEN 1 ELSE 0 END) AS hired_count,
                   AVG(os.overall) AS avg_score,
                   COALESCE(TIMESTAMPDIFF(DAY, COALESCE(j.published_at, j.created_at), CURRENT_TIMESTAMP), 0) AS days_open
            FROM jobs j
            LEFT JOIN applications a ON a.job_id = j.id
              AND a.archived_at IS NULL
              AND a.created_at >= :fromDate
              AND a.created_at < :toDate
            LEFT JOIN overall_scores os ON os.application_id = a.id
            WHERE j.deleted_at IS NULL
            GROUP BY j.id, j.title, j.department, j.status, j.headcount, j.published_at, j.created_at
            ORDER BY total_applicants DESC, j.id DESC
            """;

    private static final String TEAM_WORKLOAD_QUERY = """
            SELECT u.id,
                   u.full_name,
                   u.email,
                   u.role,
                   COUNT(DISTINCT CASE WHEN j.deleted_at IS NULL THEN j.id END) AS assigned_jobs,
                   COUNT(a.id) AS total_applicants,
                   SUM(CASE WHEN a.status IN ('INTERVIEW','HUMAN_INTERVIEW') THEN 1 ELSE 0 END) AS interviewing_count,
                   SUM(CASE WHEN a.status = 'HIRED' THEN 1 ELSE 0 END) AS hired_count
            FROM users u
            LEFT JOIN job_assignments ja ON ja.user_id = u.id AND ja.can_view = TRUE
            LEFT JOIN jobs j ON j.id = ja.job_id AND j.deleted_at IS NULL
            LEFT JOIN applications a ON a.job_id = j.id
              AND a.archived_at IS NULL
              AND a.created_at >= :fromDate
              AND a.created_at < :toDate
            WHERE u.role <> 'CANDIDATE'
              AND u.status = 'ACTIVE'
            GROUP BY u.id, u.full_name, u.email, u.role
            ORDER BY assigned_jobs DESC, total_applicants DESC, u.id ASC
            """;

    private final EntityManager entityManager;

    public AdminAnalyticsRepository(EntityManager entityManager) {
        this.entityManager = entityManager;
    }

    @SuppressWarnings("unchecked")
    public List<Object[]> findJobPipelineStats(Instant fromDate, Instant toDate) {
        Query q = entityManager.createNativeQuery(JOB_PIPELINE_QUERY);
        q.setParameter("fromDate", fromDate);
        q.setParameter("toDate", toDate);
        return q.getResultList();
    }

    @SuppressWarnings("unchecked")
    public List<Object[]> findTeamWorkloadStats(Instant fromDate, Instant toDate) {
        Query q = entityManager.createNativeQuery(TEAM_WORKLOAD_QUERY);
        q.setParameter("fromDate", fromDate);
        q.setParameter("toDate", toDate);
        return q.getResultList();
    }
}

