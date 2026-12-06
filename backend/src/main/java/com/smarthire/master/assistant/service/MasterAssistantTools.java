package com.smarthire.master.assistant.service;

import com.fasterxml.jackson.databind.JsonNode;
import com.smarthire.domain.master.entity.ConsultationRequest;
import com.smarthire.domain.master.entity.Contract;
import com.smarthire.domain.master.entity.Invoice;
import com.smarthire.domain.master.entity.TenantInfo;
import com.smarthire.domain.master.entity.TenantSubscription;
import com.smarthire.domain.master.repository.ConsultationRequestRepository;
import com.smarthire.domain.master.repository.ContractRepository;
import com.smarthire.domain.master.repository.InvoiceRepository;
import com.smarthire.domain.master.repository.TenantInfoRepository;
import com.smarthire.domain.master.repository.TenantSubscriptionRepository;
import com.smarthire.master.analytics.dto.AiQuotaUsageResponse;
import com.smarthire.master.analytics.dto.RevenueAnalyticsResponse;
import com.smarthire.master.analytics.service.MasterAnalyticsService;
import com.smarthire.master.assistant.dto.AssistantActionLink;
import java.text.Normalizer;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.util.*;
import java.util.concurrent.ConcurrentHashMap;
import java.util.regex.Pattern;
import lombok.RequiredArgsConstructor;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
@RequiredArgsConstructor
public class MasterAssistantTools {

    private static final Logger log = LoggerFactory.getLogger(MasterAssistantTools.class);
    private static final int MAX_LIST_LIMIT = 15;
    private static final long TOOL_CACHE_TTL_MS = 30_000L;
    private static final int TOOL_CACHE_MAX_ENTRIES = 100;
    private static final Pattern DIACRITICS_PATTERN = Pattern.compile("\\p{InCombiningDiacriticalMarks}+");

    private record CachedToolResult(ToolExecutionResult result, long expiresAtMs) {}
    private final Map<String, CachedToolResult> toolCache = new ConcurrentHashMap<>();

    private final MasterAnalyticsService analyticsService;
    private final TenantInfoRepository tenantInfoRepository;
    private final TenantSubscriptionRepository tenantSubscriptionRepository;
    private final InvoiceRepository invoiceRepository;
    private final ConsultationRequestRepository consultationRequestRepository;
    private final ContractRepository contractRepository;

    public record ToolExecutionResult(
            Map<String, Object> data,
            List<AssistantActionLink> actions
    ) {}

    public List<Map<String, Object>> getGeminiFunctionDeclarations() {
        return List.of(
                func("get_platform_revenue_summary",
                        "Get global SaaS platform revenue metrics: MRR, ARR, ARPA, total revenue, growth rate, active/total tenants, paid/pending/overdue invoice counts, open leads, pending contracts, and plan distribution.",
                        Map.of("groupBy", prop("string", "Grouping period: MONTH, QUARTER, or YEAR. Default MONTH.")),
                        List.of()),
                func("list_tenants",
                        "List or search enterprise tenants in the platform with status, subdomain, contact name/email, and environment. Supports Vietnamese accent-insensitive partial search.",
                        Map.of(
                                "status", prop("string", "Optional filter: ACTIVE, PENDING_PROVISIONING, PROVISIONING_FAILED, SUSPENDED, TRIAL."),
                                "search", prop("string", "Optional keyword matching tenant name, legal name, code, subdomain, or tax code (accent-insensitive)."),
                                "limit", prop("integer", "Max items to return (1-15, default 10).")
                        ),
                        List.of()),
                func("get_tenant_detail",
                        "Get a complete 360-degree profile for one specific enterprise tenant by name, subdomain, code, email, or tax code (Vietnamese accent-insensitive): includes tenant status, active subscription plan & quotas, recent invoices, and B2B contracts.",
                        Map.of("query", prop("string", "Tenant name, subdomain, code, contact email, or tax code.")),
                        List.of("query")),
                func("list_invoices",
                        "List B2B invoices filtered by status (PENDING, PAID, OVERDUE, CANCELLED) or keyword (invoice number, company legal name, tax code).",
                        Map.of(
                                "status", prop("string", "Optional filter: PENDING, PAID, OVERDUE, CANCELLED."),
                                "search", prop("string", "Optional keyword matching invoice number, legal company name, or tax code (accent-insensitive)."),
                                "limit", prop("integer", "Max items to return (1-15, default 10).")
                        ),
                        List.of()),
                func("list_sales_leads",
                        "List Enterprise consultation and demo leads filtered by status (PENDING, CONTACTED, PROVISIONED, REJECTED) or company/contact keyword.",
                        Map.of(
                                "status", prop("string", "Optional filter: PENDING, CONTACTED, PROVISIONED, REJECTED."),
                                "search", prop("string", "Optional keyword matching company name, contact name, or email (accent-insensitive)."),
                                "limit", prop("integer", "Max items to return (1-15, default 10).")
                        ),
                        List.of()),
                func("list_b2b_contracts",
                        "List B2B electronic contracts (Dropbox Sign) filtered by status (DRAFT, PENDING_SIGNATURE, SIGNED, EXPIRED, TERMINATED) or customer/contract keyword.",
                        Map.of(
                                "status", prop("string", "Optional filter: DRAFT, PENDING_SIGNATURE, SIGNED, EXPIRED, TERMINATED."),
                                "search", prop("string", "Optional keyword matching contract number, title, or customer name (accent-insensitive)."),
                                "limit", prop("integer", "Max items to return (1-15, default 10).")
                        ),
                        List.of()),
                func("get_ai_usage_and_quotas",
                        "Get platform-wide AI token consumption, estimated AI cost in VND, CV parses used vs limit, AI voice hours, near-quota tenants count, active models, and API success rate.",
                        Map.of("days", prop("integer", "Lookback window in days (default 30).")),
                        List.of()),
                func("get_recent_audit_logs",
                        "Get recent platform system and audit logs optionally filtered by tenantCode or severity level (INFO, WARN, ERROR).",
                        Map.of(
                                "tenantCode", prop("string", "Optional tenant code filter."),
                                "level", prop("string", "Optional severity level: INFO, WARN, ERROR."),
                                "limit", prop("integer", "Max log entries to return (1-15, default 10).")
                        ),
                        List.of())
        );
    }

