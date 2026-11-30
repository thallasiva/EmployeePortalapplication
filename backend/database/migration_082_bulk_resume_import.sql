CREATE TABLE recruitment_resume_batches (
  batch_id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  owner_user_id INT NOT NULL,
  job_req_id INT NOT NULL,
  expected_files SMALLINT UNSIGNED NOT NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  KEY ix_resume_batches_owner (owner_user_id, batch_id),
  CHECK (expected_files BETWEEN 1 AND 10000)
) ENGINE=InnoDB;

CREATE TABLE recruitment_resume_batch_files (
  batch_id BIGINT UNSIGNED NOT NULL,
  slot SMALLINT UNSIGNED NOT NULL,
  file_name VARCHAR(255) NOT NULL,
  file_type VARCHAR(100) NOT NULL,
  file_digest CHAR(64) NOT NULL,
  file_data MEDIUMBLOB NULL,
  status ENUM('queued','processing','ready','failed') NOT NULL DEFAULT 'queued',
  attempts TINYINT UNSIGNED NOT NULL DEFAULT 0,
  claim_id CHAR(36) NULL,
  claimed_at DATETIME NULL,
  result JSON NULL,
  candidate_email VARCHAR(200) NULL,
  match_score TINYINT UNSIGNED NULL,
  decision ENUM('pending','shortlisted','not_shortlisted') NOT NULL DEFAULT 'pending',
  PRIMARY KEY (batch_id, slot),
  KEY ix_resume_file_queue (status, claimed_at, batch_id, slot),
  KEY ix_resume_file_digest (batch_id, file_digest, slot),
  KEY ix_resume_file_email (batch_id, candidate_email, slot),
  CONSTRAINT fk_bulk_resume_batch FOREIGN KEY (batch_id)
    REFERENCES recruitment_resume_batches (batch_id) ON DELETE CASCADE
) ENGINE=InnoDB;
