package com.smarthire.master.assistant.controller;

import com.smarthire.common.api.ApiResponse;
import com.smarthire.master.assistant.dto.AssistantLiveTicketRequest;
import com.smarthire.master.assistant.dto.AssistantLiveTicketResponse;
import com.smarthire.master.assistant.dto.AssistantStatusResponse;
import com.smarthire.master.assistant.realtime.MasterAssistantLiveTickets;
import com.smarthire.master.assistant.service.MasterAssistantLiveConfigService;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/api/v1/master/assistant")
@RequiredArgsConstructor
@Tag(name = "Master Platform AI Assistant", description = "Live Voice AI Operations Assistant for Platform Administrators")
public class MasterAssistantController {

    private final MasterAssistantLiveConfigService liveConfigService;
    private final MasterAssistantLiveTickets liveTickets;

    @GetMapping("/status")
    @Operation(summary = "Check Live Voice AI Assistant status", description = "Checks whether an active Gemini API key is configured in Master DB.")
    public ResponseEntity<ApiResponse<AssistantStatusResponse>> getStatus() {
        return ResponseEntity.ok(ApiResponse.ok("Assistant status fetched", liveConfigService.getStatus()));
    }

    @PostMapping("/live-ticket")
    @Operation(summary = "Issue one-time WebSocket ticket for Live Voice", description = "Issues a 60-second Redis ticket to establish a bidirectional Gemini Live Voice WebSocket session.")
    public ResponseEntity<ApiResponse<AssistantLiveTicketResponse>> issueLiveTicket(
            @Valid @RequestBody(required = false) AssistantLiveTicketRequest request
    ) {
        var resolved = liveConfigService.resolveRequiredLiveConfig();
        String pagePath = request != null ? request.pagePath() : "/admin/dashboard";
        String locale = request != null ? request.locale() : "vi";
        String ticket = liveTickets.issue(pagePath, locale);

        var response = new AssistantLiveTicketResponse(
                ticket,
                "/ws/master-assistant-live",
                resolved.modelName(),
                MasterAssistantLiveTickets.TICKET_TTL_SECONDS
        );
        return ResponseEntity.ok(ApiResponse.ok("Live voice ticket issued", response));
    }
}
