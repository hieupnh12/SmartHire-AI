package com.smarthire.master.assistant;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.when;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.smarthire.common.exception.BusinessException;
import com.smarthire.config.ai.DynamicAiConfigProvider;
import com.smarthire.domain.master.entity.AiProviderKey;
import com.smarthire.domain.master.entity.Invoice;
import com.smarthire.domain.master.entity.TenantInfo;
import com.smarthire.domain.master.entity.TenantSubscription;
import com.smarthire.domain.master.repository.*;
import com.smarthire.master.analytics.dto.RevenueAnalyticsResponse;
import com.smarthire.master.analytics.service.MasterAnalyticsService;
import com.smarthire.master.assistant.service.MasterAssistantLiveConfigService;
import com.smarthire.master.assistant.service.MasterAssistantTools;
import java.math.BigDecimal;
import java.time.LocalDateTime;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;

@ExtendWith(MockitoExtension.class)
class MasterAssistantLiveConfigAndToolsTest {

    @Mock
    private DynamicAiConfigProvider aiConfigProvider;
    @Mock
    private AiModelConfigRepository modelConfigRepository;
    @Mock
    private MasterAnalyticsService analyticsService;
    @Mock
    private TenantInfoRepository tenantInfoRepository;
    @Mock
    private TenantSubscriptionRepository tenantSubscriptionRepository;
    @Mock
    private InvoiceRepository invoiceRepository;
    @Mock
    private ConsultationRequestRepository consultationRequestRepository;
    @Mock
    private ContractRepository contractRepository;
    @Mock
    private TenantAiUsageDailyRepository tenantAiUsageDailyRepository;
    @Mock
    private TenantUsageDailyRepository tenantUsageDailyRepository;
    @Mock
    private AiProviderKeyRepository aiProviderKeyRepository;
    @Mock
    private SubscriptionPlanRepository subscriptionPlanRepository;
    @Mock
    private PlatformUserRepository platformUserRepository;

    private MasterAssistantLiveConfigService liveConfigService;
    private MasterAssistantTools tools;
    private final ObjectMapper mapper = new ObjectMapper();

    @BeforeEach
    void setUp() {
        liveConfigService = new MasterAssistantLiveConfigService(
                aiConfigProvider,
                modelConfigRepository,
                "gemini-4-live",
                "gemini-2.5-flash-native-audio-preview-09-2025",
                "Aoede"
        );
        tools = new MasterAssistantTools(
                analyticsService,
                tenantInfoRepository,
                tenantSubscriptionRepository,
                invoiceRepository,
                consultationRequestRepository,
                contractRepository,
                tenantAiUsageDailyRepository,
                tenantUsageDailyRepository,
                aiProviderKeyRepository,
                modelConfigRepository,
                subscriptionPlanRepository,
                platformUserRepository
        );
    }

    @Test
    void resolveRequiredLiveConfig_usesActiveGeminiKeyFromMasterDb() {
        when(aiConfigProvider.resolveApiKeyForProvider("GEMINI")).thenReturn("test-db-gemini-key");
        when(modelConfigRepository.findByTaskType("PLATFORM_ASSISTANT_LIVE")).thenReturn(Optional.empty());

        var config = liveConfigService.resolveRequiredLiveConfig();

        assertThat(config.apiKey()).isEqualTo("test-db-gemini-key");
        assertThat(config.modelName()).isEqualTo("gemini-4-live");
        assertThat(config.fallbackModelName()).isEqualTo("gemini-2.5-flash-native-audio-preview-09-2025");
        assertThat(config.voiceName()).isEqualTo("Aoede");
    }

    @Test
    void resolveRequiredLiveConfig_throwsBusinessExceptionWhenGeminiKeyMissing() {
        when(aiConfigProvider.resolveApiKeyForProvider("GEMINI")).thenReturn("");

        assertThatThrownBy(() -> liveConfigService.resolveRequiredLiveConfig())
                .isInstanceOf(BusinessException.class)
                .hasMessageContaining("Gemini API Key");
    }

    @Test
    void executeRevenueSummary_returnsMetricsAndNavigationAction() throws Exception {
        when(analyticsService.getRevenueAnalytics(any(), any(), eq("MONTH")))
                .thenReturn(RevenueAnalyticsResponse.builder()
                        .mrr(BigDecimal.valueOf(36_000_000))
                        .arr(BigDecimal.valueOf(432_000_000))
                        .activeTenants(12)
                        .totalTenants(15)
                        .overdueInvoicesCount(2)
                        .planDistribution(Map.of("STARTER", 8L, "PROFESSIONAL", 4L))
                        .build());

        var result = tools.execute("get_platform_revenue_summary", mapper.readTree("{\"groupBy\":\"MONTH\"}"));

        assertThat(result.data()).containsEntry("activeTenants", 12L);
        assertThat(result.data()).containsEntry("overdueInvoicesCount", 2L);
        assertThat(result.actions()).hasSize(1);
        assertThat(result.actions().get(0).path()).isEqualTo("/admin/analytics/revenue");
    }

