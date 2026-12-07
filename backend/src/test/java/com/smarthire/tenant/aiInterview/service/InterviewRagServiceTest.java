package com.smarthire.tenant.aiInterview.service;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.*;
import static org.springframework.test.web.client.match.MockRestRequestMatchers.*;
import static org.springframework.test.web.client.response.MockRestResponseCreators.withSuccess;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.node.ObjectNode;
import com.smarthire.config.ai.AiRateLimiterService;
import com.smarthire.config.ai.AiUsageMeteringService;
import com.smarthire.config.ai.DynamicAiConfigProvider;
import com.smarthire.domain.tenant.entity.AiAnswer;
import com.smarthire.domain.tenant.entity.AiInterview;
import com.smarthire.domain.tenant.entity.AiInterviewRagAudit;
import com.smarthire.domain.tenant.entity.AiQuestion;
import com.smarthire.domain.tenant.entity.Application;
import com.smarthire.domain.tenant.entity.Job;
import com.smarthire.domain.tenant.repository.AiInterviewRagAuditRepository;
import com.smarthire.domain.tenant.repository.AiQuestionRepository;
import java.math.BigDecimal;
import java.util.List;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpMethod;
import org.springframework.http.MediaType;
import org.springframework.test.web.client.MockRestServiceServer;
import org.springframework.web.client.RestClient;

class InterviewRagServiceTest {

    @Test
    @DisplayName("cosineSimilarity returns 1.0 for identical vectors")
    void testCosineSimilarityIdentical() {
        float[] v1 = new float[]{1.0f, 2.0f, 3.0f};
        float[] v2 = new float[]{1.0f, 2.0f, 3.0f};
        double sim = InterviewRagService.cosineSimilarity(v1, v2);
        assertEquals(1.0, sim, 0.0001);
    }

    @Test
    @DisplayName("cosineSimilarity returns 0.0 for orthogonal vectors")
    void testCosineSimilarityOrthogonal() {
        float[] v1 = new float[]{1.0f, 0.0f};
        float[] v2 = new float[]{0.0f, 1.0f};
        double sim = InterviewRagService.cosineSimilarity(v1, v2);
        assertEquals(0.0, sim, 0.0001);
    }

    @Test
    @DisplayName("cosineSimilarity handles threshold 0.65 correctly")
    void testThresholdCheck() {
        float[] v1 = new float[]{0.8f, 0.6f};
        float[] v2 = new float[]{0.7f, 0.714f};
        double sim = InterviewRagService.cosineSimilarity(v1, v2);
        assertTrue(sim >= InterviewRagService.DEFAULT_SIMILARITY_THRESHOLD, "Similarity should exceed 0.65 threshold");
    }

    @Test
    @DisplayName("cosineSimilarity safely handles empty or null vectors")
    void testCosineSimilarityEdgeCases() {
        assertEquals(0.0, InterviewRagService.cosineSimilarity(null, new float[]{1.0f}));
        assertEquals(0.0, InterviewRagService.cosineSimilarity(new float[0], new float[0]));
        assertEquals(0.0, InterviewRagService.cosineSimilarity(new float[]{1.0f}, new float[]{1.0f, 2.0f}));
    }

    @Test
    @DisplayName("embed uses x-goog-api-key header, skips non-GEMINI INTERVIEW_GEN, and records metering")
    void testEmbedUsesHeaderAndGeminiProviderOnly() {
        DynamicAiConfigProvider configProvider = mock(DynamicAiConfigProvider.class);
        when(configProvider.resolveConfig("INTERVIEW_EMBEDDING")).thenReturn(null);
        when(configProvider.resolveConfig("INTERVIEW_STT")).thenReturn(null);
        when(configProvider.resolveConfig("INTERVIEW_GEN")).thenReturn(
                new DynamicAiConfigProvider.ResolvedAiConfig("INTERVIEW_GEN", "OPENAI", "gpt-4o", "openai-secret",
                        null, BigDecimal.ZERO, 2048, 30, null, null));
        when(configProvider.resolveApiKeyForProvider("GEMINI")).thenReturn("gemini-secret");

        RestClient.Builder builder = RestClient.builder();
        MockRestServiceServer server = MockRestServiceServer.bindTo(builder).build();
        server.expect(requestTo("https://generativelanguage.googleapis.com/v1beta/models/gemini-embedding-001:embedContent"))
                .andExpect(method(HttpMethod.POST))
                .andExpect(header("x-goog-api-key", "gemini-secret"))
                .andExpect(jsonPath("$.outputDimensionality").value(768))
                .andRespond(withSuccess("{\"embedding\":{\"values\":[0.8,0.6]}}", MediaType.APPLICATION_JSON));

        AiRateLimiterService rateLimiter = mock(AiRateLimiterService.class);
        AiUsageMeteringService metering = mock(AiUsageMeteringService.class);

        InterviewRagService service = new InterviewRagService(
                configProvider,
                new ObjectMapper(),
                builder,
                mock(AiQuestionRepository.class),
                mock(AiInterviewRagAuditRepository.class),
                "https://generativelanguage.googleapis.com/v1beta");
        service.setRateLimiterService(rateLimiter);
        service.setMeteringService(metering);

        float[] vector = service.embed("Spring Boot Dependency Injection");
        assertArrayEquals(new float[]{0.8f, 0.6f}, vector, 0.0001f);
        server.verify();
        verify(rateLimiter).checkAndAcquire("INTERVIEW_EMBEDDING");
        verify(metering).recordUsageAsync(eq("INTERVIEW_EMBEDDING"), eq("GEMINI"), eq("gemini-embedding-001"),
                anyLong(), eq(0L), anyLong(), eq(true));
    }

