const assert = require('node:assert/strict');
const test = require('node:test');
const { readDecision } = require('./digioIdentity.service');

test('only a matching request with final approval verifies identity', () => {
  const id = 'KID123456';
  assert.equal(readDecision({ id, status: 'approved' }, id), 'verified');
  assert.equal(readDecision({ id, approval_status: 'approved' }, id), 'verified');
  assert.equal(readDecision({ id, status: 'approval_pending' }, id), 'pending');
  assert.equal(readDecision({ id, status: 'completed' }, id), 'pending');
  assert.equal(readDecision({ id, status: 'rejected' }, id), 'failed');
  assert.equal(readDecision({ id, status: 'approved', approval_status: 'rejected' }, id), 'pending');
  assert.throws(() => readDecision({ id: 'KIDOTHER', status: 'approved' }, id), /mismatched request/);
});
