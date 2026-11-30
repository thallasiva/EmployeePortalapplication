const assert = require('node:assert/strict');
const { db, env } = require('../config/env');
const { pool, withTransaction } = require('../config/db');
const { hashPassword, comparePassword } = require('../utils/hash');

const password = 'Demo@123';
const companies = [
  ['companya', 'Demo Company A', [['hyd', 'Hyderabad', 'IND'], ['blr', 'Bangalore', 'IND'],
    ['chn', 'Chennai', 'IND'], ['usa', 'New York', 'USA'], ['aus', 'Sydney', 'AUS']]],
  ['companyb', 'Demo Company B', [['mum', 'Mumbai', 'IND'], ['pun', 'Pune', 'IND'],
    ['del', 'Delhi', 'IND'], ['lon', 'London', 'GBR']]],
];
const countries = {
  IND: ['India', 'INR', 'Asia/Kolkata'],
  USA: ['United States', 'USD', 'America/New_York'],
  AUS: ['Australia', 'AUD', 'Australia/Sydney'],
  GBR: ['United Kingdom', 'GBP', 'Europe/London'],
};
const branchRoles = [
  ['branchadmin', 'Branch Admin', 'BRANCH_ADMIN', 'BRANCH', 1],
  ['hr', 'HR Manager', 'HR_MANAGER', 'BRANCH', 2],
  ['manager', 'Reporting Manager', 'REPORTING_MANAGER', 'TEAM', 2],
  ['recruiter', 'Recruiter', 'RECRUITER', 'BRANCH', 3],
  ['teamlead', 'Team Lead', 'TEAM_LEAD', 'TEAM', 2],
  ['employee', 'Employee', 'EMPLOYEE', 'SELF', 10],
];
const modules = ['employees', 'attendance', 'leave', 'payroll', 'recruitment', 'performance',
  'timesheets', 'helpdesk', 'documents', 'reports', 'settings'];

async function one(conn, sql, values) {
  const [[row]] = await conn.query(sql, values);
  return row;
}

async function ensureRole(conn, name, key) {
  const role = await one(conn, 'SELECT role_id FROM roles WHERE role_key = ? OR role_name = ? ORDER BY role_key = ? DESC LIMIT 1', [key, name, key]);
  if (role) return role.role_id;
  const [result] = await conn.query('INSERT INTO roles (role_name, role_key, name) VALUES (?, ?, ?)', [name, key, name]);
  return result.insertId;
}

async function seedAccount(conn, { email, name, companyId, office, roleId, scope, departmentId, designationId, managerId, hash }) {
  let employeeId = null;
  if (companyId) {
    const employee = await one(conn, 'SELECT employee_id, company_id FROM employees WHERE email = ?', [email]);
    if (employee && Number(employee.company_id) !== Number(companyId)) throw new Error(`Demo email belongs to a different company: ${email}`);
    if (employee) employeeId = employee.employee_id;
    else {
      const [result] = await conn.query(`INSERT INTO employees
        (emp_code, first_name, email, emp_job_title, company_id, office_id, location, department_id, designation_id, reporting_to, emp_joining_date)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, CURRENT_DATE())`,
      [email.slice(0, email.indexOf('@')), name, email, scope.title, companyId, office.office_id, office.city,
        departmentId, designationId, managerId ?? null]);
      employeeId = result.insertId;
      await conn.query(`INSERT INTO employee_assignments
        (employee_id, company_id, branch_id, department_id, start_date)
        VALUES (?, ?, ?, ?, CURRENT_DATE())`, [employeeId, companyId, office.office_id, departmentId]);
    }
  }
  const user = await one(conn, 'SELECT user_id, employee_id FROM users WHERE email = ?', [email]);
  if (user && (user.employee_id ?? null) !== employeeId) throw new Error(`Demo login is already linked to another record: ${email}`);
  let userId = user?.user_id;
  if (!user) {
    const [result] = await conn.query('INSERT INTO users (email, password_hash, role_id, employee_id) VALUES (?, ?, ?, ?)',
      [email, hash, roleId, employeeId]);
    userId = result.insertId;
  }
  await conn.query(`INSERT INTO user_roles (user_id, role_id) VALUES (?, ?)
    ON DUPLICATE KEY UPDATE user_id = user_id`, [userId, roleId]);
  const assignment = await one(conn, 'SELECT user_role_id FROM user_roles WHERE user_id = ? AND role_id = ?', [userId, roleId]);
  const branchId = scope.type === 'BRANCH' ? office.office_id : null;
  const existing = await one(conn, `SELECT 1 FROM user_role_scopes WHERE user_role_id = ?
    AND scope_type = ? AND company_id <=> ? AND branch_id <=> ?`, [assignment.user_role_id, scope.type, companyId ?? null, branchId]);
  if (!existing) await conn.query('INSERT INTO user_role_scopes (user_role_id, scope_type, company_id, branch_id) VALUES (?, ?, ?, ?)',
    [assignment.user_role_id, scope.type, companyId ?? null, branchId]);
  return employeeId;
}

