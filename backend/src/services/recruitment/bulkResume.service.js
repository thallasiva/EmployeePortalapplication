const { createHash, randomUUID } = require('node:crypto');
const { query } = require('../../config/db');
const ApiError = require('../../utils/ApiError');
const { hasScopeAccess, isGlobalAccess } = require('../../utils/accessScope');
const { parseResume } = require('./resumeParser.service');
const { quickMatch } = require('./resumeMatch.service');

const shortlistThreshold = 80;

async function createBatch(user, jobId, count) {
  if (!Number.isSafeInteger(jobId) || jobId < 1 || !Number.isInteger(count) || count < 1 || count > 10000) {
    throw ApiError.badRequest('Select a job and between 1 and 10,000 CVs.');
  }
  const [job] = await query(`SELECT e.company_id, e.office_id AS branch_id, e.department_id, o.region_id,
    EXISTS (SELECT 1 FROM rec_job_recruiters jr WHERE jr.job_req_id = j.job_req_id AND jr.recruiter_id = ?) AS assigned
    FROM rec_job_requests j
    JOIN users creator ON creator.user_id = j.created_by
    LEFT JOIN employees e ON e.employee_id = creator.employee_id
    LEFT JOIN offices o ON o.office_id = e.office_id
    WHERE j.job_req_id = ? AND j.deleted_at IS NULL AND j.assignment_status = 'Open'`, [user.employeeId, jobId]);
  const recruiter = user.roleKeys?.includes('RECRUITER') || Number(user.roleId) === 5;
  const allowed = job && (isGlobalAccess(user) || (Number(job.company_id) === Number(user.companyId) &&
    (recruiter ? Boolean(job.assigned) : !user.enterpriseRbac || hasScopeAccess(user, job))));
  if (!allowed) throw ApiError.notFound('This job is unavailable for bulk import.');
  const result = await query('INSERT INTO recruitment_resume_batches (owner_user_id, job_req_id, expected_files) VALUES (?, ?, ?)',
    [user.userId, jobId, count]);
  return { batch_id: result.insertId, job_req_id: jobId, expected_files: count };
}

async function listBatches(userId) {
  return query(`SELECT b.batch_id, b.job_req_id, b.expected_files, j.title AS job_title, b.created_at
    FROM recruitment_resume_batches b JOIN rec_job_requests j ON j.job_req_id = b.job_req_id
    WHERE b.owner_user_id = ? ORDER BY b.batch_id DESC LIMIT 50`, [userId]);
}

async function getBatch(userId, batchId) {
  const [batch] = await query('SELECT * FROM recruitment_resume_batches WHERE batch_id = ? AND owner_user_id = ?', [batchId, userId]);
  if (!batch) throw ApiError.notFound('Bulk CV batch not found.');
  return batch;
}

async function uploadFile(batch, slot, file) {
  if (!Number.isInteger(slot) || slot < 1 || slot > batch.expected_files || !file?.size) {
    throw ApiError.badRequest('Select a valid PDF or DOCX for this batch.');
  }
  const digest = createHash('sha256').update(file.buffer).digest('hex');
  await query(`INSERT INTO recruitment_resume_batch_files
    (batch_id, slot, file_name, file_type, file_digest, file_data) VALUES (?, ?, ?, ?, ?, ?)
    ON DUPLICATE KEY UPDATE slot = slot`, [batch.batch_id, slot, file.originalname.slice(0, 255),
    file.mimetype.slice(0, 100), digest, file.buffer]);
  const [saved] = await query('SELECT file_digest FROM recruitment_resume_batch_files WHERE batch_id = ? AND slot = ?', [batch.batch_id, slot]);
  if (saved.file_digest !== digest) throw ApiError.conflict('This position already contains a different CV.');
}

async function getManifest(batch) {
  return query('SELECT slot, file_digest FROM recruitment_resume_batch_files WHERE batch_id = ?', [batch.batch_id]);
}

async function getResults(batch, page, filter) {
  const [counts] = await query(`SELECT COUNT(*) AS uploaded, COALESCE(SUM(status = 'ready'), 0) AS ready,
    COALESCE(SUM(status = 'failed'), 0) AS failed, COALESCE(SUM(decision = 'shortlisted'), 0) AS shortlisted
    FROM recruitment_resume_batch_files WHERE batch_id = ?`, [batch.batch_id]);
  const filters = {
    shortlisted: "decision = 'shortlisted'",
    not_shortlisted: "decision = 'not_shortlisted'",
    suggested: `status = 'ready' AND match_score >= ${shortlistThreshold}`,
    failed: "status = 'failed'",
  };
  const where = filters[filter] || '1=1';
  const [total] = await query(`SELECT COUNT(*) AS count FROM recruitment_resume_batch_files WHERE batch_id = ? AND ${where}`, [batch.batch_id]);
  const rows = await query(`SELECT slot, file_name, status, result, match_score, decision,
    (EXISTS (SELECT 1 FROM recruitment_resume_batch_files earlier WHERE earlier.batch_id = f.batch_id
      AND earlier.slot < f.slot AND earlier.file_digest = f.file_digest)
    OR EXISTS (SELECT 1 FROM recruitment_resume_batch_files earlier WHERE earlier.batch_id = f.batch_id
      AND earlier.slot < f.slot AND earlier.candidate_email = f.candidate_email)
    OR EXISTS (SELECT 1 FROM rec_candidates c WHERE c.job_req_id = ? AND c.deleted_at IS NULL
      AND c.email = f.candidate_email)) AS potential_duplicate
    FROM recruitment_resume_batch_files f WHERE batch_id = ? AND ${where}
    ORDER BY match_score DESC, slot LIMIT 50 OFFSET ?`, [batch.job_req_id, batch.batch_id, (page - 1) * 50]);
  return { batch, counts, rows, total: Number(total.count), shortlistThreshold };
}

