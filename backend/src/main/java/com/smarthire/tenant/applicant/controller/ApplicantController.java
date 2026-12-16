package com.smarthire.tenant.applicant.controller;

import com.smarthire.common.api.ApiResponse;
import com.smarthire.domain.enums.ApplicationStatus;
import com.smarthire.tenant.applicant.dto.ApplicantModels.ApplicationDetail;
import com.smarthire.tenant.applicant.dto.ApplicantModels.ApplicationSummary;
import com.smarthire.tenant.applicant.dto.ApplicantModels.CandidateEvaluationView;
import com.smarthire.tenant.applicant.dto.ApplicantModels.CvScreeningDecisionRequest;
import com.smarthire.tenant.applicant.dto.ApplicantModels.HistoryView;
import com.smarthire.tenant.applicant.dto.ApplicantModels.ManualCreateRequest;
import com.smarthire.tenant.applicant.dto.ApplicantModels.PageResult;
import com.smarthire.tenant.applicant.dto.ApplicantModels.PatchRequest;
import com.smarthire.tenant.applicant.dto.ApplicantModels.StatusRequest;
import com.smarthire.tenant.applicant.dto.ApplicantModels.WithdrawRequest;
import com.smarthire.tenant.applicant.service.ApplicantService;
import com.smarthire.tenant.applicant.service.CandidateEvaluationService;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.Valid;
import java.util.List;
import java.util.Map;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PatchMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/v1")
@Tag(name = "Applicant Management")
public class ApplicantController {
    private final ApplicantService applicants;
    private final CandidateEvaluationService evaluations;

    public ApplicantController(ApplicantService applicants, CandidateEvaluationService evaluations) {
        this.applicants = applicants;
        this.evaluations = evaluations;
    }

    @GetMapping("/applications/health")
    @Operation(summary = "Applicant Management module health")
    public ResponseEntity<ApiResponse<Map<String, String>>> health() {
        return ResponseEntity.ok(ApiResponse.ok(applicants.health()));
    }

    @GetMapping("/applications/me")
    @Operation(summary = "List applications of the current candidate")
    public ApiResponse<List<ApplicationSummary>> mine() {
        return ApiResponse.ok(applicants.mine());
    }

    @GetMapping("/applications")
    @Operation(summary = "List applications visible to the current staff member")
    public ApiResponse<PageResult<ApplicationSummary>> listVisible(
            @RequestParam(required = false) Long jobId,
            @RequestParam(required = false) String q,
            @RequestParam(required = false) ApplicationStatus status,
            @RequestParam(required = false) String source,
            @RequestParam(defaultValue = "false") boolean archived,
            @RequestParam(defaultValue = "0") int page,
            @RequestParam(defaultValue = "20") int size) {
        return ApiResponse.ok(applicants.listVisible(jobId, q, status, source, archived, page, size));
    }

    @GetMapping("/jobs/{jobId}/applications")
    @Operation(summary = "Search applications for a job")
    public ApiResponse<PageResult<ApplicationSummary>> list(
            @PathVariable long jobId,
            @RequestParam(required = false) String q,
            @RequestParam(required = false) ApplicationStatus status,
            @RequestParam(required = false) String source,
            @RequestParam(defaultValue = "false") boolean archived,
            @RequestParam(defaultValue = "false") boolean includeWithdrawn,
            @RequestParam(defaultValue = "0") int page,
            @RequestParam(defaultValue = "20") int size) {
        return ApiResponse.ok(applicants.list(jobId, q, status, source, archived, includeWithdrawn, page, size));
    }

    @GetMapping("/jobs/{jobId}/applications/status-counts")
    @Operation(summary = "Get application counts grouped by status for a job")
    public ApiResponse<Map<String, Long>> statusCounts(@PathVariable long jobId) {
        return ApiResponse.ok(applicants.statusCounts(jobId));
    }

    @PostMapping("/jobs/{jobId}/applications")
    @Operation(summary = "Candidate apply to a published job")
    public ApiResponse<ApplicationSummary> apply(
            @PathVariable long jobId,
            @RequestBody(required = false) Map<String, String> body) {
        String source = body == null ? null : body.get("source");
        String referral = body == null ? null : body.get("referralCode");
        Long cvId = parseLong(body == null ? null : body.get("cvId"));
        return ApiResponse.ok(applicants.apply(jobId, source, referral, cvId));
    }

    @PostMapping("/jobs/{jobId}/applications/manual")
    @Operation(summary = "Recruiter creates a candidate application")
    public ApiResponse<ApplicationSummary> createManual(
            @PathVariable long jobId,
            @Valid @RequestBody ManualCreateRequest body) {
        return ApiResponse.ok(applicants.createManual(jobId, body));
    }

