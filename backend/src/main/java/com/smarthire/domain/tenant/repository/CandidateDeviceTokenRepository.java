package com.smarthire.domain.tenant.repository;

import com.smarthire.domain.tenant.entity.CandidateDeviceToken;
import java.util.List;
import java.util.Optional;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.transaction.annotation.Transactional;

public interface CandidateDeviceTokenRepository extends JpaRepository<CandidateDeviceToken, Long> {
    Optional<CandidateDeviceToken> findByFcmToken(String fcmToken);

    List<CandidateDeviceToken> findByCandidate_Id(Long candidateId);

    @Transactional
    void deleteByFcmToken(String fcmToken);
}

