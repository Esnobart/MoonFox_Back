import * as z from 'zod';
import { isValidObjectId } from 'mongoose';
import Notification from '../models/notificationsModel.js';

const querySchema = z.strictObject({
    page: z.coerce.number().int().min(1).max(100_000).default(1),
    limit: z.coerce.number().int().min(1).max(100).default(20),
    unread: z.enum(['true', 'false']).optional()
});
export const getNotifications = async (userId, query) => {
    const result = querySchema.safeParse(query);
    if (!result.success) throw Object.assign(new Error(result.error.issues[0].message), { status: 422 });
    const { page, limit, unread } = result.data;
    const filter = { recipient: userId, ...(unread === 'true' ? { readAt: null } : {}) };
    const [items, total, unreadCount] = await Promise.all([
        Notification.find(filter).sort({ createdAt: -1, _id: -1 }).skip((page - 1) * limit).limit(limit).lean(),
        Notification.countDocuments(filter),
        Notification.countDocuments({ recipient: userId, readAt: null })
    ]);
    return { items, total, page, limit, totalPages: Math.ceil(total / limit), unreadCount };
};
export const readNotification = async (userId, notificationId) => {
    if (!isValidObjectId(notificationId)) throw Object.assign(new Error('Invalid notification id'), { status: 400 });
    const filter = { _id: notificationId, recipient: userId };
    const notification = await Notification.findOneAndUpdate({ ...filter, readAt: null }, {
        $set: { readAt: new Date() }
    }, { new: true }).lean() || await Notification.findOne(filter).lean();
    if (!notification) throw Object.assign(new Error('Notification not found'), { status: 404 });
    return notification;
};
export const readAllNotifications = async (userId) => {
    const result = await Notification.updateMany({ recipient: userId, readAt: null }, { $set: { readAt: new Date() } });
    return { updated: result.modifiedCount };
};
