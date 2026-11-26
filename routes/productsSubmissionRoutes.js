import { Router } from 'express';
import { rateLimit } from 'express-rate-limit';
import {
    getAllProductSubmissionsController, getMyProductSubmissionsController,
    getProductSubmissionController, sendRequestToSubmitProductController, createProductDraftController,
    updateProductSubmissionController, resubmitProductSubmissionController, withdrawProductSubmissionController,
    submitNewProductController, rejectNewProductController
} from '../controllers/productsSubmissionController.js';
import { getSubmissionCollections } from '../services/collectionsService.js';
import { authMiddleware } from '../middleware/authMiddleware.js';
import { allowRoles } from '../middleware/roleMiddleware.js';
import { productSubmissionUpload } from '../middleware/productSubmissionUpload.js';

const productSubmissionRouter = Router();
const creator = allowRoles('Creator');
const admin = allowRoles('Admin');
const writeLimiter = rateLimit({
    windowMs: 15 * 60 * 1000, limit: 120,
    keyGenerator: (req) => String(req.user._id),
    standardHeaders: 'draft-8', legacyHeaders: false,
    message: { message: 'Too many product submission requests. Try again later.' }
});
productSubmissionRouter.use(authMiddleware, allowRoles('Creator', 'Admin'), (_, res, next) => {
    res.set('Cache-Control', 'no-store');
    next();
});
productSubmissionRouter.get('/collections', async (req, res, next) => {
    try { res.json(await getSubmissionCollections(req.query)); } catch (error) { next(error); }
});
productSubmissionRouter.get('/mine', creator, getMyProductSubmissionsController);
productSubmissionRouter.get('/submissions', admin, getAllProductSubmissionsController);
productSubmissionRouter.get('/submissions/:submissionId', getProductSubmissionController);
productSubmissionRouter.post('/drafts', creator, writeLimiter, productSubmissionUpload, createProductDraftController);
productSubmissionRouter.post('/submit', creator, writeLimiter, productSubmissionUpload, sendRequestToSubmitProductController);
productSubmissionRouter.patch('/submissions/:submissionId', creator, writeLimiter, productSubmissionUpload, updateProductSubmissionController);
productSubmissionRouter.post('/submissions/:submissionId/resubmit', creator, writeLimiter, resubmitProductSubmissionController);
productSubmissionRouter.post('/submissions/:submissionId/withdraw', creator, writeLimiter, withdrawProductSubmissionController);
// Keep the existing approval URL and offer the clearer /approve alias.
productSubmissionRouter.post('/submissions/:submissionId/submit', admin, writeLimiter, submitNewProductController);
productSubmissionRouter.post('/submissions/:submissionId/approve', admin, writeLimiter, submitNewProductController);
productSubmissionRouter.post('/submissions/:submissionId/reject', admin, writeLimiter, rejectNewProductController);

export default productSubmissionRouter;