    private volatile List<String> cachedTenantHints = List.of();
    private volatile long tenantHintsExpiresAtMs = 0L;

    @Transactional(transactionManager = "masterTransactionManager", readOnly = true)
    public List<String> getActiveTenantVocabularyHints(int maxItems) {
        long now = System.currentTimeMillis();
        if (now < tenantHintsExpiresAtMs && !cachedTenantHints.isEmpty()) {
            return cachedTenantHints;
        }
        try {
            int limit = Math.max(1, Math.min(50, maxItems));
            List<String> hints = tenantInfoRepository.findAll().stream()
                    .filter(t -> !t.isDeleted())
                    .sorted(Comparator.comparing(TenantInfo::getCreatedAt, Comparator.nullsLast(Comparator.reverseOrder())))
                    .limit(limit)
                    .map(t -> {
                        String name = t.getName() != null ? t.getName().trim() : "";
                        String sub = t.getSubdomain() != null ? t.getSubdomain().trim() : "";
                        if (!name.isEmpty() && !sub.isEmpty()) {
                            return name + " (" + sub + ")";
                        }
                        return !name.isEmpty() ? name : sub;
                    })
                    .filter(s -> !s.isBlank())
                    .toList();
            this.cachedTenantHints = hints;
            this.tenantHintsExpiresAtMs = now + 60_000L;
            return hints;
        } catch (Exception ex) {
            log.debug("Could not load tenant vocabulary hints: {}", ex.getMessage());
            return List.of();
        }
    }

    @Transactional(transactionManager = "masterTransactionManager", readOnly = true)
    public ToolExecutionResult execute(String toolName, JsonNode args) {
        String cacheKey = toolName + ":" + (args != null ? args.toString() : "{}");
        long now = System.currentTimeMillis();
        CachedToolResult cached = toolCache.get(cacheKey);
        if (cached != null && cached.expiresAtMs() > now) {
            return cached.result();
        }

        try {
            ToolExecutionResult result = switch (toolName) {
                case "get_platform_revenue_summary" -> executeRevenueSummary(args);
                case "list_tenants" -> executeListTenants(args);
                case "get_tenant_detail" -> executeGetTenantDetail(args);
                case "list_invoices" -> executeListInvoices(args);
                case "list_sales_leads" -> executeListSalesLeads(args);
                case "list_b2b_contracts" -> executeListContracts(args);
                case "get_ai_usage_and_quotas" -> executeAiUsage(args);
                case "get_recent_audit_logs" -> executeAuditLogs(args);
                default -> new ToolExecutionResult(Map.of("error", "Unknown tool: " + toolName), List.of());
            };
            if (!result.data().containsKey("error")) {
                result = attachGroundingMetadata(result);
                if (toolCache.size() >= TOOL_CACHE_MAX_ENTRIES) {
                    toolCache.clear();
                }
                toolCache.put(cacheKey, new CachedToolResult(result, now + TOOL_CACHE_TTL_MS));
            }
            return result;
        } catch (Exception ex) {
            log.warn("MasterAssistant tool {} failed: {}", toolName, ex.getMessage());
            return new ToolExecutionResult(Map.of("error", "Failed to query data: " + ex.getMessage()), List.of());
        }
    }

