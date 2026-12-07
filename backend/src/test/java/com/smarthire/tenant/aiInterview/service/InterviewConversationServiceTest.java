package com.smarthire.tenant.aiInterview.service;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.node.ObjectNode;
import com.smarthire.domain.enums.*;
import com.smarthire.domain.tenant.entity.*;
import com.smarthire.domain.tenant.repository.*;
import com.smarthire.tenant.aiInterview.ai.InterviewConversationClient;
import com.smarthire.tenant.aiInterview.dto.request.ConversationTurnRequest;
import com.smarthire.tenant.cv.service.CvAccess;
import java.math.BigDecimal;
import java.time.Instant;
import java.util.*;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import static org.assertj.core.api.Assertions.*;
import static org.mockito.ArgumentMatchers.*;
import static org.mockito.Mockito.*;

@ExtendWith(MockitoExtension.class)
class InterviewConversationServiceTest {
    @Mock AiInterviewRepository interviews; @Mock InterviewSessionRepository sessions;
    @Mock InterviewMessageRepository messages; @Mock AiInterviewConsentRepository consents;
    @Mock CvAccess access; @Mock InterviewConversationClient ai;
    ObjectMapper mapper = new ObjectMapper().findAndRegisterModules(); InterviewConversationService service;
    AiInterview interview; InterviewSession session; Candidate candidate;
    final String requestId = "12345678-1234-1234-1234-123456789012";
    @BeforeEach void setup() {
        var job = new Job(); job.setId(3L); job.setAiInterviewEnabled(true); job.setAiInterviewPassingScore(BigDecimal.valueOf(70));
        candidate = new Candidate(); candidate.setId(9L);
        var application = new Application(); application.setId(7L); application.setJob(job); application.setCandidate(candidate);
        application.setStatus(ApplicationStatus.INTERVIEW); application.setCvScreeningStatus(CvScreeningStatus.PASSED);
        interview = AiInterview.builder().id(11L).application(application).status(AiInterviewStatus.IN_PROGRESS)
                .startedAt(Instant.now()).expiresAt(Instant.now().plusSeconds(1800)).contextSnapshotJson("{\"jobTitle\":\"Backend\"}").build();
        InterviewPolicies.snapshot(interview);
        session = InterviewSession.builder().id(21L).aiInterview(interview).maxTurns(3).build();
        service = new InterviewConversationService(interviews, sessions, messages, consents, access, ai, mapper);
    }
    void candidate(boolean lock) {
        when(access.candidateActor()).thenReturn(candidate); when(access.candidate()).thenReturn(true);
        if (lock) when(interviews.findByIdForUpdate(11L)).thenReturn(Optional.of(interview));
        else when(interviews.findById(11L)).thenReturn(Optional.of(interview));
    }
    InterviewMessage message(long id, String role, String content, int order) {
        return InterviewMessage.builder().id(id).session(session).role(role).content(content).sequenceNo(order).build();
    }
    void assessmentConfig() {
        var snapshot = (ObjectNode) InterviewPolicies.tree(interview.getConfigSnapshotJson());
        var config = (ObjectNode) snapshot.path("policy").path("processes").get(0).path("config");
        config.put("technicalKnowledgeWeight", 50).put("problemSolvingWeight", 20)
                .put("reasoningWeight", 20).put("communicationWeight", 10).put("assessmentFocus", "REST API failure handling")
                .put("topic", "Java");
        ((ObjectNode) snapshot.path("policy")).putArray("selectedSkills").add("Java");
        interview.setConfigSnapshotJson(snapshot.toString());
    }
    @Test void questionUsesSnapshotCriteriaAndRecruiterFocusAlongsideJobContext() {
        assessmentConfig();
        interview.setStartedAt(null); interview.setExpiresAt(null);
        when(sessions.findByAiInterview_Id(11L)).thenReturn(Optional.empty());
        when(sessions.save(any())).thenAnswer(call -> call.getArgument(0));
        when(ai.dialogue(anyString(), anyList(), any())).thenAnswer(call -> {
            String instruction = call.getArgument(0);
            assertThat(instruction).contains("Target TECHNICAL_KNOWLEDGE", "Criteria definitions:",
                    "all positive-weight criteria", "ONE relevant question per turn", "one opening question based on assessment.topic",
                    "All subsequent questions are follow-ups");
            List<InterviewConversationClient.Message> prompt = call.getArgument(1);
            var context = mapper.readTree(prompt.getFirst().content());
            assertThat(context.path("jobContext").path("jobTitle").asText()).isEqualTo("Backend");
            assertThat(context.path("assessment").path("focus").asText()).isEqualTo("REST API failure handling");
            assertThat(context.path("assessment").path("topic").asText()).isEqualTo("Java");
            assertThat(context.path("assessment").path("selectedJobSkills").get(0).asText()).isEqualTo("Java");
            assertThat(context.path("assessment").path("criterionWeights").path("TECHNICAL_KNOWLEDGE").asInt()).isEqualTo(50);
            return "Tell me about a Java API you worked on.";
        });
        service.initialize(interview);
    }
    @Test void evaluationUsesSameSnapshotAndComputesWeightedTotalOnBackend() {
        assessmentConfig();
        when(sessions.findByAiInterview_Id(11L)).thenReturn(Optional.of(session));
        when(messages.findBySession_IdOrderBySequenceNoAsc(21L)).thenReturn(List.of(
                message(30, "USER", "I built a REST API", 1),
                message(31, "ASSISTANT", "How did you handle failures?", 2),
                message(32, "USER", "I retry failed REST API requests", 3)));
        var output = mapper.createObjectNode().put("summary", "Summary").put("strengths", "Strengths").put("weaknesses", "Weaknesses");
        var criteria = output.putObject("criteria");
        int value = 80;
        for (String key : InterviewConversationService.CRITERIA) {
            criteria.putObject(key).put("score", value).putArray("evidence").addObject()
                    .put("messageId", 32).put("quote", "retry failed REST API requests");
            value -= 20;
        }
        when(ai.evaluate(anyString(), any())).thenAnswer(call -> {
            String instruction = call.getArgument(0);
            assertThat(instruction).contains("Criteria definitions:", "Score anchors:", "Do not treat CV claims as proof",
                    "Consider every USER answer", "including answers to clarification and follow-up questions");
            com.fasterxml.jackson.databind.JsonNode input = call.getArgument(1);
            assertThat(input.path("assessment").path("focus").asText()).isEqualTo("REST API failure handling");
            assertThat(input.path("transcript")).hasSize(3);
            assertThat(input.path("transcript").get(2).path("messageId").asLong()).isEqualTo(32);
            return output;
        });
        interview.getApplication().getJob().setAiInterviewPolicyJson(InterviewPolicies.json(InterviewPolicies.defaults()));
        assertThat(service.evaluate(interview)).isEqualByComparingTo("62.00");
        assertThat(InterviewPolicies.tree(interview.getReportJson()).path("criterionWeights").path("TECHNICAL_KNOWLEDGE").asInt()).isEqualTo(50);
    }
    @org.junit.jupiter.params.ParameterizedTest
    @org.junit.jupiter.params.provider.CsvSource({"Vietnamese, 1", "Vietnamese, 3", "English, 1", "English, 3", "Japanese, 3"})
    void openingUsesSnapshotLanguageRegardlessOfJobLanguage(String language, int budgetVersion) {
        var snapshot = (ObjectNode) InterviewPolicies.tree(interview.getConfigSnapshotJson());
        snapshot.put("questionBudgetVersion", budgetVersion);
        ((ObjectNode) snapshot.path("policy").path("processes").get(0).path("config")).put("language", language);
        interview.setConfigSnapshotJson(snapshot.toString());
        interview.setStartedAt(null); interview.setExpiresAt(null);
        when(sessions.findByAiInterview_Id(11L)).thenReturn(Optional.empty());
        when(sessions.save(any())).thenAnswer(call -> call.getArgument(0));
        when(ai.dialogue(anyString(), anyList(), any())).thenAnswer(call -> {
            String instruction = call.getArgument(0);
            assertThat(instruction).contains("Use " + language + ".");
            if (language.equals("Vietnamese")) assertThat(instruction).startsWith("NGÔN NGỮ PHỎNG VẤN: TIẾNG VIỆT.")
                    .contains("lời chào, câu hỏi, câu hỏi tiếp nối và lời kết");
            if (language.equals("English")) assertThat(instruction).startsWith("INTERVIEW LANGUAGE: English.");
            if (language.equals("Japanese")) assertThat(instruction).startsWith("面接の言語は日本語です。");
            List<InterviewConversationClient.Message> history = call.getArgument(1);
            assertThat(InterviewPolicies.tree(history.getFirst().content()).path("interviewLanguage").asText()).isEqualTo(language);
            return "Opening";
        });
        service.initialize(interview);
        verify(messages).save(argThat(value -> "Opening".equals(value.getContent())));
    }
    @Test void initializationRequestsAnEasyJobRelatedOpening() {
        interview.setStartedAt(null); interview.setExpiresAt(null);
        when(sessions.findByAiInterview_Id(11L)).thenReturn(Optional.empty());
        when(sessions.save(any())).thenAnswer(call -> call.getArgument(0));
        when(ai.dialogue(anyString(), anyList(), any())).thenAnswer(call -> {
            assertThat(interview.getStartedAt()).isNull(); assertThat(interview.getExpiresAt()).isNull();
            String instruction = call.getArgument(0);
            assertThat(instruction).contains("Opening:", "ONE easy warm-up question", "Let the candidate choose the example",
                            "Anchor every question in a specific responsibility", "Prioritize the job description and selected skills",
                            "Do not assume a technology from the job title", "Greet only in the opening",
                            "Use the configured interview language consistently", "Total question budget: 3", "Ask question 1 of 3")
                    .doesNotContain("Early conversation:", "Main conversation:", "This is the final turn");
            return "Hello! Could you tell me about a recent project?";
        });
        service.initialize(interview);
        assertThat(interview.getStartedAt()).isNotNull();
        assertThat(java.time.Duration.between(interview.getStartedAt(), interview.getExpiresAt()).toMinutes()).isEqualTo(15);
        verify(messages).save(argThat(value -> "ASSISTANT".equals(value.getRole()) && value.getSequenceNo() == 0));
        verify(ai, never()).evaluate(anyString(), any());
        when(sessions.findByAiInterview_Id(11L)).thenReturn(Optional.of(session));
        service.initialize(interview);
        verify(ai, times(1)).dialogue(anyString(), anyList(), any());
    }
    @Test void oneOpeningAndTenFollowUpsHaveElevenQuestionsAndFiftyFiveMinutes() {
        var snapshot = (ObjectNode) InterviewPolicies.tree(interview.getConfigSnapshotJson());
        var config = (ObjectNode) snapshot.path("policy").path("processes").get(0).path("config");
        config.put("questionCount", 11).put("maxFollowUp", 10);
        ((ObjectNode) snapshot.path("policy")).put("durationMinutes", 55);
        interview.setConfigSnapshotJson(snapshot.toString());
        interview.setStartedAt(null); interview.setExpiresAt(null);
        when(sessions.findByAiInterview_Id(11L)).thenReturn(Optional.empty());
        when(sessions.save(any())).thenAnswer(call -> {
            InterviewSession saved = call.getArgument(0);
            assertThat(saved.getMaxTurns()).isEqualTo(11);
            return saved;
        });
        when(ai.dialogue(anyString(), anyList(), any())).thenAnswer(call -> {
            String instruction = call.getArgument(0);
            assertThat(instruction).contains("Total question budget: 11", "including any follow-up or clarification",
                    "session duration minutes: 55", "Ask question 1 of 11", "Each question has 5 minutes",
                    "one opening question plus at most 10 follow-ups");
            return "Hello! Tell me about a recent task.";
        });
        service.initialize(interview);
        assertThat(java.time.Duration.between(interview.getStartedAt(), interview.getExpiresAt()).toMinutes()).isEqualTo(55);
    }