    @Test
    @DisplayName("evaluateAnswers matches keypoints using stored embeddings and applies 40/60 hybrid scoring")
    void testEvaluateAnswersAndHybridScoring() {
        DynamicAiConfigProvider configProvider = mock(DynamicAiConfigProvider.class);
        when(configProvider.resolveConfig("INTERVIEW_EMBEDDING")).thenReturn(
                new DynamicAiConfigProvider.ResolvedAiConfig("INTERVIEW_EMBEDDING", "GEMINI", "gemini-embedding-001",
                        "gemini-secret", null, BigDecimal.ZERO, 2048, 30, null, null));

        RestClient.Builder builder = RestClient.builder();
        MockRestServiceServer server = MockRestServiceServer.bindTo(builder).build();
        server.expect(requestTo("https://generativelanguage.googleapis.com/v1beta/models/gemini-embedding-001:embedContent"))
                .andExpect(method(HttpMethod.POST))
                .andExpect(header("x-goog-api-key", "gemini-secret"))
                .andRespond(withSuccess("{\"embedding\":{\"values\":[1.0,0.0]}}", MediaType.APPLICATION_JSON));

        AiInterviewRagAuditRepository auditRepo = mock(AiInterviewRagAuditRepository.class);
        ObjectMapper mapper = new ObjectMapper();
        InterviewRagService service = new InterviewRagService(
                configProvider,
                mapper,
                builder,
                mock(AiQuestionRepository.class),
                auditRepo,
                "https://generativelanguage.googleapis.com/v1beta");

        AiQuestion question = AiQuestion.builder()
                .id(101L)
                .questionText("Explain IoC in Spring")
                .rubricJson("{\"keyPoints\":[{\"point\":\"Container manages bean lifecycle\",\"target\":\"TECHNICAL_KNOWLEDGE\",\"embedding\":[1.0,0.0]},{\"point\":\"Loose coupling via interfaces\",\"target\":\"REASONING\",\"embedding\":[0.0,1.0]}]}")
                .build();
        Job job = new Job();
        job.setId(1L);
        job.setAiInterviewEnabled(true);
        job.setAiInterviewPassingScore(BigDecimal.valueOf(70));
        Application application = new Application();
        application.setId(10L);
        application.setJob(job);
        AiInterview interview = AiInterview.builder().id(55L).application(application).build();
        InterviewPolicies.snapshot(interview);
        AiAnswer answer = AiAnswer.builder().id(201L).aiQuestion(question).answerText("Spring IoC container manages beans").build();

        var summary = service.evaluateAnswers(interview, List.of(answer), InterviewRagService.DEFAULT_SIMILARITY_THRESHOLD);
        assertEquals(50.0, summary.overallSemanticMatchPercentage(), 0.01);
        assertEquals(1, summary.totalMatchedKeyPoints());
        assertEquals(2, summary.totalKeyPoints());
        verify(auditRepo).save(any(AiInterviewRagAudit.class));
        server.verify();

        ObjectNode report = mapper.createObjectNode();
        BigDecimal finalScore = InterviewRagService.applyHybridScoring(interview, summary, BigDecimal.valueOf(80), report, mapper);
        // 40% * 50 + 60% * 80 = 20 + 48 = 68.00
        assertEquals(new BigDecimal("68.00"), finalScore);
        assertEquals(50.0, report.path("ragSemanticEvaluation").path("semanticMatchPercentage").asDouble(), 0.01);
    }
}

