package com.smarthire.tenant.aiInterview.controller;

import com.smarthire.common.api.ApiResponse;
import com.smarthire.domain.enums.AiInterviewStatus;
import com.smarthire.tenant.aiInterview.dto.request.AiQuestionRequest;
import com.smarthire.tenant.aiInterview.dto.request.CreateAiInterviewRequest;
import com.smarthire.tenant.aiInterview.dto.request.UpdateAiInterviewRequest;
import com.smarthire.tenant.aiInterview.dto.request.UpsertAiAnswerRequest;
import com.smarthire.tenant.aiInterview.dto.request.ProctorEventRequest;
import com.smarthire.tenant.aiInterview.dto.response.AiAnswerResponse;
import com.smarthire.tenant.aiInterview.dto.response.AiInterviewLogResponse;
import com.smarthire.tenant.aiInterview.dto.response.AiInterviewPage;
import com.smarthire.tenant.aiInterview.dto.response.AiInterviewResponse;
import com.smarthire.tenant.aiInterview.dto.response.AiQuestionResponse;
import com.smarthire.tenant.aiInterview.service.AiInterviewService;
import com.smarthire.tenant.aiInterview.service.AiInterviewVoiceService;
import com.smarthire.tenant.aiInterview.service.InterviewConversationService;
import com.smarthire.tenant.aiInterview.dto.request.AiInterviewConsentRequest;
import com.smarthire.tenant.aiInterview.dto.request.AiVoiceRecordingRequest;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.Valid;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/v1/ai-interviews")
@Tag(name = "AI Interview Sessions")
public class AiInterviewController {

    private final AiInterviewService aiInterviewService;
    private final AiInterviewVoiceService voiceService;
    @Autowired(required = false)
    private InterviewConversationService conversationService;

    public AiInterviewController(AiInterviewService aiInterviewService, AiInterviewVoiceService voiceService) {
        this.aiInterviewService = aiInterviewService; this.voiceService = voiceService;
    }

    public record SpeechPreviewRequest(
            @jakarta.validation.constraints.NotBlank @jakarta.validation.constraints.Size(max = 1500) String text,
            String language) {}

    @PostMapping("/speech-preview")
    @Operation(summary = "Preview AI interview Cloud TTS audio for staff configuration testing")
    public ResponseEntity<byte[]> speechPreview(@Valid @RequestBody SpeechPreviewRequest body) {
        if (conversationService == null) {
            throw new IllegalStateException("Conversation speech service is not available");
        }
        return ResponseEntity.ok()
                .contentType(MediaType.parseMediaType("audio/wav"))
                .header("Cache-Control", "no-store")
                .body(conversationService.previewSpeech(body.text(), body.language()));
    }

    @PostMapping
    @Operation(summary = "Create AI interview session (staff)")
    @com.smarthire.multitenancy.quota.RequireMeteredQuota(type = com.smarthire.multitenancy.quota.QuotaType.AI_VOICE_SECONDS, count = 0)
    public ResponseEntity<ApiResponse<AiInterviewResponse>> create(
            @Valid @RequestBody CreateAiInterviewRequest request) {
        return ResponseEntity.status(201).body(ApiResponse.ok(aiInterviewService.create(request)));
    }

    @GetMapping
    @Operation(summary = "List AI interview sessions (staff)")
    public ApiResponse<AiInterviewPage> list(
            @RequestParam(required = false) Long applicationId,
            @RequestParam(required = false) AiInterviewStatus status,
            @RequestParam(defaultValue = "0") int page,
            @RequestParam(defaultValue = "20") int size) {
        return ApiResponse.ok(aiInterviewService.list(applicationId, status, page, size));
    }

    @GetMapping("/{id}")
    @Operation(summary = "Get AI interview with questions/answers/feedback")
    public ApiResponse<AiInterviewResponse> get(@PathVariable long id) {
        return ApiResponse.ok(aiInterviewService.get(id));
    }

    @GetMapping("/me")
    @Operation(summary = "List AI interview invitations for the current candidate")
    public ApiResponse<java.util.List<AiInterviewResponse>> mine() {
        return ApiResponse.ok(aiInterviewService.mine());
    }

