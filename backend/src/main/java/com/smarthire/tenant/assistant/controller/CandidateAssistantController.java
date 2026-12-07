package com.smarthire.tenant.assistant.controller;

import com.smarthire.common.api.ApiResponse;
import com.smarthire.common.exception.BusinessException;
import com.smarthire.domain.tenant.entity.Candidate;
import com.smarthire.master.assistant.dto.AssistantLiveTicketRequest;
import com.smarthire.master.assistant.dto.AssistantLiveTicketResponse;
import com.smarthire.master.assistant.dto.AssistantStatusResponse;
import com.smarthire.master.assistant.service.MasterAssistantLiveConfigService;
import com.smarthire.multitenancy.context.TenantContext;
import com.smarthire.tenant.assistant.realtime.CandidateAssistantLiveTickets;
import com.smarthire.tenant.cv.service.CvAccess;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/api/v1/candidate/assistant")
@RequiredArgsConstructor
@Tag(name = "Candidate AI Assistant", description = "Live Voice AI Guide & Navigation Assistant for Candidates")
public class CandidateAssistantController {

    private final MasterAssistantLiveConfigService liveConfigService;
    private final CandidateAssistantLiveTickets liveTickets;
    private final CvAccess access;

    @GetMapping("/status")
    @Operation(summary = "Check Candidate Live Voice AI Assistant status")
    public ResponseEntity<ApiResponse<AssistantStatusResponse>> getStatus() {
        return ResponseEntity.ok(ApiResponse.ok("Assistant status fetched", liveConfigService.getStatus()));
    }

    @PostMapping("/live-ticket")
    @Operation(summary = "Issue one-time WebSocket ticket for Candidate Live Voice Assistant")
    public ResponseEntity<ApiResponse<AssistantLiveTicketResponse>> issueLiveTicket(
            @Valid @RequestBody(required = false) AssistantLiveTicketRequest request
    ) {
        if (!access.candidate()) {
            throw new BusinessException("Chỉ tài khoản ứng viên mới sử dụng được trợ lý này", HttpStatus.FORBIDDEN, "CANDIDATE_ONLY");
        }
        String tenantId = TenantContext.getCurrentTenant();
        if (tenantId == null || tenantId.isBlank() || "smarthire_master".equals(tenantId)) {
            throw new BusinessException("Không xác định được doanh nghiệp", HttpStatus.BAD_REQUEST, "TENANT_REQUIRED");
        }

        Candidate candidate = access.candidateActor();
        var resolved = liveConfigService.resolveRequiredLiveConfig();
        String pagePath = request != null ? request.pagePath() : "/career";
        String locale = request != null ? request.locale() : "vi";
        String ticket = liveTickets.issue(tenantId, candidate.getId(), candidate.getFullName(), pagePath, locale);

        var response = new AssistantLiveTicketResponse(
                ticket,
                "/ws/candidate-assistant-live",
                resolved.modelName(),
                CandidateAssistantLiveTickets.TICKET_TTL_SECONDS
        );
        return ResponseEntity.ok(ApiResponse.ok("Candidate live voice ticket issued", response));
    }
}
