package com.smarthire.tenant.assessment.mapper;

import org.springframework.stereotype.Component;
import com.smarthire.domain.enums.TestOrigin;
import com.smarthire.domain.tenant.entity.JobTest;
import com.smarthire.tenant.assessment.dto.response.JobTestResponse;
import com.smarthire.domain.tenant.entity.Question;
import com.smarthire.domain.tenant.entity.Option;
import com.smarthire.domain.tenant.entity.User;
import com.smarthire.tenant.assessment.dto.response.QuestionResponse;
import com.smarthire.tenant.assessment.dto.response.SubmissionResponse.CandidateQuestion;
import com.smarthire.tenant.assessment.dto.response.SubmissionResponse.CandidateOption;
import java.util.List;

/**
 * Map entities &lt;-&gt; DTOs for assessment module.
 * Prefer MapStruct when mapping grows.
 */
@Component
public class AssessmentMapper {
    public QuestionResponse question(Question question, List<Option> options) {
        return new QuestionResponse(
                question.getId(),
                question.getQuestionText(),
                question.getQuestionType(),
                question.getPoints(),
                question.getQuestionOrder(),
                question.getDifficulty(),
                question.getSkill(),
                question.getExplanation(),
                options.stream()
                        .map(option -> new QuestionResponse.OptionResponse(
                                option.getId(), option.getOptionText(), option.isCorrect()))
                        .toList(), question.getRubricJson(), com.smarthire.tenant.assessment.dto.request.CodingRequest.from(question.getCodingProblem(), false));
    }

    public CandidateQuestion candidateQuestion(Question question, List<Option> options) {
        // Authoring metadata (difficulty/skill/explanation) is staff-only; never expose explanation.
        return new CandidateQuestion(
                question.getId(),
                question.getQuestionText(),
                question.getQuestionType(),
                question.getPoints(),
                question.getQuestionOrder(),
                options.stream()
                        .map(option -> new CandidateOption(option.getId(), option.getOptionText()))
                        .toList(), com.smarthire.tenant.assessment.dto.request.CodingRequest.from(question.getCodingProblem(), true));
    }

    public JobTestResponse response(JobTest test) {
        User creator = test.getCreatedBy();
        return new JobTestResponse(
                test.getId(),
                test.getJob().getId(),
                test.getTitle(),
                test.getDescription(),
                test.getDurationMinutes(),
                test.getPassingScore(),
                test.getStatus(),
                test.getCreatedAt(),
                test.getUpdatedAt(),
                creator != null ? creator.getId() : null,
                creator != null ? creator.getFullName() : null,
                test.getObjectiveDurationMinutes(),
                test.getCodingTestWeightPercent(),
                test.getAssignedApplication() != null ? test.getAssignedApplication().getId() : null,
                test.getOrigin() == null ? TestOrigin.AUTHORED : test.getOrigin(),
                test.isAutoGradingEnabled(),
                test.isStrictProctorEnabled(),
                test.getProctorMeetUrl(),
                test.getDisplayTimeNote());
    }
}
