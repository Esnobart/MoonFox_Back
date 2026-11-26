import mongoose, { isValidObjectId, Types } from 'mongoose';
import Collection from '../models/collectionsModel.js';
import ProductSubmission from '../models/productsSubmissionModel.js';
import Product from '../models/productsModel.js';
import User, { normalizeUserImages } from '../models/usersModel.js';
import Notification from '../models/notificationsModel.js';
import {
    submissionWriteSchema, submissionProductSchema, submissionDraftSchema,
    submissionVersionSchema, submissionReviewSchema, submissionListSchema
} from '../models/productSubmissionSchema.js';
import { validateProductImages } from './productImageValidationService.js';
import { deleteUnreferencedProductImages, uploadProductImage } from './productImagesService.js';
import { randomUUID } from 'node:crypto';
import { collectionNameKey } from '../models/collectionName.js';

const fail = (status, message) => { throw Object.assign(new Error(message), { status }); };
const parse = (schema, input) => {
    const result = schema.safeParse(input);
    if (!result.success) fail(422, result.error.issues[0].message);
    return result.data;
};
const assertId = (id, name) => {
    if (!isValidObjectId(id)) fail(400, 'Invalid ' + name + ' id');
};
const plain = (value) => value?.toObject ? value.toObject() : { ...value };
export const publicSubmission = (value) => {
    const result = plain(value);
    delete result.imageAssets;
    // Old submissions may contain this client-controlled field.
    if (result.product) {
        result.product = { ...result.product };
        delete result.product.popular;
    }
    return result;
};
const publicProduct = (value) => {
    const result = plain(value);
    delete result.imageAssets;
    return result;
};
const versionOf = (submission) => submission.__v ?? 0;
const assertVersion = (submission, version) => {
    if (version !== versionOf(submission)) fail(409, 'Submission changed. Reload it and try again');
};
const editableStatuses = ['Draft', 'Pending', 'Rejected', 'Withdrawn'];
const resubmittableStatuses = ['Draft', 'Rejected', 'Withdrawn'];
const event = (action, actor, toStatus, version, fromStatus, reason) => ({
    action, actor, toStatus, version, fromStatus, reason, at: new Date()
});
const productLabel = (submission) => String(submission.product?.name || 'Untitled product').slice(0, 180);

