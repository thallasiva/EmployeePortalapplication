CREATE TABLE IF NOT EXISTS staffing_hiring_policies (
  position_id INT UNSIGNED PRIMARY KEY,
  budget_limit DECIMAL(15,2) NOT NULL,
  currency CHAR(3) NOT NULL,
  approval_stages JSON NOT NULL,
  FOREIGN KEY (position_id) REFERENCES staffing_positions (position_id)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS staffing_requisitions (
  requisition_id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  position_id INT UNSIGNED NOT NULL,
  requester_employee_id INT NOT NULL,
  requested_headcount INT UNSIGNED NOT NULL,
  salary_max DECIMAL(12,2) NOT NULL,
  currency CHAR(3) NOT NULL,
  reason VARCHAR(255) NOT NULL,
  description TEXT NOT NULL,
  cost_center VARCHAR(100) NOT NULL,
  expected_joining_date DATE,
  status ENUM('DRAFT','PENDING_APPROVAL','REJECTED','APPROVED','CLOSED') NOT NULL DEFAULT 'DRAFT',
  current_stage INT UNSIGNED NOT NULL DEFAULT 1,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  INDEX ix_staffing_requisition_position_status (position_id, status),
  FOREIGN KEY (position_id) REFERENCES staffing_positions (position_id)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS staffing_requisition_steps (
  requisition_id INT UNSIGNED NOT NULL,
  sequence_no INT UNSIGNED NOT NULL,
  stage_name VARCHAR(100) NOT NULL,
  approver_employee_id INT NOT NULL,
  decision ENUM('APPROVED','REJECTED'),
  comments VARCHAR(1000),
  decided_at TIMESTAMP NULL,
  PRIMARY KEY (requisition_id, sequence_no),
  FOREIGN KEY (requisition_id) REFERENCES staffing_requisitions (requisition_id)
) ENGINE=InnoDB;