    @Test
    void executeListTenants_filtersDeletedAndReturnsProvisioningShortcut() throws Exception {
        TenantInfo active = TenantInfo.builder()
                .id(1L).name("NovaTech").code("novatech").subdomain("novatech")
                .status("PROVISIONING_FAILED").deleted(false).createdAt(LocalDateTime.now()).build();
        TenantInfo deleted = TenantInfo.builder()
                .id(2L).name("OldCorp").code("oldcorp").subdomain("oldcorp")
                .status("PROVISIONING_FAILED").deleted(true).createdAt(LocalDateTime.now()).build();
        when(tenantInfoRepository.findAll()).thenReturn(List.of(active, deleted));

        var result = tools.execute("list_tenants", mapper.readTree("{\"status\":\"PROVISIONING_FAILED\"}"));

        assertThat(result.data()).containsEntry("totalMatching", 1);
        assertThat(result.actions()).anyMatch(a -> "/admin/tenants/provisioning".equals(a.path()));
    }

    @Test
    void executeGetTenantDetail_matchesVietnameseWithoutDiacriticsAndAggregatesData() throws Exception {
        TenantInfo tenant = TenantInfo.builder()
                .id(7L)
                .name("Công ty TNHH Công nghệ Đại Việt")
                .code("daiviet")
                .subdomain("dai-viet")
                .status("ACTIVE")
                .deleted(false)
                .createdAt(LocalDateTime.now())
                .build();
        TenantSubscription sub = TenantSubscription.builder()
                .id(10L)
                .tenantId(7L)
                .planId(2L)
                .status("ACTIVE")
                .planCodeSnapshot("PROFESSIONAL")
                .planNameSnapshot("Professional")
                .contractedPriceYearly(BigDecimal.valueOf(36_000_000))
                .snapshotMaxJobs(25)
                .startsAt(LocalDateTime.now().minusMonths(1))
                .build();
        Invoice inv = Invoice.builder()
                .id(99L)
                .tenantId(7L)
                .invoiceNumber("INV-2026-0099")
                .amount(BigDecimal.valueOf(36_000_000))
                .status("PAID")
                .createdAt(LocalDateTime.now())
                .build();

        when(tenantInfoRepository.findAll()).thenReturn(List.of(tenant));
        when(tenantSubscriptionRepository.findAll()).thenReturn(List.of(sub));
        when(invoiceRepository.findAll()).thenReturn(List.of(inv));
        when(contractRepository.findAll()).thenReturn(List.of());

        // Accent-insensitive Vietnamese search ("cong nghe dai viet" -> "Công ty TNHH Công nghệ Đại Việt")
        var result = tools.execute("get_tenant_detail", mapper.readTree("{\"query\":\"cong nghe dai viet\"}"));

        assertThat(result.data()).containsEntry("found", true);
        assertThat(result.data()).containsEntry("totalInvoices", 1);
        @SuppressWarnings("unchecked")
        var subData = (Map<String, Object>) result.data().get("subscription");
        assertThat(subData).containsEntry("planCode", "PROFESSIONAL");
    }

    @Test
    void executeGetTenantDetail_handlesFuzzyPhoneticSlipAndReturnsClosestMatchesOnMiss() throws Exception {
        TenantInfo nova = TenantInfo.builder()
                .id(11L)
                .name("Công ty TNHH NovaTech")
                .code("novatech")
                .subdomain("novatech-vn")
                .status("ACTIVE")
                .deleted(false)
                .createdAt(LocalDateTime.now())
                .build();
        when(tenantInfoRepository.findAll()).thenReturn(List.of(nova));
        when(tenantSubscriptionRepository.findAll()).thenReturn(List.of());
        when(invoiceRepository.findAll()).thenReturn(List.of());
        when(contractRepository.findAll()).thenReturn(List.of());

        // Phonetic voice slip: "nova tek" -> matches "NovaTech"
        var fuzzyHit = tools.execute("get_tenant_detail", mapper.readTree("{\"query\":\"nova tek\"}"));
        assertThat(fuzzyHit.data()).containsEntry("found", true);

        // Distant slip: "novaxxx" -> found=false with closestMatches for AI disambiguation
        var missWithHint = tools.execute("get_tenant_detail", mapper.readTree("{\"query\":\"novaxxx\"}"));
        assertThat(missWithHint.data()).containsEntry("found", false);
        @SuppressWarnings("unchecked")
        var closest = (List<Map<String, Object>>) missWithHint.data().get("closestMatches");
        assertThat(closest).isNotEmpty();
        assertThat(closest.get(0)).containsEntry("subdomain", "novatech-vn");
    }

    @Test
    void executeAiEngineConfig_listsAllProviderKeysWithoutSecrets() throws Exception {
        AiProviderKey activeKey = AiProviderKey.builder()
                .id(1L).provider("GEMINI").keyAlias("Gemini API Key")
                .apiKeyEncrypted("ENC_SECRET_1").status("ACTIVE").isDefault(true).build();
        AiProviderKey revokedKey = AiProviderKey.builder()
                .id(13L).provider("ANTHROPIC").keyAlias("Claude GWAI")
                .apiKeyEncrypted("ENC_SECRET_2").status("INVALID_OR_REVOKED").isDefault(true).build();
        when(aiProviderKeyRepository.findAll()).thenReturn(List.of(activeKey, revokedKey));
        when(modelConfigRepository.findAll()).thenReturn(List.of());

        var result = tools.execute("get_ai_engine_config", mapper.readTree("{}"));

        assertThat(result.data()).containsEntry("totalProviderKeys", 2);
        assertThat(result.data()).containsEntry("activeKeysCount", 1L);
        assertThat(result.data()).containsEntry("inactiveOrRevokedKeysCount", 1L);
        assertThat(result.data().toString()).doesNotContain("ENC_SECRET");
    }
}
