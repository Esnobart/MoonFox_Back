import { Router } from 'express';
import { authMiddleware } from '../middleware/authMiddleware.js';
import {
    listReviewsController, getMyReviewController, createReviewController,
    updateReviewController, deleteReviewController
} from '../controllers/reviewsController.js';

export const productReviewsRouter = Router({ mergeParams: true });
productReviewsRouter.get('/', listReviewsController);
productReviewsRouter.get('/me', authMiddleware, getMyReviewController);
productReviewsRouter.post('/', authMiddleware, createReviewController);

export const reviewsRouter = Router();
reviewsRouter.patch('/:reviewId', authMiddleware, updateReviewController);
reviewsRouter.delete('/:reviewId', authMiddleware, deleteReviewController);