    private ToolExecutionResult executeRevenueSummary(JsonNode args) {
        String groupBy = textArg(args, "groupBy", "MONTH");
        RevenueAnalyticsResponse r = analyticsService.getRevenueAnalytics(null, null, groupBy);
        Map<String, Object> data = new LinkedHashMap<>();
        data.put("mrrVnd", r.getMrr());
        data.put("arrVnd", r.getArr());
        data.put("arpaVnd", r.getArpa());
        data.put("totalRevenueVnd", r.getTotalRevenue());
        data.put("growthRate", r.getGrowthRate());
        data.put("activeTenants", r.getActiveTenants());
        data.put("totalTenants", r.getTotalTenants());
        data.put("newTenantsThisMonth", r.getNewTenantsThisMonth());
        data.put("paidInvoicesCount", r.getPaidInvoicesCount());
        data.put("pendingInvoicesCount", r.getPendingInvoicesCount());
        data.put("pendingInvoicesAmountVnd", r.getPendingInvoicesAmount());
        data.put("overdueInvoicesCount", r.getOverdueInvoicesCount());
        data.put("overdueInvoicesAmountVnd", r.getOverdueInvoicesAmount());
        data.put("openLeadsCount", r.getOpenLeadsCount());
        data.put("pendingContractsCount", r.getPendingContractsCount());
        data.put("planDistribution", r.getPlanDistribution());
        return new ToolExecutionResult(data, List.of(
                new AssistantActionLink("Mở Analytics Doanh thu", "/admin/analytics/revenue")
        ));
    }

    private ToolExecutionResult executeListTenants(JsonNode args) {
        String status = textArg(args, "status", null);
        String search = textArg(args, "search", null);
        int limit = intArg(args, "limit", 10);

        List<TenantInfo> all = tenantInfoRepository.findAll().stream()
                .filter(t -> !t.isDeleted())
                .sorted(Comparator.comparing(TenantInfo::getCreatedAt, Comparator.nullsLast(Comparator.reverseOrder())))
                .toList();

        List<TenantInfo> filtered = all.stream()
                .filter(t -> status == null || status.isBlank()
                        || (t.getStatus() != null && t.getStatus().equalsIgnoreCase(status.trim())))
                .filter(t -> matchesQuery(search,
                        t.getName(), t.getCompanyLegalName(), t.getCode(), t.getSubdomain(), t.getContactEmail(), t.getTaxCode()))
                .sorted(Comparator.comparingInt((TenantInfo t) -> matchScore(search,
                        t.getName(), t.getCompanyLegalName(), t.getCode(), t.getSubdomain())).reversed())
                .toList();

        List<Map<String, Object>> items = filtered.stream().limit(limit).map(t -> {
            Map<String, Object> m = new LinkedHashMap<>();
            m.put("id", t.getId());
            m.put("name", t.getName());
            m.put("code", t.getCode());
            m.put("subdomain", t.getSubdomain());
            m.put("status", t.getStatus());
            m.put("contactName", t.getContactName());
            m.put("contactEmail", t.getContactEmail());
            m.put("createdAt", t.getCreatedAt() != null ? t.getCreatedAt().toString() : null);
            return m;
        }).toList();

        Map<String, Long> byStatus = new LinkedHashMap<>();
        for (TenantInfo t : all) {
            String st = t.getStatus() != null ? t.getStatus() : "UNKNOWN";
            byStatus.merge(st, 1L, Long::sum);
        }

        Map<String, Object> data = new LinkedHashMap<>();
        data.put("totalMatching", filtered.size());
        data.put("totalPlatformTenants", all.size());
        data.put("countsByStatus", byStatus);
        data.put("tenants", items);

        List<AssistantActionLink> actions = new ArrayList<>();
        actions.add(new AssistantActionLink("Mở Danh sách Tenant", "/admin/tenants/directory"));
        if ("PROVISIONING_FAILED".equalsIgnoreCase(status) || "PENDING_PROVISIONING".equalsIgnoreCase(status)) {
            actions.add(new AssistantActionLink("Mở Provisioning", "/admin/tenants/provisioning"));
        }
        return new ToolExecutionResult(data, actions);
    }

