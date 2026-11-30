const BaseService = require('./base.service');
const { callProcedure, callProcedureWithOuts, query } = require('../config/db');
const ApiError = require('../utils/ApiError');
const notify   = require('./mailNotify.service');
const FILLABLE = [
  'company_id', 'emp_code', 'first_name', 'last_name', 'email', 'mobile', 'gender', 'dob',
  'marital_status', 'blood_group', 'profile_photo', 'reporting_to', 'emp_job_title',
  'department_id', 'designation_id', 'leadership_role_id', 'office_id', 'team_id',
  'employee_type', 'employee_status', 'shift', 'location', 'holiday_calendar',
  'emp_joining_date', 'emp_exit_date', 'ctc', 'base_salary', 'benefits_plan', 'assigned_member',
  'father_name', 'spouse_name', 'aadhaar_number', 'aadhaar_name', 'aadhaar_enrolment_number',
  'access_card_number', 'access_card_from_date', 'access_card_to_date',
  'pf_number', 'pf_join_date', 'esi_number', 'has_left_organization',
  'biometric_id', 'actual_dob', 'pan_number', 'project_cost_centre',
  'contract_end_date', 'date_of_confirmation', 'educational_qualification',
  'total_exp_before_joining', 'previous_employer', 'bgv_status', 'previous_designation',
];
const DIRECTORY_FIELDS = [
  'employee_id', 'company_id', 'emp_code', 'first_name', 'last_name', 'email', 'mobile', 'gender', 'profile_photo',
  'emp_job_title', 'department_id', 'department_name', 'designation_id', 'designation_name',
  'reporting_to', 'reporting_to_name', 'reporting_to_code', 'office_id', 'team_id', 'location',
  'holiday_calendar', 'shift', 'employee_type', 'employee_status', 'emp_joining_date',
];
function toDirectoryEntry(e) {
  const out = {};
  for (const k of DIRECTORY_FIELDS) out[k] = e[k] ?? null;
  out.birthday = e.dob ? String(e.dob).slice(5, 10) : null;
  return out;
}
class EmployeeService extends BaseService {
  constructor() {
    super('employees', 'employee_id', FILLABLE);
  }
  async orgChart() {
    const results = await callProcedure('sp_get_org_chart()');
    return results[0] ?? results;
  }
  async list({ department, status, search, reporting_to, branchId, designationId, limit, offset, companyId, allowedEmployeeIds } = {}) {
    const scoped = companyId != null;
    const filterBeforePagination = scoped || allowedEmployeeIds || branchId != null || designationId != null;
    const results = await callProcedure(
      'sp_list_employees(?, ?, ?, ?, ?, ?)',
      [
        department   ?? null,
        status       ?? null,
        search       ?? null,
        reporting_to ?? null,
        filterBeforePagination ? null : (limit != null ? Number(limit) : null),
        filterBeforePagination ? null : (limit != null ? Number(offset || 0) : null),
      ]
    );
    let rows = results[0] ?? [];
    let total = results[1]?.[0]?.total ?? rows.length;
    if (scoped) {
      const companyEmployees = await query(
        `SELECT e.employee_id
           FROM employees e
           LEFT JOIN departments d ON d.department_id = e.department_id
          WHERE COALESCE(e.company_id, d.company_id) = ?`,
        [companyId]
      );
      const allowedIds = new Set(companyEmployees.map((employee) => Number(employee.employee_id)));
      rows = rows.filter((employee) => allowedIds.has(Number(employee.employee_id)));
    }
    if (allowedEmployeeIds) {
      const allowedIds = new Set(allowedEmployeeIds.map(Number));
      rows = rows.filter((employee) => allowedIds.has(Number(employee.employee_id)));
    }
    if (branchId != null) rows = rows.filter((employee) => Number(employee.office_id) === branchId);
    if (designationId != null) rows = rows.filter((employee) => Number(employee.designation_id) === designationId);
    if (filterBeforePagination) {
      total = rows.length;
      const start = Math.max(0, Number(offset) || 0);
      rows = limit != null ? rows.slice(start, start + Number(limit)) : rows;
    }
    return { rows, total };
  }
  async getProfile(employeeId) {
    const results = await callProcedure('sp_get_employee_profile(?)', [employeeId]);
    const rows        = results[0] ?? [];
    const contactRows = results[1] ?? [];
    const bankRows    = results[2] ?? [];
    if (!rows.length) return null;
    return { ...rows[0], contactInfo: contactRows[0] ?? null, bankDetails: bankRows[0] ?? null };
  }
  async createWithProcedure(data) {
    const { outs: out } = await callProcedureWithOuts(
      'sp_create_employee(?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, @employee_id)',
      [
        data.emp_code         ?? null,
        data.first_name,
        data.last_name        ?? null,
        data.email,
        data.mobile           ?? null,
        data.emp_job_title    ?? null,
        data.department_id    ?? null,
        data.designation_id   ?? null,
        data.reporting_to     ?? null,
        data.employee_type    ?? 'Full-Time',
        data.emp_joining_date ?? null,
        data.ctc              ?? null,
        data.base_salary      ?? null,
        2,
        data.password_hash    ?? null,
      ]
    );
    const profile = await this.getProfile(out.employee_id);
    if (profile && data.email) {
      notify.employeeCreated({
        name:        (data.first_name + ' ' + (data.last_name || '')).trim(),
        email:       data.email,
        empCode:     profile.emp_code      || '',
        role:        profile.role_name     || data.emp_job_title || 'Employee',
        department:  profile.department    || '',
        joiningDate: data.emp_joining_date || null,
      });
      if (data.temp_password) {
        notify.employeeInvite({
          name:         (data.first_name + ' ' + (data.last_name || '')).trim(),
          email:        data.email,
          tempPassword: data.temp_password,
          role:         profile.role_name  || data.emp_job_title || 'Employee',
          department:   profile.department || '',
        });
      }
    }
    return profile;
  }
  async upsertContactInfo(employeeId, data) {
    const exists = await this.existsById(employeeId);
    if (!exists) throw ApiError.notFound('Employee not found');
    const results = await callProcedure(
      'sp_upsert_contact_info(?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
      [
        employeeId,
        data.current_address            ?? null,
        data.permanent_address          ?? null,
        data.personal_email             ?? null,
        data.alternate_mobile           ?? null,
        data.emergency_contact_name     ?? null,
        data.emergency_contact_relation ?? null,
        data.emergency_contact_phone    ?? null,
        data.contact_name               ?? null,
        data.contact_city               ?? null,
        data.contact_country            ?? null,
        data.permanent_address_line1    ?? null,
        data.permanent_address_line2    ?? null,
        data.permanent_address_line3    ?? null,
      ]
    );
    return (results[0] ?? results)[0] ?? null;
  }
  async upsertBankDetails(employeeId, data) {
    const exists = await this.existsById(employeeId);
    if (!exists) throw ApiError.notFound('Employee not found');
    const results = await callProcedure(
      'sp_upsert_bank_details(?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
      [
        employeeId,
        data.bank_name           ?? null,
        data.account_number      ?? null,
        data.ifsc_code           ?? null,
        data.pan_number          ?? null,
        data.uan_number          ?? null,
        data.account_type        ?? null,
        data.bank_branch         ?? null,
        data.dd_payable_at       ?? null,
        data.account_holder_name ?? null,
        data.payment_type        ?? null,
      ]
    );
    return (results[0] ?? results)[0] ?? null;
  }
  async myTeam(employeeId) {
    const selfResults = await callProcedure('sp_get_employee_team(?)', [employeeId]);
    const self = (selfResults[0] ?? selfResults)[0] ?? null;
    const managerId = self?.reporting_to ?? null;
    if (!managerId) {
      return { manager: null, teammates: self ? [toDirectoryEntry(self)] : [], currentEmployeeId: employeeId };
    }
    const [managerResults, teammateResults] = await Promise.all([
      callProcedure('sp_get_employee_profile(?)', [managerId]),
      callProcedure('sp_list_employees(?, ?, ?, ?, ?, ?)', [null, 'Active', null, managerId, null, null]),
    ]);
    // Colleague-facing fields only (no salary/statutory data), same as the directory.
    const manager = (managerResults[0] ?? [])[0] ?? null;
    return {
      manager:           manager ? toDirectoryEntry(manager) : null,
      teammates:         (teammateResults[0] ?? []).map(toDirectoryEntry),
      currentEmployeeId: employeeId,
    };
  }
  async directory({ location, department, holidayCalendar } = {}) {
    const results = await callProcedure(
      'sp_get_employee_directory(?, ?, ?)',
      [
        location        && location        !== 'all' ? location            : null,
        department      && department      !== 'all' ? Number(department)  : null,
        holidayCalendar && holidayCalendar !== 'all' ? holidayCalendar     : null,
      ]
    );
    // Every signed-in user can read the directory, so return only the colleague-facing fields —
    // never salary, Aadhaar, PF/ESI, family or full date-of-birth data. Birthdays go out as MM-DD.
    return (results[0] ?? []).map(toDirectoryEntry);
  }
  async changeRole(employeeId, roleId) {
    try {
      await callProcedure('sp_change_employee_role(?, ?)', [employeeId, roleId]);
    } catch (err) {
      if (err && err.sqlState === '45000') throw ApiError.notFound(err.sqlMessage || 'No user account linked to this employee');
      throw err;
    }
    return true;
  }
  async listRoles() {
    const results = await callProcedure('sp_list_roles_basic()');
    return results[0] ?? [];
  }
  async listEmployeesWithRoles() {
    const results = await callProcedure('sp_list_employees_with_roles()');
    return results[0] ?? [];
  }
}
module.exports = new EmployeeService();
