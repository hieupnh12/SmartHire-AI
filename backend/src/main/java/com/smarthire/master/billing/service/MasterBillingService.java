package com.smarthire.master.billing.service;

import com.smarthire.common.exception.BusinessException;
import com.smarthire.domain.master.entity.Invoice;
import com.smarthire.domain.master.entity.InvoiceLineItem;
import com.smarthire.domain.master.entity.MasterConsentLog;
import com.smarthire.domain.master.entity.SubscriptionPlan;
import com.smarthire.domain.master.entity.TenantInfo;
import com.smarthire.domain.master.entity.TenantSubscription;
import com.smarthire.domain.master.entity.TenantSystemLog;
import com.smarthire.domain.master.repository.InvoiceLineItemRepository;
import com.smarthire.domain.master.repository.InvoiceRepository;
import com.smarthire.domain.master.repository.MasterConsentLogRepository;
import com.smarthire.domain.master.repository.SubscriptionPlanRepository;
import com.smarthire.domain.master.repository.TenantInfoRepository;
import com.smarthire.domain.master.repository.TenantSubscriptionRepository;
import com.smarthire.domain.master.repository.TenantSystemLogRepository;
import com.smarthire.master.billing.dto.*;
import com.smarthire.master.tenant.service.MasterTenantService;
import com.smarthire.tenant.auth.service.InviteMailSender;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpStatus;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.util.StringUtils;

import java.math.BigDecimal;
import java.time.LocalDateTime;
import java.time.format.DateTimeFormatter;
import com.smarthire.master.billing.dto.OrderPdfData;
import com.smarthire.master.notification.service.MasterNotificationService;

import java.time.LocalDate;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.ThreadLocalRandom;
import java.util.function.Function;
import java.util.stream.Collectors;

@Slf4j
@Service
@RequiredArgsConstructor
public class MasterBillingService {

    public static final String DEFAULT_TERMS_VERSION = "v2026.10";
    private static final Set<String> VALID_STATUSES = Set.of("PENDING", "PAID", "OVERDUE", "CANCELLED");

    private final InvoiceRepository invoiceRepository;
    private final InvoiceLineItemRepository invoiceLineItemRepository;
    private final TenantInfoRepository tenantRepository;
    private final SubscriptionPlanRepository planRepository;
    private final TenantSubscriptionRepository subscriptionRepository;
    private final MasterConsentLogRepository consentLogRepository;
    private final TenantSystemLogRepository systemLogRepository;
    private final MasterTenantService masterTenantService;
    @SuppressWarnings("unused")
    private final InviteMailSender mailSender;
    private final OrderPdfGeneratorService orderPdfGeneratorService;
    private final MasterNotificationService masterNotificationService;
    private final org.springframework.context.ApplicationEventPublisher eventPublisher;

    @org.springframework.beans.factory.annotation.Autowired(required = false)
    private com.smarthire.multitenancy.quota.TenantQuotaRedisService quotaRedisService;

    @org.springframework.beans.factory.annotation.Autowired(required = false)
    private com.smarthire.config.PlatformProperties platformProperties;

    @Value("${app.tenant.base-domain:smarthire.top}")
    private String baseDomain;

    private com.smarthire.config.PlatformProperties getPlatformProperties() {
        return platformProperties != null ? platformProperties : new com.smarthire.config.PlatformProperties();
    }

    @Transactional(transactionManager = "masterTransactionManager", readOnly = true)
    public List<InvoiceResponse> getAllInvoices(String statusFilter, Long tenantId) {
        List<Invoice> invoices;
        if (tenantId != null) {
            invoices = invoiceRepository.findByTenantIdOrderByCreatedAtDesc(tenantId);
        } else if (StringUtils.hasText(statusFilter) && !"ALL".equalsIgnoreCase(statusFilter)) {
            invoices = invoiceRepository.findByStatusOrderByCreatedAtDesc(statusFilter.toUpperCase());
        } else {
            invoices = invoiceRepository.findAllByOrderByCreatedAtDesc();
        }

        Map<Long, TenantInfo> tenantMap = tenantRepository.findAll().stream()
                .collect(Collectors.toMap(TenantInfo::getId, Function.identity(), (a, b) -> a));
        Map<Long, SubscriptionPlan> planMap = planRepository.findAll().stream()
                .collect(Collectors.toMap(SubscriptionPlan::getId, Function.identity(), (a, b) -> a));

        return invoices.stream().map(inv -> {
            TenantInfo tenant = tenantMap.get(inv.getTenantId());
            SubscriptionPlan plan = null;
            if (inv.getSubscriptionId() != null) {
                TenantSubscription sub = subscriptionRepository.findById(inv.getSubscriptionId()).orElse(null);
                if (sub != null) {
                    plan = planMap.get(sub.getPlanId());
                }
            }
            InvoiceResponse response = InvoiceResponse.from(inv, tenant, plan);
            List<InvoiceLineItem> items = invoiceLineItemRepository.findByInvoiceId(inv.getId());
            response.setLineItems(items.stream().map(InvoiceLineItemResponse::from).toList());
            return response;
        }).toList();
    }

    @Transactional(transactionManager = "masterTransactionManager", readOnly = true)
    public InvoiceResponse getInvoiceById(Long id) {
        Invoice invoice = invoiceRepository.findById(id)
                .orElseThrow(() -> new BusinessException("Hóa đơn không tồn tại", HttpStatus.NOT_FOUND, "INVOICE_NOT_FOUND"));

        TenantInfo tenant = tenantRepository.findById(invoice.getTenantId()).orElse(null);
        SubscriptionPlan plan = null;
        if (invoice.getSubscriptionId() != null) {
            TenantSubscription sub = subscriptionRepository.findById(invoice.getSubscriptionId()).orElse(null);
            if (sub != null) {
                plan = planRepository.findById(sub.getPlanId()).orElse(null);
            }
        }
        InvoiceResponse response = InvoiceResponse.from(invoice, tenant, plan);
        List<InvoiceLineItem> items = invoiceLineItemRepository.findByInvoiceId(invoice.getId());
        response.setLineItems(items.stream().map(InvoiceLineItemResponse::from).toList());
        return response;
    }