    @Test void everyAnswerConsumesTheSameBudgetAndTheLastAnswerClosesTheInterview() {
        candidate(true); when(sessions.findByAiInterview_Id(11L)).thenReturn(Optional.of(session));
        when(messages.findBySession_IdOrderBySequenceNoAsc(21L)).thenReturn(List.of());
        session.setMaxTurns(3);
        when(ai.dialogue(anyString(), anyList(), any())).thenAnswer(call -> {
            String instruction = call.getArgument(0);
            if (session.getCandidateTurns() < 3) {
                assertThat(instruction).contains("Ask question " + (session.getCandidateTurns() + 1) + " of 3");
            } else assertThat(instruction).contains("This is the final turn", "do not ask another question");
            return "Next question";
        });
        for (int turn = 0; turn < 3; turn++)
            service.turn(11L, new ConversationTurnRequest(UUID.randomUUID().toString(), "My answer"), text -> {});
        assertThatThrownBy(() -> service.turn(11L, new ConversationTurnRequest(UUID.randomUUID().toString(), "Extra answer"), text -> {}))
                .hasMessageContaining("ready to complete");
        verify(ai, times(3)).dialogue(anyString(), anyList(), any());
    }

    @Test void existingInvitationsKeepTheirOriginalQuestionBudget() {
        var snapshot = (ObjectNode) InterviewPolicies.tree(interview.getConfigSnapshotJson());
        snapshot.remove("questionBudgetVersion");
        interview.setConfigSnapshotJson(snapshot.toString());
        when(sessions.findByAiInterview_Id(11L)).thenReturn(Optional.empty());
        when(sessions.save(any())).thenAnswer(call -> {
            InterviewSession saved = call.getArgument(0);
            assertThat(saved.getMaxTurns()).isEqualTo(9);
            return saved;
        });
        when(ai.dialogue(anyString(), anyList(), any())).thenAnswer(call -> {
            String instruction = call.getArgument(0);
            assertThat(instruction).contains("Configured main questions: 3", "share at most 5 minutes");
            return "Tell me about a recent task.";
        });
        service.initialize(interview);
    }

