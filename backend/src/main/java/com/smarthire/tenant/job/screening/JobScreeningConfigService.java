package com.smarthire.tenant.job.screening;

import com.smarthire.domain.enums.RecruitmentStageCode;
import com.smarthire.domain.tenant.entity.Job;
import com.smarthire.domain.tenant.entity.JobScreeningConfig;
import com.smarthire.domain.tenant.repository.JobScreeningConfigRepository;
import com.smarthire.tenant.job.dto.JobModels.CvScreeningConfigView;
import com.smarthire.tenant.job.dto.JobModels.GateScreeningConfigView;
import com.smarthire.tenant.job.dto.JobModels.StageItem;
import java.math.BigDecimal;
import java.math.RoundingMode;
import java.util.List;
import org.springframework.stereotype.Service;

@Service
public class JobScreeningConfigService {
    /** Snapshot of the previous hardcoded CV formula so old jobs and omitted create payloads keep working. */
    public static final BigDecimal LEGACY_SKILL = new BigDecimal("40.00");
    public static final BigDecimal LEGACY_PREFERRED = new BigDecimal("8.00");
    public static final BigDecimal LEGACY_EXPERIENCE = new BigDecimal("12.00");
    public static final BigDecimal LEGACY_EDUCATION = BigDecimal.ZERO.setScale(2);
    public static final BigDecimal LEGACY_JACCARD = new BigDecimal("15.00");
    public static final BigDecimal LEGACY_SEMANTIC = new BigDecimal("25.00");
    public static final BigDecimal LEGACY_CV_THRESHOLD = new BigDecimal("60.00");
    public static final BigDecimal LEGACY_GATE_CV = new BigDecimal("40.00");
    public static final BigDecimal LEGACY_GATE_INTERVIEW = new BigDecimal("35.00");
    public static final BigDecimal LEGACY_GATE_ASSESSMENT = new BigDecimal("25.00");
    public static final BigDecimal LEGACY_GATE_THRESHOLD = new BigDecimal("70.00");

    private final JobScreeningConfigRepository configs;
    private final ScreeningConfigValidator validator;

    public JobScreeningConfigService(JobScreeningConfigRepository configs, ScreeningConfigValidator validator) {
        this.configs = configs;
        this.validator = validator;
    }

    public JobScreeningConfig require(long jobId) {
        return configs.findById(jobId).orElseGet(() -> save(jobId, snapshot()));
    }

    public JobScreeningConfig saveForJob(Job job, CvScreeningConfigView cv, GateScreeningConfigView gate) {
        return saveForJob(job, cv, gate, null);
    }