    @Transactional(transactionManager = "masterTransactionManager")
    public InvoiceResponse createInvoice(CreateInvoiceRequest request) {
        TenantInfo tenant = tenantRepository.findById(request.getTenantId())
                .orElseThrow(() -> new BusinessException("Doanh nghiệp không tồn tại", HttpStatus.NOT_FOUND, "TENANT_NOT_FOUND"));

        Long subscriptionId = null;
        SubscriptionPlan plan = null;

        if (request.getPlanId() != null) {
            plan = planRepository.findById(request.getPlanId())
                    .orElseThrow(() -> new BusinessException("Gói cước không tồn tại", HttpStatus.NOT_FOUND, "PLAN_NOT_FOUND"));

            LocalDateTime startsAt = request.getBillingPeriodStart() != null ? request.getBillingPeriodStart() : LocalDateTime.now();
            LocalDateTime endsAt = request.getBillingPeriodEnd() != null ? request.getBillingPeriodEnd() : startsAt.plusYears(1);

            SubscriptionPlan selectedPlan = plan;
            TenantSubscription sub = subscriptionRepository
                    .findFirstByTenantIdAndStatusOrderByCreatedAtDesc(tenant.getId(), "PENDING")
                    .orElseGet(() -> TenantSubscription.builder()
                            .tenantId(tenant.getId())
                            .planId(selectedPlan.getId())
                            .status("PENDING")
                            .autoRenew(true)
                            .build());
            sub.setPlanId(selectedPlan.getId());
            sub.setStartsAt(startsAt);
            sub.setEndsAt(endsAt);
            sub.applyPlanSnapshot(selectedPlan);
            BigDecimal contractedYearly = request.getSubtotal() != null && request.getSubtotal().compareTo(BigDecimal.ZERO) > 0
                    ? request.getSubtotal()
                    : request.getAmount();
            if (contractedYearly != null && contractedYearly.compareTo(BigDecimal.ZERO) > 0) {
                sub.setContractedPriceYearly(contractedYearly);
            }
            sub = subscriptionRepository.save(sub);
            subscriptionId = sub.getId();
        }

        String invoiceNumber = generateInvoiceNumber();

        Invoice invoice = Invoice.builder()
                .invoiceNumber(invoiceNumber)
                .tenantId(tenant.getId())
                .subscriptionId(subscriptionId)
                .contractId(request.getContractId())
                .amount(request.getAmount())
                .subtotal(request.getSubtotal() != null ? request.getSubtotal() : request.getAmount())
                .currency(StringUtils.hasText(request.getCurrency()) ? request.getCurrency().toUpperCase() : "VND")
                .status("PENDING")
                .dueDate(request.getDueDate() != null ? request.getDueDate() : LocalDateTime.now().plusDays(14))
                .billingPeriodStart(request.getBillingPeriodStart() != null ? request.getBillingPeriodStart() : LocalDateTime.now())
                .billingPeriodEnd(request.getBillingPeriodEnd() != null ? request.getBillingPeriodEnd() : LocalDateTime.now().plusYears(1))
                .paymentGateway(request.getPaymentGateway())
                .notes(request.getNotes())
                .build();

        Invoice saved = invoiceRepository.save(invoice);
        log.info("New B2B Invoice created: #{} for Tenant: {}", saved.getInvoiceNumber(), tenant.getCode());

        if (request.getLineItems() != null && !request.getLineItems().isEmpty()) {
            List<InvoiceLineItem> lineItems = request.getLineItems().stream().map(itemReq ->
                InvoiceLineItem.builder()
                        .invoiceId(saved.getId())
                        .description(itemReq.getDescription())
                        .quantity(itemReq.getQuantity() != null ? itemReq.getQuantity() : 1)
                        .unitPrice(itemReq.getUnitPrice())
                        .totalPrice(itemReq.getUnitPrice().multiply(BigDecimal.valueOf(itemReq.getQuantity() != null ? itemReq.getQuantity() : 1)))
                        .itemType(itemReq.getItemType())
                        .build()
            ).toList();
            invoiceLineItemRepository.saveAll(lineItems);
        }

        InvoiceResponse response = InvoiceResponse.from(saved, tenant, plan);
        List<InvoiceLineItem> items = invoiceLineItemRepository.findByInvoiceId(saved.getId());
        response.setLineItems(items.stream().map(InvoiceLineItemResponse::from).toList());

        try {
            String resolvedPlanName = plan != null && StringUtils.hasText(plan.getName())
                    ? plan.getName()
                    : "Gói dịch vụ B2B SmartHire-AI";
            byte[] invoicePdfBytes = null;
            if (orderPdfGeneratorService != null) {
                try {
                    com.smarthire.config.PlatformProperties.Payment.Bank bank = getPlatformProperties().getPayment().getBank();
                    BigDecimal invoiceAmount = saved.getAmount() != null ? saved.getAmount() : BigDecimal.ZERO;
                    String transferSyntax = "SH " + saved.getInvoiceNumber();
                    String orderDate = saved.getCreatedAt() != null
                            ? saved.getCreatedAt().format(DateTimeFormatter.ofPattern("dd/MM/yyyy"))
                            : LocalDate.now().format(DateTimeFormatter.ofPattern("dd/MM/yyyy"));
                    String customerName = StringUtils.hasText(tenant.getCompanyLegalName())
                            ? tenant.getCompanyLegalName()
                            : tenant.getName();
                    String recipientEmail = StringUtils.hasText(tenant.getBillingEmail())
                            ? tenant.getBillingEmail()
                            : tenant.getContactEmail();

                    OrderPdfData pdfData = OrderPdfData.builder()
                            .invoiceNumber(saved.getInvoiceNumber())
                            .orderDate(orderDate)
                            .customerName(customerName)
                            .taxCode(tenant.getTaxCode())
                            .companyLegalName(tenant.getCompanyLegalName())
                            .billingAddress(tenant.getBillingAddress())
                            .adminEmail(recipientEmail)
                            .planName(resolvedPlanName)
                            .quantity(1)
                            .unitPrice(invoiceAmount)
                            .totalPrice(invoiceAmount)
                            .bankName(bank.getName())
                            .bankBranch(bank.getBranch())
                            .accountNumber(bank.getAccountNumber())
                            .accountName(bank.getAccountName())
                            .transferSyntax(transferSyntax)
                            .qrUrl(bank.buildVietQrUrl(invoiceAmount, transferSyntax))
                            .build();
                    invoicePdfBytes = orderPdfGeneratorService.generateOrderPdf(pdfData);
                } catch (Exception pdfEx) {
                    log.warn("Could not generate PDF attachment for B2B invoice #{}: {}", saved.getInvoiceNumber(), pdfEx.getMessage());
                }
            }
            masterNotificationService.sendInvoiceCreated(tenant.getCode(), saved, resolvedPlanName, invoicePdfBytes);
        } catch (Exception ex) {
            log.warn("Could not dispatch invoice-created notification for invoice #{}: {}", saved.getInvoiceNumber(), ex.getMessage());
        }

        return response;
    }