    @Test void failedOpeningDoesNotPersistAnEmptySessionOrConsumeInterviewTime() {
        interview.setStartedAt(null); interview.setExpiresAt(null);
        when(sessions.findByAiInterview_Id(11L)).thenReturn(Optional.empty());
        when(ai.dialogue(anyString(), anyList(), any())).thenThrow(new IllegalStateException("Provider unavailable"));
        assertThatThrownBy(() -> service.initialize(interview)).isInstanceOf(IllegalStateException.class);
        verify(sessions, never()).save(any()); verify(messages, never()).save(any());
        assertThat(interview.getStartedAt()).isNull(); assertThat(interview.getExpiresAt()).isNull();
    }
    @Test void dialogueUsesHistoryWithoutCallingEvaluationOrCreatingStaticRubrics() {
        candidate(true); when(sessions.findByAiInterview_Id(11L)).thenReturn(Optional.of(session));
        var history = new ArrayList<>(List.of(message(31, "ASSISTANT", "How would you design an API?", 0)));
        when(messages.findBySession_IdOrderBySequenceNoAsc(21L)).thenReturn(history);
        when(messages.save(any())).thenAnswer(call -> { InterviewMessage value = call.getArgument(0); value.setId(40L + history.size()); history.add(value); return value; });
        when(ai.dialogue(anyString(), anyList(), any())).thenAnswer(call -> {
            String instruction = call.getArgument(0);
            assertThat(instruction).contains("Early conversation:", "ONE simple concrete question")
                    .doesNotContain("Opening:", "Main conversation:");
            List<InterviewConversationClient.Message> prompt = call.getArgument(1);
            assertThat(prompt).extracting(InterviewConversationClient.Message::content).contains("How would you design an API?", "I use REST");
            return "What trade-offs would you consider?";
        });
        var response = service.turn(11L, new ConversationTurnRequest(requestId, "I use REST"), text -> {});
        assertThat(response.candidateTurns()).isEqualTo(1); assertThat(response.messages()).hasSize(3);
        verify(ai, never()).evaluate(anyString(), any());
    }
    @Test void laterTurnsExpandGraduallyAndFinalTurnOnlyCloses() {
        candidate(true); when(sessions.findByAiInterview_Id(11L)).thenReturn(Optional.of(session));
        when(messages.findBySession_IdOrderBySequenceNoAsc(21L)).thenReturn(List.of());
        session.setCandidateTurns(1);
        when(ai.dialogue(anyString(), anyList(), any())).thenAnswer(call -> {
            String instruction = call.getArgument(0);
            if (session.getCandidateTurns() == 2) {
                assertThat(instruction).contains("Main conversation:", "only when earlier answers show readiness", "simplify or clarify")
                        .doesNotContain("Opening:", "Early conversation:", "This is the final turn");
            } else {
                assertThat(instruction).contains("This is the final turn", "do not ask another question")
                        .doesNotContain("Opening:", "Early conversation:", "Main conversation:");
            }
            return "Reply";
        });
        service.turn(11L, new ConversationTurnRequest(requestId, "I implemented an endpoint"), text -> {});
        var finished = service.turn(11L, new ConversationTurnRequest("22345678-1234-1234-1234-123456789012", "I tested it"), text -> {});
        assertThat(finished.dialogueComplete()).isTrue();
        verify(ai, times(2)).dialogue(anyString(), anyList(), any());
    }
    @Test void duplicateRequestIsIdempotentEvenAfterCompletion() {
        candidate(true); interview.setStatus(AiInterviewStatus.SCORING); interview.setCompletedAt(Instant.now());
        when(sessions.findByAiInterview_Id(11L)).thenReturn(Optional.of(session));
        var user = message(32, "USER", "REST", 1); user.setClientRequestId(requestId);
        when(messages.findBySession_IdOrderBySequenceNoAsc(21L)).thenReturn(List.of(user, message(33, "ASSISTANT", "Thanks", 2)));
        assertThat(service.turn(11L, new ConversationTurnRequest(requestId, "REST"), text -> {}).messages()).hasSize(2);
        verifyNoInteractions(ai); verify(messages, never()).save(any());
        assertThatThrownBy(() -> service.turn(11L, new ConversationTurnRequest(requestId, "Changed answer"), text -> {}))
                .hasMessageContaining("another message");
    }
    @Test void failureNeverPersistsHalfATurn() {
        candidate(true); when(sessions.findByAiInterview_Id(11L)).thenReturn(Optional.of(session));
        when(messages.findBySession_IdOrderBySequenceNoAsc(21L)).thenReturn(List.of());
        when(ai.dialogue(anyString(), anyList(), any())).thenThrow(new IllegalStateException("Provider timeout"));
        assertThatThrownBy(() -> service.turn(11L, new ConversationTurnRequest(requestId, "REST"), text -> {})).hasMessage("Provider timeout");
        verify(messages, never()).save(any());
    }
    @Test void expiredOrFinishedInterviewCannotAcceptAnotherTurn() {
        candidate(true); interview.setExpiresAt(Instant.now().minusSeconds(1));
        when(sessions.findByAiInterview_Id(11L)).thenReturn(Optional.of(session));
        when(messages.findBySession_IdOrderBySequenceNoAsc(21L)).thenReturn(List.of());
        assertThatThrownBy(() -> service.turn(11L, new ConversationTurnRequest(requestId, "REST"), text -> {})).hasMessageContaining("not active");
        verifyNoInteractions(ai);
        interview.setExpiresAt(Instant.now().plusSeconds(100));
        interview.getApplication().setStatus(ApplicationStatus.REJECTED);
        assertThatThrownBy(() -> service.turn(11L, new ConversationTurnRequest(requestId, "REST"), text -> {})).hasMessageContaining("interview round");
    }
    @Test void wrongCandidateCannotReadTranscript() {
        var other = new Candidate(); other.setId(99L);
        when(access.candidateActor()).thenReturn(other); when(access.candidate()).thenReturn(true);
        when(interviews.findById(11L)).thenReturn(Optional.of(interview));
        assertThatThrownBy(() -> service.get(11L)).hasMessageContaining("Candidate access required"); verifyNoInteractions(ai, messages);
    }
    @Test void staffMustHaveJobAccessAndWaitForCompletion() {
        var staff = new User(); staff.setId(2L);
        when(access.actor()).thenReturn(staff); when(access.staff()).thenReturn(true);
        when(interviews.findById(11L)).thenReturn(Optional.of(interview));
        assertThatThrownBy(() -> service.get(11L)).hasMessageContaining("after completion");
        verify(access).requireJob(interview.getApplication().getJob());
    }
    @Test void holisticScoresRequireVerbatimCandidateEvidence() {
        when(sessions.findByAiInterview_Id(11L)).thenReturn(Optional.of(session));
        when(messages.findBySession_IdOrderBySequenceNoAsc(21L)).thenReturn(List.of(message(31, "ASSISTANT", "Expert solution", 0), message(32, "USER", "I use REST APIs", 1)));
        var output = mapper.createObjectNode().put("summary", "Summary").put("strengths", "Strengths").put("weaknesses", "Weaknesses");
        var criteria = output.putObject("criteria");
        for (String key : InterviewConversationService.CRITERIA) {
            var row = criteria.putObject(key).put("score", 80);
            row.putArray("evidence").addObject().put("messageId", key.equals("COMMUNICATION") ? 32 : 31)
                    .put("quote", key.equals("COMMUNICATION") ? "REST APIs" : "Expert solution");
        }
        when(ai.evaluate(anyString(), any())).thenReturn(output);
        assertThat(service.evaluate(interview)).isEqualByComparingTo("80.00");
        var report = InterviewPolicies.tree(interview.getReportJson());
        assertThat(report.path("evaluationMode").asText()).isEqualTo("POST_SESSION");
        assertThat(report.path("communicationCriteria").path("TECHNICAL_KNOWLEDGE").asInt()).isEqualTo(80);
        assertThat(report.path("criteriaEvidence").path("TECHNICAL_KNOWLEDGE")).isEmpty();
        assertThat(report.path("criteriaEvidence").path("COMMUNICATION")).hasSize(1);
        verify(ai, never()).dialogue(anyString(), anyList(), any());
        ((ObjectNode) criteria.path("COMMUNICATION")).put("score", 101);
        assertThatThrownBy(() -> service.evaluate(interview)).hasMessageContaining("criterion score");
    }
    @Test void noCandidateAnswerScoresZeroWithoutProviderCall() {
        when(sessions.findByAiInterview_Id(11L)).thenReturn(Optional.of(session));
        when(messages.findBySession_IdOrderBySequenceNoAsc(21L)).thenReturn(List.of(message(31, "ASSISTANT", "Hello", 0)));
        assertThat(service.evaluate(interview)).isEqualByComparingTo(BigDecimal.ZERO); verifyNoInteractions(ai);
    }
    @Test void audioCannotReachProviderWithoutVoiceConsent() {
        candidate(false);
        var snapshot = (ObjectNode) InterviewPolicies.tree(interview.getConfigSnapshotJson());
        ((ObjectNode) snapshot.path("policy").path("voice")).put("enabled", true);
        interview.setConfigSnapshotJson(snapshot.toString());
        assertThatThrownBy(() -> service.transcribe(11L, new byte[12], "audio/webm"))
                .hasMessageContaining("consent");
        verifyNoInteractions(ai);
    }

