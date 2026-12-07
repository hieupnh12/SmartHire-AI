package com.smarthire.tenant.company.service;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.atLeastOnce;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import com.smarthire.common.redis.RedisKeys;
import com.smarthire.common.redis.RedisService;
import com.smarthire.domain.master.entity.TenantInfo;
import com.smarthire.domain.master.repository.TenantInfoRepository;
import com.smarthire.multitenancy.context.TenantContext;
import com.smarthire.tenant.company.dto.TenantAiSettingsDto.UpdateAiSettingsRequest;
import java.util.Optional;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;

@ExtendWith(MockitoExtension.class)
class TenantAiLanguageServiceTest {

    @Mock
    private TenantInfoRepository tenantInfoRepository;

    @Mock
    private RedisService redisService;

    @InjectMocks
    private TenantAiLanguageService service;

    @BeforeEach
    void setUp() {
        TenantContext.setCurrentTenant("acme");
    }

    @AfterEach
    void tearDown() {
        TenantContext.clear();
    }

    @Test
    void currentLanguageCode_ReadsFromCacheWhenAvailable() {
        when(redisService.get(RedisKeys.tenantAiLanguage("acme"))).thenReturn(Optional.of("en"));

        assertEquals("en", service.currentLanguageCode());
        assertEquals("English", service.languageName());
    }

    @Test
    void currentLanguageCode_FallsBackToMasterDbAndCaches() {
        TenantInfo tenant = new TenantInfo();
        tenant.setCode("acme");
        tenant.setAiLanguage("ja");
        when(redisService.get(RedisKeys.tenantAiLanguage("acme"))).thenReturn(Optional.empty());
        when(tenantInfoRepository.findByCode("acme")).thenReturn(Optional.of(tenant));

        assertEquals("ja", service.currentLanguageCode());
        assertEquals("Japanese", service.languageName());
        verify(redisService, atLeastOnce()).set(eq(RedisKeys.tenantAiLanguage("acme")), eq("ja"), any());
    }

    @Test
    void updateSettings_PersistsAndRefreshesCache() {
        TenantInfo tenant = new TenantInfo();
        tenant.setCode("acme");
        tenant.setSubdomain("acme");
        tenant.setAiLanguage("vi");
        when(tenantInfoRepository.findByCode("acme")).thenReturn(Optional.of(tenant));
        when(tenantInfoRepository.save(any())).thenAnswer(inv -> inv.getArgument(0));

        var response = service.updateSettings(new UpdateAiSettingsRequest("en"));

        assertEquals("en", response.aiLanguage());
        assertEquals("en", tenant.getAiLanguage());
        verify(redisService).set(eq(RedisKeys.tenantAiLanguage("acme")), eq("en"), any());
    }
}
