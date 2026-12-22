import { model, Schema } from 'mongoose';
import { submissionDraftSchema, submissionProductSchema, submissionStatuses } from './productSubmissionSchema.js';
import { MAX_COLLECTION_NAME_LENGTH, normalizeCollectionName } from './collectionName.js';

const productDataSchema = new Schema({
    name: { type: String, trim: true, maxlength: 180 },
    discountPercent: { type: Number, min: 0, max: 99, default: 0, validate: Number.isInteger },
    price: { type: Number, min: 0, max: 10_000_000 },
    description: { type: String, maxlength: 10_000 },
    images: { type: [String], default: [], castNonArrays: false, validate: (value) => value.length <= 5 },
    ageRestriction: { type: String, enum: ['None', '18+', '21+'], default: 'None' },
    collectionName: { type: Schema.Types.ObjectId, ref: 'Collection' },
    newCollectionName: { type: String, maxlength: MAX_COLLECTION_NAME_LENGTH, set: normalizeCollectionName },
    type: { type: String, enum: ['Polaroids', 'Stickers', 'Sticker Packs', 'Pins', 'Keychains', 'Posters', 'Bundles', 'Other'], default: 'Other' },
    inStock: { type: Number, min: 0, max: 1_000_000, default: 0, validate: Number.isInteger }
}, { _id: false });

const productSubmissionSchema = new Schema({
    creator: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    product: { type: productDataSchema, required: true, default: () => ({}) },
    imageAssets: {
        type: [new Schema({ url: { type: String, required: true }, publicId: { type: String, required: true } }, { _id: false })],
        default: undefined,
        select: false
    },
    status: { type: String, enum: submissionStatuses, default: 'Pending', required: true },
    reviewedBy: { type: Schema.Types.ObjectId, ref: 'User', default: null },
    reviewedAt: { type: Date, default: null },
    submittedAt: { type: Date, default: null },
    rejectionReason: { type: String, maxlength: 2000, default: null },
    approvedProduct: { type: Schema.Types.ObjectId, ref: 'Product', default: null },
    history: [{
        _id: false,
        action: { type: String, enum: ['Created', 'Updated', 'Submitted', 'Withdrawn', 'Approved', 'Rejected'], required: true },
        actor: { type: Schema.Types.ObjectId, ref: 'User', required: true },
        fromStatus: { type: String, enum: submissionStatuses },
        toStatus: { type: String, enum: submissionStatuses, required: true },
        reason: { type: String, maxlength: 2000 },
        version: { type: Number, required: true },
        at: { type: Date, default: Date.now }
    }]
}, { timestamps: true });

productSubmissionSchema.index({ creator: 1, createdAt: -1 });
productSubmissionSchema.index({ status: 1, createdAt: -1 });
productSubmissionSchema.pre('validate', function () {
    const product = this.product?.toObject();
    if (!product) return;
    if (product.collectionName) product.collectionName = String(product.collectionName);
    const schema = ['Pending', 'Approved'].includes(this.status) ? submissionProductSchema : submissionDraftSchema;
    const result = schema.safeParse(product);
    if (!result.success) {
        for (const issue of result.error.issues) this.invalidate(`product.${issue.path.join('.')}`, issue.message);
    }
});

export default model('ProductSubmission', productSubmissionSchema);
