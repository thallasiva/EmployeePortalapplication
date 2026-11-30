const express = require('express');
const Joi = require('joi');
const { query, withTransaction } = require('../config/db');
const { authenticate } = require('../middleware/auth');
const { hasPermission, requireCompanyModule, requirePermission } = require('../middleware/rbac');
const validate = require('../middleware/validate');
const { isPlatformAdmin } = require('../utils/companyScope');
const { hasScopeAccess } = require('../utils/accessScope');
const ApiError = require('../utils/ApiError');
const ApiResponse = require('../utils/ApiResponse');
const asyncHandler = require('../utils/asyncHandler');

const router = express.Router();
const id = Joi.number().integer().positive().max(2147483647).required();
const money = Joi.number().positive().precision(2).max(9999999999.99).required();
const currency = Joi.string().uppercase().pattern(/^[A-Z]{3}$/).required();
const positionFields = 'p.company_id, p.branch_id, p.department_id, p.designation_id, p.approved_headcount, o.region_id';
const positionJoin = 'JOIN offices o ON o.office_id = p.branch_id AND o.company_id = p.company_id';

function canAdminister(user, row) {
  const administrativeRoles = ['COMPANY_ADMIN', 'HR_HEAD', 'HR_MANAGER', 'RECRUITMENT_HEAD'];
  const administrativeLabels = ['Admin', 'HR Manager', 'Recruiter Team Lead'];
  const administrator = user.roleKeys?.some((role) => administrativeRoles.includes(role))
    || (!user.enterpriseRbac && administrativeLabels.includes(user.roleName));
  return isPlatformAdmin(user) || (administrator && Number(user.companyId) === Number(row.company_id)
    && hasScopeAccess(user, row));
}

function isEmployee(user, row, employeeId) {
  return employeeId != null && user.employeeId != null && Number(user.companyId) === Number(row.company_id)
    && Number(user.employeeId) === Number(employeeId);
}

const select = async (conn, sql, args) => (await conn.query(sql, args))[0];

async function lockPosition(conn, positionId) {
  const [position] = await select(conn, `SELECT p.position_id, ${positionFields}
    FROM staffing_positions p ${positionJoin}
    WHERE p.position_id = ? AND o.status = 'Active' FOR UPDATE`, [positionId]);
  if (!position) throw ApiError.notFound('Active position not found');
  return position;
}

async function checkCapacity(conn, row) {
  const [limits] = await select(conn, `SELECT policy.currency,
    (
      SELECT COUNT(*) FROM employees e
      WHERE COALESCE(e.company_id, ?) = ? AND e.office_id = ?
        AND e.department_id = ? AND e.designation_id = ?
        AND e.employee_status = 'Active' AND COALESCE(e.has_left_organization, 0) = 0
    ) + COALESCE(SUM(reserved.requested_headcount), 0) + ? <= ? AS vacancy_ok,
    COALESCE(SUM(reserved.requested_headcount * reserved.salary_max), 0)
      + ? * CAST(? AS DECIMAL(12,2)) <= policy.budget_limit AS budget_ok
    FROM staffing_hiring_policies policy
    LEFT JOIN staffing_requisitions reserved ON reserved.position_id = policy.position_id
      AND reserved.status = 'APPROVED' AND reserved.requisition_id <> ?
    WHERE policy.position_id = ?
    GROUP BY policy.position_id, policy.currency, policy.budget_limit`, [
    row.company_id, row.company_id, row.branch_id, row.department_id, row.designation_id,
    row.requested_headcount, row.approved_headcount, row.requested_headcount, row.salary_max,
    row.requisition_id, row.position_id,
  ]);
  if (!limits || limits.currency !== row.currency) throw ApiError.conflict('Configure a hiring budget in the requisition currency');
  if (!limits.vacancy_ok) throw ApiError.conflict('Requested hires exceed available approved headcount');
  if (!limits.budget_ok) throw ApiError.conflict('Requested salary exceeds the available hiring budget');
}

async function lockRequisition(conn, requisitionId) {
  const [request] = await select(conn, 'SELECT * FROM staffing_requisitions WHERE requisition_id = ? FOR UPDATE', [requisitionId]);
  if (!request) throw ApiError.notFound('Requisition not found');
  const position = await lockPosition(conn, request.position_id);
  return { ...position, ...request };
}

router.use(authenticate, requireCompanyModule('recruitment'));

