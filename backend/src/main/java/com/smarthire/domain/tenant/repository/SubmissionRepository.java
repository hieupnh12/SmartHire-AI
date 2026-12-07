package com.smarthire.domain.tenant.repository;

import com.smarthire.domain.enums.TestSubmissionStatus;
import com.smarthire.domain.tenant.entity.Submission;
import org.springframework.data.jpa.repository.JpaRepository;
import jakarta.persistence.LockModeType;
import java.util.Optional;
import java.util.List;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.Lock;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

public interface SubmissionRepository extends JpaRepository<Submission, Long> {
    @Query("select s.id from Submission s where s.test.id = :testId and s.application.id = :applicationId order by s.id desc")
    List<Long> findLatestIds(@Param("testId") Long testId, @Param("applicationId") Long applicationId, Pageable pageable);

    @Query("select s from Submission s where s.id = :id and s.candidate.id = :candidateId")
    Optional<Submission> findOwned(@Param("id") Long id, @Param("candidateId") Long candidateId);

    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @Query("select s from Submission s where s.id = :id and s.candidate.id = :candidateId")
    Optional<Submission> findOwnedLocked(@Param("id") Long id, @Param("candidateId") Long candidateId);

    @Query("select s from Submission s join fetch s.test t join fetch s.candidate where t.job.id = :jobId order by s.id desc")
    List<Submission> findByJobId(@Param("jobId") Long jobId);

    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @Query("select s from Submission s where s.id = :id")
    Optional<Submission> findLockedById(@Param("id") Long id);

    @Query("select s from Submission s join fetch s.test t join fetch s.application a join fetch a.job j where s.status = com.smarthire.domain.enums.TestSubmissionStatus.IN_PROGRESS and s.startedAt is not null")
    List<Submission> findInProgressWithTest();

    boolean existsByTest_IdAndStatusNot(Long testId, TestSubmissionStatus status);
}
