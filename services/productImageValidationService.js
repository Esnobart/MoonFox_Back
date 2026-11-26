import { fileTypeFromBuffer } from 'file-type';
import { MAX_PRODUCT_IMAGE_SIZE, PRODUCT_IMAGE_TYPES } from '../middleware/productUpdateUpload.js';

const fail = (message) => { throw Object.assign(new Error(message), { status: 422 }); };

export const validateProductImages = async (images, files, existingImages = []) => {
    if (files.length > 5 || images.length > 5) fail('Use up to 5 photos');
    const existingUrls = new Set(existingImages);
    const retainedUrls = new Set();
    const usedFiles = new Set();
    for (const image of images) {
        if ('url' in image) {
            if (!existingUrls.has(image.url)) fail('A photo does not belong to this product or submission');
            if (retainedUrls.has(image.url)) fail('Each photo must appear only once');
            retainedUrls.add(image.url);
        } else {
            if (image.fileIndex >= files.length) fail('A photo fileIndex is out of range');
            if (usedFiles.has(image.fileIndex)) fail('Each new photo must appear only once');
            usedFiles.add(image.fileIndex);
        }
    }
    if (usedFiles.size !== files.length) fail('Every new photo must be included in images');
    for (const file of files) {
        if (!file.buffer?.length || file.buffer.length > MAX_PRODUCT_IMAGE_SIZE) {
            fail('Each photo must contain data and be at most 10 MiB');
        }
        let detected;
        try { detected = await fileTypeFromBuffer(file.buffer); } catch { fail('Invalid photo file'); }
        if (!detected || !PRODUCT_IMAGE_TYPES.has(detected.mime) || detected.mime !== file.mimetype) {
            fail('Photo contents must match their JPG, PNG, WebP, GIF or AVIF type');
        }
    }
};
