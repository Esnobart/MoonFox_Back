import ProductSubmission from '../models/productsSubmissionModel.js';
import Notification from '../models/notificationsModel.js';

// Idempotent compatibility migration. Preserve submissions, reasons, timestamps,
// and their history, but retire the old review outcome before serving requests.
export async function migrateProductModeration() {
    const retiredStatus = 'ChangesRequested';
    const replaceStatus = (value) => ({ $cond: [{ $eq: [value, retiredStatus] }, 'Rejected', value] });
    await ProductSubmission.collection.updateMany({ $or: [
        { status: retiredStatus }, { 'history.action': retiredStatus },
        { 'history.fromStatus': retiredStatus }, { 'history.toStatus': retiredStatus }
    ] }, [{ $set: {
        status: replaceStatus('$status'),
        __v: { $add: [{ $ifNull: ['$__v', 0] }, 1] },
        history: { $map: {
            input: { $ifNull: ['$history', []] }, as: 'event',
            in: { $mergeObjects: ['$$event', {
                action: replaceStatus('$$event.action'),
                fromStatus: replaceStatus('$$event.fromStatus'),
                toStatus: replaceStatus('$$event.toStatus')
            }] }
        } }
    } }]);
    await Notification.collection.updateMany({ kind: retiredStatus }, {
        $set: { kind: 'Rejected', title: 'Product rejected' }
    });
}