router.put('/positions/:id/policy', requirePermission('settings', 'edit'), validate(Joi.object({
  budget_limit: money,
  currency,
  stages: Joi.array().items(Joi.object({
    name: Joi.string().trim().max(100).required(),
    approver_employee_id: id,
  })).min(1).max(12).unique('approver_employee_id').required(),
})), asyncHandler(async (req, res) => {
  const result = await withTransaction(async (conn) => {
    const position = await lockPosition(conn, req.params.id);
    if (!canAdminister(req.user, position)) throw ApiError.notFound('Position not found');
    const { budget_limit, currency, stages } = req.body;
    const approvers = stages.map((stage) => stage.approver_employee_id);
    const [membership] = await select(conn, `SELECT COUNT(*) AS total FROM employees
      WHERE company_id = ? AND employee_status = 'Active' AND employee_id IN (?)`, [position.company_id, approvers]);
    if (Number(membership.total) !== approvers.length) throw ApiError.badRequest('Select active approvers from the position company');
    const [reserved] = await select(conn, `SELECT COUNT(*) AS total,
      COALESCE(SUM(requested_headcount * salary_max), 0) > CAST(? AS DECIMAL(15,2)) AS over_budget
      FROM staffing_requisitions WHERE position_id = ? AND status = 'APPROVED'`, [budget_limit, position.position_id]);
    const [prior] = await select(conn, 'SELECT currency FROM staffing_hiring_policies WHERE position_id = ?', [position.position_id]);
    if (reserved.over_budget || (Number(reserved.total) && prior?.currency !== currency)) {
      throw ApiError.conflict('The policy must cover existing approved requisitions');
    }
    await conn.query(`INSERT INTO staffing_hiring_policies (position_id, budget_limit, currency, approval_stages)
      VALUES (?, ?, ?, ?) ON DUPLICATE KEY UPDATE budget_limit = ?, currency = ?, approval_stages = ?`,
    [position.position_id, budget_limit, currency, JSON.stringify(stages), budget_limit, currency, JSON.stringify(stages)]);
    return req.body;
  });
  new ApiResponse(200, result, 'Hiring policy saved').send(res);
}));

router.post('/', validate(Joi.object({
  position_id: id,
  requested_headcount: id,
  salary_max: money,
  currency,
  reason: Joi.string().trim().max(255).required(),
  description: Joi.string().trim().max(10000).required(),
  cost_center: Joi.string().trim().max(100).required(),
  expected_joining_date: Joi.string().isoDate().pattern(/^\d{4}-\d{2}-\d{2}$/),
})), asyncHandler(async (req, res) => {
  const requisition_id = await withTransaction(async (conn) => {
    const data = req.body;
    const position = await lockPosition(conn, data.position_id);
    const user = req.user;
    const [member] = await select(conn, `SELECT office_id, department_id FROM employees
      WHERE employee_id = ? AND company_id = ? AND employee_status = 'Active'`, [user.employeeId ?? null, position.company_id]);
    const manager = (user.roleName === 'Reporting Manager' || user.roleKeys?.includes('REPORTING_MANAGER'))
      && Number(member?.office_id) === Number(position.branch_id)
      && Number(member?.department_id) === Number(position.department_id);
    if (!member || Number(user.companyId) !== Number(position.company_id)
      || (!manager && !(canAdminister(user, position) && await requireHiringAccess(user)))) {
      throw ApiError.notFound('Position not found');
    }
    const [result] = await conn.query(`INSERT INTO staffing_requisitions
      (position_id, requester_employee_id, requested_headcount, salary_max, currency, reason, description, cost_center, expected_joining_date)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`, [
      data.position_id, user.employeeId, data.requested_headcount, data.salary_max, data.currency,
      data.reason, data.description, data.cost_center, data.expected_joining_date ?? null,
    ]);
    return result.insertId;
  });
  new ApiResponse(201, { requisition_id, status: 'DRAFT' }, 'Requisition created').send(res);
}));

const requireHiringAccess = (user) => hasPermission(user, 'recruitment', 'edit');