async function reviewFile(batch, slot, decision) {
  if (!['pending', 'shortlisted', 'not_shortlisted'].includes(decision)) throw ApiError.badRequest('Select a valid shortlist decision.');
  const result = await query(`UPDATE recruitment_resume_batch_files SET decision = ?
    WHERE batch_id = ? AND slot = ? AND status = 'ready'`, [decision, batch.batch_id, slot]);
  if (!result.affectedRows) throw ApiError.conflict('The CV must be scored before it can be reviewed.');
}

async function retryFile(batch, slot) {
  const result = await query(`UPDATE recruitment_resume_batch_files
    SET status = 'queued', attempts = 0, result = NULL
    WHERE batch_id = ? AND slot = ? AND status = 'failed' AND file_data IS NOT NULL`, [batch.batch_id, slot]);
  if (!result.affectedRows) throw ApiError.conflict('This CV is unavailable for retry.');
}

async function processQueue() {
  await query(`UPDATE recruitment_resume_batch_files
    SET status = IF(attempts >= 3, 'failed', 'queued'), claim_id = NULL,
      result = IF(attempts >= 3, JSON_OBJECT('error', 'Parsing repeatedly timed out.'), NULL)
    WHERE status = 'processing' AND claimed_at < NOW() - INTERVAL 5 MINUTE`);
  const due = await query(`SELECT f.batch_id, f.slot, b.job_req_id
    FROM recruitment_resume_batch_files f JOIN recruitment_resume_batches b ON b.batch_id = f.batch_id
    WHERE f.status = 'queued' ORDER BY f.batch_id, f.slot LIMIT 12`);
  for (let index = 0; index < due.length; index += 3) {
    await Promise.all(due.slice(index, index + 3).map(processFile));
  }
}

async function processFile(file) {
  const claim = randomUUID();
  const key = [file.batch_id, file.slot];
  const update = await query(`UPDATE recruitment_resume_batch_files
    SET status = 'processing', attempts = attempts + 1, claim_id = ?, claimed_at = NOW()
    WHERE batch_id = ? AND slot = ? AND status = 'queued'`, [claim, ...key]);
  if (!update.affectedRows) return;
  try {
    const [row] = await query(`SELECT file_name, file_type, file_data FROM recruitment_resume_batch_files
      WHERE batch_id = ? AND slot = ? AND claim_id = ?`, [...key, claim]);
    if (!row) return;
    const parsed = await parseResume(row.file_data, row.file_type, row.file_name);
    const skills = (parsed.skills || []).filter((item) => typeof item === 'string');
    const score = await quickMatch({ jobReqId: file.job_req_id, candidateSkills: skills.join(', '),
      candidateExperience: parsed.relevant_experience ?? parsed.experience, resumeText: parsed.rawText });
    const result = { name: parsed.name, email: parsed.email, phone: parsed.phone, gender: parsed.gender,
      experience: parsed.experience, relevant_experience: parsed.relevant_experience, skills,
      current_ctc_annual: parsed.current_ctc_annual, expected_ctc_annual: parsed.expected_ctc_annual,
      notice_period_serving: parsed.notice_period_serving, last_working_day: parsed.last_working_day,
      parsedBy: parsed.parsedBy, matching: score };
    await query(`UPDATE recruitment_resume_batch_files SET status = 'ready', file_data = NULL,
      result = ?, candidate_email = ?, match_score = ?, claim_id = NULL
      WHERE batch_id = ? AND slot = ? AND claim_id = ?`, [
      JSON.stringify(result), typeof parsed.email === 'string' ? parsed.email.slice(0, 200) : null, score.matchScore, ...key, claim,
    ]);
  } catch (error) {
    const message = error.isApiError ? error.message : 'Could not parse or score this CV. Check the file and retry.';
    await query(`UPDATE recruitment_resume_batch_files SET status = 'failed', result = ?, claim_id = NULL
      WHERE batch_id = ? AND slot = ? AND claim_id = ?`, [JSON.stringify({ error: message }), ...key, claim]);
  }
}

module.exports = { createBatch, listBatches, getBatch, uploadFile, getManifest, getResults, reviewFile, retryFile, processQueue };
