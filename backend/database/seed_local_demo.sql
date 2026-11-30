-- Demo data for a migrated local HRMS database. Existing companies and users are preserved.
START TRANSACTION;

SET @demo_create = NOT EXISTS (SELECT 1 FROM companies WHERE company_code = 'DEMO-HRMS');
SET @demo_bootstrap = @demo_create AND NOT EXISTS (SELECT 1 FROM roles);
SET @demo_company = NULL;

INSERT INTO `roles` SELECT seed.* FROM (VALUES ROW(1,'Admin','Full system access','',NULL),ROW(2,'Employee','Standard employee access','','EMPLOYEE'),ROW(3,'Reporting Manager','Team management access','',NULL),ROW(4,'HR Manager','HR management access','','HR_MANAGER'),ROW(5,'Recruiter','Recruitment management access','','RECRUITER'),ROW(7,'Super Admin','Platform-wide administration','','SUPER_ADMIN'),ROW(8,'Company Admin','Administration within assigned companies','','COMPANY_ADMIN'),ROW(9,'Regional Admin','Administration within assigned regions','','REGIONAL_ADMIN'),ROW(10,'Branch Admin','Administration within assigned branches','','BRANCH_ADMIN'),ROW(11,'HR Head','Human resources leadership','','HR_HEAD'),ROW(12,'Finance Manager','Finance operations','','FINANCE_MANAGER'),ROW(13,'Department Manager','Department-scoped management','','DEPARTMENT_MANAGER'),ROW(14,'IT Manager','IT operations','','IT_MANAGER'),ROW(15,'Associate Manager','Assigned management responsibilities','','ASSOCIATE_MANAGER'),ROW(16,'Recruitment Head','Recruitment leadership','','RECRUITMENT_HEAD'),ROW(17,'Team Lead','Team-scoped management','','TEAM_LEAD')) AS seed WHERE @demo_bootstrap;
INSERT INTO `permissions` SELECT seed.* FROM (VALUES ROW(8,'attendance','view'),ROW(7,'attendance','add'),ROW(6,'attendance','edit'),ROW(5,'attendance','delete'),ROW(24,'documents','view'),ROW(23,'documents','add'),ROW(22,'documents','edit'),ROW(21,'documents','delete'),ROW(4,'employees','view'),ROW(3,'employees','add'),ROW(2,'employees','edit'),ROW(1,'employees','delete'),ROW(28,'helpdesk','view'),ROW(27,'helpdesk','add'),ROW(26,'helpdesk','edit'),ROW(25,'helpdesk','delete'),ROW(32,'hiring','view'),ROW(31,'hiring','add'),ROW(30,'hiring','edit'),ROW(29,'hiring','delete'),ROW(12,'leave','view'),ROW(11,'leave','add'),ROW(10,'leave','edit'),ROW(9,'leave','delete'),ROW(16,'payroll','view'),ROW(15,'payroll','add'),ROW(14,'payroll','edit'),ROW(13,'payroll','delete'),ROW(40,'reports','view'),ROW(39,'reports','add'),ROW(38,'reports','edit'),ROW(37,'reports','delete'),ROW(36,'reviews','view'),ROW(35,'reviews','add'),ROW(34,'reviews','edit'),ROW(33,'reviews','delete'),ROW(45,'salary_templates','view'),ROW(46,'salary_templates','add'),ROW(47,'salary_templates','edit'),ROW(48,'salary_templates','delete'),ROW(44,'settings','view'),ROW(43,'settings','add'),ROW(42,'settings','edit'),ROW(41,'settings','delete'),ROW(20,'teams','view'),ROW(19,'teams','add'),ROW(18,'teams','edit'),ROW(17,'teams','delete')) AS seed WHERE @demo_bootstrap;
INSERT INTO `role_permissions` SELECT seed.* FROM (VALUES ROW(1,4,4,1),ROW(2,4,8,1),ROW(5,4,12,1),ROW(6,4,10,1),ROW(11,3,8,1),ROW(12,3,6,1),ROW(13,3,12,1),ROW(14,3,10,1),ROW(15,8,12,1),ROW(16,8,10,1),ROW(19,4,31,1)) AS seed WHERE @demo_bootstrap;

INSERT INTO countries (country_code, country_name, default_currency, default_timezone)
SELECT 'IND', 'India', 'INR', 'Asia/Kolkata'
 WHERE @demo_create AND NOT EXISTS (SELECT 1 FROM countries WHERE country_code = 'IND' OR country_name = 'India');

SET @demo_country = (SELECT country_id FROM countries WHERE country_code = 'IND' OR country_name = 'India' ORDER BY country_code = 'IND' DESC LIMIT 1);

