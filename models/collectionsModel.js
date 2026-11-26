import { model, Schema } from 'mongoose';
import { collectionNameKey, MAX_COLLECTION_NAME_LENGTH, normalizeCollectionName } from './collectionName.js';

const collectionSchema = new Schema({
    name: {
        type: String,
        required: true,
        unique: true,
        maxlength: MAX_COLLECTION_NAME_LENGTH,
        set: normalizeCollectionName
    },
    nameKey: { type: String, select: false },
    coverImg: {
        type: String,
        default: null
    }
}, { timestamps: true });

// Existing collections without a key remain readable and are matched by name
// during approval. New collections share a case-insensitive, whitespace-normalized key.
collectionSchema.index({ nameKey: 1 }, {
    unique: true,
    partialFilterExpression: { nameKey: { $type: 'string' } }
});
collectionSchema.pre('validate', function () {
    if (typeof this.name === 'string') this.nameKey = collectionNameKey(this.name);
});

const Collection = model('Collection', collectionSchema);
export default Collection;
