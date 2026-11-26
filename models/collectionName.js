export const MAX_COLLECTION_NAME_LENGTH = 120;
export const normalizeCollectionName = (name) => name.trim().replace(/\s+/gu, ' ');
export const collectionNameKey = (name) => normalizeCollectionName(name).toLowerCase();
