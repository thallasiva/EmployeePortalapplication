const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const test = require('node:test');
const { candidateNumber, validWebhook } = require('./phoneInterview.service');

test('only accepts signed phone callbacks for the configured account and exact URL', () => {
  const config = { sid: 'AC' + '1'.repeat(32), authToken: 'test-token', origin: 'https://example.test' };
  const path = '/api/recruitment/public/phone-interview/token/answer/1';
  const body = { SpeechResult: 'The candidate answer', CallSid: 'CA' + '2'.repeat(32), AccountSid: config.sid };
  const signature = crypto.createHmac('sha1', config.authToken).update(
    config.origin + path + 'AccountSid' + body.AccountSid + 'CallSid' + body.CallSid + 'SpeechResult' + body.SpeechResult
  ).digest('base64');
  assert.ok(validWebhook(config, path, body, signature));
  assert.ok(!validWebhook(config, path.replace('/1', '/2'), body, signature));
  assert.ok(!validWebhook(config, path, { ...body, AccountSid: 'other' }, signature));
  assert.ok(!validWebhook(config, path, { ...body, SpeechResult: ['first', 'second'] }, signature));
  assert.ok(!validWebhook(config, path, { ...body, SpeechResult: 'altered' }, signature));
});

test('uses the saved international number and rejects malformed numbers', () => {
  assert.equal(candidateNumber('+1 (202) 555-0123'), '+12025550123');
  assert.equal(candidateNumber('+1 (202) 555-0123 ext 5'), null);
  assert.equal(candidateNumber('123'), null);
});
