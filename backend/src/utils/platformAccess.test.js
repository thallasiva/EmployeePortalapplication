const test = require('node:test');
const assert = require('node:assert/strict');
const { requireGlobalSuperAdmin, permitsCompanyModule } = require('./platformAccess');

function authorize(roles) {
  let error;
  requireGlobalSuperAdmin({ user: { roles } }, {}, (result) => { error = result; });
  return error;
}

test('platform access requires the Super Admin role and global scope on the same assignment', () => {
  const company = { scope_type: 'COMPANY', company_id: 1 };
  const global = { scope_type: 'GLOBAL' };
  assert.equal(authorize([{ roleKey: 'COMPANY_ADMIN', scopes: [company] }]).statusCode, 403);
  assert.equal(authorize([
    { roleKey: 'SUPER_ADMIN', scopes: [company] },
    { roleKey: 'COMPANY_ADMIN', scopes: [global] },
  ]).statusCode, 403);
  assert.equal(authorize([{ roleKey: 'SUPER_ADMIN', scopes: [global] }]), undefined);
});

test('protected modules respect company status, subscription status, and module configuration', () => {
  const current = { company_status: 'Active', subscription_status: 'active', expired: 0, enabled: 1 };
  assert.equal(permitsCompanyModule(current), true);
  assert.equal(permitsCompanyModule({ ...current, subscription_status: null, enabled: null }), true);
  assert.equal(permitsCompanyModule({ ...current, company_status: 'Inactive' }), false);
  assert.equal(permitsCompanyModule({ ...current, expired: 1 }), false);
  assert.equal(permitsCompanyModule({ ...current, subscription_status: 'suspended' }), false);
  assert.equal(permitsCompanyModule({ ...current, enabled: 0 }), false);
});