    @PostMapping("/applications/{applicationId}/start")
    @Operation(summary = "Request to begin the AI interview round of an owned application (candidate)",
            description = "Requires CV screening PASSED, AI interview enabled/available on the job and the application in"
                    + " the INTERVIEW round. Creates an attempt from the job snapshot and queues question generation."
                    + " A failed attempt can start another one only while retries and the deadline remain."
                    + " A provider failure retries the same attempt and does not consume an attempt.")
    @com.smarthire.multitenancy.quota.RequireMeteredQuota(type = com.smarthire.multitenancy.quota.QuotaType.AI_VOICE_SECONDS, count = 0)
    public ApiResponse<AiInterviewResponse> requestStart(@PathVariable long applicationId) {
        return ApiResponse.ok(aiInterviewService.requestStart(applicationId));
    }

    @GetMapping("/{id}/logs")
    @Operation(summary = "Activity log of every AI interview pipeline step (staff)")
    public ApiResponse<java.util.List<AiInterviewLogResponse>> logs(@PathVariable long id) {
        return ApiResponse.ok(aiInterviewService.logs(id));
    }

    @PostMapping("/{id}/start")
    @Operation(summary = "Start an owned interview with ready questions (candidate)",
            description = "Conversation sessions are admitted immediately with IN_PROGRESS and null startedAt/expiresAt."
                    + " A tenant-aware worker prepares the greeting, then starts the clock. Poll session details until startedAt is set."
                    + " Failed opening preparation can retry the same session without consuming another attempt.")
    @com.smarthire.multitenancy.quota.RequireMeteredQuota(type = com.smarthire.multitenancy.quota.QuotaType.AI_VOICE_SECONDS, count = 0)
    public ApiResponse<AiInterviewResponse> start(@PathVariable long id) {
        return ApiResponse.ok(aiInterviewService.start(id));
    }

    @PostMapping("/{id}/voice/consent")
    @Operation(summary = "Record the candidate's consent before a voice AI interview")
    @com.smarthire.multitenancy.quota.RequireMeteredQuota(type = com.smarthire.multitenancy.quota.QuotaType.AI_VOICE_SECONDS, count = 0)
    public ApiResponse<Void> consent(@PathVariable long id, @Valid @RequestBody AiInterviewConsentRequest request) {
        voiceService.consent(id, request); return ApiResponse.ok(null);
    }

    @PostMapping("/{id}/answers/{answerId}/recording")
    @Operation(summary = "Attach private voice recording metadata to an owned answer")
    public ApiResponse<Void> recording(@PathVariable long id, @PathVariable long answerId, @Valid @RequestBody AiVoiceRecordingRequest request) {
        voiceService.saveRecording(id, answerId, request); return ApiResponse.ok(null);
    }

    @PostMapping(value = "/{id}/questions/{questionId}/audio-answer", consumes = "multipart/form-data")
    @Operation(summary = "Submit a recorded answer and transcript (owning candidate)")
    @com.smarthire.multitenancy.quota.RequireMeteredQuota(type = com.smarthire.multitenancy.quota.QuotaType.AI_VOICE_SECONDS, count = 0)
    public ApiResponse<AiAnswerResponse> audioAnswer(@PathVariable long id, @PathVariable long questionId,
            @org.springframework.web.bind.annotation.RequestPart("file") org.springframework.web.multipart.MultipartFile file,
            @Valid @org.springframework.web.bind.annotation.RequestPart("answer") UpsertAiAnswerRequest answer) {
        return ApiResponse.ok(voiceService.submitAudio(id, questionId, file, answer));
    }
    @GetMapping("/{id}/answers/{answerId}/recording/info")
    @Operation(summary = "Recording metadata after completion (authorized recruiter)")
    public ApiResponse<AiInterviewVoiceService.RecordingInfo> recordingInfo(@PathVariable long id, @PathVariable long answerId) {
        return ApiResponse.ok(voiceService.recordingInfo(id, answerId));
    }
    @GetMapping("/{id}/answers/{answerId}/recording/audio")
    @Operation(summary = "Private audio after completion (authorized recruiter)")
    public ResponseEntity<byte[]> audio(@PathVariable long id, @PathVariable long answerId) {
        var file = voiceService.audio(id, answerId);
        return ResponseEntity.ok().header("Cache-Control", "no-store").header("Content-Disposition", "inline")
                .contentType(org.springframework.http.MediaType.parseMediaType(file.mimeType())).body(file.content());
    }

