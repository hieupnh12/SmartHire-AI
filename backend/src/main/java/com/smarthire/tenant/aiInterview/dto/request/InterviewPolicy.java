package com.smarthire.tenant.aiInterview.dto.request;

import jakarta.validation.Valid;
import jakarta.validation.constraints.*;
import java.util.List;
import java.util.Map;

public record InterviewPolicy(
        @Min(1) @Max(180) int durationMinutes,
        @Min(1) @Max(5) int maxAttempts,
        boolean miniAssessmentEnabled,
        @Min(3) @Max(10) int miniQuestionCount,
        @Min(0) @Max(100) int miniWeight,
        @Min(0) int miniAfterStage,
        @NotNull Map<String, @NotNull @Min(0) @Max(100) Integer> weights,
        @NotNull @Size(max = 30) List<@NotBlank String> selectedSkills,
        @NotNull @Size(max = 20) List<@NotNull @Valid Stage> stages,
        Integer schemaVersion,
        String interviewMode,
        Review review,
        Voice voice,
        List<@Valid Process> processes,
        @Valid Availability availability,
        @Valid HybridScoring hybridScoring) {
    public InterviewPolicy(int durationMinutes, int maxAttempts, boolean miniAssessmentEnabled, int miniQuestionCount,
            int miniWeight, int miniAfterStage, Map<String, Integer> weights, List<String> selectedSkills, List<Stage> stages,
            Integer schemaVersion, String interviewMode, Review review, Voice voice, List<Process> processes) {
        this(durationMinutes, maxAttempts, miniAssessmentEnabled, miniQuestionCount, miniWeight, miniAfterStage,
                weights, selectedSkills, stages, schemaVersion, interviewMode, review, voice, processes, null, null);
    }
    public InterviewPolicy(int durationMinutes, int maxAttempts, boolean miniAssessmentEnabled, int miniQuestionCount,
            int miniWeight, int miniAfterStage, Map<String, Integer> weights, List<String> selectedSkills, List<Stage> stages,
            Integer schemaVersion, String interviewMode, Review review, Voice voice, List<Process> processes,
            Availability availability) {
        this(durationMinutes, maxAttempts, miniAssessmentEnabled, miniQuestionCount, miniWeight, miniAfterStage,
                weights, selectedSkills, stages, schemaVersion, interviewMode, review, voice, processes, availability, null);
    }
    public InterviewPolicy withAvailability(Availability value) {
        return new InterviewPolicy(durationMinutes, maxAttempts, miniAssessmentEnabled, miniQuestionCount, miniWeight,
                miniAfterStage, weights, selectedSkills, stages, schemaVersion, interviewMode, review, voice, processes, value, hybridScoring);
    }
    public HybridScoring resolvedHybridScoring() {
        if (hybridScoring == null || hybridScoring.vectorWeight() == null || hybridScoring.llmWeight() == null) {
            return new HybridScoring(40, 60, 0.65);
        }
        return hybridScoring;
    }
    public record HybridScoring(
            @NotNull @Min(0) @Max(100) Integer vectorWeight,
            @NotNull @Min(0) @Max(100) Integer llmWeight,
            @DecimalMin("0.10") @DecimalMax("0.95") Double similarityThreshold) {
        public HybridScoring(Integer vectorWeight, Integer llmWeight) {
            this(vectorWeight, llmWeight, 0.65);
        }
        public double resolvedThreshold() {
            return similarityThreshold != null ? similarityThreshold : 0.65;
        }
        @AssertTrue(message = "Tỷ lệ Vector RAG và LLM phải có tổng bằng 100%")
        public boolean isSumValid() {
            return vectorWeight != null && llmWeight != null && (vectorWeight + llmWeight == 100);
        }
    }
    public record Availability(@NotNull @Pattern(regexp = "RELATIVE|ABSOLUTE") String mode,
                               @Min(0) @Max(8760) Integer startDelayHours,
                               @Min(1) @Max(8760) Integer completionWindowHours) {}
    public InterviewPolicy(int durationMinutes, int maxAttempts, boolean miniAssessmentEnabled, int miniQuestionCount,
            int miniWeight, int miniAfterStage, Map<String, Integer> weights, List<String> selectedSkills, List<Stage> stages) {
        this(durationMinutes, maxAttempts, miniAssessmentEnabled, miniQuestionCount, miniWeight, miniAfterStage,
                weights, selectedSkills, stages, null, null, null, null, null);
    }
    public record Stage(@NotBlank @Size(max = 120) String title,
            @Min(1) @Max(30) int questionCount,
            @NotEmpty List<@NotBlank String> competencies,
            @NotNull List<@NotBlank String> skills) {}

    public record Review(boolean showCorrectAnswer, boolean showExplanationAfterInterview) {}
    public record Voice(boolean enabled, String language, boolean recordAudio, boolean generateTranscript,
                        boolean ttsEnabled, boolean realTimeInteraction) {}
    public record Process(@NotBlank @Size(max = 64) String key, boolean enabled, @Min(1) int order,
                          @Min(0) @Max(100) int weight, @NotNull Map<String, Object> config) {}
}