    private ToolExecutionResult executeGetTenantDetail(JsonNode args) {
        String query = textArg(args, "query", null);
        if (query == null || query.isBlank()) {
            return new ToolExecutionResult(Map.of("error", "Query is required"), List.of());
        }

        List<TenantInfo> allActive = tenantInfoRepository.findAll().stream()
                .filter(t -> !t.isDeleted())
                .toList();

        List<TenantInfo> candidates = allActive.stream()
                .filter(t -> matchesQuery(query,
                        t.getName(), t.getCompanyLegalName(), t.getCode(), t.getSubdomain(), t.getContactEmail(), t.getTaxCode()))
                .sorted(Comparator.comparingInt((TenantInfo t) -> matchScore(query,
                        t.getName(), t.getCompanyLegalName(), t.getCode(), t.getSubdomain(), t.getTaxCode())).reversed())
                .toList();

        if (candidates.isEmpty()) {
            List<Map<String, Object>> closest = allActive.stream()
                    .map(t -> Map.entry(t, fuzzySimilarityScore(query,
                            t.getName(), t.getCompanyLegalName(), t.getCode(), t.getSubdomain())))
                    .filter(e -> e.getValue() >= 35)
                    .sorted(Map.Entry.<TenantInfo, Integer>comparingByValue().reversed())
                    .limit(3)
                    .map(e -> {
                        TenantInfo t = e.getKey();
                        Map<String, Object> m = new LinkedHashMap<>();
                        m.put("name", t.getName());
                        m.put("subdomain", t.getSubdomain());
                        m.put("code", t.getCode());
                        m.put("status", t.getStatus());
                        return m;
                    })
                    .toList();

            Map<String, Object> notFound = new LinkedHashMap<>();
            notFound.put("found", false);
            notFound.put("query", query);
            notFound.put("closestMatches", closest);
            if (!closest.isEmpty()) {
                notFound.put("disambiguationHint", "Ask the admin to confirm if they meant one of closestMatches.");
            }
            return new ToolExecutionResult(notFound, List.of(
                    new AssistantActionLink("Mở Danh sách Tenant", "/admin/tenants/directory")
            ));
        }

        TenantInfo tenant = candidates.get(0);
        Long tenantId = tenant.getId();

        TenantSubscription latestSub = tenantSubscriptionRepository.findAll().stream()
                .filter(s -> Objects.equals(s.getTenantId(), tenantId))
                .sorted(Comparator
                        .comparing((TenantSubscription s) -> "ACTIVE".equalsIgnoreCase(s.getStatus()) ? 0 : 1)
                        .thenComparing(TenantSubscription::getStartsAt, Comparator.nullsLast(Comparator.reverseOrder())))
                .findFirst()
                .orElse(null);

        List<Invoice> tenantInvoices = invoiceRepository.findAll().stream()
                .filter(inv -> Objects.equals(inv.getTenantId(), tenantId))
                .sorted(Comparator.comparing(Invoice::getCreatedAt, Comparator.nullsLast(Comparator.reverseOrder())))
                .toList();

        List<Contract> tenantContracts = contractRepository.findAll().stream()
                .filter(c -> Objects.equals(c.getTenantId(), tenantId))
                .sorted(Comparator.comparing(Contract::getCreatedAt, Comparator.nullsLast(Comparator.reverseOrder())))
                .toList();

        Map<String, Object> profile = new LinkedHashMap<>();
        profile.put("id", tenant.getId());
        profile.put("name", tenant.getName());
        profile.put("companyLegalName", tenant.getCompanyLegalName());
        profile.put("code", tenant.getCode());
        profile.put("subdomain", tenant.getSubdomain());
        profile.put("status", tenant.getStatus());
        profile.put("verified", tenant.isVerified());
        profile.put("contactName", tenant.getContactName());
        profile.put("contactEmail", tenant.getContactEmail());
        profile.put("contactPhone", tenant.getContactPhone());
        profile.put("taxCode", tenant.getTaxCode());
        profile.put("createdAt", tenant.getCreatedAt() != null ? tenant.getCreatedAt().toString() : null);

        Map<String, Object> subMap = null;
        if (latestSub != null) {
            subMap = new LinkedHashMap<>();
            subMap.put("status", latestSub.getStatus());
            subMap.put("planCode", latestSub.getPlanCodeSnapshot());
            subMap.put("planName", latestSub.getPlanNameSnapshot());
            subMap.put("contractedPriceYearlyVnd", latestSub.getContractedPriceYearly());
            subMap.put("startsAt", latestSub.getStartsAt() != null ? latestSub.getStartsAt().toString() : null);
            subMap.put("endsAt", latestSub.getEndsAt() != null ? latestSub.getEndsAt().toString() : null);
            subMap.put("autoRenew", latestSub.isAutoRenew());
            subMap.put("maxJobs", latestSub.getSnapshotMaxJobs());
            subMap.put("maxCvParses", latestSub.getSnapshotMaxCvParses());
            subMap.put("maxAiInterviewHours", latestSub.getSnapshotMaxAiInterviewHours());
        }

        List<Map<String, Object>> recentInvoices = tenantInvoices.stream().limit(5).map(inv -> {
            Map<String, Object> m = new LinkedHashMap<>();
            m.put("invoiceNumber", inv.getInvoiceNumber());
            m.put("amount", inv.getAmount());
            m.put("currency", inv.getCurrency());
            m.put("status", inv.getStatus());
            m.put("paymentGateway", inv.getPaymentGateway());
            m.put("dueDate", inv.getDueDate() != null ? inv.getDueDate().toString() : null);
            m.put("paidAt", inv.getPaidAt() != null ? inv.getPaidAt().toString() : null);
            return m;
        }).toList();

        List<Map<String, Object>> contracts = tenantContracts.stream().limit(5).map(c -> {
            Map<String, Object> m = new LinkedHashMap<>();
            m.put("contractNumber", c.getContractNumber());
            m.put("title", c.getTitle());
            m.put("status", c.getStatus());
            m.put("contractValue", c.getContractValue());
            m.put("endDate", c.getEndDate() != null ? c.getEndDate().toString() : null);
            return m;
        }).toList();

        Map<String, Object> data = new LinkedHashMap<>();
        data.put("found", true);
        data.put("otherMatchingCount", Math.max(0, candidates.size() - 1));
        data.put("tenant", profile);
        data.put("subscription", subMap);
        data.put("totalInvoices", tenantInvoices.size());
        data.put("recentInvoices", recentInvoices);
        data.put("totalContracts", tenantContracts.size());
        data.put("contracts", contracts);

        return new ToolExecutionResult(data, List.of(
                new AssistantActionLink("Mở Danh sách Tenant", "/admin/tenants/directory"),
                new AssistantActionLink("Mở Quản lý Hóa đơn", "/admin/invoices")
        ));
    }

