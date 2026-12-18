import { model, Schema } from 'mongoose';

const reviewSchema = new Schema({
    productId: {
        type: Schema.Types.ObjectId,
        ref: 'Product',
        required: true
    },
    userId: {
        type: Schema.Types.ObjectId,
        ref: 'User',
        required: true
    },
    rate: {
        type: Number,
        required: true,
        min: 1,
        max: 5,
        validate: Number.isInteger
    },
    comment: {
        type: String,
        trim: true,
        maxlength: 1000
    }
}, { timestamps: true, versionKey: false });

reviewSchema.index({ userId: 1, productId: 1 }, { unique: true });
reviewSchema.index({ productId: 1, createdAt: -1, _id: -1 });

const Review = model('Review', reviewSchema);
export default Review;
