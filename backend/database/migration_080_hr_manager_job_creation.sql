DROP PROCEDURE IF EXISTS sp_rec_create_job_request;

DELIMITER $$
CREATE PROCEDURE sp_rec_create_job_request(
  IN p_title VARCHAR(200),
  IN p_client VARCHAR(200),
  IN p_company_dept VARCHAR(200),
  IN p_bill_rate DECIMAL(12,2),
  IN p_bill_currency VARCHAR(10),
  IN p_pay_rate DECIMAL(12,2),
  IN p_pay_currency VARCHAR(10),
  IN p_position_type VARCHAR(30),
  IN p_vacancies SMALLINT,
  IN p_city VARCHAR(100),
  IN p_country VARCHAR(100),
  IN p_experience_level VARCHAR(50),
  IN p_job_status VARCHAR(20),
  IN p_business_unit VARCHAR(100),
  IN p_assignment_status VARCHAR(20),
  IN p_opportunity_phone VARCHAR(50),
  IN p_skill_set TEXT,
  IN p_description TEXT,
  IN p_created_by INT,
  IN p_ip VARCHAR(45),
  OUT p_job_req_id INT,
  OUT p_job_req_code VARCHAR(20)
)
BEGIN
  DECLARE v_code VARCHAR(20);
  DECLARE EXIT HANDLER FOR SQLEXCEPTION
  BEGIN
    ROLLBACK;
    RESIGNAL;
  END;

  IF NOT EXISTS (
    SELECT 1
      FROM users u
      LEFT JOIN user_roles ur ON ur.user_id = u.user_id AND ur.is_active = 1
      JOIN roles r ON r.role_id IN (u.role_id, ur.role_id)
     WHERE u.user_id = p_created_by
       AND LOWER(u.status) = 'active'
       AND (
         (r.role_id = ur.role_id
           AND r.role_key IN ('SUPER_ADMIN', 'COMPANY_ADMIN', 'HR_HEAD', 'HR_MANAGER', 'RECRUITMENT_HEAD'))
         OR UPPER(REGEXP_REPLACE(r.role_name, '[^a-zA-Z0-9]', '')) IN (
           'ADMIN', 'SUPERADMIN', 'COMPANYADMIN', 'HRHEAD', 'HRMANAGER', 'RECRUITERTEAMLEAD', 'RECRUITMENTHEAD'
         )
       )
  ) THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Insufficient permissions to create job request';
  END IF;

  START TRANSACTION;

  CALL sp_rec_next_code('JOB', 'rec_job_requests', 'job_req_code', v_code);

  INSERT INTO rec_job_requests (
    job_req_code, title, client, company_dept,
    bill_rate, bill_currency, pay_rate, pay_currency,
    position_type, vacancies, city, country, experience_level,
    job_status, business_unit, assignment_status, opportunity_phone,
    skill_set, description, created_by
  ) VALUES (
    v_code, p_title, p_client, p_company_dept,
    p_bill_rate, COALESCE(p_bill_currency, '$'), p_pay_rate, COALESCE(p_pay_currency, '$'),
    p_position_type, COALESCE(p_vacancies, 1), p_city, p_country, p_experience_level,
    COALESCE(p_job_status, 'Active'), p_business_unit, COALESCE(p_assignment_status, 'Open'),
    p_opportunity_phone, p_skill_set, p_description, p_created_by
  );

  SET p_job_req_id = LAST_INSERT_ID();
  SET p_job_req_code = v_code;

  CALL sp_rec_audit('job_request', p_job_req_id, 'created', NULL,
    JSON_OBJECT('code', v_code, 'title', p_title, 'client', p_client),
    p_created_by, p_ip, NULL);

  COMMIT;

  SELECT j.*, CONCAT(e.first_name, ' ', e.last_name) AS created_by_name
    FROM rec_job_requests j
    JOIN users u ON u.user_id = j.created_by
    LEFT JOIN employees e ON e.employee_id = u.employee_id
   WHERE j.job_req_id = p_job_req_id;
END$$
DELIMITER ;
