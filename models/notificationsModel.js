import { model, Schema } from 'mongoose';

const notificationSchema = new Schema({
    recipient: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    submission: { type: Schema.Types.ObjectId, ref: 'ProductSubmission', required: true },
    kind: { type: String, enum: ['Submitted', 'Approved', 'Rejected'], required: true },
    title: { type: String, required: true, maxlength: 250 },
    message: { type: String, required: true, maxlength: 2200 },
    readAt: { type: Date, default: null }
}, { timestamps: true });
notificationSchema.index({ recipient: 1, createdAt: -1 });
notificationSchema.index({ recipient: 1, readAt: 1 });
export default model('Notification', notificationSchema);
