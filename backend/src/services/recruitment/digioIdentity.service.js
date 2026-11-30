const { query } = require('../../config/db');

function getConfig() {
  const {
    DIGIO_IDENTITY_ENV: environment,
    DIGIO_IDENTITY_CLIENT_ID: clientId,
    DIGIO_IDENTITY_CLIENT_SECRET: clientSecret,
    DIGIO_IDENTITY_TEMPLATE: template,
    DIGIO_IDENTITY_STATUS_PATH: statusPath,
  } = process.env;
  const origin = { sandbox: 'https://ext.digio.in:444', production: 'https://api.digio.in' }[environment];
  if (typeof origin !== 'string' || !clientId || !clientSecret || !template ||
      !/^\/client\/kyc\/[a-zA-Z0-9/_-]*\{id\}[a-zA-Z0-9/_-]*$/.test(statusPath || '')) return null;
  return { environment, origin, clientId, clientSecret, template, statusPath };
}

async function request(config, path, body) {
  const response = await fetch(new URL(path, config.origin), {
    method: body ? 'POST' : 'GET',
    redirect: 'error',
    signal: AbortSignal.timeout(8000),
    headers: {
      Authorization: `Basic ${Buffer.from(`${config.clientId}:${config.clientSecret}`).toString('base64')}`,
      Accept: 'application/json',
      ...(body && { 'Content-Type': 'application/json' }),
    },
    body: body && JSON.stringify(body),
  });
  if (!response.ok) throw new Error('Digio request failed');
  return response.json();
}

function readDecision(response, requestId) {
  if (response?.id !== requestId) throw new Error('Digio returned a mismatched request');
  const status = response.status ?? response.approval_status;
  if (response.status && response.approval_status && response.status !== response.approval_status) {
    return 'pending';
  }
  if (status === 'approved') return 'verified';
  if (['rejected', 'expired', 'failed', 'cancelled'].includes(status)) return 'failed';
  return 'pending';
}

async function start(session, config) {
  if (session.digio_request_id) return 'pending';
  // Claim creation once, even if the upstream response times out after sending the invitation.
  const claim = await query(
    `UPDATE ai_interview_sessions
     SET digio_consent_at = NOW(), digio_environment = ?
     WHERE session_id = ? AND status = 'pending' AND expires_at >= NOW()
       AND identity_verified_at IS NULL AND digio_consent_at IS NULL`,
    [config.environment, session.session_id]
  );
  if (!claim.affectedRows) return 'unavailable';

  const result = await request(config, '/client/kyc/v2/request/with_template', {
    customer_identifier: session.candidate_email,
    customer_name: session.candidate_name,
    template_name: config.template,
    notify_customer: true,
    generate_access_token: false,
  });
  if (!/^KID[A-Z0-9]{1,61}$/i.test(result?.id || '')) throw new Error('Digio returned an invalid request ID');
  await query(
    'UPDATE ai_interview_sessions SET digio_request_id = ? WHERE session_id = ? AND digio_request_id IS NULL',
    [result.id, session.session_id]
  );
  return 'pending';
}

async function check(session, config) {
  if (!session.digio_request_id) return 'unavailable';
  if (session.digio_environment !== config.environment) return 'unavailable';
  const response = await request(config, config.statusPath.replace('{id}', encodeURIComponent(session.digio_request_id)));
  const decision = readDecision(response, session.digio_request_id);
  if (decision !== 'verified') return decision;

  const update = await query(
    `UPDATE ai_interview_sessions SET identity_verified_at = NOW()
     WHERE session_id = ? AND digio_request_id = ? AND status = 'pending'
       AND expires_at >= NOW() AND identity_verified_at IS NULL`,
    [session.session_id, session.digio_request_id]
  );
  return update.affectedRows ? 'verified' : 'pending';
}

module.exports = { getConfig, start, check, readDecision };
