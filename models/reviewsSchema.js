import * as z from 'zod';

export const reviewSchema = z.strictObject({
    rate: z.number().int().min(1).max(5),
    comment: z.string().trim().max(1000).optional()
});

export const reviewUpdateSchema = reviewSchema.partial()
    .refine(data => Object.keys(data).length > 0, 'Provide a rating or comment');

export const reviewListSchema = z.strictObject({
    page: z.coerce.number().int().min(1).max(100000).default(1),
    limit: z.coerce.number().int().min(1).max(100).default(10),
    sort: z.enum(['newest', 'oldest', 'highest', 'lowest']).default('newest')
});