    @Transactional(transactionManager = "masterTransactionManager")
    public InvoiceResponse updateInvoiceStatus(Long id, UpdateInvoiceStatusRequest request) {
        String nextStatus = request.getStatus().toUpperCase();
        if (!VALID_STATUSES.contains(nextStatus)) {
            throw new BusinessException("Trạng thái hóa đơn không hợp lệ: " + nextStatus, HttpStatus.BAD_REQUEST, "INVALID_STATUS");
        }

        Invoice invoice = invoiceRepository.findById(id)
                .orElseThrow(() -> new BusinessException("Hóa đơn không tồn tại", HttpStatus.NOT_FOUND, "INVOICE_NOT_FOUND"));

        invoice.setStatus(nextStatus);
        if (StringUtils.hasText(request.getPaymentGateway())) {
            invoice.setPaymentGateway(request.getPaymentGateway());
        }
        if (StringUtils.hasText(request.getTransactionId())) {
            invoice.setTransactionId(request.getTransactionId());
        }
        if (StringUtils.hasText(request.getNotes())) {
            invoice.setNotes(request.getNotes());
        }

        if ("PAID".equals(nextStatus)) {
            invoice.setPaidAt(request.getPaidAt() != null ? request.getPaidAt() : LocalDateTime.now());
            applyPaidSubscriptionForInvoice(invoice);
            TenantInfo pendingTenant = tenantRepository.findById(invoice.getTenantId()).orElse(null);
            if (pendingTenant != null && ("PENDING_PAYMENT".equals(pendingTenant.getStatus()) || "FAILED".equals(pendingTenant.getStatus()))) {
                pendingTenant.setStatus("PROVISIONING");
                tenantRepository.save(pendingTenant);
                log.info("Scheduled async workspace provisioning via TenantPaymentSuccessEvent for tenant: {}", pendingTenant.getCode());
                eventPublisher.publishEvent(new com.smarthire.master.billing.event.TenantPaymentSuccessEvent(
                        invoice.getId(),
                        invoice.getInvoiceNumber(),
                        pendingTenant.getId(),
                        invoice.getSubscriptionId()
                ));
            } else if (pendingTenant != null && "SUSPENDED".equalsIgnoreCase(pendingTenant.getStatus())) {
                pendingTenant.setStatus("ACTIVE");
                tenantRepository.save(pendingTenant);
            }
        }

        Invoice saved = invoiceRepository.save(invoice);
        log.info("Invoice #{} updated to status: {}", saved.getInvoiceNumber(), nextStatus);

        TenantInfo tenant = tenantRepository.findById(saved.getTenantId()).orElse(null);
        if (tenant != null && quotaRedisService != null) {
            quotaRedisService.evictCache(tenant.getCode());
        }
        SubscriptionPlan plan = null;
        if (saved.getSubscriptionId() != null) {
            TenantSubscription sub = subscriptionRepository.findById(saved.getSubscriptionId()).orElse(null);
            if (sub != null) {
                plan = planRepository.findById(sub.getPlanId()).orElse(null);
            }
        }

        InvoiceResponse response = InvoiceResponse.from(saved, tenant, plan);
        List<InvoiceLineItem> items = invoiceLineItemRepository.findByInvoiceId(saved.getId());
        response.setLineItems(items.stream().map(InvoiceLineItemResponse::from).toList());
        return response;
    }

    @Transactional(transactionManager = "masterTransactionManager")
    public CheckoutResponse checkout(CheckoutRequest request) {
        return checkout(request, "127.0.0.1", null);
    }

