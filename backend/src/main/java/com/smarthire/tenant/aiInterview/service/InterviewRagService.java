package com.smarthire.tenant.aiInterview.service;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.node.ArrayNode;
import com.fasterxml.jackson.databind.node.ObjectNode;
import com.smarthire.config.ai.AiRateLimiterService;
import com.smarthire.config.ai.AiUsageMeteringService;
import com.smarthire.config.ai.DynamicAiConfigProvider;
import com.smarthire.domain.tenant.entity.AiAnswer;
import com.smarthire.domain.tenant.entity.AiInterview;
import com.smarthire.domain.tenant.entity.AiInterviewRagAudit;
import com.smarthire.domain.tenant.entity.AiQuestion;
import com.smarthire.domain.tenant.entity.InterviewMessage;
import com.smarthire.domain.tenant.repository.AiInterviewRagAuditRepository;
import com.smarthire.domain.tenant.repository.AiQuestionRepository;
import com.smarthire.tenant.knowledge.service.JobKnowledgeService;
import java.math.BigDecimal;
import java.math.RoundingMode;
import java.util.*;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Qualifier;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.MediaType;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.client.RestClient;

@Service
@Slf4j
public class InterviewRagService {

    public static final double DEFAULT_SIMILARITY_THRESHOLD = 0.65;
    public static final int VECTOR_DIMENSIONS = 768;
    private static final int EMBED_CHUNK_CHARS = 1800;
    private static final int EMBED_CHUNK_OVERLAP = 200;
    private static final int MAX_EMBED_CHUNKS = 6;
    private static final String DEFAULT_EMBEDDING_MODEL = "gemini-embedding-001";
    private static final String DEFAULT_OPENAI_EMBEDDING_MODEL = "text-embedding-3-small";

    private record EmbeddingTarget(String provider, String modelName, String apiKey, String baseUrl) {}

    public record KeyPointMatch(int index, String point, String target, double similarity, boolean matched) {}

    public record QuestionRagResult(
            Long questionId,
            String questionText,
            double matchPercentage,
            List<String> matchedKeyPoints,
            List<String> missingKeyPoints,
            List<KeyPointMatch> details
    ) {}

    public record RagInterviewSummary(
            double overallSemanticMatchPercentage,
            double thresholdUsed,
            int totalKeyPoints,
            int totalMatchedKeyPoints,
            List<QuestionRagResult> questionResults
    ) {
        public List<QuestionRagResult> results() {
            return questionResults;
        }
    }

    private final DynamicAiConfigProvider configProvider;
    private final ObjectMapper mapper;
    private final RestClient restClient;
    private final AiQuestionRepository questionRepository;
    private final AiInterviewRagAuditRepository auditRepository;
    private final String nativeBaseUrl;
    private AiRateLimiterService rateLimiterService;
    private AiUsageMeteringService meteringService;

    @Autowired(required = false)
    public void setRateLimiterService(AiRateLimiterService rateLimiterService) {
        this.rateLimiterService = rateLimiterService;
    }

    @Autowired(required = false)
    public void setMeteringService(AiUsageMeteringService meteringService) {
        this.meteringService = meteringService;
    }

    @Autowired
    public InterviewRagService(
            DynamicAiConfigProvider configProvider,
            ObjectMapper mapper,
            @Qualifier("interviewConversationHttp") RestClient.Builder clientBuilder,
            AiQuestionRepository questionRepository,
            AiInterviewRagAuditRepository auditRepository,
            @Value("${AI_INTERVIEW_NATIVE_BASE_URL:https://generativelanguage.googleapis.com/v1beta}") String nativeBaseUrl) {
        this.configProvider = configProvider;
        this.mapper = mapper;
        this.restClient = clientBuilder.clone().build();
        this.questionRepository = questionRepository;
        this.auditRepository = auditRepository;
        this.nativeBaseUrl = nativeBaseUrl.replaceAll("/+$", "");
    }

