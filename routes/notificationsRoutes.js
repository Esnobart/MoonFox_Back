import { Router } from 'express';
import { authMiddleware } from '../middleware/authMiddleware.js';
import { getNotifications, readNotification, readAllNotifications } from '../services/notificationsService.js';

const notificationsRouter = Router();
notificationsRouter.use(authMiddleware, (_, res, next) => {
    res.set('Cache-Control', 'no-store');
    next();
});
notificationsRouter.get('/', async (req, res, next) => {
    try { res.json(await getNotifications(req.user._id, req.query)); } catch (error) { next(error); }
});
notificationsRouter.post('/read-all', async (req, res, next) => {
    try { res.json(await readAllNotifications(req.user._id)); } catch (error) { next(error); }
});
notificationsRouter.post('/:notificationId/read', async (req, res, next) => {
    try { res.json({ notification: await readNotification(req.user._id, req.params.notificationId) }); } catch (error) { next(error); }
});
export default notificationsRouter;
