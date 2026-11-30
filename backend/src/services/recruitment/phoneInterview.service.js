const crypto = require('node:crypto');
const { query, withTransaction } = require('../../config/db');
const { fallbackQuestionOrEnd, parseState } = require('./aiInterview.service');

const numberPattern = /^\+[1-9]\d{7,14}$/;
const sidPattern = /^CA[0-9a-f]{32}$/i;
const activeStatuses = ['dialing', 'dispatch_unknown', 'in_progress'];
const terminalStatuses = {
  completed: 'disconnected',
  'no-answer': 'no_answer',
  busy: 'busy',
  failed: 'failed',
  canceled: 'canceled',
};

function getConfig() {
  const { TWILIO_ACCOUNT_SID: sid, TWILIO_AUTH_TOKEN: authToken,
    TWILIO_PHONE_NUMBER: from, PHONE_INTERVIEW_PUBLIC_ORIGIN: origin } = process.env;
  if (!/^AC[0-9a-f]{32}$/i.test(sid || '') || !authToken || !numberPattern.test(from || '')) return null;
  try {
    const parsed = new URL(origin);
    if (parsed.protocol !== 'https:' || parsed.origin !== origin) return null;
    return { sid, authToken, from, origin };
  } catch {
    return null;
  }
}

function candidateNumber(value) {
  const number = String(value || '').replace(/[\s().-]/g, '');
  const countryCode = process.env.PHONE_INTERVIEW_DEFAULT_COUNTRY_CODE;
  if (numberPattern.test(number)) return number;
  if (/^[1-9]\d{0,2}$/.test(countryCode || '') && /^\d{10}$/.test(number)) return `+${countryCode}${number}`;
  return null;
}

function webhookUrl(config, token, action, turn) {
  const url = `${config.origin}/api/recruitment/public/phone-interview/${token}/${action}`;
  return turn == null ? url : `${url}/${turn}`;
}

function validWebhook(config, originalUrl, body, signature) {
  if (!config || !body || typeof signature !== 'string' || body.AccountSid !== config.sid) return false;
  const fields = Object.entries(body).sort(([a], [b]) => a < b ? -1 : a > b ? 1 : 0);
  if (fields.some(([, value]) => typeof value !== 'string')) return false;
  const signed = config.origin + originalUrl + fields.map(([key, value]) => key + value).join('');
  const expected = crypto.createHmac('sha1', config.authToken).update(signed).digest('base64');
  return signature.length === expected.length
    && Buffer.byteLength(signature) === expected.length
    && crypto.timingSafeEqual(Buffer.from(signature), Buffer.from(expected));
}

function xml(value) {
  return String(value).replace(/[<>&"']/g, (character) => ({
    '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;', "'": '&apos;',
  })[character]);
}

function hangup(message) {
  return `<Response><Say>${xml(message)}</Say><Hangup/></Response>`;
}

function consentGreeting(config, token) {
  return `<Response><Gather input="dtmf" numDigits="1" timeout="10" actionOnEmptyResult="true"
    action="${xml(webhookUrl(config, token, 'consent'))}"><Say>This is an automated recruitment interview.
    Your spoken answers will be transcribed and shared with the recruitment team.
    Press 1 to consent and start, or press 2 to decline.</Say></Gather></Response>`;
}

function readQuestion(config, token, question, quickTimeout) {
  return `<Response><Gather input="speech" timeout="${quickTimeout || 120}" speechTimeout="5"
    actionOnEmptyResult="true" action="${xml(webhookUrl(config, token, 'answer', question.id))}">
    <Say>${xml(question.question)}</Say></Gather></Response>`;
}

async function dispatchScheduled() {
  const config = getConfig();
  if (!config) return;
  await query(`UPDATE ai_interview_sessions SET phone_status = 'missed'
    WHERE phone_status = 'scheduled' AND phone_scheduled_at < UTC_TIMESTAMP() - INTERVAL 15 MINUTE`);
  await query(`UPDATE ai_interview_sessions SET phone_status = 'dispatch_unknown'
    WHERE phone_status = 'dialing' AND phone_call_sid IS NULL
      AND phone_dispatched_at < UTC_TIMESTAMP() - INTERVAL 1 MINUTE`);
  const due = await query(`SELECT session_id, token, phone_number, questions_json FROM ai_interview_sessions
    WHERE status = 'pending' AND phone_status = 'scheduled' AND phone_scheduled_at <= UTC_TIMESTAMP()
    ORDER BY phone_scheduled_at LIMIT 10`);
  await Promise.all(due.map(async (row) => {
    const claim = await query(`UPDATE ai_interview_sessions
      SET phone_status = 'dialing', phone_dispatched_at = UTC_TIMESTAMP()
      WHERE session_id = ? AND status = 'pending' AND phone_status = 'scheduled'`, [row.session_id]);
    if (!claim.affectedRows) return;
    const form = new URLSearchParams({
      To: row.phone_number, From: config.from,
      Url: webhookUrl(config, row.token, 'start'),
      StatusCallback: webhookUrl(config, row.token, 'status'),
      StatusCallbackEvent: 'completed',
      TimeLimit: String(Number(parseState(row.questions_json).durationSeconds) + 30),
    });
    let status = 'dispatch_unknown';
    try {
      const response = await fetch(`https://api.twilio.com/2010-04-01/Accounts/${config.sid}/Calls.json`, {
        method: 'POST', redirect: 'error', signal: AbortSignal.timeout(10000),
        headers: { Authorization: `Basic ${Buffer.from(`${config.sid}:${config.authToken}`).toString('base64')}` },
        body: form,
      });
      if (response.ok) {
        const { sid } = await response.json();
        if (sidPattern.test(sid || '')) {
          await query(`UPDATE ai_interview_sessions SET phone_call_sid = ?
            WHERE session_id = ? AND phone_call_sid IS NULL`, [sid, row.session_id]);
          return;
        }
      } else if (response.status < 500) status = 'failed';
    } catch {
      // A timeout can occur after the provider accepted the call. Avoid dialing it twice.
    }
    await query(`UPDATE ai_interview_sessions SET phone_status = ?
      WHERE session_id = ? AND phone_status = 'dialing' AND phone_call_sid IS NULL`, [status, row.session_id]);
  }));
}