    /**
     * Compute Cosine Similarity between two normalized float vectors.
     */
    public static double cosineSimilarity(float[] vectorA, float[] vectorB) {
        if (vectorA == null || vectorB == null || vectorA.length == 0 || vectorB.length == 0
                || vectorA.length != vectorB.length) {
            return 0.0;
        }
        double dotProduct = 0.0;
        double normA = 0.0;
        double normB = 0.0;
        for (int i = 0; i < vectorA.length; i++) {
            dotProduct += vectorA[i] * vectorB[i];
            normA += vectorA[i] * vectorA[i];
            normB += vectorB[i] * vectorB[i];
        }
        if (normA <= 0.0 || normB <= 0.0) {
            return 0.0;
        }
        return Math.clamp(dotProduct / (Math.sqrt(normA) * Math.sqrt(normB)), -1.0, 1.0);
    }

    /**
     * Call embedding model to generate a float vector (768 dimensions).
     * Long texts (> 1800 chars) are split into overlapping chunks and mean-pooled instead of being truncated.
     */
    public float[] embed(String text) {
        if (text == null || text.isBlank()) {
            return new float[0];
        }
        String clean = text.trim();
        EmbeddingTarget target = resolveEmbeddingTarget();
        if (target == null) {
            log.warn("No active embedding API key available, returning zero vector");
            return new float[0];
        }

        List<String> chunks = splitForEmbedding(clean);
        if (chunks.size() == 1) {
            return embedSingleChunk(chunks.getFirst(), target);
        }

        float[] sum = null;
        int validCount = 0;
        for (String chunk : chunks) {
            float[] vec = embedSingleChunk(chunk, target);
            if (vec.length == 0) continue;
            if (sum == null) {
                sum = new float[vec.length];
            }
            if (vec.length == sum.length) {
                for (int i = 0; i < vec.length; i++) {
                    sum[i] += vec[i];
                }
                validCount++;
            }
        }
        if (sum == null || validCount == 0) {
            return new float[0];
        }
        double norm = 0.0;
        for (int i = 0; i < sum.length; i++) {
            sum[i] /= validCount;
            norm += sum[i] * sum[i];
        }
        norm = Math.sqrt(norm);
        if (norm > 0.0) {
            for (int i = 0; i < sum.length; i++) {
                sum[i] = (float) (sum[i] / norm);
            }
        }
        return sum;
    }

    private float[] embedSingleChunk(String clean, EmbeddingTarget target) {
        if (rateLimiterService != null) {
            rateLimiterService.checkAndAcquire("INTERVIEW_EMBEDDING");
        }

        long startNs = System.nanoTime();
        boolean success = false;
        try {
            float[] vector;
            if ("GEMINI".equalsIgnoreCase(target.provider())) {
                vector = callGeminiEmbedding(clean, target);
            } else {
                vector = callOpenAiCompatibleEmbedding(clean, target);
            }
            if (vector.length > 0) {
                success = true;
                return vector;
            }
        } catch (Exception ex) {
            log.warn("{} embedding call failed: {}", target.provider(), ex.getMessage());
        } finally {
            if (meteringService != null) {
                long latencyMs = (System.nanoTime() - startNs) / 1_000_000L;
                meteringService.recordUsageAsync(
                        "INTERVIEW_EMBEDDING",
                        target.provider(),
                        target.modelName(),
                        Math.max(1L, clean.length() / 4L),
                        0L,
                        latencyMs,
                        success);
            }
        }
        return new float[0];
    }

    private float[] callGeminiEmbedding(String clean, EmbeddingTarget target) {
        String url = nativeBaseUrl + "/models/" + target.modelName() + ":embedContent";
        ObjectNode body = mapper.createObjectNode();
        body.put("model", "models/" + target.modelName());
        body.put("outputDimensionality", VECTOR_DIMENSIONS);
        body.putObject("content").putArray("parts").addObject().put("text", clean);

        JsonNode response = restClient.post()
                .uri(url)
                .header("x-goog-api-key", target.apiKey())
                .contentType(MediaType.APPLICATION_JSON)
                .body(body)
                .retrieve()
                .body(JsonNode.class);

        if (response != null && response.has("embedding") && response.path("embedding").has("values")) {
            JsonNode values = response.path("embedding").path("values");
            float[] vector = new float[values.size()];
            for (int i = 0; i < values.size(); i++) {
                vector[i] = (float) values.get(i).asDouble();
            }
            return vector;
        }
        return new float[0];
    }

