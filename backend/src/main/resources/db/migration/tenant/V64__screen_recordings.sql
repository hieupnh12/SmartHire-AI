-- V64: Screen recording video metadata on assessment submissions and AI interviews
ALTER TABLE submissions
    ADD COLUMN screen_recording_url VARCHAR(512) NULL,
    ADD COLUMN screen_recording_public_id VARCHAR(255) NULL,
    ADD COLUMN screen_recording_duration_seconds INT NULL,
    ADD COLUMN screen_recording_uploaded_at TIMESTAMP NULL;

ALTER TABLE ai_interviews
    ADD COLUMN screen_recording_url VARCHAR(512) NULL,
    ADD COLUMN screen_recording_public_id VARCHAR(255) NULL,
    ADD COLUMN screen_recording_duration_seconds INT NULL,
    ADD COLUMN screen_recording_uploaded_at TIMESTAMP NULL;