    @Test void speechCannotReadAnAiMessageFromAnotherInterview() {
        candidate(false);
        var snapshot = (ObjectNode) InterviewPolicies.tree(interview.getConfigSnapshotJson());
        ((ObjectNode) snapshot.path("policy").path("voice")).put("enabled", true);
        interview.setConfigSnapshotJson(snapshot.toString());
        when(consents.findByAiInterview_Id(11L)).thenReturn(Optional.of(AiInterviewConsent.builder().accepted(true).build()));
        var otherSession = InterviewSession.builder().aiInterview(AiInterview.builder().id(999L).build()).build();
        when(messages.findById(31L)).thenReturn(Optional.of(InterviewMessage.builder().session(otherSession).role("ASSISTANT").content("Private").build()));
        assertThatThrownBy(() -> service.speech(11L, 31L)).hasMessageContaining("not found");
        verifyNoInteractions(ai);
    }

    @Test void audioContainerAndSizeAreValidated() {
        assertThatThrownBy(() -> InterviewConversationService.validateAudio(new byte[12], "audio/webm")).hasMessageContaining("Invalid audio");
        var audio = new byte[12]; audio[0] = 0x1a; audio[1] = 0x45; audio[2] = (byte) 0xdf; audio[3] = (byte) 0xa3;
        assertThatCode(() -> InterviewConversationService.validateAudio(audio, "audio/webm")).doesNotThrowAnyException();
        assertThatThrownBy(() -> InterviewConversationService.validateAudio(audio, "text/plain")).hasMessageContaining("Invalid audio");
    }