    private ToolExecutionResult executeListInvoices(JsonNode args) {
        String status = textArg(args, "status", null);
        String search = textArg(args, "search", null);
        int limit = intArg(args, "limit", 10);
        LocalDateTime now = LocalDateTime.now();

        List<Invoice> all = invoiceRepository.findAll().stream()
                .sorted(Comparator.comparing(Invoice::getCreatedAt, Comparator.nullsLast(Comparator.reverseOrder())))
                .toList();

        List<Invoice> filtered = all.stream().filter(inv -> {
            if (status != null && !status.isBlank()) {
                String st = inv.getStatus() != null ? inv.getStatus().toUpperCase() : "";
                if ("OVERDUE".equalsIgnoreCase(status.trim())) {
                    if (!("OVERDUE".equals(st) || ("PENDING".equals(st) && inv.getDueDate() != null && inv.getDueDate().isBefore(now)))) {
                        return false;
                    }
                } else if (!st.equalsIgnoreCase(status.trim())) {
                    return false;
                }
            }
            return matchesQuery(search, inv.getInvoiceNumber(), inv.getBillingLegalName(), inv.getBillingTaxCode(), inv.getPaymentGateway());
        }).toList();

        List<Map<String, Object>> items = filtered.stream().limit(limit).map(inv -> {
            Map<String, Object> m = new LinkedHashMap<>();
            m.put("invoiceNumber", inv.getInvoiceNumber());
            m.put("tenantId", inv.getTenantId());
            m.put("billingLegalName", inv.getBillingLegalName());
            m.put("amount", inv.getAmount());
            m.put("currency", inv.getCurrency());
            m.put("status", inv.getStatus());
            m.put("paymentGateway", inv.getPaymentGateway());
            m.put("dueDate", inv.getDueDate() != null ? inv.getDueDate().toString() : null);
            m.put("paidAt", inv.getPaidAt() != null ? inv.getPaidAt().toString() : null);
            return m;
        }).toList();

        Map<String, Object> data = new LinkedHashMap<>();
        data.put("totalMatching", filtered.size());
        data.put("invoices", items);
        return new ToolExecutionResult(data, List.of(
                new AssistantActionLink("Mở Quản lý Hóa đơn", "/admin/invoices")
        ));
    }

