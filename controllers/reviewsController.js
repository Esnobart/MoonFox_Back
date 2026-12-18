import { listReviews, getMyReview, createReview, updateReview, deleteReview } from '../services/reviewsService.js';

const handle = (action, status = 200) => async (req, res, next) => {
    try {
        const result = await action(req);
        if (req.user) res.set('Cache-Control', 'no-store');
        res.status(status).json(result);
    } catch (error) {
        next(error.status ? error : new Error('Review request failed', { cause: error }));
    }
};

export const listReviewsController = handle(req => listReviews(req.params.productId, req.query));
export const getMyReviewController = handle(req => getMyReview(req.params.productId, req.user._id));
export const createReviewController = handle(req => createReview(req.params.productId, req.user, req.body), 201);
export const updateReviewController = handle(req => updateReview(req.params.reviewId, req.user, req.body));
export const deleteReviewController = handle(req => deleteReview(req.params.reviewId, req.user));