    @Test void cleanDialogueTextStripsLeadingEnglishGreetingLinesAndFillers() {
        assertThat(InterviewConversationService.cleanDialogueText(
                "Hello and welcome to the interview! Chào bạn, hãy giới thiệu về bản thân."))
                .isEqualTo("Chào bạn, hãy giới thiệu về bản thân.");
        assertThat(InterviewConversationService.cleanDialogueText(
                "Hello! Welcome to SmartHire AI interview. Let's begin. Chào bạn, hôm nay bạn thế nào?"))
                .isEqualTo("Chào bạn, hôm nay bạn thế nào?");
        assertThat(InterviewConversationService.cleanDialogueText(
                "Certainly! Here is your first question: Chào bạn, bạn có kinh nghiệm với Spring Boot không?"))
                .isEqualTo("Chào bạn, bạn có kinh nghiệm với Spring Boot không?");
    }

    @Test void isRepeatRequestDetectsVariousPhrasings() {
        assertThat(InterviewConversationService.isRepeatRequest("Em chưa nghe rõ câu hỏi, anh nhắc lại giúp em với")).isTrue();
        assertThat(InterviewConversationService.isRepeatRequest("Bạn có thể nhắc lại câu hỏi được không?")).isTrue();
        assertThat(InterviewConversationService.isRepeatRequest("Xin nhắc lại câu hỏi")).isTrue();
        assertThat(InterviewConversationService.isRepeatRequest("Could you please repeat that?")).isTrue();
        assertThat(InterviewConversationService.isRepeatRequest("もう一度お願いします")).isTrue();
        assertThat(InterviewConversationService.isRepeatRequest("Tôi từng làm dự án Spring Boot và React")).isFalse();
    }

