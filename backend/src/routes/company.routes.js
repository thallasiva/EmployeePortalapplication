const express = require('express');
const controller = require('../controllers/company.controller');
const validate = require('../middleware/validate');
const Joi = require('joi');
const { authenticate } = require('../middleware/auth');
const { isMenuAllowed, requirePermission } = require('../middleware/rbac');
const { requirePlatformAdmin } = require('../utils/companyScope');
const ApiError = require('../utils/ApiError');
const asyncHandler = require('../utils/asyncHandler');
const router = express.Router();
const companySchema = Joi.object({
  company_code: Joi.string().trim().max(32).pattern(/^[A-Za-z0-9_-]+$/).required(),
  company_name: Joi.string().max(150).required(),
  legal_name: Joi.string().max(255).allow('', null),
  registration_number: Joi.string().max(100).allow('', null),
  registration_country_id: Joi.number().integer().positive().allow(null),
  country_id: Joi.number().integer().positive().allow(null),
  headquarters_office_id: Joi.number().integer().positive().allow(null),
  logo_url: Joi.string().max(500).allow('', null),
  address: Joi.string().max(255).optional().allow('', null),
  email: Joi.string().email().optional().allow('', null),
  phone: Joi.string().max(30).optional().allow('', null),
  country: Joi.string().max(100).optional().allow('', null),
  timezone: Joi.string().max(64).optional().allow('', null),
  currency: Joi.string().length(3).uppercase().optional().allow('', null),
  status: Joi.string().valid('Active', 'Inactive').optional(),
});
const moduleKeys = ['employees', 'attendance', 'leave', 'payroll', 'recruitment', 'performance', 'timesheets', 'helpdesk', 'documents', 'reports', 'settings'];
const modulesSchema = Joi.object({
  modules: Joi.array().items(Joi.object({
    module_key: Joi.string().valid(...moduleKeys).required(),
    enabled: Joi.boolean().required(),
  }).required()).min(1).required(),
});
router.use(authenticate);
function requireCompanyProfileAccess(action) {
  const checkSettings = requirePermission('settings', action);
  return asyncHandler(async (req, res, next) => {
    const { user } = req;
    const companyId = req.params.id ?? req.query.company_id;
    const adminCompanyIds = (user.roles || [])
      .filter((role) => role.roleKey === 'COMPANY_ADMIN')
      .flatMap((role) => role.scopes || [])
      .filter((scope) => scope.scope_type === 'COMPANY' && scope.company_id != null)
      .map((scope) => Number(scope.company_id));
    if (!adminCompanyIds.length || (companyId != null && !adminCompanyIds.includes(Number(companyId)))) {
      return checkSettings(req, res, next);
    }
    if (!await isMenuAllowed(user, 'employees')) throw ApiError.forbidden('The company menu is disabled for your role');
    if (companyId == null) req.adminCompanyIds = [...new Set(adminCompanyIds)];
    next();
  });
}
router.get('/', requireCompanyProfileAccess('view'), controller.list);
router.get('/:id/modules', requireCompanyProfileAccess('view'), controller.getModules);
router.put('/:id/modules', requirePlatformAdmin, validate(modulesSchema), controller.updateModules);
router.get('/:id', requireCompanyProfileAccess('view'), controller.getOne);
router.post('/', requirePermission('settings', 'add'), requirePlatformAdmin, validate(companySchema), controller.create);
router.put('/:id', requireCompanyProfileAccess('edit'), validate(companySchema.fork(['company_name', 'company_code'], (s) => s.optional())), controller.update);
router.delete('/:id', requirePermission('settings', 'delete'), controller.remove);
module.exports = router;