    private float[] callOpenAiCompatibleEmbedding(String clean, EmbeddingTarget target) {
        String base = (target.baseUrl() != null && !target.baseUrl().isBlank())
                ? target.baseUrl().replaceAll("/+$", "")
                : ("OPENROUTER".equalsIgnoreCase(target.provider())
                        ? "https://openrouter.ai/api/v1"
                        : "https://api.openai.com/v1");
        String url = base.endsWith("/embeddings") ? base : base + "/embeddings";

        ObjectNode body = mapper.createObjectNode();
        body.put("model", target.modelName());
        body.put("input", clean);
        if (target.modelName().startsWith("text-embedding-3")) {
            body.put("dimensions", VECTOR_DIMENSIONS);
        }

        JsonNode response = restClient.post()
                .uri(url)
                .header("Authorization", "Bearer " + target.apiKey())
                .contentType(MediaType.APPLICATION_JSON)
                .body(body)
                .retrieve()
                .body(JsonNode.class);

        JsonNode data = response != null ? response.path("data") : null;
        if (data != null && data.isArray() && !data.isEmpty()) {
            JsonNode values = data.get(0).path("embedding");
            if (values.isArray() && !values.isEmpty()) {
                float[] vector = new float[values.size()];
                for (int i = 0; i < values.size(); i++) {
                    vector[i] = (float) values.get(i).asDouble();
                }
                return vector;
            }
        }
        return new float[0];
    }

    private static float[] normalizeDimensions(float[] vector, int targetDim) {
        if (vector.length == targetDim) {
            return vector;
        }
        float[] resized = new float[targetDim];
        int copyLen = Math.min(vector.length, targetDim);
        System.arraycopy(vector, 0, resized, 0, copyLen);
        double norm = 0.0;
        for (float v : resized) norm += v * v;
        norm = Math.sqrt(norm);
        if (norm > 0.0) {
            for (int i = 0; i < resized.length; i++) {
                resized[i] = (float) (resized[i] / norm);
            }
        }
        return resized;
    }

    private static List<String> splitForEmbedding(String text) {
        if (text.length() <= EMBED_CHUNK_CHARS) {
            return List.of(text);
        }
        List<String> chunks = new ArrayList<>();
        int start = 0;
        while (start < text.length() && chunks.size() < MAX_EMBED_CHUNKS) {
            int end = Math.min(text.length(), start + EMBED_CHUNK_CHARS);
            if (end < text.length()) {
                int lastSpace = text.lastIndexOf(' ', end);
                if (lastSpace > start + EMBED_CHUNK_CHARS / 2) {
                    end = lastSpace;
                }
            }
            String slice = text.substring(start, end).trim();
            if (!slice.isEmpty()) {
                chunks.add(slice);
            }
            if (end >= text.length()) break;
            start = Math.max(start + 1, end - EMBED_CHUNK_OVERLAP);
        }
        return chunks.isEmpty() ? List.of(text.substring(0, Math.min(text.length(), EMBED_CHUNK_CHARS))) : chunks;
    }

    public static double resolveSimilarityThreshold(AiInterview interview) {
        if (interview == null) return DEFAULT_SIMILARITY_THRESHOLD;
        try {
            return InterviewPolicies.config(interview).policy().resolvedHybridScoring().resolvedThreshold();
        } catch (Exception ex) {
            return DEFAULT_SIMILARITY_THRESHOLD;
        }
    }

