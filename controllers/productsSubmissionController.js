import {
    getAllProductSubmissions, getProductSubmission, sendRequestToSubmitProduct,
    updateProductSubmission, resubmitProductSubmission, withdrawProductSubmission,
    submitNewProduct, rejectNewProduct
} from '../services/productsSubmissionService.js';

const handle = (action) => async (req, res, next) => {
    try { await action(req, res); } catch (error) {
        next(error.status ? error : Object.assign(new Error('Product submission operation failed. Please try again later'), { cause: error }));
    }
};
export const getAllProductSubmissionsController = handle(async (req, res) => {
    res.json(await getAllProductSubmissions(req.query));
});
export const getMyProductSubmissionsController = handle(async (req, res) => {
    res.json(await getAllProductSubmissions(req.query, req.user._id));
});
export const getProductSubmissionController = handle(async (req, res) => {
    res.json({ submission: await getProductSubmission(req.params.submissionId, req.user) });
});
export const sendRequestToSubmitProductController = handle(async (req, res) => {
    const submission = await sendRequestToSubmitProduct(req.user._id, req.body, req.files);
    res.status(201).json({ message: 'Product submission request sent successfully', submission });
});
export const createProductDraftController = handle(async (req, res) => {
    const submission = await sendRequestToSubmitProduct(req.user._id, req.body, req.files, 'Draft');
    res.status(201).json({ message: 'Product draft saved', submission });
});
export const updateProductSubmissionController = handle(async (req, res) => {
    const submission = await updateProductSubmission(req.params.submissionId, req.user._id, req.body, req.files);
    res.json({ message: 'Product submission updated', submission });
});
export const resubmitProductSubmissionController = handle(async (req, res) => {
    const submission = await resubmitProductSubmission(req.params.submissionId, req.user._id, req.body);
    res.json({ message: 'Product submission sent for review', submission });
});
export const withdrawProductSubmissionController = handle(async (req, res) => {
    const submission = await withdrawProductSubmission(req.params.submissionId, req.user._id, req.body);
    res.json({ message: 'Product submission withdrawn', submission });
});
export const submitNewProductController = handle(async (req, res) => {
    const product = await submitNewProduct(req.params.submissionId, req.user._id, req.body);
    res.json({ message: 'Product submitted successfully', product });
});
export const rejectNewProductController = handle(async (req, res) => {
    const submission = await rejectNewProduct(req.params.submissionId, req.user._id, req.body);
    res.json({ message: 'Product submission rejected successfully', submission });
});