    @Transactional(transactionManager = "masterTransactionManager")
    public CheckoutResponse checkout(CheckoutRequest request, String clientIp, String userAgent) {
        if (!Boolean.TRUE.equals(request.getTermsAccepted())) {
            throw new BusinessException(
                    "Quý khách cần đồng ý với Điều khoản dịch vụ và Chính sách bảo vệ dữ liệu cá nhân để tiếp tục",
                    HttpStatus.BAD_REQUEST,
                    "TERMS_NOT_ACCEPTED"
            );
        }

        com.smarthire.config.PlatformProperties props = getPlatformProperties();
        com.smarthire.config.PlatformProperties.Legal legal = props.getLegal();
        com.smarthire.config.PlatformProperties.Payment.Bank bank = props.getPayment().getBank();

        String defaultVersion = StringUtils.hasText(legal.getTermsVersion()) ? legal.getTermsVersion() : DEFAULT_TERMS_VERSION;
        String policyVersion = StringUtils.hasText(request.getTermsVersion())
                ? request.getTermsVersion().trim()
                : defaultVersion;
        String privacyPolicyCode = StringUtils.hasText(legal.getPrivacyPolicyCode())
                ? legal.getPrivacyPolicyCode()
                : "PRIVACY_POLICY_2025";
        String privacyLawLabel = StringUtils.hasText(legal.getPrivacyLawLabel())
                ? legal.getPrivacyLawLabel()
                : "Luật Bảo vệ dữ liệu cá nhân 2025 & Nghị định số 356/2025/NĐ-CP";
        LocalDateTime acceptedAt = LocalDateTime.now();
        String safeIp = StringUtils.hasText(clientIp) ? clientIp.trim() : "127.0.0.1";
        String safeUserAgent = StringUtils.hasText(userAgent) ? userAgent.trim() : "UNKNOWN";

        SubscriptionPlan plan = planRepository.findByCode(request.getPlanCode().toUpperCase())
                .orElseThrow(() -> new BusinessException("Gói cước không tồn tại: " + request.getPlanCode(), HttpStatus.NOT_FOUND, "PLAN_NOT_FOUND"));

        int quantity = request.getQuantity() != null && request.getQuantity() > 0 ? request.getQuantity() : 1;

        // Mô hình bản quyền theo năm (Yearly Only) - giá lưu trực tiếp bằng VNĐ tại priceYearly
        BigDecimal unitPriceVnd = plan.getPriceYearly() != null ? plan.getPriceYearly() : BigDecimal.ZERO;
        BigDecimal amountVnd = unitPriceVnd.multiply(BigDecimal.valueOf(quantity));

        // 1. Register pending tenant
        TenantInfo tenant = masterTenantService.registerPendingTenant(
                request.getSubdomain(),
                request.getWorkspaceName(),
                request.getSubdomain(),
                request.getAdminFullName(),
                request.getAdminEmail(),
                request.getAdminPhone(),
                request.getTaxCode(),
                request.getCompanyLegalName(),
                request.getBillingAddress()
        );

        // 2. Create pending tenant subscription with immutable Tier 2 resource snapshot
        LocalDateTime startsAt = LocalDateTime.now();
        LocalDateTime endsAt = startsAt.plusYears(quantity);

        TenantSubscription sub = TenantSubscription.builder()
                .tenantId(tenant.getId())
                .planId(plan.getId())
                .status("PENDING")
                .startsAt(startsAt)
                .endsAt(endsAt)
                .autoRenew(true)
                .build();
        sub.applyPlanSnapshot(plan);
        sub = subscriptionRepository.save(sub);

        // 3. Create invoice with legal consent snapshot
        String invoiceNumber = generateInvoiceNumber();
        Invoice invoice = Invoice.builder()
                .invoiceNumber(invoiceNumber)
                .tenantId(tenant.getId())
                .subscriptionId(sub.getId())
                .amount(amountVnd)
                .subtotal(amountVnd)
                .currency("VND")
                .status("PENDING")
                .dueDate(LocalDateTime.now().plusDays(7))
                .billingPeriodStart(startsAt)
                .billingPeriodEnd(endsAt)
                .paymentGateway("BANK_TRANSFER")
                .billingTaxCode(request.getTaxCode())
                .billingLegalName(request.getCompanyLegalName())
                .billingAddress(request.getBillingAddress())
                .termsAccepted(true)
                .termsVersion(policyVersion)
                .termsAcceptedAt(acceptedAt)
                .notes("Self-Service Checkout - " + plan.getName() + " (" + quantity + " Năm)"
                        + (StringUtils.hasText(request.getNotes()) ? " | Ghi chú khách hàng: " + request.getNotes().trim() : ""))
                .build();
        Invoice savedInvoice = invoiceRepository.save(invoice);

        // 4. Create line item
        InvoiceLineItem lineItem = InvoiceLineItem.builder()
                .invoiceId(savedInvoice.getId())
                .description("Bản quyền " + plan.getName() + " (" + quantity + " năm)")
                .quantity(quantity)
                .unitPrice(unitPriceVnd)
                .totalPrice(amountVnd)
                .itemType("SUBSCRIPTION")
                .build();
        invoiceLineItemRepository.save(lineItem);

        // 4.1 Record click-wrap legal consent audit trail (Terms of Service & Personal Data Protection Law 2025)
        MasterConsentLog tosConsent = MasterConsentLog.builder()
                .tenantId(tenant.getId())
                .invoiceId(savedInvoice.getId())
                .actorName(request.getAdminFullName().trim())
                .actorEmail(request.getAdminEmail().trim())
                .policyType("TERMS_OF_SERVICE")
                .policyVersion(policyVersion)
                .accepted(true)
                .ipAddress(safeIp)
                .userAgent(safeUserAgent)
                .consentContext("SELF_SERVE_CHECKOUT")
                .createdAt(acceptedAt)
                .build();

        MasterConsentLog privacyConsent = MasterConsentLog.builder()
                .tenantId(tenant.getId())
                .invoiceId(savedInvoice.getId())
                .actorName(request.getAdminFullName().trim())
                .actorEmail(request.getAdminEmail().trim())
                .policyType(privacyPolicyCode)
                .policyVersion(policyVersion)
                .accepted(true)
                .ipAddress(safeIp)
                .userAgent(safeUserAgent)
                .consentContext("SELF_SERVE_CHECKOUT")
                .createdAt(acceptedAt)
                .build();

        consentLogRepository.saveAll(List.of(tosConsent, privacyConsent));

        TenantSystemLog auditLog = TenantSystemLog.builder()
                .tenantCode(tenant.getCode())
                .category("BILLING")
                .action("ACCEPT_CHECKOUT_TERMS")
                .level("INFO")
                .ipAddress(safeIp)
                .message("Khách hàng xác nhận đồng ý Điều khoản dịch vụ & Chính sách BVDLCN (" + privacyLawLabel + ") phiên bản "
                        + policyVersion + " cho đơn hàng #" + savedInvoice.getInvoiceNumber())
                .metadataJson(String.format(
                        "{\"invoiceNumber\":\"%s\",\"policyVersion\":\"%s\",\"policies\":[\"TERMS_OF_SERVICE\",\"%s\"],\"acceptedAt\":\"%s\"}",
                        savedInvoice.getInvoiceNumber(),
                        policyVersion,
                        privacyPolicyCode,
                        acceptedAt
                ))
                .createdAt(acceptedAt)
                .build();
        systemLogRepository.save(auditLog);

        // 5. Bank Info and SePay VietQR (Centralized PlatformProperties)
        String bankName = bank.getName();
        String bankBranch = bank.getBranch();
        String accountNumber = bank.getAccountNumber();
        String accountName = bank.getAccountName();
        String transferSyntax = "SH " + savedInvoice.getInvoiceNumber();
        String qrUrl = bank.buildVietQrUrl(amountVnd, transferSyntax);

        // 6. Asynchronously generate PDF and send Order Confirmation Email
        CompletableFuture.runAsync(() -> {
            try {
                String customerName = StringUtils.hasText(request.getCompanyLegalName())
                        ? request.getCompanyLegalName()
                        : (StringUtils.hasText(request.getWorkspaceName()) ? request.getWorkspaceName() : request.getAdminFullName());
                String orderDate = savedInvoice.getCreatedAt() != null
                        ? savedInvoice.getCreatedAt().format(DateTimeFormatter.ofPattern("dd/MM/yyyy"))
                        : LocalDate.now().format(DateTimeFormatter.ofPattern("dd/MM/yyyy"));
                String formattedAcceptedAt = acceptedAt.format(DateTimeFormatter.ofPattern("dd/MM/yyyy HH:mm:ss"));

                OrderPdfData pdfData = OrderPdfData.builder()
                        .invoiceNumber(savedInvoice.getInvoiceNumber())
                        .orderDate(orderDate)
                        .customerName(customerName)
                        .taxCode(request.getTaxCode())
                        .companyLegalName(request.getCompanyLegalName())
                        .billingAddress(request.getBillingAddress())
                        .adminEmail(request.getAdminEmail())
                        .planName(plan.getName())
                        .quantity(quantity)
                        .unitPrice(unitPriceVnd)
                        .totalPrice(amountVnd)
                        .bankName(bankName)
                        .bankBranch(bankBranch)
                        .accountNumber(accountNumber)
                        .accountName(accountName)
                        .transferSyntax(transferSyntax)
                        .qrUrl(qrUrl)
                        .termsVersion(policyVersion)
                        .termsAcceptedAt(formattedAcceptedAt)
                        .clientIp(safeIp)
                        .build();

                byte[] pdfBytes = orderPdfGeneratorService.generateOrderPdf(pdfData);
                masterNotificationService.sendCheckoutOrderCreated(pdfData, pdfBytes, request.getAdminEmail());
            } catch (Exception ex) {
                log.warn("Could not dispatch checkout order confirmation email for #{}: {}", savedInvoice.getInvoiceNumber(), ex.getMessage());
            }
        });

        return buildCheckoutResponse(savedInvoice, tenant, plan);
    }

