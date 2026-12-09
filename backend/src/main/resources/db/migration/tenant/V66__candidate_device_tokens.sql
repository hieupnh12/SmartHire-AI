-- V66: Store candidate mobile FCM device tokens for push notifications
CREATE TABLE IF NOT EXISTS candidate_device_tokens (
    id BIGINT AUTO_INCREMENT PRIMARY KEY,
    candidate_id BIGINT NOT NULL,
    fcm_token VARCHAR(512) NOT NULL,
    platform VARCHAR(32) NULL,
    device_model VARCHAR(128) NULL,
    app_version VARCHAR(64) NULL,
    last_seen_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    CONSTRAINT fk_cdt_candidate FOREIGN KEY (candidate_id) REFERENCES candidates (id) ON DELETE CASCADE,
    UNIQUE KEY uk_cdt_fcm_token (fcm_token),
    KEY idx_cdt_candidate (candidate_id)
);

