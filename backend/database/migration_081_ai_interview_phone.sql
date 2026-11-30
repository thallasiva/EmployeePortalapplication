ALTER TABLE ai_interview_sessions
  ADD COLUMN phone_number VARCHAR(16) NULL,
  ADD COLUMN phone_scheduled_at DATETIME NULL,
  ADD COLUMN phone_dispatched_at DATETIME NULL,
  ADD COLUMN phone_consent_at DATETIME NULL,
  ADD COLUMN phone_call_sid VARCHAR(34) NULL,
  ADD COLUMN phone_status VARCHAR(24) NULL,
  ADD UNIQUE KEY uq_ai_interview_phone_call (phone_call_sid),
  ADD KEY ix_ai_interview_phone_schedule (phone_status, phone_scheduled_at);