    public JobScreeningConfig saveForJob(
            Job job,
            CvScreeningConfigView cv,
            GateScreeningConfigView gate,
            List<StageItem> stages) {
        JobScreeningConfig existing = configs.findById(job.getId()).orElse(null);
        JobScreeningConfig next = existing == null ? snapshot() : existing;
        if (cv != null) {
            validator.requireCvWeights(
                    cv.skillWeight(), cv.preferredWeight(), cv.experienceWeight(),
                    cv.educationWeight(), cv.jaccardWeight(), cv.semanticWeight(), cv.passThreshold());
            next.setCvSkillWeight(cv.skillWeight());
            next.setCvPreferredWeight(cv.preferredWeight());
            next.setCvExperienceWeight(cv.experienceWeight());
            next.setCvEducationWeight(cv.educationWeight());
            next.setCvJaccardWeight(cv.jaccardWeight());
            next.setCvSemanticWeight(cv.semanticWeight());
            next.setCvPassThreshold(cv.passThreshold());
        }
        if (gate != null) {
            BigDecimal rawCv = gate.cvWeight();
            BigDecimal rawIv = gate.aiInterviewWeight();
            BigDecimal rawAs = gate.assessmentWeight();
            boolean requireSum100;
            boolean validInputs = rawCv != null && rawIv != null && rawAs != null
                    && rawCv.signum() >= 0 && rawIv.signum() >= 0 && rawAs.signum() >= 0;
            if (validInputs && stages != null && !stages.isEmpty()) {
                boolean cvActive = isStageActive(stages, RecruitmentStageCode.SCREENING);
                boolean ivActive = isStageActive(stages, RecruitmentStageCode.INTERVIEW);
                boolean asActive = isStageActive(stages, RecruitmentStageCode.ASSESSMENT);
                BigDecimal[] normalized = normalizeActiveWeights(
                        new BigDecimal[] {
                            cvActive ? nz(rawCv) : BigDecimal.ZERO,
                            ivActive ? nz(rawIv) : BigDecimal.ZERO,
                            asActive ? nz(rawAs) : BigDecimal.ZERO
                        },
                        new boolean[] {cvActive, ivActive, asActive});
                rawCv = normalized[0];
                rawIv = normalized[1];
                rawAs = normalized[2];
                requireSum100 = cvActive || ivActive || asActive;
            } else {
                BigDecimal sum = nz(rawCv).add(nz(rawIv)).add(nz(rawAs));
                requireSum100 = sum.signum() != 0;
            }
            validator.requireGateWeights(rawCv, rawIv, rawAs, gate.passThreshold(), requireSum100);
            next.setGateCvWeight(rawCv);
            next.setGateInterviewWeight(rawIv);
            next.setGateAssessmentWeight(rawAs);
            next.setGatePassThreshold(gate.passThreshold());
        }
        return save(job.getId(), next);
    }

    /** Re-normalizes GateScore weights so disabled stages have weight 0 and active automated rounds sum to 100. */
    public JobScreeningConfig syncGateWeightsForStages(Job job, List<StageItem> stages) {
        if (job == null || job.getId() == null || stages == null || stages.isEmpty()) {
            return null;
        }
        boolean cvActive = isStageActive(stages, RecruitmentStageCode.SCREENING);
        boolean interviewActive = isStageActive(stages, RecruitmentStageCode.INTERVIEW);
        boolean assessmentActive = isStageActive(stages, RecruitmentStageCode.ASSESSMENT);

        JobScreeningConfig config = configs.findById(job.getId()).orElseGet(JobScreeningConfigService::snapshot);
        BigDecimal cv = cvActive ? nz(config.getGateCvWeight()) : BigDecimal.ZERO.setScale(2);
        BigDecimal iv = interviewActive ? nz(config.getGateInterviewWeight()) : BigDecimal.ZERO.setScale(2);
        BigDecimal as = assessmentActive ? nz(config.getGateAssessmentWeight()) : BigDecimal.ZERO.setScale(2);

        if (!cvActive && !interviewActive && !assessmentActive) {
            config.setGateCvWeight(BigDecimal.ZERO.setScale(2));
            config.setGateInterviewWeight(BigDecimal.ZERO.setScale(2));
            config.setGateAssessmentWeight(BigDecimal.ZERO.setScale(2));
            return save(job.getId(), config);
        }

        BigDecimal[] normalized = normalizeActiveWeights(
                new BigDecimal[] {cv, iv, as},
                new boolean[] {cvActive, interviewActive, assessmentActive});
        config.setGateCvWeight(normalized[0]);
        config.setGateInterviewWeight(normalized[1]);
        config.setGateAssessmentWeight(normalized[2]);
        return save(job.getId(), config);
    }

    private static boolean isStageActive(List<StageItem> stages, RecruitmentStageCode code) {
        return stages.stream()
                .filter(s -> code.name().equalsIgnoreCase(s.stageCode()))
                .findFirst()
                .map(StageItem::active)
                .orElse(true);
    }

