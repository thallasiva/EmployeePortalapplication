const ApiError = require('./ApiError');

function requireGlobalSuperAdmin(req, _res, next) {
  const allowed = req.user?.roles?.some((role) => role.roleKey === 'SUPER_ADMIN'
    && role.scopes?.some((scope) => scope.scope_type === 'GLOBAL'));
  next(allowed ? undefined : ApiError.forbidden('Platform Super Admin access is required'));
}

function permitsCompanyModule(company) {
  if (!company || company.company_status !== 'Active') return false;
  if (company.subscription_status != null
    && (Number(company.expired) === 1 || !['active', 'trial'].includes(company.subscription_status))) return false;
  return company.enabled == null || Number(company.enabled) === 1;
}

module.exports = { requireGlobalSuperAdmin, permitsCompanyModule };