    @Transactional(transactionManager = "masterTransactionManager")
    public Invoice completePaidInvoice(Long invoiceId, String gateway, String transactionId, String notes) {
        Invoice invoice = invoiceRepository.findById(invoiceId)
                .orElseThrow(() -> new BusinessException("Hóa đơn không tồn tại: " + invoiceId, HttpStatus.NOT_FOUND, "INVOICE_NOT_FOUND"));

        if ("PAID".equalsIgnoreCase(invoice.getStatus())) {
            log.info("Invoice #{} is already marked as PAID.", invoice.getInvoiceNumber());
            return invoice;
        }

        if ("CANCELLED".equalsIgnoreCase(invoice.getStatus())) {
            log.warn("Invoice #{} has already been CANCELLED due to expiration. Manual reconciliation required.", invoice.getInvoiceNumber());
            throw new BusinessException("Hóa đơn #" + invoice.getInvoiceNumber() + " đã bị hủy do quá hạn thanh toán. Subdomain đã được giải phóng.", HttpStatus.CONFLICT, "INVOICE_CANCELLED");
        }

        invoice.setStatus("PAID");
        invoice.setPaidAt(LocalDateTime.now());
        if (StringUtils.hasText(gateway)) {
            invoice.setPaymentGateway(gateway);
        }
        if (StringUtils.hasText(transactionId)) {
            invoice.setTransactionId(transactionId);
        }
        if (StringUtils.hasText(notes)) {
            invoice.setNotes(invoice.getNotes() != null ? invoice.getNotes() + " | " + notes : notes);
        }
        Invoice saved = invoiceRepository.save(invoice);

        applyPaidSubscriptionForInvoice(saved);

        TenantInfo tenant = tenantRepository.findById(saved.getTenantId()).orElse(null);
        if (tenant != null && quotaRedisService != null) {
            quotaRedisService.evictCache(tenant.getCode());
        }
        if (tenant != null && ("PENDING_PAYMENT".equals(tenant.getStatus()) || "FAILED".equals(tenant.getStatus()))) {
            tenant.setStatus("PROVISIONING");
            tenantRepository.save(tenant);
            log.info("Scheduled async workspace provisioning via TenantPaymentSuccessEvent for tenant: {} (Invoice #{})",
                    tenant.getCode(), saved.getInvoiceNumber());
            eventPublisher.publishEvent(new com.smarthire.master.billing.event.TenantPaymentSuccessEvent(
                    saved.getId(),
                    saved.getInvoiceNumber(),
                    tenant.getId(),
                    saved.getSubscriptionId()
            ));
        } else if (tenant != null && "SUSPENDED".equalsIgnoreCase(tenant.getStatus())) {
            tenant.setStatus("ACTIVE");
            tenantRepository.save(tenant);
        }
        return saved;
    }

    private void applyPaidSubscriptionForInvoice(Invoice invoice) {
        if (invoice == null || invoice.getSubscriptionId() == null) {
            return;
        }
        TenantSubscription sub = subscriptionRepository.findById(invoice.getSubscriptionId()).orElse(null);
        if (sub == null) {
            return;
        }
        List<InvoiceLineItem> items = invoiceLineItemRepository.findByInvoiceId(invoice.getId());
        boolean isRenewal = items != null && items.stream()
                .anyMatch(item -> "SUBSCRIPTION_RENEWAL".equalsIgnoreCase(item.getItemType()));
        if (isRenewal && !"PENDING".equalsIgnoreCase(sub.getStatus())) {
            int years = items.stream()
                    .filter(item -> "SUBSCRIPTION_RENEWAL".equalsIgnoreCase(item.getItemType()))
                    .mapToInt(item -> item.getQuantity() != null && item.getQuantity() > 0 ? item.getQuantity() : 1)
                    .findFirst()
                    .orElse(1);
            renewExistingSubscription(sub, years);
            return;
        }
        int fallbackYears = items == null ? 1 : items.stream()
                .filter(item -> "SUBSCRIPTION".equalsIgnoreCase(item.getItemType())
                        || "SUBSCRIPTION_RENEWAL".equalsIgnoreCase(item.getItemType()))
                .mapToInt(item -> item.getQuantity() != null && item.getQuantity() > 0 ? item.getQuantity() : 1)
                .findFirst()
                .orElse(1);
        activatePaidSubscription(sub, fallbackYears);
    }

    private void renewExistingSubscription(TenantSubscription sub, int years) {
        if (sub == null) {
            return;
        }
        if (sub.getPlanCodeSnapshot() == null && sub.getPlanId() != null) {
            planRepository.findById(sub.getPlanId()).ifPresent(sub::applyPlanSnapshot);
        }
        LocalDateTime now = LocalDateTime.now();
        boolean hadRemainingTerm = sub.getEndsAt() != null && sub.getEndsAt().isAfter(now);
        LocalDateTime baseEnd = hadRemainingTerm ? sub.getEndsAt() : now;
        if (!hadRemainingTerm || sub.getStartsAt() == null) {
            sub.setStartsAt(now);
        }
        sub.setEndsAt(baseEnd.plusYears(Math.max(1, years)));
        sub.setStatus("ACTIVE");
        sub.setGracePeriodEndsAt(null);
        sub.setCanceledAt(null);
        sub.setCancelReason(null);
        subscriptionRepository.save(sub);
    }

    private void activatePaidSubscription(TenantSubscription sub, int fallbackYears) {
        if (sub == null) {
            return;
        }
        if (sub.getPlanCodeSnapshot() == null && sub.getPlanId() != null) {
            planRepository.findById(sub.getPlanId()).ifPresent(sub::applyPlanSnapshot);
        }
        LocalDateTime now = LocalDateTime.now();
        if (sub.getUpgradedFromSubscriptionId() != null) {
            subscriptionRepository.findById(sub.getUpgradedFromSubscriptionId()).ifPresent(oldSub -> {
                oldSub.setStatus("CANCELED");
                oldSub.setCanceledAt(now);
                oldSub.setCancelReason("UPGRADED_TO_" + (sub.getPlanCodeSnapshot() != null ? sub.getPlanCodeSnapshot() : sub.getPlanId()));
                subscriptionRepository.save(oldSub);
            });
        }
        if (sub.getTenantId() != null) {
            List<TenantSubscription> others = subscriptionRepository.findByTenantIdOrderByCreatedAtDesc(sub.getTenantId());
            for (TenantSubscription other : others) {
                if (!other.getId().equals(sub.getId())
                        && Set.of("ACTIVE", "TRIAL", "PAST_DUE", "PENDING").contains(other.getStatus())) {
                    other.setStatus("CANCELED");
                    other.setCanceledAt(now);
                    other.setCancelReason("SUPERSEDED_BY_SUBSCRIPTION_" + sub.getId());
                    subscriptionRepository.save(other);
                }
            }
        }
        long calculatedYears = (sub.getStartsAt() != null && sub.getEndsAt() != null)
                ? Math.max(1L, Math.round(java.time.temporal.ChronoUnit.DAYS.between(sub.getStartsAt(), sub.getEndsAt()) / 365.0))
                : 1L;
        long years = Math.max(calculatedYears, Math.max(1L, fallbackYears));
        sub.setStartsAt(now);
        sub.setEndsAt(now.plusYears(years));
        sub.setStatus("ACTIVE");
        sub.setGracePeriodEndsAt(null);
        subscriptionRepository.save(sub);
    }

