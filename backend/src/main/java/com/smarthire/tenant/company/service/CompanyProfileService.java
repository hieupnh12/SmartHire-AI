package com.smarthire.tenant.company.service;

import com.smarthire.tenant.company.dto.CompanyProfileResponse;
import com.smarthire.tenant.company.dto.UpdateCompanyProfileRequest;
import com.smarthire.tenant.landing.dto.UploadImageResponse;
import org.springframework.web.multipart.MultipartFile;

public interface CompanyProfileService {

    CompanyProfileResponse getProfile();

    CompanyProfileResponse updateProfile(UpdateCompanyProfileRequest request);

    UploadImageResponse uploadLogo(MultipartFile file);
}
