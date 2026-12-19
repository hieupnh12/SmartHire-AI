package com.smarthire.tenant.assessment.controller;

import com.smarthire.common.api.ApiResponse;
import com.smarthire.tenant.assessment.service.AssessmentService;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import java.util.Map;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestParam;
import jakarta.validation.Valid;
import com.smarthire.tenant.assessment.dto.request.CreateManualTestRequest;
import com.smarthire.tenant.assessment.dto.request.JobTestRequest;
import com.smarthire.tenant.assessment.dto.response.JobTestResponse;
import com.smarthire.tenant.assessment.dto.response.JobTestPage;
import com.smarthire.tenant.assessment.dto.request.SendAssessmentRequest;
import com.smarthire.tenant.assessment.dto.response.SendAssessmentResponse;
import com.smarthire.tenant.assessment.service.AssessmentInvitationService;

@RestController
@RequestMapping("/api/v1/assessments")
@Tag(name = "Technical Assessment")
public class AssessmentController {

    private final AssessmentService assessmentService;
    private final AssessmentInvitationService invitationService;

    public AssessmentController(AssessmentService assessmentService, AssessmentInvitationService invitationService) {
        this.assessmentService = assessmentService;
        this.invitationService = invitationService;
    }

    @PostMapping("/create_draft_test")
    @Operation(summary = "Create a draft JobTest (staff only)",
            description = "Requires a staff JWT and its matching tenant. Does not create questions or candidate submissions.")
    public ResponseEntity<ApiResponse<JobTestResponse>> create(@Valid @RequestBody JobTestRequest request) {
        return ResponseEntity.status(201).body(ApiResponse.ok(assessmentService.create(request)));
    }

    @PostMapping("/create_manual_test")
    @Operation(summary = "Create a manual JobTest with chosen questions from question bank (staff only)")
    public ResponseEntity<ApiResponse<JobTestResponse>> createManual(@Valid @RequestBody CreateManualTestRequest request) {
        return ResponseEntity.status(201).body(ApiResponse.ok(assessmentService.createManual(request)));
    }

    @GetMapping("/list_tenant_tests")
    @Operation(summary = "List JobTests in tenant (staff only)",
            description = "Newest first. Zero-based page; size limited to 1-100.")
    public ApiResponse<JobTestPage> list(
            @RequestParam(required = false) Long jobId,
            @RequestParam(defaultValue = "0") int page,
            @RequestParam(defaultValue = "20") int size) {
        return ApiResponse.ok(assessmentService.list(jobId, page, size));
    }

    @GetMapping("/get_test_metadata/{id}")
    @Operation(summary = "Get JobTest metadata by id (staff only)")
    public ApiResponse<JobTestResponse> get(@PathVariable long id) {
        return ApiResponse.ok(assessmentService.get(id));
    }

    @PutMapping("/update_draft_test/{id}")
    @Operation(summary = "Update draft JobTest metadata (staff only)",
            description = "The jobId must remain unchanged. Published or archived tests return 409.")
    public ApiResponse<JobTestResponse> update(@PathVariable long id, @Valid @RequestBody JobTestRequest request) {
        return ApiResponse.ok(assessmentService.update(id, request));
    }

    @PostMapping("/{testId}/send_assessment")
    @Operation(summary = "Send a published JobTest to one application (staff only)",
            description = "Application must belong to the test job, have a PASSED AI interview and be in INTERVIEW or ASSESSMENT. "
                    + "Moves INTERVIEW to ASSESSMENT with status history, then sends an in-app notification and email. "
                    + "Resending is allowed until the candidate completes the test (409 ASSESSMENT_ALREADY_COMPLETED).")
    public ApiResponse<SendAssessmentResponse> send(@PathVariable long testId, @Valid @RequestBody SendAssessmentRequest request) {
        return ApiResponse.ok(invitationService.send(testId, request));
    }

    @PostMapping("/{testId}/assign-to-application/{applicationId}")
    @Operation(summary = "Assign a published template test to one application (staff only)",
            description = "Clones a published template test or sends existing assignment. Moves application to ASSESSMENT.")
    public ApiResponse<SendAssessmentResponse> assignToApplication(
            @PathVariable long testId,
            @PathVariable long applicationId,
            @RequestParam(required = false) String displayTimeNote) {
        return ApiResponse.ok(invitationService.assignToApplication(testId, applicationId, displayTimeNote));
    }

    @GetMapping("/health")
    @Operation(summary = "Assessment module health check")
    public ResponseEntity<ApiResponse<Map<String, String>>> health() {
        return ResponseEntity.ok(ApiResponse.ok(assessmentService.health()));
    }
}