    @Transactional(transactionManager = "masterTransactionManager")
    public InvoiceResponse approveInvoice(Long id) {
        Invoice invoice = invoiceRepository.findById(id)
                .orElseThrow(() -> new BusinessException("Hóa đơn không tồn tại", HttpStatus.NOT_FOUND, "INVOICE_NOT_FOUND"));

        if (!"PENDING".equalsIgnoreCase(invoice.getStatus())) {
            throw new BusinessException("Chỉ có thể duyệt hóa đơn ở trạng thái PENDING", HttpStatus.BAD_REQUEST, "INVALID_INVOICE_STATE");
        }

        Invoice saved = completePaidInvoice(id, "BANK_TRANSFER", null, "Manual approval by admin");

        TenantInfo tenant = tenantRepository.findById(saved.getTenantId()).orElse(null);
        SubscriptionPlan plan = null;
        if (saved.getSubscriptionId() != null) {
            TenantSubscription sub = subscriptionRepository.findById(saved.getSubscriptionId()).orElse(null);
            if (sub != null) {
                plan = planRepository.findById(sub.getPlanId()).orElse(null);
            }
        }

        InvoiceResponse response = InvoiceResponse.from(saved, tenant, plan);
        List<InvoiceLineItem> items = invoiceLineItemRepository.findByInvoiceId(saved.getId());
        response.setLineItems(items.stream().map(InvoiceLineItemResponse::from).toList());
        return response;
    }

    @Transactional(readOnly = true, transactionManager = "masterTransactionManager")
    public InvoiceStatusResponse getPublicInvoiceStatus(Long invoiceId) {
        Invoice invoice = invoiceRepository.findById(invoiceId)
                .orElseThrow(() -> new BusinessException("Hóa đơn không tồn tại: " + invoiceId, HttpStatus.NOT_FOUND, "INVOICE_NOT_FOUND"));

        TenantInfo tenant = tenantRepository.findById(invoice.getTenantId()).orElse(null);

        return new InvoiceStatusResponse(
                invoice.getId(),
                invoice.getInvoiceNumber(),
                invoice.getStatus(),
                invoice.getAmount(),
                invoice.getPaymentGateway(),
                invoice.getPaidAt(),
                tenant != null ? tenant.getSubdomain() : null,
                tenant != null ? tenant.getStatus() : null
        );
    }

    @Transactional(readOnly = true, transactionManager = "masterTransactionManager")
    public CheckoutResponse getCheckoutOrder(Long invoiceId) {
        Invoice invoice = invoiceRepository.findById(invoiceId)
                .orElseThrow(() -> new BusinessException("Hóa đơn không tồn tại: " + invoiceId, HttpStatus.NOT_FOUND, "INVOICE_NOT_FOUND"));

        TenantInfo tenant = tenantRepository.findById(invoice.getTenantId()).orElse(null);
        SubscriptionPlan plan = null;
        if (invoice.getSubscriptionId() != null) {
            TenantSubscription sub = subscriptionRepository.findById(invoice.getSubscriptionId()).orElse(null);
            if (sub != null) {
                plan = planRepository.findById(sub.getPlanId()).orElse(null);
            }
        }
        return buildCheckoutResponse(invoice, tenant, plan);
    }

    @Transactional(readOnly = true, transactionManager = "masterTransactionManager")
    public CheckoutResponse getCheckoutOrderByInvoiceNumber(String invoiceNumber) {
        Invoice invoice = invoiceRepository.findByInvoiceNumber(invoiceNumber.trim())
                .orElseThrow(() -> new BusinessException("Hóa đơn không tồn tại: " + invoiceNumber, HttpStatus.NOT_FOUND, "INVOICE_NOT_FOUND"));

        TenantInfo tenant = tenantRepository.findById(invoice.getTenantId()).orElse(null);
        SubscriptionPlan plan = null;
        if (invoice.getSubscriptionId() != null) {
            TenantSubscription sub = subscriptionRepository.findById(invoice.getSubscriptionId()).orElse(null);
            if (sub != null) {
                plan = planRepository.findById(sub.getPlanId()).orElse(null);
            }
        }
        return buildCheckoutResponse(invoice, tenant, plan);
    }

    public CheckoutResponse buildCheckoutResponse(Invoice invoice, TenantInfo tenant, SubscriptionPlan plan) {
        Integer resolvedQuantity = null;
        if (invoice != null && invoice.getId() != null) {
            List<InvoiceLineItem> items = invoiceLineItemRepository.findByInvoiceId(invoice.getId());
            if (items != null) {
                resolvedQuantity = items.stream()
                        .filter(item -> item.getQuantity() != null && item.getQuantity() > 0)
                        .map(InvoiceLineItem::getQuantity)
                        .findFirst()
                        .orElse(null);
            }
        }
        CheckoutResponse response = toCheckoutResponse(invoice, tenant, plan, getPlatformProperties());
        if (resolvedQuantity != null) {
            response.setQuantity(resolvedQuantity);
        }
        return response;
    }

    public static CheckoutResponse toCheckoutResponse(Invoice invoice, TenantInfo tenant, SubscriptionPlan plan) {
        return toCheckoutResponse(invoice, tenant, plan, new com.smarthire.config.PlatformProperties());
    }

