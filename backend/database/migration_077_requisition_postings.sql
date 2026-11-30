CREATE TABLE IF NOT EXISTS staffing_requisition_recruiters (
  requisition_id INT UNSIGNED NOT NULL,
  recruiter_employee_id INT NOT NULL,
  assignment_role ENUM('PRIMARY','SECONDARY') NOT NULL,
  target_date DATE NOT NULL,
  target_hires INT UNSIGNED NOT NULL,
  priority ENUM('LOW','NORMAL','HIGH') NOT NULL,
  PRIMARY KEY (requisition_id, assignment_role),
  UNIQUE KEY uq_staffing_assignment_recruiter (requisition_id, recruiter_employee_id),
  FOREIGN KEY (requisition_id) REFERENCES staffing_requisitions (requisition_id)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS staffing_job_postings (
  requisition_id INT UNSIGNED PRIMARY KEY,
  title VARCHAR(200) NOT NULL,
  description TEXT NOT NULL,
  skills TEXT NOT NULL,
  audience ENUM('INTERNAL','EXTERNAL') NOT NULL,
  published_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (requisition_id) REFERENCES staffing_requisitions (requisition_id)
) ENGINE=InnoDB;
