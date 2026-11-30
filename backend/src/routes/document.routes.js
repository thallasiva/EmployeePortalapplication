const express = require('express');
const categoryController = require('../controllers/documentCategory.controller');
const documentController = require('../controllers/document.controller');
const validate = require('../middleware/validate');
const upload = require('../middleware/upload');
const {
  createDocumentCategorySchema,
  updateDocumentCategorySchema,
  updateDocumentSchema
} = require('../validators/document.validator');
const { authenticate } = require('../middleware/auth');
const { isMenuAllowed, requirePermission, requireCompanyModule } = require('../middleware/rbac');
const ApiError = require('../utils/ApiError');
const asyncHandler = require('../utils/asyncHandler');
const router = express.Router();
router.use(authenticate);
router.use(requireCompanyModule('documents'));
router.get('/categories', categoryController.list);
router.get('/categories/:id', categoryController.getOne);
router.post('/categories', requirePermission('documents', 'add'), validate(createDocumentCategorySchema), categoryController.create);
router.put('/categories/:id', requirePermission('documents', 'edit'), validate(updateDocumentCategorySchema), categoryController.update);
router.delete('/categories/:id', requirePermission('documents', 'delete'), categoryController.remove);
router.get('/me', documentController.myDocuments);
function requireLibraryPermission(action) {
  const fallback = requirePermission('documents', action);
  return asyncHandler(async (req, res, next) => {
    const companyAdmin = req.user.roles?.some((role) => role.roleKey === 'COMPANY_ADMIN'
      && role.scopes?.some((scope) => scope.scope_type === 'COMPANY'
        && scope.company_id != null && Number(scope.company_id) === Number(req.user.companyId)));
    if (!companyAdmin) return fallback(req, res, next);
    if (!await isMenuAllowed(req.user, 'documents')) throw ApiError.forbidden('The documents menu is disabled for your role');
    next();
  });
}
router.get('/library', requireLibraryPermission('view'), documentController.listLibrary);
router.post('/library', requireLibraryPermission('add'), upload.single('file'), documentController.uploadLibrary);
router.get('/', requirePermission('documents', 'view'), documentController.list);
router.get('/:id', documentController.getOne);
router.post('/', requirePermission('documents', 'add'), upload.single('file'), documentController.upload);
router.put('/:id', requirePermission('documents', 'edit'), validate(updateDocumentSchema), documentController.update);
router.delete('/:id', requirePermission('documents', 'delete'), documentController.remove);
module.exports = router;