async function seed() {
  if (env !== 'development' || !['localhost', '127.0.0.1', '::1'].includes(db.host)) {
    throw new Error('The enterprise demo seed requires a local development database');
  }
  const hash = await hashPassword(password);
  assert(await comparePassword(password, hash));
  await withTransaction(async (conn) => {
    const superRole = await ensureRole(conn, 'Super Admin', 'SUPER_ADMIN');
    const companyAdminRole = await ensureRole(conn, 'Company Admin', 'COMPANY_ADMIN');
    const roleIds = new Map();
    for (const [, name, key] of branchRoles) roleIds.set(key, await ensureRole(conn, name, key));
    await seedAccount(conn, { email: 'demo.platform.admin@yopmail.com', roleId: superRole, scope: { type: 'GLOBAL' }, hash });
    for (const [key, name, branches] of companies) {
      const code = `ENTERPRISE-DEMO-${key.toUpperCase()}`;
      await conn.query(`INSERT INTO companies (company_name, company_code, country, timezone, currency)
        VALUES (?, ?, 'India', 'Asia/Kolkata', 'INR') ON DUPLICATE KEY UPDATE company_code = company_code`, [name, code]);
      const { company_id: companyId } = await one(conn, 'SELECT company_id FROM companies WHERE company_code = ?', [code]);
      for (const module of modules) await conn.query(`INSERT INTO company_modules (company_id, module_key, enabled)
        VALUES (?, ?, 1) ON DUPLICATE KEY UPDATE module_key = module_key`, [companyId, module]);
      let department = await one(conn, 'SELECT department_id FROM departments WHERE company_id = ? AND department_name = ?', [companyId, 'Operations']);
      if (!department) {
        const [row] = await conn.query('INSERT INTO departments (company_id, department_name) VALUES (?, ?)', [companyId, 'Operations']);
        department = { department_id: row.insertId };
      }
      const departmentId = department.department_id;
      const titles = new Map();
      for (const title of ['Company Admin', ...branchRoles.map((role) => role[1])]) {
        const designation = await one(conn, 'SELECT designation_id FROM designations WHERE department_id = ? AND designation_name = ?', [departmentId, title]);
        if (designation) titles.set(title, designation.designation_id);
        else {
          const [row] = await conn.query('INSERT INTO designations (department_id, designation_name) VALUES (?, ?)', [departmentId, title]);
          titles.set(title, row.insertId);
        }
      }
      for (const [index, [branch, city, countryCode]] of branches.entries()) {
        const [countryName, currency, timezone] = countries[countryCode];
        await conn.query(`INSERT INTO countries (country_code, country_name, default_currency, default_timezone)
          VALUES (?, ?, ?, ?) ON DUPLICATE KEY UPDATE country_name = country_name`, [countryCode, countryName, currency, timezone]);
        const country = await one(conn, 'SELECT country_id FROM countries WHERE country_code = ? OR country_name = ? ORDER BY country_code = ? DESC LIMIT 1', [countryCode, countryName, countryCode]);
        const branchCode = branch.toUpperCase();
        await conn.query(`INSERT INTO offices (company_id, branch_code, office_name, city, location, country_id, timezone, currency)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?) ON DUPLICATE KEY UPDATE branch_code = branch_code`,
        [companyId, branchCode, `${city} Office`, city, city, country.country_id, timezone, currency]);
        const office = await one(conn, 'SELECT office_id, city FROM offices WHERE company_id = ? AND branch_code = ?', [companyId, branchCode]);
        await conn.query('INSERT IGNORE INTO branch_departments (company_id, branch_id, department_id) VALUES (?, ?, ?)', [companyId, office.office_id, departmentId]);
        const base = { companyId, office, departmentId, hash };
        if (index === 0) {
          await conn.query('UPDATE companies SET headquarters_office_id = COALESCE(headquarters_office_id, ?), country_id = COALESCE(country_id, ?) WHERE company_id = ?',
            [office.office_id, country.country_id, companyId]);
          await seedAccount(conn, { ...base, email: `demo.${key}.admin@yopmail.com`, name: 'Demo Company Admin',
            roleId: companyAdminRole, scope: { type: 'COMPANY', title: 'Company Admin' }, designationId: titles.get('Company Admin') });
        }
        let branchAdmin;
        let primaryHr;
        const managers = [];
        for (const [prefix, title, roleKey, type, count] of branchRoles) {
          for (let i = 1; i <= count; i += 1) {
            const suffix = count === 1 ? prefix : `${prefix}${i}`;
            const employeeId = await seedAccount(conn, {
              ...base, email: `demo.${key}.${branch}.${suffix}@yopmail.com`,
              name: `Demo ${title}${count > 1 ? ` ${i}` : ''}`, roleId: roleIds.get(roleKey),
              scope: { type, title }, designationId: titles.get(title),
              managerId: roleKey === 'EMPLOYEE' || roleKey === 'TEAM_LEAD' ? managers[(i - 1) % managers.length] : branchAdmin,
            });
            if (prefix === 'branchadmin') branchAdmin = employeeId;
            if (prefix === 'hr' && i === 1) primaryHr = employeeId;
            if (prefix === 'manager') managers.push(employeeId);
          }
        }
        await conn.query(`UPDATE offices SET branch_head_employee_id = COALESCE(branch_head_employee_id, ?),
          hr_manager_employee_id = COALESCE(hr_manager_employee_id, ?) WHERE office_id = ?`, [branchAdmin, primaryHr, office.office_id]);
      }
    }
  });
  console.log('Enterprise demo seed completed for two companies, nine branches, and 183 account identities.');
}

if (require.main === module) {
  seed().catch((error) => {
    console.error(error.message);
    process.exitCode = 1;
  }).finally(() => pool.end());
}

module.exports = { seed };
