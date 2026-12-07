package com.smarthire.tenant.company.service;

import com.smarthire.common.exception.BusinessException;
import com.smarthire.common.redis.RedisKeys;
import com.smarthire.common.redis.RedisService;
import com.smarthire.common.storage.FileStorageService;
import com.smarthire.domain.master.entity.TenantInfo;
import com.smarthire.domain.master.repository.TenantInfoRepository;
import com.smarthire.multitenancy.context.TenantContext;
import com.smarthire.tenant.company.dto.CompanyProfileResponse;
import com.smarthire.tenant.company.dto.UpdateCompanyProfileRequest;
import com.smarthire.tenant.company.mapper.CompanyProfileMapper;
import com.smarthire.tenant.landing.dto.UploadImageResponse;
import java.io.IOException;
import java.util.Locale;
import java.util.Set;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.multipart.MultipartFile;

@Slf4j
@Service
@RequiredArgsConstructor
public class CompanyProfileServiceImpl implements CompanyProfileService {

    private static final long MAX_LOGO_SIZE = 5 * 1024 * 1024;
    private static final Set<String> ALLOWED_LOGO_TYPES = Set.of(
            "image/jpeg", "image/png", "image/webp", "image/gif", "image/svg+xml"
    );

    private final TenantInfoRepository tenantInfoRepository;
    private final CompanyProfileMapper companyProfileMapper;
    private final RedisService redisService;
    private final FileStorageService fileStorageService;

    @Override
    @Transactional(transactionManager = "masterTransactionManager", readOnly = true)
    public CompanyProfileResponse getProfile() {
        return companyProfileMapper.toCompanyProfileResponse(currentTenant());
    }

    @Override
    @Transactional(transactionManager = "masterTransactionManager")
    public CompanyProfileResponse updateProfile(UpdateCompanyProfileRequest request) {
        TenantInfo tenant = currentTenant();
        companyProfileMapper.updateEntity(request, tenant);
        TenantInfo saved = tenantInfoRepository.save(tenant);
        try {
            redisService.delete(RedisKeys.landingPage(saved.getCode()));
        } catch (RuntimeException ex) {
            log.warn("Unable to invalidate landing cache for tenant '{}'; continuing without cache", saved.getCode());
        }
        log.info("Company profile updated for tenant '{}'", saved.getCode());
        return companyProfileMapper.toCompanyProfileResponse(saved);
    }

    @Override
    @Transactional(transactionManager = "masterTransactionManager", readOnly = true)
    public UploadImageResponse uploadLogo(MultipartFile file) {
        if (file == null || file.isEmpty()) {
            throw new BusinessException("Logo file cannot be empty", HttpStatus.BAD_REQUEST, "INVALID_FILE");
        }
        if (file.getSize() > MAX_LOGO_SIZE) {
            throw new BusinessException("Logo size exceeds 5MB limit", HttpStatus.BAD_REQUEST, "FILE_TOO_LARGE");
        }
        String contentType = file.getContentType();
        if (contentType == null || !ALLOWED_LOGO_TYPES.contains(contentType.toLowerCase(Locale.ROOT))) {
            throw new BusinessException("Only JPG, PNG, WEBP, GIF, SVG images are supported",
                    HttpStatus.BAD_REQUEST, "UNSUPPORTED_IMAGE_TYPE");
        }
        TenantInfo tenant = currentTenant();
        try {
            String url = fileStorageService.storePublicImage("company_logo", tenant.getCode(), file.getBytes());
            log.info("Uploaded company logo for tenant '{}' to Cloudinary", tenant.getCode());
            return UploadImageResponse.builder()
                    .url(url)
                    .filename(url.substring(url.lastIndexOf('/') + 1))
                    .size(file.getSize())
                    .contentType(contentType)
                    .build();
        } catch (IOException ex) {
            log.error("Failed to upload company logo for tenant '{}'", tenant.getCode(), ex);
            throw new BusinessException("Failed to upload logo", HttpStatus.INTERNAL_SERVER_ERROR, "STORAGE_ERROR");
        }
    }

    // Branding metadata lives in the Master DB, so the row is resolved from the request tenant context.
    private TenantInfo currentTenant() {
        String identifier = TenantContext.getCurrentTenant();
        if (identifier == null || identifier.isBlank()) {
            throw new BusinessException("Tenant context is required for this request",
                    HttpStatus.BAD_REQUEST, "TENANT_REQUIRED");
        }
        String normalized = identifier.trim().toLowerCase(Locale.ROOT);
        return tenantInfoRepository.findByCode(normalized)
                .or(() -> tenantInfoRepository.findBySubdomain(normalized))
                .orElseThrow(() -> new BusinessException("Company profile not found for tenant '" + normalized + "'",
                        HttpStatus.NOT_FOUND, "TENANT_NOT_FOUND"));
    }
}