    private ToolExecutionResult executeListSalesLeads(JsonNode args) {
        String status = textArg(args, "status", null);
        String search = textArg(args, "search", null);
        int limit = intArg(args, "limit", 10);

        List<ConsultationRequest> all = consultationRequestRepository.findAll().stream()
                .sorted(Comparator.comparing(ConsultationRequest::getCreatedAt, Comparator.nullsLast(Comparator.reverseOrder())))
                .toList();

        List<ConsultationRequest> filtered = all.stream()
                .filter(l -> status == null || status.isBlank()
                        || (l.getStatus() != null && l.getStatus().equalsIgnoreCase(status.trim())))
                .filter(l -> matchesQuery(search, l.getCompanyName(), l.getContactName(), l.getWorkEmail(), l.getPlanTier()))
                .toList();

        List<Map<String, Object>> items = filtered.stream().limit(limit).map(l -> {
            Map<String, Object> m = new LinkedHashMap<>();
            m.put("id", l.getId());
            m.put("companyName", l.getCompanyName());
            m.put("contactName", l.getContactName());
            m.put("workEmail", l.getWorkEmail());
            m.put("requestType", l.getRequestType());
            m.put("planTier", l.getPlanTier());
            m.put("status", l.getStatus());
            m.put("createdAt", l.getCreatedAt() != null ? l.getCreatedAt().toString() : null);
            return m;
        }).toList();

        Map<String, Object> data = new LinkedHashMap<>();
        data.put("totalMatching", filtered.size());
        data.put("totalLeads", all.size());
        data.put("leads", items);
        return new ToolExecutionResult(data, List.of(
                new AssistantActionLink("Mở Sales Leads", "/admin/leads")
        ));
    }

    private ToolExecutionResult executeListContracts(JsonNode args) {
        String status = textArg(args, "status", null);
        String search = textArg(args, "search", null);
        int limit = intArg(args, "limit", 10);

        List<Contract> all = contractRepository.findAll().stream()
                .sorted(Comparator.comparing(Contract::getCreatedAt, Comparator.nullsLast(Comparator.reverseOrder())))
                .toList();

        List<Contract> filtered = all.stream()
                .filter(c -> status == null || status.isBlank()
                        || (c.getStatus() != null && c.getStatus().equalsIgnoreCase(status.trim())))
                .filter(c -> matchesQuery(search, c.getContractNumber(), c.getTitle(), c.getPartyBName(), c.getPartyBTaxCode()))
                .toList();

        List<Map<String, Object>> items = filtered.stream().limit(limit).map(c -> {
            Map<String, Object> m = new LinkedHashMap<>();
            m.put("contractNumber", c.getContractNumber());
            m.put("title", c.getTitle());
            m.put("customerName", c.getPartyBName());
            m.put("contractValue", c.getContractValue());
            m.put("currency", c.getCurrency());
            m.put("status", c.getStatus());
            m.put("startDate", c.getStartDate() != null ? c.getStartDate().toString() : null);
            m.put("endDate", c.getEndDate() != null ? c.getEndDate().toString() : null);
            return m;
        }).toList();

        Map<String, Object> data = new LinkedHashMap<>();
        data.put("totalMatching", filtered.size());
        data.put("totalContracts", all.size());
        data.put("contracts", items);
        return new ToolExecutionResult(data, List.of(
                new AssistantActionLink("Mở Hợp đồng B2B", "/admin/contracts")
        ));
    }

