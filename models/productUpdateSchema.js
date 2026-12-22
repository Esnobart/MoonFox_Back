import { MAX_COLLECTION_NAME_LENGTH, normalizeCollectionName } from './collectionName.js';
import * as z from 'zod';

const objectId = z.string().regex(/^[a-f\d]{24}$/i, 'Invalid record id');
const image = z.union([
    z.strictObject({
        url: z.string().url().refine((url) => /^https?:\/\//i.test(url), 'Invalid image URL')
    }),
    z.strictObject({ fileIndex: z.number().int().min(0).max(4) })
]);

export const productUpdateSchema = z.strictObject({
    version: z.number().int().min(0).optional(),
    name: z.string().trim().min(1, 'Product name is required'),
    description: z.string(),
    collectionName: objectId.optional(),
    newCollectionName: z.string().transform(normalizeCollectionName)
        .pipe(z.string().min(1).max(MAX_COLLECTION_NAME_LENGTH)).optional(),
    author: objectId,
    discountPercent: z.number().int().min(0).max(99).optional(),
    price: z.number().min(0).max(10_000_000)
        .refine(value => Math.abs(value * 100 - Math.round(value * 100)) < 0.000001, 'Use at most two decimal places'),
    inStock: z.number().int().min(0),
    popular: z.number().int().min(0),
    ageRestriction: z.enum(['None', '18+', '21+']),
    type: z.enum(['Polaroids', 'Stickers', 'Sticker Packs', 'Pins', 'Keychains', 'Posters', 'Bundles', 'Other']).optional(),
    images: z.array(image).max(5, 'Use up to 5 photos')
}).refine(data => Boolean(data.collectionName) !== Boolean(data.newCollectionName),
    'Choose an existing collection or enter a new name');
