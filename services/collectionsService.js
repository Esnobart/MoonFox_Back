import * as z from 'zod';
import Collection from '../models/collectionsModel.js';

const querySchema = z.strictObject({
    page: z.coerce.number().int().min(1).max(100_000).default(1),
    limit: z.coerce.number().int().min(1).max(100).default(20),
    search: z.string().trim().max(100).optional()
});
export const getSubmissionCollections = async (query) => {
    const result = querySchema.safeParse(query);
    if (!result.success) throw Object.assign(new Error(result.error.issues[0].message), { status: 422 });
    const { page, limit, search } = result.data;
    const filter = search ? { name: { $regex: search.replace(/[.*+?^$()|[\]\\]/g, '\\$&'), $options: 'i' } } : {};
    const [items, total] = await Promise.all([
        Collection.find(filter).select('name coverImg').sort({ name: 1, _id: 1 }).skip((page - 1) * limit).limit(limit).lean(),
        Collection.countDocuments(filter)
    ]);
    return { items, total, page, limit, totalPages: Math.ceil(total / limit) };
};