    private ToolExecutionResult executeAiUsage(JsonNode args) {
        int days = Math.max(1, Math.min(365, intArg(args, "days", 30)));
        LocalDate end = LocalDate.now();
        LocalDate start = end.minusDays(days);
        AiQuotaUsageResponse u = analyticsService.getAiQuotaUsage(start, end);

        Map<String, Object> data = new LinkedHashMap<>();
        data.put("windowDays", days);
        data.put("totalTokensConsumed", u.getTotalTokensConsumed());
        data.put("estimatedAiCostVnd", u.getEstimatedAiCostVnd());
        data.put("totalCvParsesUsed", u.getTotalCvParsesUsed());
        data.put("totalCvParsesLimit", u.getTotalCvParsesLimit());
        data.put("totalVoiceHoursUsed", u.getTotalVoiceHoursUsed());
        data.put("totalVoiceHoursLimit", u.getTotalVoiceHoursLimit());
        data.put("nearQuotaTenantsCount", u.getNearQuotaTenantsCount());
        data.put("apiSuccessRate", u.getApiSuccessRate());
        data.put("averageLatencyMs", u.getAverageLatencyMs());
        data.put("systemHealth", u.getSystemHealth());
        data.put("activeModels", u.getActiveModels());
        return new ToolExecutionResult(data, List.of(
                new AssistantActionLink("Mở Giám sát AI Usage", "/admin/system/ai-usage")
        ));
    }

    private ToolExecutionResult executeAuditLogs(JsonNode args) {
        String tenantCode = textArg(args, "tenantCode", null);
        String level = textArg(args, "level", null);
        int limit = intArg(args, "limit", 10);

        List<Map<String, Object>> logs = analyticsService.getSystemAuditLogs(tenantCode, level);
        List<Map<String, Object>> limited = logs.stream().limit(limit).toList();

        Map<String, Object> data = new LinkedHashMap<>();
        data.put("totalMatching", logs.size());
        data.put("logs", limited);
        return new ToolExecutionResult(data, List.of(
                new AssistantActionLink("Mở Audit Logs", "/admin/system/audit-logs")
        ));
    }

    private static ToolExecutionResult attachGroundingMetadata(ToolExecutionResult result) {
        Map<String, Object> enriched = new LinkedHashMap<>(result.data());
        boolean isEmpty = Boolean.FALSE.equals(enriched.get("found"))
                || (enriched.get("totalMatching") instanceof Number n && n.longValue() == 0L);

        Map<String, Object> grounding = new LinkedHashMap<>();
        grounding.put("source", "SMARTHIRE_MASTER_DB");
        grounding.put("dataAsOf", LocalDateTime.now().toString());
        grounding.put("isEmpty", isEmpty);
        grounding.put("rule", isEmpty
                ? "NO_RECORDS_FOUND: State clearly that no matching records exist (or ask to confirm closestMatches if present). Never invent data."
                : "STRICT_GROUNDING: Only report numbers, names, and statuses present in this payload. Do not extrapolate or fabricate.");

        enriched.put("_grounding", grounding);
        return new ToolExecutionResult(enriched, result.actions());
    }

    private static Map<String, Object> func(String name, String description, Map<String, Object> properties, List<String> required) {
        Map<String, Object> params = new LinkedHashMap<>();
        params.put("type", "OBJECT");
        params.put("properties", properties);
        if (!required.isEmpty()) {
            params.put("required", required);
        }
        Map<String, Object> fn = new LinkedHashMap<>();
        fn.put("name", name);
        fn.put("description", description);
        fn.put("parameters", params);
        return fn;
    }

    private static Map<String, Object> prop(String type, String description) {
        return Map.of("type", type.toUpperCase(), "description", description);
    }

    private static String textArg(JsonNode args, String field, String fallback) {
        if (args == null || !args.has(field) || args.get(field).isNull()) return fallback;
        String val = args.get(field).asText("").trim();
        return val.isEmpty() ? fallback : val;
    }

    /**
     * Normalizes Vietnamese & Latin text to lowercase ASCII without diacritics for voice-friendly matching.
     */
    static String normalizeForSearch(String input) {
        if (input == null || input.isBlank()) return "";
        String replaced = input.replace('đ', 'd').replace('Đ', 'd');
        String decomposed = Normalizer.normalize(replaced, Normalizer.Form.NFD);
        String stripped = DIACRITICS_PATTERN.matcher(decomposed).replaceAll("");
        return stripped.toLowerCase(Locale.ROOT)
                .replaceAll("[^a-z0-9\\s]", " ")
                .replaceAll("\\s+", " ")
                .trim();
    }

    static String compactForSearch(String input) {
        return normalizeForSearch(input).replace(" ", "");
    }