    private EmbeddingTarget resolveEmbeddingTarget() {
        var embCfg = configProvider.resolveConfig("INTERVIEW_EMBEDDING");
        if (embCfg != null && embCfg.apiKey() != null && !embCfg.apiKey().isBlank()) {
            String provider = embCfg.provider() != null && !embCfg.provider().isBlank()
                    ? embCfg.provider().trim().toUpperCase(Locale.ROOT)
                    : "GEMINI";
            String rawModel = embCfg.modelName() != null ? embCfg.modelName().trim() : "";
            String model;
            if ("GEMINI".equals(provider)) {
                model = (!rawModel.isBlank() && rawModel.toLowerCase(Locale.ROOT).contains("embedding"))
                        ? rawModel
                        : DEFAULT_EMBEDDING_MODEL;
            } else {
                model = !rawModel.isBlank() ? rawModel : DEFAULT_OPENAI_EMBEDDING_MODEL;
            }
            return new EmbeddingTarget(provider, model, embCfg.apiKey().trim(), embCfg.endpointUrl());
        }
        for (String task : List.of("INTERVIEW_STT", "INTERVIEW_GEN")) {
            var cfg = configProvider.resolveConfig(task);
            if (cfg != null && "GEMINI".equalsIgnoreCase(cfg.provider())
                    && cfg.apiKey() != null && !cfg.apiKey().isBlank()) {
                return new EmbeddingTarget("GEMINI", DEFAULT_EMBEDDING_MODEL, cfg.apiKey().trim(), null);
            }
        }
        String providerKey = configProvider.resolveApiKeyForProvider("GEMINI");
        return (providerKey != null && !providerKey.isBlank())
                ? new EmbeddingTarget("GEMINI", DEFAULT_EMBEDDING_MODEL, providerKey.trim(), null)
                : null;
    }

    /**
     * Index key points of all questions for an interview (Pre-generation / Approval step).
     */
    @Transactional
    public int indexQuestionsKeyPoints(List<AiQuestion> questions) {
        int indexedCount = 0;
        for (AiQuestion question : questions) {
            String rubricJson = question.getRubricJson();
            if (rubricJson == null || rubricJson.isBlank()) continue;

            try {
                JsonNode rubric = mapper.readTree(rubricJson);
                if (rubric.has("keyPoints") && rubric.path("keyPoints").isArray()) {
                    ArrayNode keyPoints = (ArrayNode) rubric.path("keyPoints");
                    boolean updated = false;
                    for (JsonNode kp : keyPoints) {
                        if (kp instanceof ObjectNode kpObj && (!kpObj.has("embedding") || kpObj.path("embedding").isEmpty())) {
                            String pointText = kpObj.path("point").asText("");
                            if (!pointText.isBlank()) {
                                float[] vector = embed(pointText);
                                if (vector.length > 0) {
                                    ArrayNode embNode = kpObj.putArray("embedding");
                                    for (float v : vector) embNode.add(v);
                                    updated = true;
                                    indexedCount++;
                                }
                            }
                        }
                    }
                    if (updated) {
                        question.setRubricJson(mapper.writeValueAsString(rubric));
                        questionRepository.save(question);
                    }
                }
            } catch (Exception ex) {
                log.warn("Could not index key points for question {}: {}", question.getId(), ex.getMessage());
            }
        }
        return indexedCount;
    }