INSERT INTO companies (company_code, company_name, legal_name, country, country_id, registration_country_id)
SELECT 'DEMO-HRMS', 'Demo HRMS Company', 'Demo HRMS Company', 'India', @demo_country, @demo_country
 WHERE @demo_create;

SET @demo_company = IF(ROW_COUNT() = 1, LAST_INSERT_ID(), NULL);
SET @demo_admin_role = (SELECT role_id FROM roles WHERE role_key = IF(@demo_bootstrap, 'SUPER_ADMIN', 'COMPANY_ADMIN'));
SET @demo_employee_role = (SELECT role_id FROM roles WHERE role_key = 'EMPLOYEE');
SET @demo_manager_role = (SELECT role_id FROM roles WHERE role_name = 'Reporting Manager');
SET @demo_hr_role = (SELECT role_id FROM roles WHERE role_key = 'HR_MANAGER');
SET @demo_recruiter_role = (SELECT role_id FROM roles WHERE role_key = 'RECRUITER');

INSERT INTO offices (company_id, branch_code, office_name, city, location, state, country_id, timezone, currency)
SELECT seed.* FROM (VALUES ROW(@demo_company, 'HYD-001', 'HQ - Hyderabad', 'Hyderabad', 'Hyderabad', 'Telangana', @demo_country, 'Asia/Kolkata', 'INR'),
  ROW(@demo_company, 'BLR-001', 'Bangalore Office', 'Bangalore', 'Bangalore', 'Karnataka', @demo_country, 'Asia/Kolkata', 'INR'),
  ROW(@demo_company, 'CHN-001', 'Chennai Office', 'Chennai', 'Chennai', 'Tamil Nadu', @demo_country, 'Asia/Kolkata', 'INR'),
  ROW(@demo_company, 'MUM-001', 'Mumbai Office', 'Mumbai', 'Mumbai', 'Maharashtra', @demo_country, 'Asia/Kolkata', 'INR')) AS seed
 WHERE @demo_company IS NOT NULL;

SET @demo_hq = (SELECT office_id FROM offices WHERE company_id = @demo_company AND branch_code = 'HYD-001');
UPDATE companies SET headquarters_office_id = @demo_hq WHERE company_id = @demo_company;

INSERT INTO departments (department_name, company_id)
SELECT seed.* FROM (VALUES ROW('Engineering', @demo_company),
  ROW('Human Resources', @demo_company),
  ROW('Administration', @demo_company)) AS seed
 WHERE @demo_company IS NOT NULL;

SET @demo_eng = (SELECT department_id FROM departments WHERE company_id = @demo_company AND department_name = 'Engineering');
SET @demo_hr = (SELECT department_id FROM departments WHERE company_id = @demo_company AND department_name = 'Human Resources');
SET @demo_admin = (SELECT department_id FROM departments WHERE company_id = @demo_company AND department_name = 'Administration');

INSERT INTO designations (designation_name, department_id)
SELECT seed.* FROM (VALUES ROW('Software Engineer', @demo_eng),
  ROW('Reporting Manager', @demo_eng),
  ROW('HR Manager', @demo_hr),
  ROW('Recruiter', @demo_hr),
  ROW('Company Administrator', @demo_admin)) AS seed
 WHERE @demo_company IS NOT NULL;

SET @demo_engineer_title = (SELECT designation_id FROM designations WHERE department_id = @demo_eng AND designation_name = 'Software Engineer');
SET @demo_manager_title = (SELECT designation_id FROM designations WHERE department_id = @demo_eng AND designation_name = 'Reporting Manager');
SET @demo_hr_title = (SELECT designation_id FROM designations WHERE department_id = @demo_hr AND designation_name = 'HR Manager');
SET @demo_recruiter_title = (SELECT designation_id FROM designations WHERE department_id = @demo_hr AND designation_name = 'Recruiter');
SET @demo_admin_title = (SELECT designation_id FROM designations WHERE department_id = @demo_admin AND designation_name = 'Company Administrator');

INSERT INTO employees (emp_code, first_name, last_name, email, emp_job_title, department_id,
                       designation_id, company_id, office_id, location, emp_joining_date)
SELECT seed.* FROM (VALUES ROW('DEMO-ADMIN', 'Demo', 'Administrator', 'admin@hrms.example.com',
        'Company Administrator', @demo_admin, @demo_admin_title, @demo_company, @demo_hq, 'Hyderabad', CURRENT_DATE)) AS seed
 WHERE @demo_company IS NOT NULL;

INSERT INTO employees (emp_code, first_name, last_name, email, emp_job_title, department_id,
                       designation_id, company_id, office_id, location, emp_joining_date)