    @GetMapping("/applications/{id}")
    @Operation(summary = "Application detail, CV versions and profile")
    public ApiResponse<ApplicationDetail> get(@PathVariable long id) {
        return ApiResponse.ok(applicants.get(id));
    }

    @GetMapping("/applications/{id}/evaluation")
    @Operation(summary = "Evaluation reasons per round for the owning candidate",
            description = "Candidate only. CV score vs. threshold with AI explanation, candidate learning advice, and matched/missing skills; every AI interview"
                    + " attempt and assessment submission (newest first) with score, pass mark and outcome. AI interview attempts add"
                    + " summary/strengths/weaknesses and criterion scores when available. No per-question detail or internal weights.")
    public ApiResponse<CandidateEvaluationView> evaluation(@PathVariable long id) {
        return ApiResponse.ok(evaluations.evaluation(id));
    }

    @PatchMapping("/applications/{id}")
    @Operation(summary = "Update notes, tags, assignee, source")
    public ApiResponse<ApplicationDetail> patch(@PathVariable long id, @RequestBody PatchRequest body) {
        return ApiResponse.ok(applicants.patch(id, body));
    }

    @PostMapping("/applications/{id}/status")
    @Operation(summary = "Change application status")
    public ApiResponse<ApplicationDetail> status(@PathVariable long id, @RequestBody StatusRequest body) {
        return ApiResponse.ok(applicants.changeStatus(id, body.status(), body.note()));
    }

    @PostMapping("/applications/{id}/cv-screening-decision")
    @Operation(summary = "Recruiter decides whether the application passes the CV screening round",
            description = "Used by MANUAL screening jobs (AI only scores). passed=true moves the application to ASSESSMENT "
                    + "and triggers automatic assessment generation if configured; passed=false rejects it (final). Only NEW/IN_REVIEW applications.")
    public ApiResponse<ApplicationDetail> cvScreeningDecision(
            @PathVariable long id, @Valid @RequestBody CvScreeningDecisionRequest body) {
        return ApiResponse.ok(applicants.decideCvScreening(id, body.passed(), body.note()));
    }

    @PostMapping("/applications/{id}/invite-ai-interview")
    @Operation(summary = "Recruiter invites applicant to AI Interview",
            description = "Moves application to INTERVIEW (when prerequisites for this job are met) and sends AI interview invitation.")
    public ApiResponse<ApplicationDetail> inviteAiInterview(@PathVariable long id) {
        return ApiResponse.ok(applicants.inviteAiInterview(id));
    }

    @PostMapping("/applications/{id}/start-workflow")
    @Operation(summary = "Start recruitment workflow from NEW when CV screening is skipped",
            description = "Moves a NEW application to the first active stage configured for its job.")
    public ApiResponse<ApplicationDetail> startWorkflow(@PathVariable long id) {
        return ApiResponse.ok(applicants.startWorkflow(id));
    }

    @PostMapping("/applications/{id}/reject")
    @Operation(summary = "Reject an application")
    public ApiResponse<ApplicationDetail> reject(@PathVariable long id, @RequestBody(required = false) StatusRequest body) {
        return ApiResponse.ok(applicants.reject(id, body == null ? null : body.note()));
    }

    @PostMapping("/applications/{id}/archive")
    @Operation(summary = "Archive an application")
    public ApiResponse<ApplicationDetail> archive(@PathVariable long id) {
        return ApiResponse.ok(applicants.archive(id));
    }

    @PostMapping("/applications/{id}/restore")
    @Operation(summary = "Restore an archived application", description = "Only un-archives; closed applications stay closed.")
    public ApiResponse<ApplicationDetail> restore(@PathVariable long id) {
        return ApiResponse.ok(applicants.restore(id));
    }

    @PostMapping("/applications/{id}/withdraw")
    @Operation(summary = "Candidate withdraws an application",
            description = "Allowed for any open, non-archived application, including after CV screening;"
                    + " HIRED/REJECTED/FAILED/WITHDRAWN or archived returns 409 APPLICATION_WITHDRAW_LOCKED. Optional reason (max 255 chars).")
    public ApiResponse<ApplicationDetail> withdraw(@PathVariable long id, @Valid @RequestBody(required = false) WithdrawRequest body) {
        return ApiResponse.ok(applicants.withdraw(id, body == null ? null : body.reason()));
    }

    @GetMapping("/applications/{id}/history")
    @Operation(summary = "Application status history")
    public ApiResponse<List<HistoryView>> history(@PathVariable long id) {
        return ApiResponse.ok(applicants.history(id));
    }

    private static Long parseLong(String value) {
        if (value == null || value.isBlank()) return null;
        try {
            return Long.parseLong(value.trim());
        } catch (NumberFormatException ex) {
            return null;
        }
    }
}