    /**
     * Evaluate one candidate answer against a question's indexed key points.
     */
    @Transactional
    public QuestionRagResult evaluateAnswer(
            AiInterview interview,
            AiQuestion question,
            String candidateAnswer,
            double threshold) {
        if (question == null || question.getRubricJson() == null) {
            return new QuestionRagResult(question != null ? question.getId() : null, "", 0.0, List.of(), List.of(), List.of());
        }

        List<String> matched = new ArrayList<>();
        List<String> missing = new ArrayList<>();
        List<KeyPointMatch> details = new ArrayList<>();

        if (candidateAnswer == null || candidateAnswer.isBlank()) {
            return new QuestionRagResult(question.getId(), question.getQuestionText(), 0.0, matched, missing, details);
        }

        boolean nonSubstantive = isNonSubstantiveAnswer(candidateAnswer);
        float[] answerVector = nonSubstantive ? new float[0] : embed(candidateAnswer);
        if (!nonSubstantive && answerVector.length == 0) {
            log.warn("Embedding unavailable for question {}; skipping vector RAG penalty", question.getId());
            return new QuestionRagResult(question.getId(), question.getQuestionText(), 0.0, matched, missing, details);
        }

        try {
            JsonNode rubric = mapper.readTree(question.getRubricJson());
            if (rubric.has("keyPoints") && rubric.path("keyPoints").isArray()) {
                ArrayNode keyPoints = (ArrayNode) rubric.path("keyPoints");
                int index = 0;
                for (JsonNode kp : keyPoints) {
                    String point = kp.path("point").asText("");
                    String target = kp.path("target").asText("TECHNICAL_KNOWLEDGE");
                    double sim = 0.0;
                    if (!nonSubstantive) {
                        float[] kpVector;
                        if (kp.has("embedding") && kp.path("embedding").isArray() && !kp.path("embedding").isEmpty()) {
                            ArrayNode emb = (ArrayNode) kp.path("embedding");
                            kpVector = new float[emb.size()];
                            for (int i = 0; i < emb.size(); i++) kpVector[i] = (float) emb.get(i).asDouble();
                        } else {
                            kpVector = embed(point);
                        }
                        sim = (answerVector.length > 0 && kpVector.length > 0)
                                ? cosineSimilarity(answerVector, kpVector) : 0.0;
                    }
                    boolean isMatch = !nonSubstantive && sim >= threshold;

                    if (isMatch) matched.add(point);
                    else missing.add(point);

                    details.add(new KeyPointMatch(index++, point, target, sim, isMatch));
                }
            }
        } catch (Exception ex) {
            log.warn("Error evaluating answer for question {}: {}", question.getId(), ex.getMessage());
        }

        int total = details.size();
        double matchPct = total > 0 ? ((double) matched.size() / total) * 100.0 : 0.0;
        matchPct = BigDecimal.valueOf(matchPct).setScale(2, RoundingMode.HALF_UP).doubleValue();

        double avgSim = details.stream().mapToDouble(KeyPointMatch::similarity).average().orElse(0.0);

        try {
            auditRepository.save(AiInterviewRagAudit.builder()
                    .aiInterview(interview)
                    .aiQuestion(question)
                    .candidateAnswer(candidateAnswer)
                    .similarityScore(BigDecimal.valueOf(avgSim).setScale(4, RoundingMode.HALF_UP))
                    .thresholdUsed(BigDecimal.valueOf(threshold).setScale(4, RoundingMode.HALF_UP))
                    .matchedKeypointsJson(mapper.writeValueAsString(matched))
                    .missingKeypointsJson(mapper.writeValueAsString(missing))
                    .build());
        } catch (Exception ex) {
            log.warn("Could not save RAG audit log: {}", ex.getMessage());
        }

        return new QuestionRagResult(question.getId(), question.getQuestionText(), matchPct, matched, missing, details);
    }

    /**
     * Holistic RAG evaluation for an interview conversation when per-question AiAnswer rows are absent.
     * Evaluates each question against individual candidate turns (1:1 when aligned, or max-similarity across turns)
     * instead of concatenating and truncating the whole transcript.
     */
    @Transactional
    public RagInterviewSummary evaluateInterviewConversation(
            AiInterview interview,
            List<InterviewMessage> messages,
            List<AiQuestion> questions,
            double threshold) {
        List<QuestionRagResult> results = new ArrayList<>();
        int totalKeyPoints = 0;
        int totalMatchedKeyPoints = 0;

        List<String> userTurns = messages.stream()
                .filter(m -> "USER".equals(m.getRole()) && m.getContent() != null && !m.getContent().isBlank())
                .map(m -> m.getContent().trim())
                .filter(text -> !InterviewConversationService.isRepeatRequest(text))
                .toList();

        if (userTurns.size() == questions.size() && !userTurns.isEmpty()) {
            for (int i = 0; i < questions.size(); i++) {
                QuestionRagResult res = evaluateAnswer(interview, questions.get(i), userTurns.get(i), threshold);
                results.add(res);
                totalKeyPoints += res.details().size();
                totalMatchedKeyPoints += res.matchedKeyPoints().size();
            }
        } else {
            List<float[]> turnVectors = new ArrayList<>(userTurns.size());
            for (String turn : userTurns) {
                turnVectors.add(isNonSubstantiveAnswer(turn) ? new float[0] : embed(turn));
            }
            for (AiQuestion question : questions) {
                QuestionRagResult res = evaluateQuestionAgainstTurns(interview, question, userTurns, turnVectors, threshold);
                results.add(res);
                totalKeyPoints += res.details().size();
                totalMatchedKeyPoints += res.matchedKeyPoints().size();
            }
        }

        double overallPct = totalKeyPoints > 0
                ? ((double) totalMatchedKeyPoints / totalKeyPoints) * 100.0 : 0.0;
        overallPct = BigDecimal.valueOf(overallPct).setScale(2, RoundingMode.HALF_UP).doubleValue();

        return new RagInterviewSummary(overallPct, threshold, totalKeyPoints, totalMatchedKeyPoints, results);
    }