router.get('/', asyncHandler(async (req, res) => {
  const user = req.user;
  const rows = await query(`SELECT r.*, ${positionFields}, step.stage_name AS active_stage,
      step.approver_employee_id AS active_approver, assigned.recruiter_employee_id AS assigned_recruiter,
      posting.published_at
    FROM staffing_requisitions r JOIN staffing_positions p ON p.position_id = r.position_id
    ${positionJoin}
    LEFT JOIN staffing_requisition_steps step ON step.requisition_id = r.requisition_id
      AND step.sequence_no = r.current_stage AND r.status = 'PENDING_APPROVAL'
    LEFT JOIN staffing_requisition_recruiters assigned ON assigned.requisition_id = r.requisition_id
      AND assigned.recruiter_employee_id = ?
    LEFT JOIN staffing_job_postings posting ON posting.requisition_id = r.requisition_id
    WHERE (? = 1 OR p.company_id = ?) ORDER BY r.requisition_id DESC`, [
    user.employeeId ?? null, isPlatformAdmin(user) ? 1 : 0, user.companyId ?? null,
  ]);
  const administrativeAccess = await requireHiringAccess(user);
  const visible = rows.filter((row) => isEmployee(user, row, row.requester_employee_id)
    || isEmployee(user, row, row.active_approver) || isEmployee(user, row, row.assigned_recruiter)
    || (administrativeAccess && canAdminister(user, row)));
  new ApiResponse(200, visible, 'Requisitions fetched').send(res);
}));

router.post('/:id/submit', asyncHandler(async (req, res) => {
  await withTransaction(async (conn) => {
    const row = await lockRequisition(conn, req.params.id);
    if (!isEmployee(req.user, row, row.requester_employee_id)) throw ApiError.notFound('Requisition not found');
    if (row.status !== 'DRAFT') throw ApiError.conflict('Only drafts can be submitted');
    await checkCapacity(conn, row);
    const [policy] = await select(conn, 'SELECT approval_stages FROM staffing_hiring_policies WHERE position_id = ?', [row.position_id]);
    const stages = typeof policy.approval_stages === 'string' ? JSON.parse(policy.approval_stages) : policy.approval_stages;
    if (stages.some((stage) => Number(stage.approver_employee_id) === Number(row.requester_employee_id))) {
      throw ApiError.conflict('The hiring policy must assign independent approvers');
    }
    await conn.query(`INSERT INTO staffing_requisition_steps
      (requisition_id, sequence_no, stage_name, approver_employee_id) VALUES ?`, [
      stages.map((stage, index) => [row.requisition_id, index + 1, stage.name, stage.approver_employee_id]),
    ]);
    await conn.query("UPDATE staffing_requisitions SET status = 'PENDING_APPROVAL' WHERE requisition_id = ?", [row.requisition_id]);
  });
  new ApiResponse(200, { status: 'PENDING_APPROVAL' }, 'Requisition submitted').send(res);
}));

router.post('/:id/decision', validate(Joi.object({
  decision: Joi.string().valid('APPROVED', 'REJECTED').required(),
  comments: Joi.string().trim().max(1000).when('decision', {
    is: 'REJECTED', then: Joi.required(), otherwise: Joi.optional(),
  }),
})), asyncHandler(async (req, res) => {
  const status = await withTransaction(async (conn) => {
    const row = await lockRequisition(conn, req.params.id);
    const [step] = await select(conn, `SELECT approver_employee_id FROM staffing_requisition_steps
      WHERE requisition_id = ? AND sequence_no = ?`, [row.requisition_id, row.current_stage]);
    if (!step || row.status !== 'PENDING_APPROVAL'
      || !isEmployee(req.user, row, step.approver_employee_id)) throw ApiError.notFound('Active approval not found');
    const { decision, comments } = req.body;
    const [next] = await select(conn, `SELECT sequence_no FROM staffing_requisition_steps
      WHERE requisition_id = ? AND sequence_no = ?`, [row.requisition_id, row.current_stage + 1]);
    const status = decision === 'REJECTED' ? 'REJECTED' : next ? 'PENDING_APPROVAL' : 'APPROVED';
    if (status === 'APPROVED') await checkCapacity(conn, row);
    await conn.query(`UPDATE staffing_requisition_steps SET decision = ?, comments = ?, decided_at = CURRENT_TIMESTAMP
      WHERE requisition_id = ? AND sequence_no = ?`, [decision, comments ?? null, row.requisition_id, row.current_stage]);
    await conn.query('UPDATE staffing_requisitions SET status = ?, current_stage = ? WHERE requisition_id = ?', [
      status, status === 'PENDING_APPROVAL' ? next.sequence_no : row.current_stage, row.requisition_id,
    ]);
    return status;
  });
  new ApiResponse(200, { status }, 'Approval decision recorded').send(res);
}));

