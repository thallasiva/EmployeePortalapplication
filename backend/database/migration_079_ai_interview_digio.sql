ALTER TABLE ai_interview_sessions
  ADD COLUMN digio_consent_at DATETIME NULL,
  ADD COLUMN digio_request_id VARCHAR(64) NULL,
  ADD COLUMN digio_environment VARCHAR(10) NULL,
  ADD UNIQUE KEY uq_ai_interview_digio_request (digio_request_id);