    @Test void repeatRequestWithPaperRepeatsCurrentQuestionInsteadOfPrevious() {
        candidate(true);
        session.setCandidateTurns(1);
        var questionRepo = mock(AiQuestionRepository.class);
        service.setQuestions(questionRepo);
        var q0 = AiQuestion.builder().id(101L).questionOrder(0).questionText("Câu hỏi 1: Giới thiệu kinh nghiệm Java").build();
        var q1 = AiQuestion.builder().id(102L).questionOrder(1).questionText("Câu hỏi 2: Giải thích Spring IoC").build();
        when(questionRepo.findByAiInterview_IdOrderByQuestionOrderAscIdAsc(11L)).thenReturn(List.of(q0, q1));
        when(sessions.findByAiInterview_Id(11L)).thenReturn(Optional.of(session));
        when(messages.findBySession_IdOrderBySequenceNoAsc(21L)).thenReturn(List.of(
                message(30, "ASSISTANT", q0.getQuestionText(), 0),
                message(31, "USER", "Tôi có 2 năm kinh nghiệm Java", 1),
                message(32, "ASSISTANT", q1.getQuestionText(), 2)));

        List<String> deltas = new ArrayList<>();
        service.turn(11L, new ConversationTurnRequest(requestId, "Nhắc lại câu hỏi giúp mình"), deltas::add);
        assertThat(deltas).hasSize(1);
        assertThat(deltas.getFirst()).contains("Câu hỏi 2: Giải thích Spring IoC").doesNotContain("Câu hỏi 1");
        assertThat(session.getCandidateTurns()).isEqualTo(1);
        verifyNoInteractions(ai);
    }

