import * as z from 'zod';
import { MAX_COLLECTION_NAME_LENGTH, normalizeCollectionName } from './collectionName.js';

export const submissionStatuses = ['Draft', 'Pending', 'Approved', 'Rejected', 'Withdrawn'];
export const recordId = z.string().regex(/^[a-f\d]{24}$/i, 'Invalid record id');
export const imageUrl = z.string().url().refine((url) => /^https?:\/\//i.test(url), 'Invalid image URL');
const images = z.array(imageUrl).max(5, 'Use up to 5 photos');

const newCollectionName = z.string().transform(normalizeCollectionName)
    .pipe(z.string().min(1, 'Collection name is required').max(MAX_COLLECTION_NAME_LENGTH));
const checkCollection = (required) => (product, context) => {
    if (product.collectionName && product.newCollectionName) {
        context.addIssue({ code: 'custom', path: ['newCollectionName'],
            message: 'Choose an existing collection or propose a new name, not both' });
    } else if (required && !product.collectionName && !product.newCollectionName) {
        context.addIssue({ code: 'custom', path: ['collectionName'],
            message: 'Choose a collection or enter a new collection name' });
    }
};
const productFields = z.strictObject({
    name: z.string().trim().min(1, 'Product name is required').max(180),
    discountPercent: z.number().int().min(0).max(99).optional(),
    price: z.number().min(0).max(10_000_000)
        .refine((value) => Math.abs(value * 100 - Math.round(value * 100)) < 0.000001, 'Use at most two decimal places'),
    description: z.string().trim().min(1, 'Product description is required').max(10_000),
    images: images.min(1, 'Add at least one photo'),
    ageRestriction: z.enum(['None', '18+', '21+']),
    collectionName: recordId.optional(),
    newCollectionName: newCollectionName.optional(),
    type: z.enum(['Polaroids', 'Stickers', 'Sticker Packs', 'Pins', 'Keychains', 'Posters', 'Bundles', 'Other']),
    inStock: z.number().int().min(0).max(1_000_000)
});
export const submissionProductSchema = productFields.superRefine(checkCollection(true));
const draftFields = productFields.partial().extend({
    name: z.string().trim().max(180).optional(),
    description: z.string().trim().max(10_000).optional(),
    images: images.optional()
});
export const submissionDraftSchema = draftFields.superRefine(checkCollection(false));
const imageEntry = z.union([
    imageUrl.transform((url) => ({ url })),
    z.strictObject({ url: imageUrl }),
    z.strictObject({ fileIndex: z.number().int().min(0).max(4) })
]);
export const submissionWriteSchema = draftFields.omit({ images: true }).extend({
    collectionName: recordId.nullable().optional(),
    newCollectionName: newCollectionName.nullable().optional(),
    images: z.array(imageEntry).max(5, 'Use up to 5 photos').optional(),
    version: z.number().int().min(0).optional()
}).superRefine(checkCollection(false));
export const submissionVersionSchema = z.strictObject({ version: z.number().int().min(0) });
export const submissionReviewSchema = z.strictObject({
    version: z.number().int().min(0),
    rejectionReason: z.string().trim().min(1, 'A reason is required').max(2000)
});
export const submissionListSchema = z.strictObject({
    status: z.enum([...submissionStatuses, 'All']).optional(),
    creator: recordId.optional(),
    search: z.string().trim().max(100).optional(),
    page: z.coerce.number().int().min(1).max(100_000).default(1),
    limit: z.coerce.number().int().min(1).max(100).default(20),
    sort: z.enum(['newest', 'oldest', 'updated']).default('newest')
});
