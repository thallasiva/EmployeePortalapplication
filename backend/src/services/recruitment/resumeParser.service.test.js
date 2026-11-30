const assert = require('node:assert/strict');
const { test } = require('node:test');
const PDFDocument = require('pdfkit');
const db = require('../../config/db');

test('extracts candidate form fields from a PDF without OpenAI', async (t) => {
  t.mock.method(db, 'callProcedure', async () => [[{ field_name: 'name', type: 'string', required: 1 }]]);
  const previousKey = process.env.OPENAI_API_KEY;
  delete process.env.OPENAI_API_KEY;
  t.after(() => {
    if (previousKey !== undefined) process.env.OPENAI_API_KEY = previousKey;
  });
  const { parseResume } = require('./resumeParser.service');
  const document = new PDFDocument();
  const chunks = [];
  document.on('data', (chunk) => chunks.push(chunk));
  const done = new Promise((resolve, reject) => {
    document.on('end', () => resolve(Buffer.concat(chunks)));
    document.on('error', reject);
  });
  document.text([
    'Full Name: Anita Sharma',
    'Email: anita@example.com',
    'Mobile: +91 98765 43210',
    'Gender: Female',
    'Total Experience: 5.5 years',
    'Relevant Experience: 3.5 years',
    'Notice Period: Currently serving',
    'Last Working Day: 2026-12-18',
    'Technical Skills: Java, Spring Boot, MySQL',
  ].join('\n'));
  document.end();
  const result = await parseResume(await done, 'application/pdf', 'resume.pdf');
  assert.equal(result.parsedBy, 'regex');
  assert.equal(result.name, 'Anita Sharma');
  assert.equal(result.email, 'anita@example.com');
  assert.equal(result.phone, '+919876543210');
  assert.equal(result.gender, 'Female');
  assert.equal(result.experience, 5.5);
  assert.equal(result.relevant_experience, 3.5);
  assert.equal(result.notice_period_serving, true);
  assert.equal(result.last_working_day, '2026-12-18');
  assert.deepEqual(result.skills, ['Java', 'Spring Boot', 'MySQL']);

  const sparse = await parseResume(Buffer.from('Name: Anita Sharma\nNotice period: 30 days'), 'text/plain', 'resume.txt');
  assert.equal(sparse.experience, null);
  assert.equal(sparse.relevant_experience, null);
  assert.equal(sparse.notice_period_serving, null);
});