    @Test void evaluatePrefersPerQuestionRagAnswersWhenPresent() {
        assessmentConfig();
        var questionRepo = mock(AiQuestionRepository.class);
        var answerRepo = mock(AiAnswerRepository.class);
        var ragService = mock(InterviewRagService.class);
        var knowledgeService = mock(com.smarthire.tenant.knowledge.service.JobKnowledgeService.class);
        service.setQuestions(questionRepo);
        service.setAnswers(answerRepo);
        service.setRagService(ragService);
        service.setJobKnowledgeService(knowledgeService);

        when(knowledgeService.searchRelevantChunks(eq(3L), anyString(), eq(5), eq(0.40))).thenReturn(List.of(
                new com.smarthire.tenant.knowledge.dto.JobKnowledgeDto.KnowledgeChunkMatch(
                        1L, 10L, "Company Java Standard", 0, "Always use constructor injection in Spring.", 0.91)));

        var q0 = AiQuestion.builder().id(101L).questionOrder(0).questionText("Explain IoC").build();
        var a0 = AiAnswer.builder().id(201L).aiQuestion(q0).answerText("Spring container manages beans").build();
        when(questionRepo.findByAiInterview_IdOrderByQuestionOrderAscIdAsc(11L)).thenReturn(List.of(q0));
        when(answerRepo.findByAiQuestion_IdIn(List.of(101L))).thenReturn(List.of(a0));
        when(sessions.findByAiInterview_Id(11L)).thenReturn(Optional.of(session));
        when(messages.findBySession_IdOrderBySequenceNoAsc(21L)).thenReturn(List.of(
                message(32, "USER", "Spring container manages beans", 1)));

        var output = mapper.createObjectNode().put("summary", "Summary").put("strengths", "Strengths").put("weaknesses", "Weaknesses");
        var criteria = output.putObject("criteria");
        for (String key : InterviewConversationService.CRITERIA) {
            criteria.putObject(key).put("score", 80).putArray("evidence").addObject()
                    .put("messageId", 32).put("quote", "Spring container manages beans");
        }
        when(ai.evaluate(anyString(), any())).thenAnswer(call -> {
            com.fasterxml.jackson.databind.JsonNode input = call.getArgument(1);
            assertThat(input.path("companyKnowledgeContext").isArray()).isTrue();
            assertThat(input.path("companyKnowledgeContext").get(0).path("documentTitle").asText())
                    .isEqualTo("Company Java Standard");
            return output;
        });
        when(ragService.evaluateAnswers(eq(interview), eq(List.of(a0)), eq(InterviewRagService.DEFAULT_SIMILARITY_THRESHOLD)))
                .thenReturn(new InterviewRagService.RagInterviewSummary(50.0, 0.65, 2, 1, List.of()));

        BigDecimal finalScore = service.evaluate(interview);
        // 40% * 50.0 + 60% * 80.0 = 68.00
        assertThat(finalScore).isEqualByComparingTo("68.00");
        verify(ragService).evaluateAnswers(eq(interview), eq(List.of(a0)), eq(InterviewRagService.DEFAULT_SIMILARITY_THRESHOLD));
        verify(ragService, never()).evaluateInterviewConversation(any(), any(), any(), anyDouble());
    }
}