    private QuestionRagResult evaluateQuestionAgainstTurns(
            AiInterview interview,
            AiQuestion question,
            List<String> userTurns,
            List<float[]> turnVectors,
            double threshold) {
        if (question == null || question.getRubricJson() == null) {
            return new QuestionRagResult(question != null ? question.getId() : null, "", 0.0, List.of(), List.of(), List.of());
        }
        List<String> matched = new ArrayList<>();
        List<String> missing = new ArrayList<>();
        List<KeyPointMatch> details = new ArrayList<>();
        if (userTurns.isEmpty()) {
            return new QuestionRagResult(question.getId(), question.getQuestionText(), 0.0, matched, missing, details);
        }

        int bestTurnIdx = 0;
        double bestTurnScoreSum = -1.0;
        try {
            JsonNode rubric = mapper.readTree(question.getRubricJson());
            if (rubric.has("keyPoints") && rubric.path("keyPoints").isArray()) {
                ArrayNode keyPoints = (ArrayNode) rubric.path("keyPoints");
                double[] turnAccum = new double[userTurns.size()];
                int index = 0;
                for (JsonNode kp : keyPoints) {
                    String point = kp.path("point").asText("");
                    String target = kp.path("target").asText("TECHNICAL_KNOWLEDGE");
                    float[] kpVector;
                    if (kp.has("embedding") && kp.path("embedding").isArray() && !kp.path("embedding").isEmpty()) {
                        ArrayNode emb = (ArrayNode) kp.path("embedding");
                        kpVector = new float[emb.size()];
                        for (int i = 0; i < emb.size(); i++) kpVector[i] = (float) emb.get(i).asDouble();
                    } else {
                        kpVector = embed(point);
                    }

                    double maxSim = 0.0;
                    for (int t = 0; t < turnVectors.size(); t++) {
                        float[] tv = turnVectors.get(t);
                        double sim = (tv.length > 0 && kpVector.length > 0) ? cosineSimilarity(tv, kpVector) : 0.0;
                        turnAccum[t] += sim;
                        if (sim > maxSim) maxSim = sim;
                    }
                    boolean isMatch = maxSim >= threshold;
                    if (isMatch) matched.add(point);
                    else missing.add(point);
                    details.add(new KeyPointMatch(index++, point, target, maxSim, isMatch));
                }
                for (int t = 0; t < turnAccum.length; t++) {
                    if (turnAccum[t] > bestTurnScoreSum) {
                        bestTurnScoreSum = turnAccum[t];
                        bestTurnIdx = t;
                    }
                }
            }
        } catch (Exception ex) {
            log.warn("Error evaluating multi-turn answer for question {}: {}", question.getId(), ex.getMessage());
        }

        int total = details.size();
        double matchPct = total > 0 ? ((double) matched.size() / total) * 100.0 : 0.0;
        matchPct = BigDecimal.valueOf(matchPct).setScale(2, RoundingMode.HALF_UP).doubleValue();
        double avgSim = details.stream().mapToDouble(KeyPointMatch::similarity).average().orElse(0.0);

        try {
            auditRepository.save(AiInterviewRagAudit.builder()
                    .aiInterview(interview)
                    .aiQuestion(question)
                    .candidateAnswer(userTurns.get(bestTurnIdx))
                    .similarityScore(BigDecimal.valueOf(avgSim).setScale(4, RoundingMode.HALF_UP))
                    .thresholdUsed(BigDecimal.valueOf(threshold).setScale(4, RoundingMode.HALF_UP))
                    .matchedKeypointsJson(mapper.writeValueAsString(matched))
                    .missingKeypointsJson(mapper.writeValueAsString(missing))
                    .build());
        } catch (Exception ex) {
            log.warn("Could not save RAG audit log: {}", ex.getMessage());
        }

        return new QuestionRagResult(question.getId(), question.getQuestionText(), matchPct, matched, missing, details);
    }

