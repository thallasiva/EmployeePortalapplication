-- Use the existing company, branch, department and designation identifiers.
SET @position_ddl = (
  SELECT CONCAT(
    'CREATE TABLE IF NOT EXISTS staffing_positions (',
    'position_id INT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY, ',
    'company_id ', MAX(IF(TABLE_NAME = 'offices' AND COLUMN_NAME = 'company_id', COLUMN_TYPE, NULL)), ' NOT NULL, ',
    'branch_id ', MAX(IF(TABLE_NAME = 'offices' AND COLUMN_NAME = 'office_id', COLUMN_TYPE, NULL)), ' NOT NULL, ',
    'department_id ', MAX(IF(TABLE_NAME = 'departments' AND COLUMN_NAME = 'department_id', COLUMN_TYPE, NULL)), ' NOT NULL, ',
    'designation_id ', MAX(IF(TABLE_NAME = 'designations' AND COLUMN_NAME = 'designation_id', COLUMN_TYPE, NULL)), ' NOT NULL, ',
    'approved_headcount INT UNSIGNED NOT NULL, ',
    'UNIQUE KEY uq_staffing_position (company_id, branch_id, department_id, designation_id), ',
    'FOREIGN KEY (branch_id, company_id) REFERENCES offices (office_id, company_id), ',
    'FOREIGN KEY (department_id, company_id) REFERENCES departments (department_id, company_id), ',
    'FOREIGN KEY (designation_id) REFERENCES designations (designation_id)',
    ') ENGINE=InnoDB'
  )
  FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE()
);
PREPARE position_ddl FROM @position_ddl;
EXECUTE position_ddl;
DEALLOCATE PREPARE position_ddl;