// Every database mutation and its notifications commit together. Never fall back
// to non-transactional writes on a standalone MongoDB server.
const transaction = async (work, retryCollectionConflicts = false) => {
    for (let attempt = 0; ; attempt++) {
        try {
            return await mongoose.connection.transaction(work, { readPreference: 'primary' });
        } catch (error) {
            const collectionConflict = error.code === 11000 &&
                (error.keyPattern?.nameKey || error.keyPattern?.name);
            // A duplicate key aborts a MongoDB transaction. Retry the whole
            // approval in a fresh transaction so it can reuse the winning collection.
            if (collectionConflict && retryCollectionConflicts && attempt < 2) continue;
            if (collectionConflict) fail(409, 'Collection changed. Reload the submission and try again');
            if (error.code === 11000) fail(409, 'A product already exists for this submission');
            if (error.code === 20 || error.codeName === 'IllegalOperation') {
                fail(503, 'Product moderation requires a MongoDB replica set or Atlas cluster');
            }
            if (error.name === 'ValidationError') error.status = 422;
            throw error;
        }
    }
};
const ownedSubmission = async (id, creatorId) => {
    assertId(id, 'submission');
    assertId(creatorId, 'user');
    const submission = await ProductSubmission.findOne({ _id: id, creator: creatorId })
        .select('+imageAssets').lean();
    if (!submission) fail(404, 'Submission not found');
    return submission;
};
const updateState = async (submission, changes, actorId, action, session, reason) => {
    const updated = await ProductSubmission.findOneAndUpdate({
        _id: submission._id,
        status: submission.status,
        __v: submission.__v ?? { $exists: false }
    }, {
        $set: changes,
        $inc: { __v: 1 },
        $push: { history: event(action, actorId, changes.status ?? submission.status,
            versionOf(submission) + 1, submission.status, reason) }
    }, { new: true, runValidators: true, session }).select('+imageAssets').lean();
    if (!updated) fail(409, 'Submission changed. Reload it and try again');
    return updated;
};
const notifyAdmins = async (submission, session) => {
    const admins = await User.find({ role: 'Admin' }).select('_id').session(session).lean();
    if (admins.length) {
        await Notification.insertMany(admins.map((admin) => ({
            recipient: admin._id, submission: submission._id, kind: 'Submitted',
            title: 'Product awaiting review',
            message: productLabel(submission) + ' was submitted for review.'
        })), { session });
    }
};
const notifyCreator = async (submission, kind, session) => {
    const labels = {
        Approved: 'Product approved', Rejected: 'Product rejected'
    };
    await Notification.create([{
        recipient: submission.creator, submission: submission._id, kind, title: labels[kind],
        message: productLabel(submission) + ': ' +
            (submission.rejectionReason || 'Your product has been published.')
    }], { session });
};
const writeInput = (body) => {
    if (body && Object.hasOwn(body, 'data')) {
        if (Object.keys(body).length !== 1 || typeof body.data !== 'string') {
            fail(400, 'Provide one data field containing product JSON');
        }
        try { body = JSON.parse(body.data); } catch { fail(400, 'The data field must contain valid JSON'); }
    }
    return parse(submissionWriteSchema, body);
};
const storedProduct = (product) => {
    const result = plain(product);
    delete result.popular;
    if (result.collectionName) result.collectionName = String(result.collectionName);
    return result;
};
const prepareProduct = async (input, files, previous, complete) => {
    const { version, images: suppliedImages, ...fields } = input;
    const existing = previous ? storedProduct(previous.product) : {
        type: 'Other', ageRestriction: 'None', inStock: 0, images: []
    };
    // Changing selection replaces the previous choice; null clears it in a draft.
    if (Object.hasOwn(fields, 'collectionName') || Object.hasOwn(fields, 'newCollectionName')) {
        delete existing.collectionName;
        delete existing.newCollectionName;
        if (fields.collectionName === null) delete fields.collectionName;
        if (fields.newCollectionName === null) delete fields.newCollectionName;
    }
    const entries = suppliedImages ?? (existing.images || []).map((url) => ({ url }));
    await validateProductImages(entries, files, existing.images);
    // Validate all scalar fields and photo count before any external upload.
    const product = parse(complete ? submissionProductSchema : submissionDraftSchema, {
        ...existing, ...fields,
        images: entries.map((entry) => entry.url ?? 'https://uploads.invalid/' + entry.fileIndex)
    });
    if (product.collectionName && !await Collection.exists({ _id: product.collectionName })) {
        fail(422, 'Selected collection does not exist');
    }
    return { product, entries };
};
const uploadImages = async (prepared, files, previous, assets) => {
    for (const file of files) {
        const asset = { publicId: 'moonfox/products/' + randomUUID() };
        assets.push(asset);
        Object.assign(asset, await uploadProductImage(file.buffer, asset.publicId));
    }
    const images = prepared.entries.map((entry) => entry.url ?? assets[entry.fileIndex].url);
    return {
        product: { ...prepared.product, images },
        imageAssets: [
            ...(previous?.imageAssets || []).filter((asset) => images.includes(asset.url)),
            ...assets
        ]
    };
};
const literalRegex = (search) => search.replace(/[.*+?^$()|[\]\\]/g, '\\$&');
const resolveApprovalCollection = async (product, session) => {
    if (product.collectionName) {
        const collection = await Collection.findById(product.collectionName)
            .select('name coverImg').session(session).lean();
        if (!collection) fail(422, 'Selected collection does not exist');
        return collection;
    }
    const nameKey = collectionNameKey(product.newCollectionName);
    let collection = await Collection.findOne({ nameKey }).select('name coverImg').session(session).lean();
    if (!collection) {
        // Legacy rows have no nameKey. Escape literal punctuation and allow
        // whitespace/case differences without rewriting existing collections.
        const pattern = '^\\s*' + product.newCollectionName.split(' ').map(literalRegex).join('\\s+') + '\\s*$';
        collection = await Collection.findOne({ name: { $regex: pattern, $options: 'i' } })
            .select('name coverImg').sort({ _id: 1 }).session(session).lean();
    }
    if (collection) return collection;
    const [created] = await Collection.create([{ name: product.newCollectionName }], { session });
    return { _id: created._id, name: created.name, coverImg: created.coverImg };
};
const populateSubmission = (query, isAdmin) => query
    .populate('creator', isAdmin ? 'username avatar email' : 'username avatar')
    .populate('reviewedBy', 'username')
    .populate('product.collectionName', 'name coverImg');

