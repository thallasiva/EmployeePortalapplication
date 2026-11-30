const asyncHandler = require('express-async-handler');
const multer = require('multer');
const ApiError = require('../../utils/ApiError');
const ApiResponse = require('../../utils/ApiResponse');
const bulk = require('../../services/recruitment/bulkResume.service');

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 5 * 1024 * 1024, files: 1 },
  fileFilter(_req, file, next) {
    next(/\.(pdf|docx)$/i.test(file.originalname) ? null : ApiError.badRequest('Upload a PDF or DOCX file.'), true);
  },
}).single('resume');

function receiveFile(req, res) {
  return new Promise((resolve, reject) => upload(req, res, (error) => {
    if (error?.code === 'LIMIT_FILE_SIZE') return reject(ApiError.badRequest('Each CV must be 5 MB or smaller.'));
    return error ? reject(error) : resolve();
  }));
}

const create = asyncHandler(async (req, res) => {
  const batch = await bulk.createBatch(req.user, Number(req.body.jobId), Number(req.body.count));
  new ApiResponse(201, batch, 'Bulk CV batch created').send(res);
});

const list = asyncHandler(async (req, res) => {
  new ApiResponse(200, await bulk.listBatches(req.user.userId)).send(res);
});

const loadBatch = asyncHandler(async (req, _res, next) => {
  const id = Number(req.params.batchId);
  if (!Number.isSafeInteger(id) || id < 1) throw ApiError.notFound('Bulk CV batch not found.');
  req.resumeBatch = await bulk.getBatch(req.user.userId, id);
  next();
});

const results = asyncHandler(async (req, res) => {
  const page = Number(req.query.page || 1);
  if (!Number.isInteger(page) || page < 1 || page > 200) throw ApiError.badRequest('Invalid results page.');
  new ApiResponse(200, await bulk.getResults(req.resumeBatch, page, req.query.filter)).send(res);
});

const manifest = asyncHandler(async (req, res) => {
  new ApiResponse(200, await bulk.getManifest(req.resumeBatch)).send(res);
});

const addFile = asyncHandler(async (req, res) => {
  await receiveFile(req, res);
  await bulk.uploadFile(req.resumeBatch, Number(req.params.slot), req.file);
  new ApiResponse(200, null, 'CV queued').send(res);
});

const review = asyncHandler(async (req, res) => {
  await bulk.reviewFile(req.resumeBatch, Number(req.params.slot), req.body.decision);
  new ApiResponse(200, null, 'Shortlist decision saved').send(res);
});

const retry = asyncHandler(async (req, res) => {
  await bulk.retryFile(req.resumeBatch, Number(req.params.slot));
  new ApiResponse(200, null, 'CV queued for retry').send(res);
});

module.exports = { create, list, loadBatch, results, manifest, addFile, review, retry };
