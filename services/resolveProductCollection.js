import Collection from '../models/collectionsModel.js';
import { collectionNameKey } from '../models/collectionName.js';

const literalRegex = (search) => search.replace(/[.*+?^$()|[\]\\]/g, '\\$&');
export const resolveProductCollection = async (product, session) => {
    if (product.collectionName) {
        const collection = await Collection.findById(product.collectionName)
            .select('name coverImg').session(session).lean();
        if (!collection) throw Object.assign(new Error('Selected collection does not exist'), { status: 422 });
        return collection;
    }
    const nameKey = collectionNameKey(product.newCollectionName);
    let collection = await Collection.findOne({ nameKey }).select('name coverImg').session(session).lean();
    if (!collection) {
        // Legacy rows have no nameKey. Escape literal punctuation and allow whitespace/case differences without rewriting existing collections.
        const pattern = '^\\s*' + product.newCollectionName.split(' ').map(literalRegex).join('\\s+') + '\\s*$';
        collection = await Collection.findOne({ name: { $regex: pattern, $options: 'i' } })
            .select('name coverImg').sort({ _id: 1 }).session(session).lean();
    }
    if (collection) return collection;
    const [created] = await Collection.create([{ name: product.newCollectionName }], { session });
    return { _id: created._id, name: created.name, coverImg: created.coverImg };
};