    static boolean matchesQuery(String query, String... fields) {
        String normQuery = normalizeForSearch(query);
        if (normQuery.isEmpty()) return true;
        String compactQuery = normQuery.replace(" ", "");

        StringBuilder haystack = new StringBuilder();
        StringBuilder compactHaystack = new StringBuilder();
        for (String f : fields) {
            if (f != null && !f.isBlank()) {
                String nf = normalizeForSearch(f);
                haystack.append(' ').append(nf);
                compactHaystack.append(' ').append(nf.replace(" ", ""));
            }
        }
        String hay = haystack.toString();
        String compactHay = compactHaystack.toString();

        // 1. Exact phrase or space-stripped match ("nova tech" -> "novatech", "inv 2026 001" -> "inv2026001")
        if (hay.contains(normQuery) || (compactQuery.length() >= 3 && compactHay.contains(compactQuery))) {
            return true;
        }

        // 2. All-tokens match
        String[] tokens = normQuery.split(" ");
        boolean allTokensFound = true;
        int meaningfulTokens = 0;
        for (String token : tokens) {
            if (token.length() < 2) continue;
            meaningfulTokens++;
            if (!hay.contains(token)) {
                allTokensFound = false;
                break;
            }
        }
        if (meaningfulTokens > 0 && allTokensFound) {
            return true;
        }

        // 3. Fuzzy Levenshtein match for voice phonetic slips (e.g., "novatek" -> "novatech")
        return fuzzySimilarityScore(query, fields) >= 72;
    }

    static int matchScore(String query, String... fields) {
        String normQuery = normalizeForSearch(query);
        if (normQuery.isEmpty()) return 0;
        String compactQuery = normQuery.replace(" ", "");
        int best = 0;
        String[] tokens = normQuery.split(" ");
        for (String f : fields) {
            String normField = normalizeForSearch(f);
            if (normField.isEmpty()) continue;
            String compactField = normField.replace(" ", "");
            if (normField.equals(normQuery) || compactField.equals(compactQuery)) return 100;
            if (normField.contains(normQuery) || (compactQuery.length() >= 3 && compactField.contains(compactQuery))) {
                best = Math.max(best, 85);
            } else {
                int matched = 0;
                for (String token : tokens) {
                    if (token.length() >= 2 && normField.contains(token)) matched++;
                }
                if (matched > 0) {
                    best = Math.max(best, (matched * 65) / Math.max(1, tokens.length));
                }
            }
        }
        return Math.max(best, fuzzySimilarityScore(query, fields));
    }

    static int fuzzySimilarityScore(String query, String... fields) {
        String compactQuery = compactForSearch(query);
        if (compactQuery.length() < 3) return 0;
        int best = 0;
        for (String f : fields) {
            if (f == null || f.isBlank()) continue;
            String normField = normalizeForSearch(f);
            String compactField = normField.replace(" ", "");
            best = Math.max(best, similarityPct(compactQuery, compactField));
            // Also compare against each individual word in the field (e.g., "novatek" vs "novatech" inside "cong ty novatech")
            for (String word : normField.split(" ")) {
                if (word.length() >= 3) {
                    best = Math.max(best, similarityPct(compactQuery, word));
                }
            }
        }
        return best;
    }

    private static int similarityPct(String a, String b) {
        if (a.isEmpty() || b.isEmpty()) return 0;
        int maxLen = Math.max(a.length(), b.length());
        int dist = levenshteinDistance(a, b);
        return Math.max(0, (int) Math.round(((double) (maxLen - dist) / maxLen) * 100.0));
    }

    private static int levenshteinDistance(String a, String b) {
        int m = a.length();
        int n = b.length();
        int[] prev = new int[n + 1];
        int[] curr = new int[n + 1];
        for (int j = 0; j <= n; j++) prev[j] = j;
        for (int i = 1; i <= m; i++) {
            curr[0] = i;
            for (int j = 1; j <= n; j++) {
                int cost = a.charAt(i - 1) == b.charAt(j - 1) ? 0 : 1;
                curr[j] = Math.min(Math.min(curr[j - 1] + 1, prev[j] + 1), prev[j - 1] + cost);
            }
            int[] tmp = prev;
            prev = curr;
            curr = tmp;
        }
        return prev[n];
    }

    private static int intArg(JsonNode args, String field, int fallback) {
        if (args == null || !args.has(field) || args.get(field).isNull()) return fallback;
        int val = args.get(field).asInt(fallback);
        return Math.max(1, Math.min(MAX_LIST_LIMIT, val));
    }
}