SELECT CONCAT('DEMO-', o.branch_code, '-', staff.suffix), staff.first_name, o.city,
       CONCAT(LOWER(CONCAT(o.branch_code, '.', staff.suffix)), '@hrms.example.com'),
       staff.job_title, staff.department_id, staff.designation_id, @demo_company, o.office_id, o.location, CURRENT_DATE
  FROM offices o
 CROSS JOIN (
    SELECT 'manager' AS suffix, 'Demo Manager' AS first_name, 'Reporting Manager' AS job_title, @demo_eng AS department_id, @demo_manager_title AS designation_id
    UNION ALL SELECT 'hr', 'Demo HR', 'HR Manager', @demo_hr, @demo_hr_title
    UNION ALL SELECT 'recruiter', 'Demo Recruiter', 'Recruiter', @demo_hr, @demo_recruiter_title
    UNION ALL SELECT 'engineer1', 'Demo Engineer One', 'Software Engineer', @demo_eng, @demo_engineer_title
    UNION ALL SELECT 'engineer2', 'Demo Engineer Two', 'Software Engineer', @demo_eng, @demo_engineer_title
  ) AS staff
 WHERE o.company_id = @demo_company;

UPDATE employees e
  JOIN employees manager ON manager.office_id = e.office_id AND manager.designation_id = @demo_manager_title
   SET e.reporting_to = manager.employee_id
 WHERE e.company_id = @demo_company AND e.designation_id = @demo_engineer_title;

UPDATE offices o
  JOIN employees hr ON hr.office_id = o.office_id AND hr.designation_id = @demo_hr_title
  JOIN employees manager ON manager.office_id = o.office_id AND manager.designation_id = @demo_manager_title
   SET o.hr_manager_employee_id = hr.employee_id, o.branch_head_employee_id = manager.employee_id
 WHERE o.company_id = @demo_company;

INSERT INTO branch_departments (company_id, branch_id, department_id)
SELECT DISTINCT company_id, office_id, department_id FROM employees WHERE company_id = @demo_company;

INSERT INTO employee_assignments (employee_id, company_id, branch_id, department_id, start_date, is_current)
SELECT employee_id, company_id, office_id, department_id, emp_joining_date, 1
  FROM employees WHERE company_id = @demo_company;

SET @demo_password_hash = '$2a$10$n7dm3yyapX0CVzmNXLhSo.CUzMhkShjoWwO6mLuq8Bocb5WAKNRk6';

INSERT INTO users (email, password_hash, role_id, employee_id, status)
SELECT email, @demo_password_hash,
       CASE designation_id WHEN @demo_manager_title THEN @demo_manager_role WHEN @demo_hr_title THEN @demo_hr_role
         WHEN @demo_recruiter_title THEN @demo_recruiter_role WHEN @demo_admin_title THEN @demo_admin_role ELSE @demo_employee_role END,
       employee_id, 'Active'
  FROM employees WHERE company_id = @demo_company;

INSERT INTO user_roles (user_id, role_id)
SELECT u.user_id, u.role_id FROM users u JOIN employees e ON e.employee_id = u.employee_id WHERE e.company_id = @demo_company;

INSERT INTO user_role_scopes (user_role_id, scope_type, company_id, branch_id)
SELECT assignment.user_role_id,
       CASE assignment.role_id WHEN @demo_admin_role THEN IF(@demo_bootstrap, 'GLOBAL', 'COMPANY')
         WHEN @demo_manager_role THEN 'TEAM' WHEN @demo_hr_role THEN 'BRANCH'
         WHEN @demo_recruiter_role THEN 'BRANCH' ELSE 'SELF' END,
       CASE WHEN NOT (@demo_bootstrap AND assignment.role_id = @demo_admin_role) THEN e.company_id END,
       CASE WHEN assignment.role_id IN (@demo_hr_role, @demo_recruiter_role) THEN e.office_id END
  FROM user_roles assignment
  JOIN users u ON u.user_id = assignment.user_id
  JOIN employees e ON e.employee_id = u.employee_id
 WHERE e.company_id = @demo_company;

INSERT INTO company_modules (company_id, module_key, enabled)
SELECT seed.* FROM (VALUES ROW(@demo_company, 'employees', 1),
  ROW(@demo_company, 'attendance', 1),
  ROW(@demo_company, 'leave', 1),
  ROW(@demo_company, 'payroll', 1),
  ROW(@demo_company, 'recruitment', 1),
  ROW(@demo_company, 'performance', 1),
  ROW(@demo_company, 'timesheets', 1),
  ROW(@demo_company, 'helpdesk', 1),
  ROW(@demo_company, 'documents', 1),
  ROW(@demo_company, 'reports', 1),
  ROW(@demo_company, 'settings', 1)) AS seed
 WHERE @demo_company IS NOT NULL;

COMMIT;

SELECT IF(@demo_company IS NULL, 'Demo company already exists. No records inserted.', 'Demo records inserted.') AS seed_result;
