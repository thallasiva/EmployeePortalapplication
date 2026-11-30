const express = require('express');
const Joi = require('joi');
const controller = require('../controllers/employee.controller');
const validate = require('../middleware/validate');
const { authenticate } = require('../middleware/auth');
const { isMenuAllowed, requirePermission, requireCompanyModule } = require('../middleware/rbac');
const ApiError = require('../utils/ApiError');
const asyncHandler = require('../utils/asyncHandler');
const {
  createEmployeeSchema,
  updateEmployeeSchema,
  contactInfoSchema,
  bankDetailsSchema,
} = require('../validators/employee.validator');
const router = express.Router();
const requireEmployeeEdit = requirePermission('employees', 'edit');
const requireTransferAccess = asyncHandler(async (req, res, next) => {
  const companyScopes = (req.user.roles || [])
    .filter((role) => role.roleKey === 'COMPANY_ADMIN')
    .flatMap((role) => role.scopes || [])
    .filter((scope) => scope.scope_type === 'COMPANY' && scope.company_id != null);
  if (!companyScopes.length) return requireEmployeeEdit(req, res, next);
  if (!await isMenuAllowed(req.user, 'employees')) throw ApiError.forbidden('The employee menu is disabled for your role');
  req.transferUser = { ...req.user, scopeAssignments: companyScopes };
  next();
});
router.use(authenticate);
router.use(requireCompanyModule('employees'));
router.get('/me', controller.getMe);
router.get('/org-chart', controller.orgChart);
router.get('/directory', controller.directory);
router.get('/my-team', controller.myTeam);
router.get('/roles/list', requirePermission('employees', 'view'), controller.listRoles);
router.get('/with-roles', requirePermission('employees', 'view'), controller.listWithRoles);
router.get('/:id/branch-assignments', requirePermission('employees', 'view'), controller.assignmentHistory);
router.put('/:id/role', requireTransferAccess, validate(Joi.object({
  roleId: Joi.number().integer().positive().required(),
})), controller.changeRole);
router.patch('/:id/job-title', requireTransferAccess, validate(Joi.object({
  emp_job_title: Joi.string().trim().max(150).required(),
})), controller.updateJobTitle);
router.put('/:id/branch-assignment', requireTransferAccess, validate(Joi.object({
  branch_id: Joi.number().integer().positive().required(),
  department_id: Joi.number().integer().positive().allow(null),
})), controller.assignBranch);
router.get('/', requirePermission('employees', 'view'), controller.list);
router.post('/', requirePermission('employees', 'add'), validate(createEmployeeSchema), controller.create);
router.get('/:id', requirePermission('employees', 'view'), controller.getOne);
router.put('/:id', requirePermission('employees', 'edit'), validate(updateEmployeeSchema), controller.update);
router.delete('/:id', requirePermission('employees', 'delete'), controller.remove);
router.get('/:id/contact-info', requirePermission('employees', 'view'), controller.getContactInfo);
router.put('/:id/contact-info', requirePermission('employees', 'edit'), validate(contactInfoSchema), controller.updateContactInfo);
router.get('/:id/bank-details', requirePermission('employees', 'view'), controller.getBankDetails);
router.put('/:id/bank-details', requirePermission('employees', 'edit'), validate(bankDetailsSchema), controller.updateBankDetails);
module.exports = router;