    public static CheckoutResponse toCheckoutResponse(
            Invoice invoice,
            TenantInfo tenant,
            SubscriptionPlan plan,
            com.smarthire.config.PlatformProperties props) {
        com.smarthire.config.PlatformProperties safeProps = props != null ? props : new com.smarthire.config.PlatformProperties();
        com.smarthire.config.PlatformProperties.Payment.Bank bank = safeProps.getPayment().getBank();

        BigDecimal amountVnd = invoice.getAmount() != null ? invoice.getAmount() : BigDecimal.ZERO;
        String bankName = bank.getName();
        String bankBranch = bank.getBranch();
        String accountNumber = bank.getAccountNumber();
        String accountName = bank.getAccountName();
        String transferSyntax = "SH " + invoice.getInvoiceNumber();
        String qrUrl = bank.buildVietQrUrl(amountVnd, transferSyntax);

        String planName = plan != null ? plan.getName() : "Gói dịch vụ";
        String planCode = plan != null ? plan.getCode() : "CUSTOM";

        int quantity = 1;
        if (invoice.getBillingPeriodStart() != null && invoice.getBillingPeriodEnd() != null) {
            long days = java.time.temporal.ChronoUnit.DAYS.between(invoice.getBillingPeriodStart(), invoice.getBillingPeriodEnd());
            if (days > 0) {
                quantity = Math.max(1, (int) Math.round(days / 365.0));
            }
        }

        String taxCode = StringUtils.hasText(invoice.getBillingTaxCode())
                ? invoice.getBillingTaxCode()
                : (tenant != null ? tenant.getTaxCode() : null);
        String companyLegalName = StringUtils.hasText(invoice.getBillingLegalName())
                ? invoice.getBillingLegalName()
                : (tenant != null ? tenant.getCompanyLegalName() : null);
        String billingAddress = StringUtils.hasText(invoice.getBillingAddress())
                ? invoice.getBillingAddress()
                : (tenant != null ? tenant.getBillingAddress() : null);

        return CheckoutResponse.builder()
                .invoiceId(invoice.getId())
                .invoiceNumber(invoice.getInvoiceNumber())
                .tenantId(tenant != null ? tenant.getId() : null)
                .tenantCode(tenant != null ? tenant.getCode() : null)
                .subdomain(tenant != null ? tenant.getSubdomain() : null)
                .workspaceName(tenant != null ? tenant.getName() : null)
                .adminFullName(tenant != null ? tenant.getContactName() : null)
                .adminEmail(tenant != null ? tenant.getContactEmail() : null)
                .adminPhone(tenant != null ? tenant.getContactPhone() : null)
                .taxCode(taxCode)
                .companyLegalName(companyLegalName)
                .billingAddress(billingAddress)
                .quantity(quantity)
                .planName(planName)
                .planCode(planCode)
                .billingCycle("YEARLY")
                .amountVnd(amountVnd)
                .currency(StringUtils.hasText(invoice.getCurrency()) ? invoice.getCurrency() : "VND")
                .status(invoice.getStatus())
                .bankName(bankName)
                .bankBranch(bankBranch)
                .accountNumber(accountNumber)
                .accountName(accountName)
                .transferSyntax(transferSyntax)
                .qrUrl(qrUrl)
                .termsAccepted(invoice.isTermsAccepted())
                .termsVersion(invoice.getTermsVersion())
                .termsAcceptedAt(invoice.getTermsAcceptedAt())
                .createdAt(invoice.getCreatedAt())
                .build();
    }

    @Transactional(readOnly = true, transactionManager = "masterTransactionManager")
    public List<PublicOrderLookupResponse> lookupOrders(String rawQuery) {
        if (!StringUtils.hasText(rawQuery)) {
            return List.of();
        }
        String query = rawQuery.trim();
        List<Invoice> matchingInvoices = new java.util.ArrayList<>();

        if (query.contains("@")) {
            List<TenantInfo> tenants = tenantRepository.findByEmailIgnoreCase(query);
            if (!tenants.isEmpty()) {
                List<Long> tenantIds = tenants.stream().map(TenantInfo::getId).toList();
                matchingInvoices.addAll(invoiceRepository.findByTenantIdInOrderByCreatedAtDesc(tenantIds));
            }
        } else {
            String cleanInvoiceNum = query.replace("SH ", "").trim();
            invoiceRepository.findByInvoiceNumber(cleanInvoiceNum).ifPresent(matchingInvoices::add);

            if (matchingInvoices.isEmpty()) {
                tenantRepository.findBySubdomain(query.toLowerCase()).ifPresent(t -> {
                    matchingInvoices.addAll(invoiceRepository.findByTenantIdOrderByCreatedAtDesc(t.getId()));
                });
            }
        }

        matchingInvoices.sort((a, b) -> {
            if (a.getCreatedAt() == null || b.getCreatedAt() == null) return 0;
            return b.getCreatedAt().compareTo(a.getCreatedAt());
        });

        Map<Long, TenantInfo> tenantMap = tenantRepository.findAllById(
                matchingInvoices.stream().map(Invoice::getTenantId).filter(java.util.Objects::nonNull).distinct().toList()
        ).stream().collect(Collectors.toMap(TenantInfo::getId, Function.identity(), (a, b) -> a));

        Map<Long, TenantSubscription> subMap = subscriptionRepository.findAllById(
                matchingInvoices.stream().map(Invoice::getSubscriptionId).filter(java.util.Objects::nonNull).distinct().toList()
        ).stream().collect(Collectors.toMap(TenantSubscription::getId, Function.identity(), (a, b) -> a));

        Map<Long, SubscriptionPlan> planMap = planRepository.findAll().stream()
                .collect(Collectors.toMap(SubscriptionPlan::getId, Function.identity(), (a, b) -> a));

        com.smarthire.config.PlatformProperties.Payment.Bank bank = getPlatformProperties().getPayment().getBank();
        String bankName = bank.getName();
        String bankBranch = bank.getBranch();
        String accountNumber = bank.getAccountNumber();
        String accountName = bank.getAccountName();

        return matchingInvoices.stream().map(inv -> {
            TenantInfo tenant = tenantMap.get(inv.getTenantId());
            TenantSubscription sub = inv.getSubscriptionId() != null ? subMap.get(inv.getSubscriptionId()) : null;
            SubscriptionPlan plan = sub != null ? planMap.get(sub.getPlanId()) : null;

            String planName = sub != null && StringUtils.hasText(sub.getPlanNameSnapshot())
                    ? sub.getPlanNameSnapshot()
                    : (plan != null ? plan.getName() : "Gói dịch vụ");
            String planCode = sub != null && StringUtils.hasText(sub.getPlanCodeSnapshot())
                    ? sub.getPlanCodeSnapshot()
                    : (plan != null ? plan.getCode() : "CUSTOM");

            BigDecimal amountVnd = inv.getAmount() != null ? inv.getAmount() : BigDecimal.ZERO;
            String transferSyntax = "SH " + inv.getInvoiceNumber();
            String qrUrl = bank.buildVietQrUrl(amountVnd, transferSyntax);

            boolean canPay = "PENDING".equalsIgnoreCase(inv.getStatus());

            return PublicOrderLookupResponse.builder()
                    .invoiceId(inv.getId())
                    .invoiceNumber(inv.getInvoiceNumber())
                    .tenantId(tenant != null ? tenant.getId() : null)
                    .tenantCode(tenant != null ? tenant.getCode() : null)
                    .subdomain(tenant != null ? tenant.getSubdomain() : null)
                    .workspaceName(tenant != null ? tenant.getName() : null)
                    .adminFullName(tenant != null ? tenant.getContactName() : null)
                    .adminEmail(tenant != null ? tenant.getContactEmail() : null)
                    .adminPhone(tenant != null ? tenant.getContactPhone() : null)
                    .planCode(planCode)
                    .planName(planName)
                    .billingCycle("YEARLY")
                    .amountVnd(amountVnd)
                    .currency(StringUtils.hasText(inv.getCurrency()) ? inv.getCurrency() : "VND")
                    .status(inv.getStatus())
                    .createdAt(inv.getCreatedAt())
                    .dueDate(inv.getDueDate())
                    .paidAt(inv.getPaidAt())
                    .bankName(bankName)
                    .bankBranch(bankBranch)
                    .accountNumber(accountNumber)
                    .accountName(accountName)
                    .transferSyntax(transferSyntax)
                    .qrUrl(qrUrl)
                    .canPay(canPay)
                    .build();
        }).toList();
    }