    @PostMapping("/{id}/questions/generate")
    @Operation(summary = "Queue real AI questions or retry failed generation (staff)")
    @com.smarthire.multitenancy.quota.RequireMeteredQuota(type = com.smarthire.multitenancy.quota.QuotaType.AI_VOICE_SECONDS, count = 0)
    public ApiResponse<AiInterviewResponse> generate(@PathVariable long id) {
        return ApiResponse.ok(aiInterviewService.generate(id));
    }

    @PostMapping("/{id}/questions/approve")
    @Operation(summary = "Approve questions and index key points into Vector DB / RAG (staff)")
    public ApiResponse<AiInterviewResponse> approveQuestions(@PathVariable long id) {
        return ApiResponse.ok(aiInterviewService.approveQuestions(id));
    }

    @PostMapping("/{id}/questions/unapprove")
    @Operation(summary = "Reopen questions for editing/regeneration (staff)")
    public ApiResponse<AiInterviewResponse> unapproveQuestions(@PathVariable long id) {
        return ApiResponse.ok(aiInterviewService.unapproveQuestions(id));
    }

    @PostMapping("/{id}/questions/{questionId}/regenerate")
    @Operation(summary = "Regenerate a single question using AI (staff)")
    @com.smarthire.multitenancy.quota.RequireMeteredQuota(type = com.smarthire.multitenancy.quota.QuotaType.AI_VOICE_SECONDS, count = 0)
    public ApiResponse<AiInterviewResponse> regenerateQuestion(
            @PathVariable long id,
            @PathVariable long questionId) {
        return ApiResponse.ok(aiInterviewService.regenerateQuestion(id, questionId));
    }

    @PostMapping("/{id}/score")
    @Operation(summary = "Retry a failed AI evaluation without creating another attempt (staff)")
    public ApiResponse<AiInterviewResponse> score(@PathVariable long id) {
        return ApiResponse.ok(aiInterviewService.retryScore(id));
    }

    @PostMapping("/{id}/complete")
    @Operation(summary = "Submit all answers in an owned interview (candidate)")
    public ApiResponse<AiInterviewResponse> complete(@PathVariable long id) {
        return ApiResponse.ok(aiInterviewService.complete(id));
    }

    @PostMapping("/{id}/proctor-events")
    @Operation(summary = "Append a browser proctoring event for an active owned interview (candidate)")
    @com.smarthire.multitenancy.quota.RequireMeteredQuota(type = com.smarthire.multitenancy.quota.QuotaType.PROCTORING_SECONDS, count = 0)
    public ApiResponse<Void> proctorEvent(
            @PathVariable long id,
            @Valid @RequestBody ProctorEventRequest request) {
        aiInterviewService.recordProctorEvent(id, request);
        return ApiResponse.ok(null);
    }

    @PostMapping("/{id}/proctor/approve")
    @Operation(summary = "Approve secondary camera angle and readiness for the interview (staff)")
    public ApiResponse<AiInterviewResponse> approveProctorSetup(@PathVariable long id) {
        return ApiResponse.ok(aiInterviewService.approveProctorSetup(id));
    }

    @PostMapping("/{id}/proctor/unapprove")
    @Operation(summary = "Reset proctor approval for the interview (staff)")
    public ApiResponse<AiInterviewResponse> unapproveProctorSetup(@PathVariable long id) {
        return ApiResponse.ok(aiInterviewService.unapproveProctorSetup(id));
    }

    @PostMapping("/{id}/proctor/meet-link")
    @Operation(summary = "Update Google Meet or secondary device conference URL (staff)")
    public ApiResponse<AiInterviewResponse> updateProctorMeetUrl(
            @PathVariable long id,
            @RequestBody java.util.Map<String, String> body) {
        String meetUrl = body != null ? body.get("meetUrl") : null;
        return ApiResponse.ok(aiInterviewService.updateProctorMeetUrl(id, meetUrl));
    }

    @PostMapping("/{id}/proctor/terminate")
    @Operation(summary = "Immediately terminate active interview for proctoring/fraud violation (staff)")
    public ApiResponse<AiInterviewResponse> terminateByProctor(
            @PathVariable long id,
            @RequestBody(required = false) java.util.Map<String, String> body) {
        String reason = body != null ? body.get("reason") : null;
        return ApiResponse.ok(aiInterviewService.terminateByProctor(id, reason));
    }

    @PostMapping("/{id}/proctor/ready")
    @Operation(summary = "Signal candidate has placed phone and joined meet room (candidate)")
    public ApiResponse<Void> signalProctorCandidateReady(@PathVariable long id) {
        aiInterviewService.signalProctorCandidateReady(id);
        return ApiResponse.ok(null);
    }