    /**
     * Evaluate a list of submitted AiAnswer records using RAG & Vector similarity.
     */
    @Transactional
    public RagInterviewSummary evaluateAnswers(
            AiInterview interview,
            List<AiAnswer> answers,
            double threshold) {
        List<QuestionRagResult> results = new ArrayList<>();
        int totalKeyPoints = 0;
        int totalMatchedKeyPoints = 0;

        for (AiAnswer answer : answers) {
            AiQuestion question = answer.getAiQuestion();
            QuestionRagResult res = evaluateAnswer(interview, question, answer.getAnswerText(), threshold);
            results.add(res);
            totalKeyPoints += res.details().size();
            totalMatchedKeyPoints += res.matchedKeyPoints().size();
        }

        double overallPct = totalKeyPoints > 0
                ? ((double) totalMatchedKeyPoints / totalKeyPoints) * 100.0 : 0.0;
        overallPct = BigDecimal.valueOf(overallPct).setScale(2, RoundingMode.HALF_UP).doubleValue();

        return new RagInterviewSummary(overallPct, threshold, totalKeyPoints, totalMatchedKeyPoints, results);
    }

    /**
     * Rejects "I don't know" / skip / ultra-short non-answers before vector cosine comparison,
     * because multilingual embeddings can assign ~0.55+ baseline similarity to short same-language text.
     */
    private static boolean isNonSubstantiveAnswer(String answer) {
        if (answer == null) return true;
        String normalized = answer.toLowerCase(Locale.ROOT)
                .replaceAll("[\\p{Punct}]+", " ")
                .replaceAll("\\s+", " ")
                .trim();
        if (normalized.isEmpty() || normalized.length() < 12) {
            return true;
        }
        String[] words = normalized.split(" ");
        if (words.length <= 4 && normalized.matches(
                ".*(không biết|chưa biết|chưa rõ|không rõ|không nhớ|chưa làm|chưa từng|bỏ qua|don t know|dont know|no idea|not sure|skip|pass|わからない|分かりません|知りません).*")) {
            return true;
        }
        return normalized.matches(
                "^(tôi |mình |em |i )?(không biết|chưa biết|không rõ|chưa rõ|không nhớ|bỏ qua|don t know|dont know|i don t know|no idea|skip|none|nothing|n a|na|わからない|分かりません|知りません)$");
    }

    /**
     * Compute final hybrid score combining Vector RAG and LLM using the interview's configured weights.
     */
    public static BigDecimal applyHybridScoring(
            AiInterview interview,
            RagInterviewSummary ragSummary,
            BigDecimal llmScore,
            ObjectNode report,
            ObjectMapper mapper) {
        if (ragSummary == null || ragSummary.totalKeyPoints() <= 0) {
            return llmScore;
        }
        var hybrid = InterviewPolicies.config(interview).policy().resolvedHybridScoring();
        int vectorWeight = hybrid.vectorWeight();
        int llmWeight = hybrid.llmWeight();

        BigDecimal ragScore = BigDecimal.valueOf(ragSummary.overallSemanticMatchPercentage());
        BigDecimal finalScore = BigDecimal.valueOf(vectorWeight / 100.0).multiply(ragScore)
                .add(BigDecimal.valueOf(llmWeight / 100.0).multiply(llmScore))
                .setScale(2, RoundingMode.HALF_UP);

        report.put("overallScore", finalScore);
        report.put("ragScore", ragScore);
        report.put("vectorWeight", vectorWeight);
        report.put("llmWeight", llmWeight);

        var ragNode = report.putObject("ragSemanticEvaluation");
        ragNode.put("semanticMatchPercentage", ragSummary.overallSemanticMatchPercentage());
        ragNode.put("threshold", ragSummary.thresholdUsed());
        ragNode.put("totalKeyPoints", ragSummary.totalKeyPoints());
        ragNode.put("matchedKeyPoints", ragSummary.totalMatchedKeyPoints());
        ragNode.put("vectorWeight", vectorWeight);
        ragNode.put("llmWeight", llmWeight);
        ragNode.set("details", mapper.valueToTree(ragSummary.results()));
        return finalScore;
    }