router.post('/:id/assign-recruiter', requirePermission('recruitment', 'edit'), validate(Joi.object({
  primary_recruiter_id: id,
  secondary_recruiter_id: id.optional().invalid(Joi.ref('primary_recruiter_id')),
  target_date: Joi.string().isoDate().pattern(/^\d{4}-\d{2}-\d{2}$/).required(),
  target_hires: id,
  priority: Joi.string().valid('LOW', 'NORMAL', 'HIGH').default('NORMAL'),
})), asyncHandler(async (req, res) => {
  await withTransaction(async (conn) => {
    const row = await lockRequisition(conn, req.params.id);
    if (!canAdminister(req.user, row)) throw ApiError.notFound('Requisition not found');
    if (row.status !== 'APPROVED') throw ApiError.conflict('Approve the requisition before assigning recruiters');
    const { primary_recruiter_id, secondary_recruiter_id, target_date, target_hires, priority } = req.body;
    if (target_hires > row.requested_headcount) throw ApiError.badRequest('Target hires exceed the approved request');
    const recruiters = [primary_recruiter_id, secondary_recruiter_id].filter(Boolean);
    const results = await conn.query('CALL sp_rec_list_active_recruiters()');
    const activeRecruiters = new Set((results[0][0] || []).map((item) => Number(item.employee_id)));
    const eligible = await select(conn, `SELECT employee_id FROM employees
      WHERE company_id = ? AND employee_status = 'Active' AND employee_id IN (?)`, [row.company_id, recruiters]);
    if (eligible.length !== recruiters.length || recruiters.some((recruiter) => !activeRecruiters.has(recruiter))) {
      throw ApiError.badRequest('Select active recruiters from the requisition company');
    }
    await conn.query('DELETE FROM staffing_requisition_recruiters WHERE requisition_id = ?', [row.requisition_id]);
    await conn.query(`INSERT INTO staffing_requisition_recruiters
      (requisition_id, recruiter_employee_id, assignment_role, target_date, target_hires, priority) VALUES ?`, [
      recruiters.map((recruiter, index) => [row.requisition_id, recruiter, index === 0 ? 'PRIMARY' : 'SECONDARY',
        target_date, target_hires, priority]),
    ]);
  });
  new ApiResponse(200, req.body, 'Recruiters assigned').send(res);
}));

router.post('/:id/create-job-posting', requirePermission('recruitment', 'edit'), validate(Joi.object({
  title: Joi.string().trim().max(200).required(),
  description: Joi.string().trim().max(10000).required(),
  skills: Joi.string().trim().max(3000).required(),
  audience: Joi.string().valid('INTERNAL', 'EXTERNAL').required(),
})), asyncHandler(async (req, res) => {
  const posting = await withTransaction(async (conn) => {
    const row = await lockRequisition(conn, req.params.id);
    const [assigned] = await select(conn, `SELECT recruiter_employee_id FROM staffing_requisition_recruiters
      WHERE requisition_id = ? AND recruiter_employee_id = ?`, [row.requisition_id, req.user.employeeId ?? null]);
    if (!assigned || !isEmployee(req.user, row, assigned.recruiter_employee_id)) throw ApiError.notFound('Assigned requisition not found');
    if (row.status !== 'APPROVED') throw ApiError.conflict('Approve the requisition before publishing');
    if (req.body.audience === 'EXTERNAL' && !await hasPermission(req.user, 'hiring', 'add')) {
      throw ApiError.forbidden('External posting permission is required');
    }
    await checkCapacity(conn, row);
    const [existing] = await select(conn, 'SELECT requisition_id FROM staffing_job_postings WHERE requisition_id = ?', [row.requisition_id]);
    if (existing) throw ApiError.conflict('This requisition already has a posting');
    const { title, description, skills, audience } = req.body;
    await conn.query(`INSERT INTO staffing_job_postings (requisition_id, title, description, skills, audience)
      VALUES (?, ?, ?, ?, ?)`, [row.requisition_id, title, description, skills, audience]);
    return { requisition_id: row.requisition_id, ...req.body };
  });
  new ApiResponse(201, posting, 'Posting published').send(res);
}));

module.exports = router;