    @GetMapping("/{id}/proctor/camera-token")
    @Operation(summary = "Get signed WebRTC proctor camera token for QR phone page (candidate/staff)")
    public ApiResponse<java.util.Map<String, Object>> proctorCameraToken(@PathVariable long id) {
        String token = aiInterviewService.issueProctorCameraToken(id);
        return ApiResponse.ok(java.util.Map.of("interviewId", id, "token", token));
    }

    @GetMapping("/{id}/proctor/room-token")
    @Operation(summary = "Get signed proctor room listener token for candidate interview room (candidate/staff)")
    public ApiResponse<java.util.Map<String, Object>> proctorRoomToken(@PathVariable long id) {
        String token = aiInterviewService.issueProctorRoomToken(id);
        return ApiResponse.ok(java.util.Map.of("interviewId", id, "token", token));
    }

    @GetMapping("/{id}/proctor/viewer-token")
    @Operation(summary = "Get signed WebRTC proctor viewer token (staff)")
    public ApiResponse<java.util.Map<String, Object>> proctorViewerToken(@PathVariable long id) {
        String token = aiInterviewService.issueProctorViewerToken(id);
        return ApiResponse.ok(java.util.Map.of("interviewId", id, "token", token));
    }

    @PostMapping("/{id}/screen-recording/upload-signature")
    @Operation(summary = "Generate signed Cloudinary upload params for AI interview screen recording (candidate)")
    public ApiResponse<com.smarthire.common.storage.SignedVideoUploadResponse> screenRecordingUploadSignature(@PathVariable long id) {
        return ApiResponse.ok(aiInterviewService.createScreenRecordingUploadSignature(id));
    }

    @PostMapping("/{id}/screen-recording")
    @Operation(summary = "Persist uploaded screen recording URL and metadata for an AI interview (candidate)")
    public ApiResponse<AiInterviewResponse> saveScreenRecording(
            @PathVariable long id,
            @Valid @RequestBody com.smarthire.common.storage.SaveScreenRecordingRequest body) {
        return ApiResponse.ok(aiInterviewService.saveScreenRecording(id, body));
    }

    @PutMapping("/{id}")
    @Operation(summary = "Update AI interview session (staff)")
    public ApiResponse<AiInterviewResponse> update(
            @PathVariable long id,
            @Valid @RequestBody UpdateAiInterviewRequest request) {
        return ApiResponse.ok(aiInterviewService.update(id, request));
    }

    @DeleteMapping("/{id}")
    @Operation(summary = "Delete AI interview and nested data (staff)")
    public ApiResponse<Void> delete(@PathVariable long id) {
        aiInterviewService.delete(id);
        return ApiResponse.ok(null);
    }

    @PostMapping("/{id}/questions")
    @Operation(summary = "Add question to AI interview (staff)")
    public ResponseEntity<ApiResponse<AiQuestionResponse>> addQuestion(
            @PathVariable long id,
            @Valid @RequestBody AiQuestionRequest request) {
        return ResponseEntity.status(201).body(ApiResponse.ok(aiInterviewService.addQuestion(id, request)));
    }

    @PutMapping("/{id}/questions/{questionId}")
    @Operation(summary = "Update AI interview question (staff)")
    public ApiResponse<AiQuestionResponse> updateQuestion(
            @PathVariable long id,
            @PathVariable long questionId,
            @Valid @RequestBody AiQuestionRequest request) {
        return ApiResponse.ok(aiInterviewService.updateQuestion(id, questionId, request));
    }

    @DeleteMapping("/{id}/questions/{questionId}")
    @Operation(summary = "Delete AI interview question (staff)")
    public ApiResponse<Void> deleteQuestion(@PathVariable long id, @PathVariable long questionId) {
        aiInterviewService.deleteQuestion(id, questionId);
        return ApiResponse.ok(null);
    }

    @PutMapping("/{id}/questions/{questionId}/answer")
    @Operation(summary = "Upsert answer for a question (staff or owning candidate)")
    public ApiResponse<AiAnswerResponse> upsertAnswer(
            @PathVariable long id,
            @PathVariable long questionId,
            @Valid @RequestBody UpsertAiAnswerRequest request) {
        return ApiResponse.ok(aiInterviewService.upsertAnswer(id, questionId, request));
    }
}
