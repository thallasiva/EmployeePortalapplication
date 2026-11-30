ALTER TABLE ai_interview_sessions
  ADD COLUMN identity_review_requested_at DATETIME NULL,
  ADD COLUMN identity_verified_at DATETIME NULL,
  ADD COLUMN identity_verified_by INT UNSIGNED NULL;