    private static BigDecimal[] normalizeActiveWeights(BigDecimal[] raw, boolean[] active) {
        BigDecimal total = BigDecimal.ZERO;
        int activeCount = 0;
        for (int i = 0; i < 3; i++) {
            if (active[i]) {
                activeCount++;
                total = total.add(raw[i]);
            }
        }
        BigDecimal hundred = new BigDecimal("100.00");
        BigDecimal[] out = {
            BigDecimal.ZERO.setScale(2), BigDecimal.ZERO.setScale(2), BigDecimal.ZERO.setScale(2)
        };
        if (activeCount == 0) return out;
        if (total.compareTo(hundred) == 0) {
            for (int i = 0; i < 3; i++) {
                out[i] = active[i] ? raw[i].setScale(2, RoundingMode.HALF_UP) : BigDecimal.ZERO.setScale(2);
            }
            return out;
        }
        if (total.signum() <= 0) {
            BigDecimal share = hundred.divide(BigDecimal.valueOf(activeCount), 2, RoundingMode.DOWN);
            BigDecimal allocated = BigDecimal.ZERO;
            int firstActive = -1;
            for (int i = 0; i < 3; i++) {
                if (!active[i]) continue;
                if (firstActive < 0) firstActive = i;
                out[i] = share;
                allocated = allocated.add(share);
            }
            if (firstActive >= 0) {
                out[firstActive] = out[firstActive].add(hundred.subtract(allocated));
            }
            return out;
        }
        BigDecimal allocated = BigDecimal.ZERO;
        int firstActive = -1;
        for (int i = 0; i < 3; i++) {
            if (!active[i]) continue;
            if (firstActive < 0) firstActive = i;
            out[i] = raw[i].multiply(hundred).divide(total, 2, RoundingMode.HALF_UP);
            allocated = allocated.add(out[i]);
        }
        if (firstActive >= 0 && allocated.compareTo(hundred) != 0) {
            out[firstActive] = out[firstActive].add(hundred.subtract(allocated));
        }
        return out;
    }

    private static BigDecimal nz(BigDecimal v) {
        return v == null ? BigDecimal.ZERO : v;
    }

    public JobScreeningConfig copyTo(Job target, JobScreeningConfig source) {
        return save(target.getId(), source == null ? snapshot() : copy(source));
    }

    private JobScreeningConfig save(Long jobId, JobScreeningConfig config) {
        if (jobId == null) {
            throw new IllegalStateException("Job must be persisted before saving screening config");
        }
        config.setJobId(jobId);
        return configs.save(config);
    }

    public static JobScreeningConfig snapshot() {
        JobScreeningConfig config = new JobScreeningConfig();
        config.setCvSkillWeight(LEGACY_SKILL);
        config.setCvPreferredWeight(LEGACY_PREFERRED);
        config.setCvExperienceWeight(LEGACY_EXPERIENCE);
        config.setCvEducationWeight(LEGACY_EDUCATION);
        config.setCvJaccardWeight(LEGACY_JACCARD);
        config.setCvSemanticWeight(LEGACY_SEMANTIC);
        config.setCvPassThreshold(LEGACY_CV_THRESHOLD);
        config.setGateCvWeight(LEGACY_GATE_CV);
        config.setGateInterviewWeight(LEGACY_GATE_INTERVIEW);
        config.setGateAssessmentWeight(LEGACY_GATE_ASSESSMENT);
        config.setGatePassThreshold(LEGACY_GATE_THRESHOLD);
        return config;
    }

    private static JobScreeningConfig copy(JobScreeningConfig source) {
        JobScreeningConfig config = snapshot();
        config.setCvSkillWeight(source.getCvSkillWeight());
        config.setCvPreferredWeight(source.getCvPreferredWeight());
        config.setCvExperienceWeight(source.getCvExperienceWeight());
        config.setCvEducationWeight(source.getCvEducationWeight());
        config.setCvJaccardWeight(source.getCvJaccardWeight());
        config.setCvSemanticWeight(source.getCvSemanticWeight());
        config.setCvPassThreshold(source.getCvPassThreshold());
        config.setGateCvWeight(source.getGateCvWeight());
        config.setGateInterviewWeight(source.getGateInterviewWeight());
        config.setGateAssessmentWeight(source.getGateAssessmentWeight());
        config.setGatePassThreshold(source.getGatePassThreshold());
        return config;
    }
}
