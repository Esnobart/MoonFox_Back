import { randomUUID } from 'node:crypto';

import mongoose from 'mongoose';
import { resolveProductCollection } from './resolveProductCollection.js';
import Product from '../models/productsModel.js';
import User, { normalizeUserImages } from '../models/usersModel.js';
import { productUpdateSchema } from '../models/productUpdateSchema.js';
import { validateProductImages } from './productImageValidationService.js';
import { deleteUnreferencedProductImages, uploadProductImage } from './productImagesService.js';

const fail = (status, message) => {
    const error = new Error(message);
    error.status = status;
    throw error;
};

const parseProductData = (body) => {
    if (!body || Object.keys(body).length !== 1 || typeof body.data !== 'string') {
        fail(400, 'Provide one data field containing product JSON');
    }

    let data;
    try {
        data = JSON.parse(body.data);
    } catch {
        fail(400, 'The data field must contain valid JSON');
    }

    const result = productUpdateSchema.safeParse(data);
    if (!result.success) fail(422, result.error.issues[0].message);
    return result.data;
};

export const updateProduct = async (productId, body, files = []) => {
    if (!/^[a-f\d]{24}$/i.test(productId)) fail(400, 'Invalid product id');
    const { images: imageEntries, version, collectionName, newCollectionName, ...values } = parseProductData(body);
    const product = await Product.findById(productId).select('+imageAssets').lean();
    if (!product) fail(404, 'Product not found');
    if (version !== undefined && version !== (product.__v ?? 0)) {
        fail(422, 'Product changed during editing. Reload it and try again');
    }

    const author = await User.findById(values.author).select('username avatar role').lean();
    let collection;
    if (!author) fail(422, 'Selected author does not exist');
    author.avatar = normalizeUserImages(author.avatar);
    await validateProductImages(imageEntries, files, product.images);

    const uploadedAssets = [];
    let updatedProduct;
    let images;
    try {
        for (const file of files) {
            // Know the public ID even if Cloudinary accepts a file but its response is lost.
            const asset = { publicId: `moonfox/products/${randomUUID()}` };
            uploadedAssets.push(asset);
            Object.assign(asset, await uploadProductImage(file.buffer, asset.publicId));
        }

        images = imageEntries.map((image) => 'url' in image
            ? image.url
            : uploadedAssets[image.fileIndex].url);
        const imageAssets = [
            ...(product.imageAssets || []).filter((asset) => images.includes(asset.url)),
            ...uploadedAssets
        ];

        const save = async (session) => {
            collection = await resolveProductCollection({ collectionName, newCollectionName }, session);
            updatedProduct = await Product.findOneAndUpdate({
                _id: productId,
                __v: product.__v ?? { $exists: false }
            }, {
                $set: { ...values, collectionName: collection._id, images, imageAssets },
                $inc: { __v: 1 }
            }, { session, new: true, runValidators: true }).select('-imageAssets').lean();

            if (!updatedProduct) {
                if (!await Product.exists({ _id: productId }).session(session)) fail(404, 'Product not found');
                fail(422, 'Product changed during editing. Reload it and try again');
            }
        };
        // A stale product edit must not leave an empty collection behind.
        if (newCollectionName) await mongoose.connection.transaction(save);
        else await save(null);
    } catch (error) {
        await deleteUnreferencedProductImages(uploadedAssets);
        throw error;
    }

    const removedAssets = (product.imageAssets || []).filter((asset) => !images.includes(asset.url));
    await deleteUnreferencedProductImages(removedAssets);

    // Relations were read before the write, so a failed populate cannot invalidate a saved update.
    return { ...updatedProduct, author, collectionName: collection };
};