    /**
     * Tự động quét và hủy các đơn hàng thanh toán quá hạn 7 ngày, đồng thời giải phóng subdomain
     * để người dùng khác có thể đăng ký sử dụng.
     * Áp dụng cho các tenant ở trạng thái PENDING_PAYMENT / FAILED (chưa khởi tạo database vật lý).
     *
     * @return Số lượng đơn hàng / tenant đã xử lý giải phóng.
     */
    @Scheduled(cron = "${app.billing.unpaid-cleanup-cron:0 0 * * * *}")
    @Transactional(transactionManager = "masterTransactionManager")
    public int cleanupExpiredUnpaidOrders() {
        LocalDateTime now = LocalDateTime.now();
        LocalDateTime cutoff = now.minusDays(7);
        List<Invoice> expiredInvoices = invoiceRepository.findExpiredPendingInvoices(now, cutoff);
        if (expiredInvoices == null || expiredInvoices.isEmpty()) {
            return 0;
        }

        log.info("Bắt đầu quét dọn dẹp đơn hàng quá hạn 7 ngày. Tìm thấy {} hóa đơn PENDING cần kiểm tra.", expiredInvoices.size());
        int processedCount = 0;

        for (Invoice invoice : expiredInvoices) {
            try {
                // 1. Cập nhật hóa đơn sang CANCELLED
                invoice.setStatus("CANCELLED");
                String cancelNote = "[Tự động hủy] Đơn hàng quá hạn thanh toán 7 ngày (hạn: " + invoice.getDueDate() + "). Subdomain đã được giải phóng.";
                invoice.setNotes(StringUtils.hasText(invoice.getNotes()) ? invoice.getNotes() + " | " + cancelNote : cancelNote);
                invoiceRepository.save(invoice);

                // 2. Hủy subscription nếu đang ở trạng thái PENDING
                if (invoice.getSubscriptionId() != null) {
                    subscriptionRepository.findById(invoice.getSubscriptionId()).ifPresent(sub -> {
                        if ("PENDING".equalsIgnoreCase(sub.getStatus())) {
                            sub.setStatus("CANCELED");
                            sub.setCanceledAt(now);
                            sub.setCancelReason("EXPIRED_UNPAID_7_DAYS");
                            subscriptionRepository.save(sub);
                        }
                    });
                } else if (invoice.getTenantId() != null) {
                    subscriptionRepository.findFirstByTenantIdAndStatusOrderByCreatedAtDesc(invoice.getTenantId(), "PENDING").ifPresent(sub -> {
                        sub.setStatus("CANCELED");
                        sub.setCanceledAt(now);
                        sub.setCancelReason("EXPIRED_UNPAID_7_DAYS");
                        subscriptionRepository.save(sub);
                    });
                }

                // 3. Giải phóng Subdomain, Code và DbName cho Tenant chưa thanh toán (PENDING_PAYMENT / FAILED)
                if (invoice.getTenantId() != null) {
                    TenantInfo tenant = tenantRepository.findById(invoice.getTenantId()).orElse(null);
                    if (tenant != null && ("PENDING_PAYMENT".equalsIgnoreCase(tenant.getStatus()) || "FAILED".equalsIgnoreCase(tenant.getStatus()))) {
                        String oldSubdomain = tenant.getSubdomain();
                        String oldCode = tenant.getCode();

                        // Chỉ đổi tên giải phóng nếu chưa được giải phóng trước đó
                        if (oldSubdomain != null && !oldSubdomain.startsWith("released_")) {
                            Long tId = tenant.getId();
                            String prefix = "released_" + tId + "_";

                            String releasedSubdomain = prefix + oldSubdomain;
                            if (releasedSubdomain.length() > 128) {
                                releasedSubdomain = releasedSubdomain.substring(0, 128);
                            }

                            String releasedCode = prefix + oldCode;
                            if (releasedCode.length() > 64) {
                                releasedCode = releasedCode.substring(0, 64);
                            }

                            String safeOldCode = (oldCode != null && oldCode.length() > 30) ? oldCode.substring(0, 30) : (oldCode != null ? oldCode : "t");
                            String releasedDbName = "smarthire_tenant_released_" + tId + "_" + safeOldCode;
                            if (releasedDbName.length() > 128) {
                                releasedDbName = releasedDbName.substring(0, 128);
                            }

                            tenant.setSubdomain(releasedSubdomain);
                            tenant.setCode(releasedCode);
                            tenant.setDbName(releasedDbName);
                            tenant.setStatus("CANCELLED");
                            tenant.setDeleted(true);
                            tenant.setDeletedAt(now);
                            tenantRepository.save(tenant);

                            log.info("Đã giải phóng subdomain '{}' và hủy tenant ID={} (code: '{}') do đơn hàng #{} quá hạn 7 ngày.",
                                    oldSubdomain, tId, oldCode, invoice.getInvoiceNumber());
                        }
                    }
                }

                processedCount++;
            } catch (Exception ex) {
                log.error("Lỗi khi xử lý hủy đơn hàng quá hạn cho invoice #{}: {}", invoice.getInvoiceNumber(), ex.getMessage(), ex);
            }
        }

        log.info("Hoàn thành quét dọn dẹp đơn hàng quá hạn 7 ngày: Đã xử lý {} hóa đơn.", processedCount);
        return processedCount;
    }

    private String generateInvoiceNumber() {
        String yearMonth = LocalDateTime.now().format(DateTimeFormatter.ofPattern("yyyyMM"));
        int rand = ThreadLocalRandom.current().nextInt(1000, 9999);
        return "INV-" + yearMonth + "-" + rand;
    }
}