export async function getAllProductSubmissions(query = {}, creatorId) {
    const options = parse(submissionListSchema, query);
    const isAdmin = !creatorId;
    const status = options.status ?? (isAdmin ? 'Pending' : 'All');
    if (isAdmin && status === 'Draft') fail(403, 'Drafts are private to their creator');
    const filter = {};
    if (creatorId) {
        assertId(creatorId, 'user');
        if (options.creator && String(options.creator) !== String(creatorId)) fail(403, 'Forbidden');
        filter.creator = creatorId;
    } else if (options.creator) filter.creator = options.creator;
    if (status !== 'All') filter.status = status;
    else if (isAdmin) filter.status = { $ne: 'Draft' };
    if (options.search) {
        const regex = { $regex: literalRegex(options.search), $options: 'i' };
        filter.$or = [{ 'product.name': regex }, { 'product.description': regex }, { 'product.newCollectionName': regex }];
        if (isAdmin) {
            const creators = await User.find({ username: regex }).select('_id').limit(100).lean();
            filter.$or.push({ creator: { $in: creators.map((user) => user._id) } });
        }
    }
    const sort = options.sort === 'oldest' ? { createdAt: 1, _id: 1 }
        : options.sort === 'updated' ? { updatedAt: -1, _id: -1 } : { createdAt: -1, _id: -1 };
    const [items, total] = await Promise.all([
        populateSubmission(ProductSubmission.find(filter).select('-history'), isAdmin)
            .sort(sort).skip((options.page - 1) * options.limit).limit(options.limit).lean(),
        ProductSubmission.countDocuments(filter)
    ]);
    return { items: items.map(publicSubmission), total, page: options.page,
        limit: options.limit, totalPages: Math.ceil(total / options.limit) };
}

export async function getProductSubmission(submissionId, actor) {
    assertId(submissionId, 'submission');
    const isAdmin = actor.role === 'Admin';
    const filter = { _id: submissionId, ...(isAdmin ? { status: { $ne: 'Draft' } } : { creator: actor._id }) };
    const submission = await populateSubmission(ProductSubmission.findOne(filter), isAdmin)
        .populate('history.actor', 'username').lean();
    if (!submission) fail(404, 'Submission not found');
    return publicSubmission(submission);
}

export async function sendRequestToSubmitProduct(userId, body, files = [], status = 'Pending') {
    assertId(userId, 'user');
    if (!['Draft', 'Pending'].includes(status)) fail(422, 'Invalid initial status');
    const input = writeInput(body);
    if (input.version !== undefined) fail(422, 'Do not supply a version for a new submission');
    if (!await User.exists({ _id: userId, role: 'Creator' })) fail(403, 'Only artists can submit products');
    const prepared = await prepareProduct(input, files, null, status === 'Pending');
    const assets = [];
    try {
        const values = await uploadImages(prepared, files, null, assets);
        const submission = await transaction(async (session) => {
            const [created] = await ProductSubmission.create([{
                ...values, creator: userId, status, submittedAt: status === 'Pending' ? new Date() : null,
                history: [event(status === 'Pending' ? 'Submitted' : 'Created', userId, status, 0)]
            }], { session });
            if (status === 'Pending') await notifyAdmins(created, session);
            return created;
        });
        return publicSubmission(submission);
    } catch (error) {
        await deleteUnreferencedProductImages(assets);
        throw error;
    }
}

export async function updateProductSubmission(submissionId, creatorId, body, files = []) {
    const input = writeInput(body);
    if (input.version === undefined) fail(422, 'The current submission version is required');
    const previous = await ownedSubmission(submissionId, creatorId);
    assertVersion(previous, input.version);
    if (!editableStatuses.includes(previous.status)) fail(409, 'Approved submissions cannot be edited');
    const prepared = await prepareProduct(input, files, previous, previous.status === 'Pending');
    const assets = [];
    let updated;
    try {
        const values = await uploadImages(prepared, files, previous, assets);
        updated = await transaction((session) => updateState(previous, values, creatorId, 'Updated', session));
    } catch (error) {
        await deleteUnreferencedProductImages(assets);
        throw error;
    }
    await deleteUnreferencedProductImages((previous.imageAssets || [])
        .filter((asset) => !updated.product.images.includes(asset.url)));
    return publicSubmission(updated);
}

