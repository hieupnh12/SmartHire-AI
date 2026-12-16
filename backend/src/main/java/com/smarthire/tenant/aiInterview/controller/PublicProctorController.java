package com.smarthire.tenant.aiInterview.controller;

import com.smarthire.common.api.ApiResponse;
import com.smarthire.common.exception.BusinessException;
import com.smarthire.multitenancy.context.TenantContext;
import com.smarthire.tenant.aiInterview.realtime.ProctorTokenService;
import com.smarthire.tenant.aiInterview.realtime.ProctorTokenService.Role;
import com.smarthire.tenant.aiInterview.service.AiInterviewService;
import com.smarthire.tenant.assessment.service.SubmissionService;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import java.util.Map;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

/** Public phone-camera endpoints authenticated via signed proctor token (no user login required). */
@RestController
@RequestMapping("/api/v1/public/proctor")
@Tag(name = "Public Proctor Camera")
public class PublicProctorController {

    private final ProctorTokenService tokens;
    private final AiInterviewService aiInterviewService;
    private SubmissionService submissionService;

    public PublicProctorController(ProctorTokenService tokens, AiInterviewService aiInterviewService) {
        this.tokens = tokens;
        this.aiInterviewService = aiInterviewService;
    }

    @Autowired(required = false)
    public void setSubmissionService(SubmissionService submissionService) {
        this.submissionService = submissionService;
    }

    @GetMapping("/{id}/info")
    @Operation(summary = "Get basic session info for phone proctor camera page")
    public ApiResponse<Map<String, Object>> info(@PathVariable long id, @RequestParam String token) {
        var identity = requireCandidateToken(id, token);
        String previous = TenantContext.getCurrentTenant();
        try {
            TenantContext.setCurrentTenant(identity.tenantId());
            if (identity.isAssessment() && submissionService != null) {
                return ApiResponse.ok(submissionService.publicProctorInfo(id));
            }
            return ApiResponse.ok(aiInterviewService.publicProctorInfo(id));
        } finally {
            restoreTenant(previous);
        }
    }

    @PostMapping("/{id}/ready")
    @Operation(summary = "Signal from phone camera page that candidate has set up camera angle")
    public ApiResponse<Void> ready(@PathVariable long id, @RequestParam String token) {
        var identity = requireCandidateToken(id, token);
        String previous = TenantContext.getCurrentTenant();
        try {
            TenantContext.setCurrentTenant(identity.tenantId());
            if (identity.isAssessment() && submissionService != null) {
                submissionService.signalProctorCandidateReadyByToken(id);
            } else {
                aiInterviewService.signalProctorCandidateReadyByToken(id);
            }
            return ApiResponse.ok(null);
        } finally {
            restoreTenant(previous);
        }
    }

    private ProctorTokenService.ProctorIdentity requireCandidateToken(long id, String token) {
        var identity = tokens.verify(token);
        if (identity == null || identity.role() != Role.CANDIDATE || identity.interviewId() != id) {
            throw new BusinessException("Invalid or expired proctor camera link", HttpStatus.UNAUTHORIZED, "PROCTOR_TOKEN_INVALID");
        }
        return identity;
    }

    private static void restoreTenant(String previous) {
        if (previous != null) TenantContext.setCurrentTenant(previous);
        else TenantContext.clear();
    }
}
