import { model, Schema } from 'mongoose';

const productSchema = new Schema({
    name: {
        type: String,
        required: true,
        trim: true,
        maxlength: 180
    },
    discountPercent: { type: Number, min: 0, max: 99, default: 0, validate: Number.isInteger },
    price: {
        type: Number,
        required: true,
        min: 0,
        max: 10_000_000
    },
    description: {
        type: String
    },
    images: {
        type: [String],
        default: [],
        castNonArrays: false,
        validate: (images) => Array.isArray(images) && images.length <= 5
    },
    imageAssets: {
        type: [new Schema({
            url: { type: String, required: true },
            publicId: { type: String, required: true }
        }, { _id: false })],
        default: undefined,
        select: false
    },
    ageRestriction: {
        type: String,
        enum: ['None', '18+', '21+'],
        default: 'None'
    },
    author: {
        type: Schema.Types.ObjectId,
        ref: 'User',
        required: true
    },
    collectionName: {
        type: Schema.Types.ObjectId,
        ref: 'Collection',
        required: true
    },
    type: {
        type: String,
        enum: ['Polaroids', 'Stickers', 'Sticker Packs', 'Pins', 'Keychains', 'Posters', 'Bundles', 'Other'],
        required: true,
        default: 'Other'
    },
    popular: {
        type: Number,
        default: 0
    },
    inStock: {
        type: Number,
        default: 0,
        min: 0,
        max: 1_000_000,
        validate: Number.isInteger
    },
    averageRating: { type: Number, default: 0, min: 0, max: 5 },
    reviewsCount: { type: Number, default: 0, min: 0, validate: Number.isInteger },
    submission: {
        type: Schema.Types.ObjectId,
        ref: 'ProductSubmission'
    }
});

// Legacy products have no submission reference and are excluded from this index.
productSchema.index({ submission: 1 }, {
    unique: true,
    partialFilterExpression: { submission: { $type: 'objectId' } }
});

const Product = model('Product', productSchema);
export default Product;
