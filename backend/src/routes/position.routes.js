const express = require('express');
const Joi = require('joi');
const { query } = require('../config/db');
const { authenticate } = require('../middleware/auth');
const { requirePermission } = require('../middleware/rbac');
const validate = require('../middleware/validate');
const ApiError = require('../utils/ApiError');
const ApiResponse = require('../utils/ApiResponse');
const asyncHandler = require('../utils/asyncHandler');
const { hasScopeAccess } = require('../utils/accessScope');
const { isPlatformAdmin, resolveCompanyScope } = require('../utils/companyScope');

const router = express.Router();
const id = Joi.number().integer().positive().required();
const headcount = Joi.number().integer().min(0).max(2147483647).required();

function canAccess(user, position) {
  return isPlatformAdmin(user) || hasScopeAccess(user, position)
    || (!user.enterpriseRbac && !user.roleIds?.length
      && Number(user.companyId) === Number(position.company_id));
}

router.use(authenticate);
router.get('/', requirePermission('employees', 'view'), asyncHandler(async (req, res) => {
  const companyId = resolveCompanyScope(req.user, req.query.company_id);
  const rows = await query(
    `WITH filled AS (
        SELECT COALESCE(e.company_id, d.company_id) AS company_id, o.office_id AS branch_id,
               d.department_id, e.designation_id, COUNT(*) AS filled_headcount
          FROM employees e
          LEFT JOIN departments d ON d.department_id = e.department_id
            AND (e.company_id IS NULL OR d.company_id = e.company_id)
          LEFT JOIN offices o ON o.office_id = e.office_id AND o.company_id = COALESCE(e.company_id, d.company_id)
         WHERE e.employee_status = 'Active' AND COALESCE(e.has_left_organization, 0) = 0
           AND COALESCE(e.company_id, d.company_id) IS NOT NULL
           AND (? IS NULL OR COALESCE(e.company_id, d.company_id) = ?)
         GROUP BY COALESCE(e.company_id, d.company_id), o.office_id, d.department_id, e.designation_id
      ), position_keys AS (
        SELECT company_id, branch_id, department_id, designation_id FROM filled
        UNION
        SELECT company_id, branch_id, department_id, designation_id FROM staffing_positions
         WHERE (? IS NULL OR company_id = ?)
      )
      SELECT k.*, p.position_id, p.approved_headcount, o.office_name AS branch_name, o.region_id,
             d.department_name, title.designation_name, COALESCE(f.filled_headcount, 0) AS filled_headcount
        FROM position_keys k
        LEFT JOIN filled f ON f.company_id = k.company_id AND f.branch_id <=> k.branch_id
          AND f.department_id <=> k.department_id AND f.designation_id <=> k.designation_id
        LEFT JOIN staffing_positions p ON p.company_id = k.company_id AND p.branch_id = k.branch_id
          AND p.department_id = k.department_id AND p.designation_id = k.designation_id
        LEFT JOIN offices o ON o.office_id = k.branch_id AND o.company_id = k.company_id
        LEFT JOIN departments d ON d.department_id = k.department_id AND d.company_id = k.company_id
        LEFT JOIN designations title ON title.designation_id = k.designation_id
      ORDER BY o.office_name, d.department_name, title.designation_name`,
    [companyId, companyId, companyId, companyId]
  );
  const positions = rows.filter((row) => canAccess(req.user, row)).map((row) => ({
    ...row,
    vacant_headcount: row.approved_headcount == null ? null : Math.max(0, row.approved_headcount - row.filled_headcount),
  }));
  new ApiResponse(200, positions, 'Staffing positions fetched').send(res);
}));

router.post('/', requirePermission('settings', 'edit'), validate(Joi.object({
  branch_id: id,
  department_id: id,
  designation_id: id,
  approved_headcount: headcount,
})), asyncHandler(async (req, res) => {
  const { branch_id, department_id, designation_id, approved_headcount } = req.body;
  const [branch] = await query(
    `SELECT company_id, region_id, office_id AS branch_id
       FROM offices WHERE office_id = ? AND status = 'Active'`, [branch_id]
  );
  if (!branch) throw ApiError.notFound('Active branch not found');
  resolveCompanyScope(req.user, branch.company_id);
  if (!canAccess(req.user, { ...branch, department_id })) throw ApiError.notFound('Branch not found');
  try {
    const result = await query(
      `INSERT INTO staffing_positions (company_id, branch_id, department_id, designation_id, approved_headcount)
       SELECT d.company_id, o.office_id, d.department_id, title.designation_id, ?
         FROM offices o
         JOIN departments d ON d.company_id = o.company_id
         JOIN designations title ON title.department_id IS NULL OR title.department_id = d.department_id
        WHERE o.office_id = ? AND o.company_id = ? AND o.status = 'Active'
          AND d.department_id = ? AND title.designation_id = ?`,
      [approved_headcount, branch_id, branch.company_id, department_id, designation_id]
    );
    if (!result.affectedRows) throw ApiError.badRequest('Select a department and designation for this branch');
    new ApiResponse(201, { position_id: result.insertId }, 'Staffing position created').send(res);
  } catch (error) {
    if (error.code === 'ER_DUP_ENTRY') throw new ApiError(409, 'This staffing position already exists');
    throw error;
  }
}));

router.patch('/:id', requirePermission('settings', 'edit'), validate(Joi.object({
  approved_headcount: headcount,
})), asyncHandler(async (req, res) => {
  const [position] = await query(
    `SELECT p.*, o.region_id FROM staffing_positions p
       JOIN offices o ON o.office_id = p.branch_id AND o.company_id = p.company_id
      WHERE p.position_id = ?`, [req.params.id]
  );
  if (!position || !canAccess(req.user, position)) throw ApiError.notFound('Staffing position not found');
  resolveCompanyScope(req.user, position.company_id);
  await query(
    'UPDATE staffing_positions SET approved_headcount = ? WHERE position_id = ? AND company_id = ?',
    [req.body.approved_headcount, position.position_id, position.company_id]
  );
  new ApiResponse(200, { ...position, approved_headcount: req.body.approved_headcount }, 'Headcount updated').send(res);
}));

module.exports = router;
