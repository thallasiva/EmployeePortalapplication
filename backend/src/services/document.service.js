const BaseService = require('./base.service');
const { callProcedure, query } = require('../config/db');
class DocumentService extends BaseService {
  constructor() {
    super('documents', 'document_id', [
      'title', 'description', 'category_id', 'file_type', 'file_size',
      'file_url', 'visibility', 'employee_id', 'uploaded_by',
    ]);
  }
  async list({ employee_id, category_id, visibility, search, limit, offset } = {}) {
    const results = await callProcedure(
      'sp_list_documents(?, ?, ?, ?, ?, ?)',
      [
        employee_id  ?? null,
        category_id  ?? null,
        visibility   ?? null,
        search       ? `%${search}%` : null,
        limit != null ? Number(limit)       : null,
        limit != null ? Number(offset || 0) : null,
      ]
    );
    return { rows: results[0] ?? [], total: (results[1] ?? [])[0]?.total ?? 0 };
  }
  async getDetails(id) {
    const results = await callProcedure('sp_get_document(?)', [id]);
    return (results[0] ?? [])[0] ?? null;
  }
  async listLibrary(companyId, limit, offset) {
    const companyDocuments = `FROM documents document
      JOIN employees uploader ON uploader.employee_id = document.uploaded_by
      LEFT JOIN departments department ON department.department_id = uploader.department_id
      WHERE COALESCE(uploader.company_id, department.company_id) = ?
        AND document.visibility = 'all' AND document.employee_id IS NULL`;
    const [rows, [count]] = await Promise.all([
      query(`SELECT document.*, CONCAT_WS(' ', uploader.first_name, uploader.last_name) AS uploaded_by_name
        ${companyDocuments} ORDER BY document.document_id DESC LIMIT ? OFFSET ?`, [companyId, limit, offset]),
      query(`SELECT COUNT(*) AS total ${companyDocuments}`, [companyId]),
    ]);
    return { rows, total: count.total };
  }
}
module.exports = new DocumentService();