export async function resubmitProductSubmission(submissionId, creatorId, body) {
    const { version } = parse(submissionVersionSchema, body);
    const previous = await ownedSubmission(submissionId, creatorId);
    assertVersion(previous, version);
    if (!resubmittableStatuses.includes(previous.status)) fail(409, 'This submission cannot be sent for review');
    const product = parse(submissionProductSchema, storedProduct(previous.product));
    if (product.collectionName && !await Collection.exists({ _id: product.collectionName })) {
        fail(422, 'Selected collection does not exist');
    }
    const updated = await transaction(async (session) => {
        const submission = await updateState(previous, {
            status: 'Pending', product, submittedAt: new Date(),
            reviewedBy: null, reviewedAt: null, rejectionReason: null
        }, creatorId, 'Submitted', session);
        await notifyAdmins(submission, session);
        return submission;
    });
    return publicSubmission(updated);
}

export async function withdrawProductSubmission(submissionId, creatorId, body) {
    const { version } = parse(submissionVersionSchema, body);
    const previous = await ownedSubmission(submissionId, creatorId);
    assertVersion(previous, version);
    if (previous.status !== 'Pending') fail(409, 'Only pending submissions can be withdrawn');
    const updated = await transaction((session) =>
        updateState(previous, { status: 'Withdrawn' }, creatorId, 'Withdrawn', session));
    return publicSubmission(updated);
}

export async function submitNewProduct(submissionId, reviewerId, body) {
    assertId(submissionId, 'submission');
    assertId(reviewerId, 'reviewer');
    const { version } = parse(submissionVersionSchema, body);
    return transaction(async (session) => {
        const submission = await ProductSubmission.findById(submissionId).select('+imageAssets').session(session).lean();
        if (!submission) fail(404, 'Submission not found');
        assertVersion(submission, version);
        if (submission.status !== 'Pending') fail(409, 'Product submission has already been reviewed');
        // Revalidate legacy data as well; approval must never publish an invalid product.
        const data = parse(submissionProductSchema, storedProduct(submission.product));
        const creator = await User.findOne({ _id: submission.creator, role: 'Creator' })
            .select('username avatar role').session(session).lean();
        if (!creator) fail(422, 'Creator no longer exists or is no longer an artist');
        const collection = await resolveApprovalCollection(data, session);
        const { newCollectionName, ...approvedData } = data;
        approvedData.collectionName = collection._id;
        const productId = new Types.ObjectId();
        const updated = await updateState(submission, {
            status: 'Approved', reviewedBy: reviewerId, reviewedAt: new Date(),
            rejectionReason: null, approvedProduct: productId, product: approvedData
        }, reviewerId, 'Approved', session);
        const [product] = await Product.create([{
            ...approvedData, _id: productId, submission: submission._id,
            author: creator._id, collectionName: collection._id, popular: 0,
            imageAssets: submission.imageAssets || []
        }], { session });
        await notifyCreator(updated, 'Approved', session);
        return { ...publicProduct(product),
            author: { ...creator, avatar: normalizeUserImages(creator.avatar) }, collectionName: collection };
    }, true);
}

export async function rejectNewProduct(submissionId, reviewerId, body) {
    assertId(submissionId, 'submission');
    assertId(reviewerId, 'reviewer');
    const { version, rejectionReason } = parse(submissionReviewSchema, body);
    return transaction(async (session) => {
        const submission = await ProductSubmission.findById(submissionId).session(session).lean();
        if (!submission) fail(404, 'Submission not found');
        assertVersion(submission, version);
        if (submission.status !== 'Pending') fail(409, 'Product submission has already been reviewed');
        const updated = await updateState(submission, {
            status: 'Rejected', reviewedBy: reviewerId, reviewedAt: new Date(), rejectionReason
        }, reviewerId, 'Rejected', session, rejectionReason);
        await notifyCreator(updated, 'Rejected', session);
        return publicSubmission(updated);
    });
}
