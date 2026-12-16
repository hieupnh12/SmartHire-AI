package com.smarthire.domain.tenant.repository;

import com.smarthire.domain.tenant.entity.TenantRecruitmentPolicy;
import java.util.Optional;
import org.springframework.data.jpa.repository.JpaRepository;

public interface TenantRecruitmentPolicyRepository extends JpaRepository<TenantRecruitmentPolicy, Long> {
    Optional<TenantRecruitmentPolicy> findFirstByOrderByIdAsc();
}