async function handleCall(config, token, action, turn, body) {
  if (!/^[a-f0-9]{64}$/.test(token || '') || !sidPattern.test(body.CallSid || '')) return null;
  return withTransaction(async (conn) => {
    const [[session]] = await conn.query(`SELECT session_id, questions_json, phone_call_sid,
      phone_status, phone_consent_at, expires_at >= UTC_TIMESTAMP() AS active
      FROM ai_interview_sessions WHERE token = ? FOR UPDATE`, [token]);
    if (!session?.phone_status || (session.phone_call_sid && session.phone_call_sid !== body.CallSid)) return null;
    const finished = hangup('This interview call has ended. Thank you.');
    if (!activeStatuses.includes(session.phone_status)) return finished;
    if (!session.phone_call_sid) {
      await conn.query('UPDATE ai_interview_sessions SET phone_call_sid = ? WHERE session_id = ?', [body.CallSid, session.session_id]);
    }
    const state = parseState(session.questions_json);
    async function finish(status) {
      const complete = state.transcript.length > 0;
      await conn.query(`UPDATE ai_interview_sessions SET phone_status = ?, status = ?,
        questions_json = ?, answers_json = ?, evaluation_json = ?, submitted_at = UTC_TIMESTAMP() WHERE session_id = ?`, [
        status, complete ? 'completed' : 'expired', JSON.stringify(state), complete ? JSON.stringify(state.transcript) : null,
        complete ? JSON.stringify({ evaluationMethod: 'manual', summary: 'Review the phone interview transcript.' }) : null,
        session.session_id,
      ]);
    }
    if (action === 'status') {
      const status = Object.hasOwn(terminalStatuses, body.CallStatus) ? terminalStatuses[body.CallStatus] : null;
      if (status) await finish(status);
      return finished;
    }
    if (!session.active || (state.expiresAt && Date.parse(state.expiresAt) <= Date.now())) {
      await finish('time_expired');
      return finished;
    }
    if (!session.phone_consent_at) {
      if (action === 'start') return consentGreeting(config, token);
      if (action !== 'consent') return null;
      if (body.Digits !== '1') {
        await finish(body.Digits ? 'declined' : 'no_consent');
        return hangup('The interview will not start without your consent. Thank you.');
      }
      state.startedAt = new Date().toISOString();
      state.expiresAt = new Date(Date.now() + state.durationSeconds * 1000).toISOString();
      state.currentQuestion = fallbackQuestionOrEnd(state);
      await conn.query(`UPDATE ai_interview_sessions SET phone_consent_at = UTC_TIMESTAMP(),
        phone_status = 'in_progress', questions_json = ? WHERE session_id = ?`, [JSON.stringify(state), session.session_id]);
    } else if (action === 'answer' && Number(turn) === state.currentQuestion?.id) {
      const answer = String(body.SpeechResult || '').trim().slice(0, 10000);
      state.transcript.push({
        question: state.currentQuestion, answer: answer || '(auto-skipped — no response)',
        status: answer ? 'answered' : 'skipped', answeredAt: new Date().toISOString(),
      });
      if (state.transcript.length >= state.questionCount) {
        await finish('completed');
        return hangup('Thank you. Your interview is complete.');
      }
      state.currentQuestion = fallbackQuestionOrEnd(state);
      await conn.query('UPDATE ai_interview_sessions SET questions_json = ? WHERE session_id = ?', [JSON.stringify(state), session.session_id]);
    }
    return readQuestion(config, token, state.currentQuestion, state.quickResponseTimeoutSeconds);
  });
}

module.exports = { getConfig, candidateNumber, validWebhook, dispatchScheduled, handleCall };
