CREATE TABLE IF NOT EXISTS tenant_recruitment_policies (
    id BIGINT AUTO_INCREMENT PRIMARY KEY,
    stages_json JSON NOT NULL,
    allow_job_override TINYINT(1) NOT NULL DEFAULT 1,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

INSERT INTO tenant_recruitment_policies (stages_json, allow_job_override)
SELECT JSON_ARRAY(
    JSON_OBJECT('stageCode', 'APPLIED', 'sortOrder', 0, 'active', true),
    JSON_OBJECT('stageCode', 'SCREENING', 'sortOrder', 1, 'active', true),
    JSON_OBJECT('stageCode', 'ASSESSMENT', 'sortOrder', 2, 'active', true),
    JSON_OBJECT('stageCode', 'INTERVIEW', 'sortOrder', 3, 'active', true),
    JSON_OBJECT('stageCode', 'HUMAN_INTERVIEW', 'sortOrder', 4, 'active', true),
    JSON_OBJECT('stageCode', 'OFFER', 'sortOrder', 5, 'active', true),
    JSON_OBJECT('stageCode', 'HIRED', 'sortOrder', 6, 'active', true)
), 1
WHERE NOT EXISTS (SELECT 1 FROM tenant_recruitment_policies);

UPDATE recruitment_stages rs
SET rs.sort_order = rs.sort_order + 1
WHERE rs.stage_code IN ('OFFER', 'HIRED')
  AND NOT EXISTS (
      SELECT 1 FROM (
          SELECT DISTINCT job_id FROM recruitment_stages WHERE stage_code = 'HUMAN_INTERVIEW'
      ) existing WHERE existing.job_id = rs.job_id
  );

INSERT INTO recruitment_stages (job_id, stage_code, name, sort_order, is_terminal, active)
SELECT j.id,
       'HUMAN_INTERVIEW',
       'Human Interview',
       COALESCE((
           SELECT MIN(rs_offer.sort_order) - 1
           FROM recruitment_stages rs_offer
           WHERE rs_offer.job_id = j.id AND rs_offer.stage_code = 'OFFER'
       ), 4),
       0,
       1
FROM jobs j
WHERE EXISTS (SELECT 1 FROM recruitment_stages rs_any WHERE rs_any.job_id = j.id)
  AND NOT EXISTS (
      SELECT 1 FROM recruitment_stages rs_hi
      WHERE rs_hi.job_id = j.id AND rs_hi.stage_code = 'HUMAN_INTERVIEW'
  );

