import mongoose, { isObjectIdOrHexString } from 'mongoose';
import Review from '../models/reviewsModel.js';
import Product from '../models/productsModel.js';
import Order from '../models/ordersModel.js';
import { reviewSchema, reviewUpdateSchema, reviewListSchema } from '../models/reviewsSchema.js';

const fail = (status, message) => { throw Object.assign(new Error(message), { status }); };
const parse = (schema, input) => {
    const result = schema.safeParse(input);
    if (!result.success) fail(422, result.error.issues[0].message);
    return result.data;
};

const sorts = {
    newest: { createdAt: -1, _id: -1 },
    oldest: { createdAt: 1, _id: 1 },
    highest: { rate: -1, createdAt: -1, _id: -1 },
    lowest: { rate: 1, createdAt: -1, _id: -1 }
};

async function getProduct(id, session = null) {
    if (!isObjectIdOrHexString(id)) fail(400, 'Invalid product id');
    const product = await Product.findById(id).select('author averageRating reviewsCount').session(session);
    if (!product) fail(404, 'Product not found');
    return product;
}

export async function listReviews(productId, query) {
    const { page, limit, sort } = parse(reviewListSchema, query);
    const { averageRating, reviewsCount } = await getProduct(productId);
    const reviews = await Review.find({ productId }).sort(sorts[sort])
        .skip((page - 1) * limit).limit(limit).populate('userId', 'username avatar');
    return { reviews, averageRating, reviewsCount, page, limit, totalPages: Math.ceil(reviewsCount / limit) };
}

export async function getMyReview(productId, userId) {
    await getProduct(productId);
    const review = await Review.findOne({ productId, userId }).populate('userId', 'username avatar');
    return { review };
}

// Use the ObjectId from the review because aggregation pipelines do not cast strings.
async function refreshRating(productId, session) {
    const [stats] = await Review.aggregate([
        { $match: { productId } },
        { $group: { _id: null, averageRating: { $avg: '$rate' }, reviewsCount: { $sum: 1 } } }
    ]).session(session);
    const rating = { averageRating: stats?.averageRating ?? 0, reviewsCount: stats?.reviewsCount ?? 0 };
    const result = await Product.updateOne({ _id: productId }, { $set: rating }, { session });
    if (!result.matchedCount) fail(404, 'Product not found');
    return rating;
}

async function writeReview(work) {
    try {
        return await mongoose.connection.transaction(async session => {
            const review = await work(session);
            const rating = await refreshRating(review.productId, session);
            await review.populate({ path: 'userId', select: 'username avatar', options: { session } });
            return { review, ...rating };
        }, { readPreference: 'primary' });
    } catch (error) {
        if (error.code === 11000) fail(409, 'You already reviewed this product');
        if (error.code === 20 || error.codeName === 'IllegalOperation') {
            fail(503, 'Reviews require a MongoDB replica set or Atlas cluster');
        }
        throw error;
    }
}

export async function createReview(productId, actor, body) {
    const userId = actor._id;
    const data = parse(reviewSchema, body);
    return writeReview(async session => {
        const product = await getProduct(productId, session);
        if (product.author.equals(userId)) fail(403, 'You cannot review your own product');
        if (actor.role !== 'Admin') {
            const delivered = await Order.exists({ user: userId, 'products.product': productId, status: 'Delivered' })
                .session(session);
            if (!delivered) fail(403, 'A delivered order for this product is required');
        }
        const [review] = await Review.create([{ ...data, productId, userId }], { session });
        return review;
    });
}

async function getOwnedReview(id, actor, session, allowAdmin = false) {
    if (!isObjectIdOrHexString(id)) fail(400, 'Invalid review id');
    const review = await Review.findById(id).session(session);
    if (!review) fail(404, 'Review not found');
    if (!review.userId.equals(actor._id) && !(allowAdmin && actor.role === 'Admin')) {
        fail(403, 'You cannot change this review');
    }
    return review;
}

export async function updateReview(id, actor, body) {
    const changes = parse(reviewUpdateSchema, body);
    return writeReview(async session => {
        const review = await getOwnedReview(id, actor, session);
        return review.set(changes).save({ session });
    });
}

export async function deleteReview(id, actor) {
    return writeReview(async session => {
        const review = await getOwnedReview(id, actor, session, true);
        await review.deleteOne({ session });
        return review;
    });
}
