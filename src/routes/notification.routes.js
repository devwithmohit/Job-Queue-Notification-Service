import { Router } from 'express';
import * as notificationController from '../controllers/notification.controller.js';
import { validate } from '../middleware/validate.middleware.js';
import { authenticate } from '../middleware/auth.middleware.js';
import {
  createNotificationSchema,
  notificationQuerySchema,
  idParamSchema,
} from '../validators/notification.validator.js';

const router = Router();

// Protect all /api/notifications routes with authentication middleware
router.use(authenticate);

/**
 * @openapi
 * /api/notifications:
 *   post:
 *     summary: Submit a new notification request (Immediate or Delayed/Scheduled)
 *     tags: [Notifications]
 *     security:
 *       - BearerAuth: []
 *       - ApiKeyAuth: []
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required: [recipient, subject]
 *             properties:
 *               recipient: { type: string, format: email, example: "recipient@example.com" }
 *               subject: { type: string, example: "Your Order Has Shipped!" }
 *               template: { type: string, enum: [welcome, password_reset, transactional, alert, custom], default: "custom" }
 *               content:
 *                 type: object
 *                 properties:
 *                   body: { type: string, example: "Order #4829 has shipped via FedEx." }
 *                   html: { type: string, example: "<p>Order <strong>#4829</strong> has shipped.</p>" }
 *               data:
 *                 type: object
 *                 example: { name: "Jane Doe", orderId: "4829", amount: "$129.50" }
 *               scheduledAt:
 *                 type: string
 *                 format: date-time
 *                 description: Optional ISO 8601 timestamp to delay/schedule email delivery
 *                 example: "2026-09-05T15:30:00.000Z"
 *               priority:
 *                 type: integer
 *                 enum: [1, 2, 3]
 *                 description: "1 = High, 2 = Normal, 3 = Low"
 *                 default: 2
 *     responses:
 *       202:
 *         description: Notification accepted and enqueued
 *       400:
 *         description: Invalid input validation
 *       401:
 *         description: Unauthorized
 */
router.post(
  '/',
  validate(createNotificationSchema, 'body'),
  notificationController.createNotification
);

/**
 * @openapi
 * /api/notifications:
 *   get:
 *     summary: Query paginated list of notifications with filters
 *     tags: [Notifications]
 *     security:
 *       - BearerAuth: []
 *       - ApiKeyAuth: []
 *     parameters:
 *       - in: query
 *         name: page
 *         schema: { type: integer, default: 1 }
 *       - in: query
 *         name: limit
 *         schema: { type: integer, default: 20 }
 *       - in: query
 *         name: status
 *         schema: { type: string, enum: [PENDING, QUEUED, PROCESSING, COMPLETED, FAILED, CANCELLED] }
 *       - in: query
 *         name: recipient
 *         schema: { type: string }
 *       - in: query
 *         name: template
 *         schema: { type: string }
 *     responses:
 *       200:
 *         description: Paginated notification list
 *       401:
 *         description: Unauthorized
 */
router.get(
  '/',
  validate(notificationQuerySchema, 'query'),
  notificationController.getNotifications
);

/**
 * @openapi
 * /api/notifications/{id}:
 *   get:
 *     summary: Retrieve detailed notification and live BullMQ job status by ID
 *     tags: [Notifications]
 *     security:
 *       - BearerAuth: []
 *       - ApiKeyAuth: []
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema: { type: string }
 *     responses:
 *       200:
 *         description: Notification details
 *       401:
 *         description: Unauthorized
 *       404:
 *         description: Notification not found
 */
router.get(
  '/:id',
  validate(idParamSchema, 'params'),
  notificationController.getNotificationById
);

/**
 * @openapi
 * /api/notifications/{id}/cancel:
 *   post:
 *     summary: Cancel a delayed, scheduled, or waiting notification job
 *     tags: [Notifications]
 *     security:
 *       - BearerAuth: []
 *       - ApiKeyAuth: []
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema: { type: string }
 *     responses:
 *       200:
 *         description: Job cancelled successfully
 *       400:
 *         description: Cannot cancel job (already active or finished)
 *       401:
 *         description: Unauthorized
 *       404:
 *         description: Notification not found
 */
router.post(
  '/:id/cancel',
  validate(idParamSchema, 'params'),
  notificationController.cancelNotification
);

/**
 * @openapi
 * /api/notifications/{id}/retry:
 *   post:
 *     summary: Manually trigger retry for a failed notification job
 *     tags: [Notifications]
 *     security:
 *       - BearerAuth: []
 *       - ApiKeyAuth: []
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema: { type: string }
 *     responses:
 *       200:
 *         description: Notification re-enqueued for retry
 *       400:
 *         description: Notification is not in FAILED state
 *       401:
 *         description: Unauthorized
 *       404:
 *         description: Notification not found
 */
router.post(
  '/:id/retry',
  validate(idParamSchema, 'params'),
  notificationController.retryNotification
);

export default router;
