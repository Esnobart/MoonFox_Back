import { productUpdateUpload } from './productUpdateUpload.js';

export const productSubmissionUpload = (req, res, next) => {
    if (req.is('multipart/form-data')) return productUpdateUpload(req, res, next);
    if (req.is('application/json')) return next();
    res.status(415).json({ message: 'Expected application/json or multipart/form-data' });
};
