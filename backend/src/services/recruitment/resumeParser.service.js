'use strict';
/**
 * Dynamic Resume Parser Service
 * - Fields loaded from DB (sp_rec_get_parser_fields)
 * - Dynamic prompt builder
 * - OpenAI with regex fallback
 * - Dynamic persistence via sp_rec_save_dynamic_field
 * - Duplicate check, logging, scoring
 */
const crypto   = require('crypto');
const path     = require('path');
const _pdf     = require('pdf-parse');
const pdfParse = _pdf.default || _pdf;
const mammoth  = require('mammoth');
const OpenAI   = require('openai');
const { callProcedure } = require('../../config/db');
const ApiError = require('../../utils/ApiError');
/* ── OpenAI singleton ── */
let _openai = null;
function getOpenAI() {
  if (_openai) return _openai;
  const key = process.env.OPENAI_API_KEY;
  if (!key || key === 'your-openai-api-key-here') {
    console.warn('[ResumeParser] OPENAI_API_KEY not set — using regex fallback');
    return null;
  }
  _openai = new OpenAI({ apiKey: key });
  return _openai;
}
function getModel() {
  return process.env.OPENAI_MODEL || 'gpt-4o-mini';
}
/* ── Utilities ── */
function sha256(buffer) {
  return crypto.createHash('sha256').update(buffer).digest('hex');
}
function normalizeText(text = '') {
  return text
    .replace(/\r/g, '')
    .replace(/\t/g, ' ')
    .replace(/[ ]{2,}/g, ' ')
    .replace(/\n{3,}/g, '\n\n')
    .replace(/[""]/g, '"')
    .replace(/['']/g, "'")
    .replace(/[–—]/g, '-')
    .trim();
}
async function extractText(buffer, mimeType, fileName) {
  const ext = path.extname(fileName || '').replace('.', '').toLowerCase();
  switch (ext) {
    case 'pdf': {
      const r = await pdfParse(Uint8Array.from(buffer));
      return normalizeText(r.text || '');
    }
    case 'doc':
    case 'docx': {
      const r = await mammoth.extractRawText({ buffer });
      return normalizeText(r.value || '');
    }
    case 'txt':
      return normalizeText(buffer.toString('utf8'));
    default:
      if (mimeType === 'application/pdf') {
        const r = await pdfParse(Uint8Array.from(buffer));
        return normalizeText(r.text || '');
      }
      throw new Error('Unsupported resume format. Upload PDF, DOC, DOCX or TXT.');
  }
}
/* ── Dynamic field loader ── */
async function loadParserFields() {
  let configured = [];
  try {
    const rows = await callProcedure('sp_rec_get_parser_fields()');
    configured = rows?.[0] || [];
  } catch (err) {
    console.warn('[ResumeParser] sp_rec_get_parser_fields failed, using defaults:', err.message);
  }
  // Default field schema
  const defaults = [
    { field_name: 'name',                type: 'string',  required: 1 },
    { field_name: 'email',               type: 'string',  required: 1 },
    { field_name: 'phone',               type: 'string',  required: 0 },
    { field_name: 'skills',              type: 'array',   required: 0 },
    { field_name: 'experience',          type: 'number',  required: 0 },
    { field_name: 'relevant_experience', type: 'number' },
    { field_name: 'gender',              type: 'string' },
    { field_name: 'notice_period_serving', type: 'boolean' },
    { field_name: 'last_working_day',    type: 'string' },
    { field_name: 'education',           type: 'array',   required: 0 },
    { field_name: 'work_experience',     type: 'array',   required: 0 },
    { field_name: 'companies',           type: 'array',   required: 0 },
    { field_name: 'location',            type: 'string'              },
    { field_name: 'current_role',        type: 'string'              },
    { field_name: 'current_company',     type: 'string'              },
    { field_name: 'linkedin_url',        type: 'string'              },
    { field_name: 'github_url',          type: 'string'              },
    { field_name: 'notice_period_days',  type: 'number'              },
    { field_name: 'current_ctc_annual',  type: 'number'              },
    { field_name: 'expected_ctc_annual', type: 'number'              },
    { field_name: 'summary',             type: 'string'              },
    { field_name: 'certifications',      type: 'array'               },
    { field_name: 'languages',           type: 'array'               },
  ];
  const fields = new Map(defaults.map(field => [field.field_name, field]));
  for (const field of configured) fields.set(field.field_name, field);
  return [...fields.values()];
}
/* ── Dynamic prompt builder ── */
function buildPrompt(fields, resumeText) {
  const list = fields.map(f => `- ${f.field_name} (${f.type})`).join('\n');
  return `You are an expert ATS Resume Parser.
Extract ALL possible information from the resume below.
Return ONLY valid JSON — no markdown, no code fences, no explanation.

Fields to extract:
${list}

Rules:
1. Return only a JSON object.
2. Arrays must always be arrays (never null for array fields).
3. Missing values → null (or [] for arrays).
4. Never invent data not present in the resume.
5. Preserve company names, dates, and skills exactly as written.
6. notice_period_days: convert "2 months"→60, "30 days"→30, "immediate"→0.
7. current_ctc_annual / expected_ctc_annual: convert to annual INR number ("12 LPA"→1200000).
8. experience and relevant_experience are years (decimals allowed). Extract separately.
9. Extract gender only if explicitly stated (Male, Female, Other). Set notice_period_serving only if current serving status is stated. A notice duration alone is insufficient. Use YYYY-MM-DD for last_working_day when a full date is stated.

Resume:
---
${resumeText.slice(0, 25000)}
---`;
}
function safeJson(text) {
  if (!text) return {};
  try {
    return JSON.parse(
      text.replace(/^```json/i, '').replace(/^```/i, '').replace(/```$/i, '').trim()
    );
  } catch { return {}; }
}
/* ── Regex fallback helpers ── */
function regexEmail(t)    { const m = t.match(/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/); return m?m[0]:null; }
function regexPhone(t) {
  const labeled = t.match(/\b(?:mobile|phone|tel(?:ephone)?)\s*[:|]\s*(\+?\d[\d ().-]{7,20}\d)/i);
  const match = labeled?.[1] || t.match(/(?<!\d)(?:\+91[- ]?)?[6-9]\d{4}[- ]?\d{5}(?!\d)/)?.[0];
  return match ? match.replace(/[^\d+]/g, '') : null;
}
function regexLinkedIn(t) { const m = t.match(/https?:\/\/(?:www\.)?linkedin\.com\/in\/[A-Za-z0-9-_%]+\/?/i); return m?m[0]:null; }
function regexGithub(t)   { const m = t.match(/https?:\/\/(?:www\.)?github\.com\/[A-Za-z0-9-_%]+\/?/i); return m?m[0]:null; }
function regexName(t) {
  const labeled = t.match(/(?:^|\n)\s*(?:full\s+)?name\s*:\s*([^\n]+)/i)?.[1];
  if (labeled) return labeled.trim();
  const lines = t.split('\n').map(l=>l.trim()).filter(Boolean);
  for (const line of lines.slice(0,10)) {
    const words = line.split(/\s+/);
    if (words.length>=2&&words.length<=4&&words.every(w=>/^[A-Za-z.'-]{1,30}$/.test(w))&&
        !line.toLowerCase().match(/resume|curriculum|profile|summary|objective|email|phone|mobile/))
      return line;
  }
  return null;
}
function regexExperience(t) {
  const pats = [
    /(?:total\s+|overall\s+)?(?:work\s+|professional\s+)?experience\s*[:–-]?\s*(?:of\s*)?(\d+(?:\.\d+)?)\s*\+?\s*(?:years?|yrs?)\b/i,
    /(\d+(?:\.\d+)?)\s*\+?\s*(?:years?|yrs?)\s+(?:of\s+)?(?:total\s+|overall\s+)?(?:work\s+|professional\s+)?experience/i,
  ];
  for (const p of pats) { const m=t.match(p); if(m) return Number(m[1]); }
  return null;
}
function regexNoticePeriod(t) {
  if (/immediate(?:ly)?\s+(?:joiner|available|join)/i.test(t)) return 0;
  const months = t.match(/(\d+)\s*months?\s+notice/i);
  if (months) return Number(months[1])*30;
  const days = t.match(/(\d+)\s*days?\s+notice/i);
  if (days) return Number(days[1]);
  return null;
}
function regexFallback(text) {
  const gender = text.match(/(?:^|\n)\s*gender\s*[:–-]\s*(male|female|other)\b/i)?.[1];
  const serving = text.match(/(?:^|\n)\s*(?:currently\s+)?serving\s+(?:a\s+)?notice period\s*:\s*(yes|no)\b/i)?.[1];
  const skillsSection = text.match(/(?:^|\n)\s*(?:technical\s+|key\s+|core\s+)?skills(?:\s*[:–-]\s*([^\n]+)|[ \t]*\n((?:(?!\s*\n)[^\n]+\n?){1,8}))/i);
  const skills = (skillsSection?.[1] || skillsSection?.[2] || '').split('\n')
    .slice(0, skillsSection?.[1] ? 1 : 8);
  const skillLines = [];
  for (const line of skills) {
    if (/^\s*(?:work experience|experience|education|projects?|employment|certifications?|languages|interests)\b/i.test(line)) break;
    skillLines.push(line.replace(/^\s*[•*–-]\s*/, ''));
  }
  const relevant = text.match(/\brelevant\s+experience\s*[:–-]?\s*(\d+(?:\.\d+)?)\s*\+?\s*(?:years?|yrs?)\b/i)?.[1]
    ?? text.match(/\b(\d+(?:\.\d+)?)\s*\+?\s*(?:years?|yrs?)\s+(?:of\s+)?relevant experience\b/i)?.[1];
  const currentCtc = text.match(/\bcurrent\s+ctc\s*[:–-]?\s*(\d+(?:\.\d+)?)\s*lpa\b/i)?.[1];
  const expectedCtc = text.match(/\bexpected\s+ctc\s*[:–-]?\s*(\d+(?:\.\d+)?)\s*lpa\b/i)?.[1];
  return {
    name:                regexName(text),
    email:               regexEmail(text),
    phone:               regexPhone(text),
    linkedin_url:        regexLinkedIn(text),
    github_url:          regexGithub(text),
    experience:          regexExperience(text.replace(/\brelevant\s+experience\s*[:–-]?\s*\d+(?:\.\d+)?\s*\+?\s*(?:years?|yrs?)\b/gi, '')),
    relevant_experience: relevant == null ? null : Number(relevant),
    gender: gender ? gender[0].toUpperCase() + gender.slice(1).toLowerCase() : null,
    notice_period_serving: serving ? serving.toLowerCase() === 'yes'
      : /\bnot\s+(?:currently\s+)?serving\s+(?:a\s+|the\s+)?notice period\b/i.test(text) ? false
        : /\b(?:currently serving|already serving)\s+(?:my\s+|a\s+|the\s+)?notice period\b|\bnotice period\s*:\s*(?:currently\s+)?serving\b/i.test(text) ? true : null,
    last_working_day: text.match(/\blast working (?:day|date)\s*[:–-]\s*(\d{4}-\d{2}-\d{2})\b/i)?.[1] || null,
    notice_period_days:  regexNoticePeriod(text),
    skills: [...new Set(skillLines.join('\n').split(/[,;|\n]/).map(skill => skill.trim()).filter(Boolean))],
    education: [], work_experience: [], companies: [],
    summary: null, location: null, current_role: null, current_company: null,
    current_ctc_annual: currentCtc == null ? null : Math.round(Number(currentCtc) * 100000),
    expected_ctc_annual: expectedCtc == null ? null : Math.round(Number(expectedCtc) * 100000),
    certifications: [], languages: [],
  };
}
/* ── OpenAI parsing ── */
async function parseWithOpenAI(text, parserFields) {
  const client = getOpenAI();
  if (!client) return null;
  const prompt = buildPrompt(parserFields, text);
  try {
    const resp = await client.chat.completions.create({
      model: getModel(),
      temperature: 0,
      response_format: { type: 'json_object' },
      messages: [
        { role: 'system', content: 'You are a world-class ATS Resume Parser. Return only valid JSON.' },
        { role: 'user',   content: prompt },
      ],
    });
    return safeJson(resp.choices?.[0]?.message?.content);
  } catch (err) {
    console.error('[ResumeParser] OpenAI failed:', err.message);
    return null;
  }
}
/* ── Dynamic field normalizer ── */
function normalizeValue(value, type) {
  if (value === undefined || value === '') return type === 'array' ? [] : null;
  if (value === null) return type === 'array' ? [] : null;
  switch (type) {
    case 'number':  return Number.isFinite(Number(value)) ? Number(value) : null;
    case 'array':   return Array.isArray(value) ? value : [value];
    case 'boolean':
      if (typeof value === 'boolean') return value;
      if (/^(?:true|yes)$/i.test(value)) return true;
      if (/^(?:false|no)$/i.test(value)) return false;
      return null;
    default:        return value;
  }
}
function mapDynamicFields(ai, parserFields) {
  const parsed = {};
  for (const field of parserFields) {
    parsed[field.field_name] = normalizeValue(ai[field.field_name], field.type);
  }
  return parsed;
}
function validateParsedData(parsed, parserFields) {
  for (const field of parserFields) {
    if (field.required == 1 && (parsed[field.field_name] == null || parsed[field.field_name] === '')) {
      parsed[field.field_name] = null;
    }
  }
  return parsed;
}
/* ── Core parse ── */
async function parseResume(buffer, mimeType, fileName) {
  const parserFields = await loadParserFields();
  const resumeHash   = sha256(buffer);
  const rawText      = await extractText(buffer, mimeType, fileName);
  if (!rawText) throw ApiError.badRequest('No readable text was found. Upload a text-based PDF or DOCX.');
  const fallback = mapDynamicFields(regexFallback(rawText), parserFields);
  const ai = await parseWithOpenAI(rawText, parserFields);
  const extracted = mapDynamicFields(ai || {}, parserFields);
  const parsed = { ...fallback };
  for (const [field, value] of Object.entries(extracted)) {
    if (value != null && (!Array.isArray(value) || value.length)) parsed[field] = value;
  }
  validateParsedData(parsed, parserFields);
  parsed.rawText    = rawText;
  parsed.resumeHash = resumeHash;
  parsed.parsedBy   = ai && Object.keys(ai).length ? 'openai' : 'regex';
  return parsed;
}
/* ── Scoring ── */
function calculateResumeScore(parsed) {
  let score = 0;
  if (parsed.skills?.length)          score += Math.min(parsed.skills.length * 3, 30);
  if (parsed.work_experience?.length) score += Math.min(parsed.work_experience.length * 10, 20);
  if (parsed.education?.length)       score += 10;
  if (parsed.certifications?.length)  score += Math.min(parsed.certifications.length * 2, 10);
  if (parsed.current_company)         score += 10;
  if (parsed.current_role)            score += 10;
  if (parsed.languages?.length)       score += 5;
  if (parsed.summary)                 score += 5;
  return Math.min(score, 100);
}
function calculateJobMatch(parsed, job) {
  let score = 0;
  const candidateSkills = (parsed.skills || []).map(s => s.toLowerCase());
  const requiredSkills  = (job.requiredSkills || []).map(s => s.toLowerCase());
  if (requiredSkills.length > 0) {
    const matched = requiredSkills.filter(s => candidateSkills.includes(s)).length;
    score += (matched / requiredSkills.length) * 60;
  }
  if (Number(parsed.experience || 0) >= job.minExperience) score += 20;
  if (parsed.education?.length)    score += 10;
  if (parsed.certifications?.length) score += 10;
  return Math.round(score);
}
/* ── Flatten for full-text search ── */
function flattenResume(parsed) {
  const json = {};
  Object.keys(parsed).forEach(key => {
    const v = parsed[key];
    if (Array.isArray(v)) json[key] = v.join(',');
    else if (typeof v === 'object' && v !== null) json[key] = JSON.stringify(v);
    else json[key] = v;
  });
  return json;
}
/* ── Field summary for logs ── */
function buildFieldsSummary(parsed) {
  const summary = {};
  Object.keys(parsed).forEach(key => {
    const v = parsed[key];
    if (Array.isArray(v)) summary[key] = v.length;
    else summary[key] = (v !== null && v !== undefined && v !== '');
  });
  return summary;
}
/* ── Normalize (add score + search doc) ── */
function normalizeParsedResume(parsed) {
  parsed.resume_score     = calculateResumeScore(parsed);
  parsed.search_document  = flattenResume(parsed);
  parsed.parsed_date      = new Date();
  return parsed;
}
/* ── Duplicate check ── */
async function checkDuplicate(parsed) {
  try {
    const rows = await callProcedure(
      'sp_rec_check_duplicate_candidate_dynamic(?,?,?,?,?)',
      [
        parsed.email        || null,
        parsed.phone        || null,
        parsed.linkedin_url || null,
        parsed.resumeHash   || null,
        parsed.github_url   || null,
      ]
    );
    return rows?.[0] || [];
  } catch (err) {
    console.error('[ResumeParser] Duplicate check failed:', err.message);
    return [];
  }
}
/* ── Dynamic persistence ── */
async function saveDynamicField(candidateId, field, value) {
  try {
    await callProcedure('sp_rec_save_dynamic_field(?,?,?)', [
      candidateId, field, JSON.stringify(value),
    ]);
  } catch (err) {
    console.error('[ResumeParser] saveDynamicField', field, err.message);
  }
}
async function persistParsedResume(candidateId, parsed) {
  // Save full JSON blob
  try {
    await callProcedure('sp_rec_save_candidate_json(?,?)', [
      candidateId, JSON.stringify(parsed),
    ]);
  } catch (err) {
    console.error('[ResumeParser] sp_rec_save_candidate_json failed:', err.message);
  }
  // Save skills into rec_candidate_skills table (so getSkills returns them)
  if (Array.isArray(parsed.skills) && parsed.skills.length > 0) {
    try {
      await callProcedure('sp_rec_save_candidate_skills(?,?)', [
        candidateId, JSON.stringify(parsed.skills),
      ]);
    } catch (err) {
      console.error('[ResumeParser] sp_rec_save_candidate_skills failed:', err.message);
    }
  }
  // Save individual dynamic fields
  for (const field of Object.keys(parsed)) {
    await saveDynamicField(candidateId, field, parsed[field]);
  }
}
/* ── Parse log ── */
async function logParse({ candidateId, parsed, filename, mimeType, fileSize, duration, status, error }) {
  try {
    await callProcedure('sp_rec_log_parser_dynamic(?,?,?,?,?,?,?,?,?,?,?)', [
      candidateId,
      filename,
      mimeType,
      fileSize,
      parsed?.parsedBy || 'none',
      status,
      error || null,
      parsed?.rawText?.length || 0,
      JSON.stringify(buildFieldsSummary(parsed || {})),
      duration,
      JSON.stringify(parsed || {}),
    ]);
  } catch (err) {
    console.error('[ResumeParser] logParse failed:', err.message);
  }
}
/* ── Full pipeline ── */
async function processResume(candidateId, file) {
  const started = Date.now();
  try {
    const parsed = await parseResume(file.buffer, file.mimetype, file.originalname);
    const duplicate = await checkDuplicate(parsed);
    if (duplicate.length > 0) {
      return { success: false, duplicate: true, duplicateCandidate: duplicate[0], parsed };
    }
    await persistParsedResume(candidateId, parsed);
    await logParse({
      candidateId, parsed,
      filename: file.originalname, mimeType: file.mimetype, fileSize: file.size,
      duration: Date.now() - started, status: 'SUCCESS', error: null,
    });
    return { success: true, duplicate: false, parsed };
  } catch (err) {
    console.error('[ResumeParser] processResume failed:', err.message);
    await logParse({
      candidateId,
      parsed: { rawText: '', parsedBy: 'FAILED' },
      filename: file.originalname, mimeType: file.mimetype, fileSize: file.size,
      duration: Date.now() - started, status: 'FAILED', error: err.message,
    });
    throw err;
  }
}
async function saveResume(candidateId, file) {
  const result = await processResume(candidateId, file);
  if (!result.success) return result;
  normalizeParsedResume(result.parsed);
  return result;
}
/* ── Exports ── */
module.exports = {
  parseResume,
  processResume,
  saveResume,
  persistParsedResume,
  checkDuplicate,
  calculateResumeScore,
  calculateJobMatch,
  normalizeParsedResume,
  flattenResume,
  buildFieldsSummary,
  logParse,
  sha256,
  extractText,
  loadParserFields,
  buildPrompt,
  parseWithOpenAI,
};