    /**
     * Retrieve top-K internal knowledge chunks for the interview's job and attach them to the LLM payload.
     */
    public static void attachCompanyKnowledgeContext(
            ObjectNode payload,
            AiInterview interview,
            JobKnowledgeService jobKnowledgeService,
            String queryHint,
            int topK) {
        List<String> hints = (queryHint != null && !queryHint.isBlank()) ? List.of(queryHint) : List.of();
        attachCompanyKnowledgeContext(payload, interview, jobKnowledgeService, hints, topK);
    }

    /**
     * Retrieve top-K internal knowledge chunks dynamically across multiple per-question / per-answer queries,
     * deduplicating and ranking by highest hybrid similarity.
     */
    public static void attachCompanyKnowledgeContext(
            ObjectNode payload,
            AiInterview interview,
            JobKnowledgeService jobKnowledgeService,
            List<String> queryHints,
            int topK) {
        if (payload == null || jobKnowledgeService == null || interview == null
                || interview.getApplication() == null || interview.getApplication().getJob() == null) {
            return;
        }
        try {
            var job = interview.getApplication().getJob();
            Long jobId = job.getId();
            String jobTitle = job.getTitle() != null ? job.getTitle().trim() : "";

            List<String> queries = new ArrayList<>();
            if (queryHints != null) {
                for (String hint : queryHints) {
                    if (hint == null || hint.isBlank()) continue;
                    String q = (jobTitle.isEmpty() ? hint.trim() : jobTitle + " " + hint.trim());
                    if (!queries.contains(q)) {
                        queries.add(q);
                    }
                    if (queries.size() >= 6) break;
                }
            }
            if (queries.isEmpty() && !jobTitle.isEmpty()) {
                queries.add(jobTitle);
            }
            if (queries.isEmpty()) return;

            int safeTopK = Math.max(1, topK);
            Map<String, com.smarthire.tenant.knowledge.dto.JobKnowledgeDto.KnowledgeChunkMatch> dedup = new LinkedHashMap<>();

            for (String q : queries) {
                var hits = jobKnowledgeService.searchRelevantChunks(jobId, q, safeTopK, 0.40);
                if (hits == null) continue;
                for (var chunk : hits) {
                    String key = (chunk.documentId() != null ? chunk.documentId() : "d") + ":" + chunk.chunkIndex();
                    dedup.merge(key, chunk, (a, b) -> a.similarity() >= b.similarity() ? a : b);
                }
            }
            if (dedup.isEmpty()) return;

            var matchedChunks = dedup.values().stream()
                    .sorted(Comparator.comparingDouble(
                            com.smarthire.tenant.knowledge.dto.JobKnowledgeDto.KnowledgeChunkMatch::similarity).reversed())
                    .limit(safeTopK)
                    .toList();

            var kbArray = payload.putArray("companyKnowledgeContext");
            for (var chunk : matchedChunks) {
                var node = kbArray.addObject();
                node.put("documentTitle", chunk.documentTitle());
                node.put("snippet", chunk.snippet());
                node.put("similarity", BigDecimal.valueOf(chunk.similarity()).setScale(3, RoundingMode.HALF_UP).doubleValue());
            }
            log.info("RAG: Injected {} knowledge chunks across {} queries into payload for interview #{} (job #{})",
                    matchedChunks.size(), queries.size(), interview.getId(), jobId);
        } catch (Exception ex) {
            log.warn("Could not retrieve RAG knowledge chunks for interview #{}: {}", interview.getId(), ex.getMessage());
        }
    }
}
