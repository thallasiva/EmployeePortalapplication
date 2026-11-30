const express = require('express');
const Joi = require('joi');
const { query, withTransaction } = require('../config/db');
const { authenticate } = require('../middleware/auth');
const validate = require('../middleware/validate');
const asyncHandler = require('../utils/asyncHandler');
const ApiError = require('../utils/ApiError');
const ApiResponse = require('../utils/ApiResponse');
const accessControl = require('../services/accessControl.service');
const { requireGlobalSuperAdmin } = require('../utils/platformAccess');

const router = express.Router();
const id = Joi.number().integer().positive().max(2147483647);
const currency = Joi.string().uppercase().pattern(/^[A-Z]{3}$/).required();
const date = Joi.string().isoDate().pattern(/^\d{4}-\d{2}-\d{2}$/).required();
const limit = id.allow(null).default(null);

router.use(authenticate, requireGlobalSuperAdmin);

function respond(handler) {
  return asyncHandler(async (req, res) => new ApiResponse(200, await handler(req)).send(res));
}

async function audit(conn, req, action, companyId, details) {
  await conn.query('INSERT INTO platform_audit (actor_user_id, company_id, action, details) VALUES (?, ?, ?, ?)',
    [req.user.userId, companyId, action, JSON.stringify({ ...details, request_id: req.requestId })]);
}

router.get('/overview', respond(async () => {
  const [companies, subscriptions, payments] = await Promise.all([
    query(`SELECT c.company_id, c.company_code, c.company_name, c.status,
      (SELECT COUNT(*) FROM offices o WHERE o.company_id = c.company_id) AS branch_count,
      (SELECT COUNT(*) FROM employees e WHERE e.company_id = c.company_id) AS employee_count
      FROM companies c ORDER BY c.company_name`),
    query(`SELECT s.company_id, c.company_name, s.plan_id, p.name AS plan_name, s.status, s.expires_on,
      s.employee_limit, p.branch_limit, s.expires_on < CURRENT_DATE() AS expired
      FROM platform_subscriptions s JOIN companies c ON c.company_id = s.company_id
      JOIN platform_plans p ON p.plan_id = s.plan_id ORDER BY c.company_name`),
    query('SELECT currency, SUM(amount) AS total FROM platform_payments GROUP BY currency ORDER BY currency'),
  ]);
  return { companies, subscriptions, payments };
}));

router.get('/plans', respond(() => query('SELECT * FROM platform_plans ORDER BY name')));
const planSchema = Joi.object({
  name: Joi.string().trim().max(100).required(), currency,
  employee_limit: limit, branch_limit: limit,
  price: Joi.number().min(0).max(9999999999.99).precision(2).required(),
  active: Joi.boolean().default(true),
});

async function savePlan(req) {
  const planId = req.params.id;
  const { name, currency, price, employee_limit, branch_limit, active } = req.body;
  return withTransaction(async (conn) => {
    const values = [name, currency, price, employee_limit, branch_limit, active];
    if (planId) {
      const [[existing]] = await conn.query('SELECT plan_id FROM platform_plans WHERE plan_id = ? FOR UPDATE', [planId]);
      if (!existing) throw ApiError.notFound('Plan not found');
      await conn.query(`UPDATE platform_plans SET name = ?, currency = ?, price = ?, employee_limit = ?,
        branch_limit = ?, active = ? WHERE plan_id = ?`, [...values, planId]);
      await audit(conn, req, 'PLAN_UPDATED', null, { plan_id: Number(planId), ...req.body });
      return { plan_id: Number(planId) };
    }
    const [result] = await conn.query(`INSERT INTO platform_plans
      (name, currency, price, employee_limit, branch_limit, active) VALUES (?, ?, ?, ?, ?, ?)`, values);
    await audit(conn, req, 'PLAN_CREATED', null, { plan_id: result.insertId, ...req.body });
    return { plan_id: result.insertId };
  });
}
router.post('/plans', validate(planSchema), respond(savePlan));
router.put('/plans/:id', validate(planSchema), respond(savePlan));

router.put('/subscriptions/:id', validate(Joi.object({
  plan_id: id.required(), expires_on: date,
  status: Joi.string().valid('active', 'suspended', 'cancelled', 'trial').required(),
  employee_limit: limit,
})), respond((req) => withTransaction(async (conn) => {
  const companyId = req.params.id;
  const [[company]] = await conn.query('SELECT company_id FROM companies WHERE company_id = ? FOR UPDATE', [companyId]);
  if (!company) throw ApiError.notFound('Company not found');
  const { plan_id, status, expires_on, employee_limit } = req.body;
  const [[plan]] = await conn.query('SELECT active FROM platform_plans WHERE plan_id = ?', [plan_id]);
  if (!plan) throw ApiError.notFound('Plan not found');
  if (!plan.active && ['active', 'trial'].includes(status)) throw ApiError.conflict('Select an active plan');
  await conn.query(`INSERT INTO platform_subscriptions (company_id, plan_id, status, expires_on, employee_limit)
    VALUES (?, ?, ?, ?, ?) ON DUPLICATE KEY UPDATE plan_id = ?, status = ?, expires_on = ?, employee_limit = ?`,
  [companyId, plan_id, status, expires_on, employee_limit, plan_id, status, expires_on, employee_limit]);
  await audit(conn, req, 'SUBSCRIPTION_UPDATED', Number(companyId), req.body);
  return { company_id: Number(companyId) };
})));

router.get('/companies/:id/administrators', respond((req) => query(`SELECT e.employee_id,
    CONCAT_WS(' ', e.first_name, e.last_name) AS name,
    EXISTS(SELECT 1 FROM user_roles ur JOIN roles r ON r.role_id = ur.role_id
      JOIN user_role_scopes scope ON scope.user_role_id = ur.user_role_id
      WHERE ur.user_id = u.user_id AND ur.is_active = 1 AND r.role_key = 'COMPANY_ADMIN'
        AND scope.scope_type = 'COMPANY' AND scope.company_id = e.company_id) AS is_company_admin
    FROM employees e JOIN users u ON u.employee_id = e.employee_id
   WHERE e.company_id = ? AND u.status = 'Active' ORDER BY name`, [req.params.id])));

router.post('/companies/:id/administrators', validate(Joi.object({ employee_id: id.required() })), respond(async (req) => {
  const [employee] = await query('SELECT company_id FROM employees WHERE employee_id = ?', [req.body.employee_id]);
  if (!employee || Number(employee.company_id) !== Number(req.params.id)) throw ApiError.notFound('Employee not found in this company');
  const [role] = await query("SELECT role_id FROM roles WHERE role_key = 'COMPANY_ADMIN'");
  if (!role) throw ApiError.conflict('Company Admin role is missing');
  return accessControl.assignEmployeeRole(req.user, req.body.employee_id, role.role_id,
    { ip: req.ip, userAgent: req.get('user-agent') });
}));

router.get('/billing', respond(() => query(`SELECT payment.payment_id, company.company_name, payment.reference,
    payment.amount, payment.currency, payment.paid_on
    FROM platform_payments payment JOIN companies company ON company.company_id = payment.company_id
    ORDER BY payment.paid_on DESC, payment.payment_id DESC LIMIT 100`)));
router.get('/audit', respond(() => query(`SELECT a.event_id, a.actor_user_id, c.company_name,
    a.action, a.details, a.created_at FROM platform_audit a
    LEFT JOIN companies c ON c.company_id = a.company_id
    ORDER BY a.event_id DESC LIMIT 100`)));

module.exports = router;
