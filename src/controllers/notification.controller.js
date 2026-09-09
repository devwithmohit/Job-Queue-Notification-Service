import * as notificationService from '../services/notification.service.js';
import { logger } from '../utils/logger.js';

/**
 * Submit a new notification request (Immediate or Scheduled).
 * POST /api/notifications
 */
export async function createNotification(req, res, next) {
  try {
    const {
      recipient,
      subject,
      template,
      content,
      data,
      scheduledAt,
      priority,
      metadata,
    } = req.body;

    const userId = req.user ? req.user._id : null;

    const notification = await notificationService.createNotification({
      recipient,
      subject,
      template,
      content,
      data,
      scheduledAt,
      priority,
      userId,
      metadata,
    });

    const isScheduled = Boolean(scheduledAt && new Date(scheduledAt).getTime() > Date.now());

    res.status(202).json({
      status: 'success',
      statusCode: 202,
      message: isScheduled
        ? `Notification scheduled successfully for delivery at ${new Date(scheduledAt).toISOString()}`
        : 'Notification accepted and enqueued for asynchronous dispatch',
      data: {
        notification,
      },
    });
  } catch (error) {
    next(error);
  }
}

/**
 * List paginated notifications with dynamic filters.
 * GET /api/notifications
 */
export async function getNotifications(req, res, next) {
  try {
    const { page, limit, status, recipient, template, fromDate, toDate } = req.query;

    const result = await notificationService.listNotifications({
      page,
      limit,
      status,
      recipient,
      template,
      fromDate,
      toDate,
    });

    res.status(200).json({
      status: 'success',
      statusCode: 200,
      pagination: result.pagination,
      data: result.data,
    });
  } catch (error) {
    next(error);
  }
}

/**
 * Retrieve notification details and current BullMQ queue state by ID.
 * GET /api/notifications/:id
 */
export async function getNotificationById(req, res, next) {
  try {
    const { id } = req.params;
    const notification = await notificationService.getNotificationById(id);

    if (!notification) {
      return res.status(404).json({
        status: 'fail',
        statusCode: 404,
        message: `Notification with ID '${id}' not found`,
      });
    }

    res.status(200).json({
      status: 'success',
      statusCode: 200,
      data: {
        notification,
      },
    });
  } catch (error) {
    next(error);
  }
}

/**
 * Cancel a waiting or scheduled notification.
 * POST /api/notifications/:id/cancel
 */
export async function cancelNotification(req, res, next) {
  try {
    const { id } = req.params;
    const result = await notificationService.cancelNotification(id);

    if (!result.success) {
      return res.status(result.statusCode || 400).json({
        status: 'fail',
        statusCode: result.statusCode || 400,
        message: result.message,
      });
    }

    res.status(200).json({
      status: 'success',
      statusCode: 200,
      message: result.message,
      data: {
        notification: result.notification,
      },
    });
  } catch (error) {
    next(error);
  }
}

/**
 * Manually retry a failed notification job.
 * POST /api/notifications/:id/retry
 */
export async function retryNotification(req, res, next) {
  try {
    const { id } = req.params;
    const result = await notificationService.retryFailedNotification(id);

    if (!result.success) {
      return res.status(result.statusCode || 400).json({
        status: 'fail',
        statusCode: result.statusCode || 400,
        message: result.message,
      });
    }

    res.status(200).json({
      status: 'success',
      statusCode: 200,
      message: result.message,
      data: {
        notification: result.notification,
      },
    });
  } catch (error) {
    next(error);
  }
}

export default {
  createNotification,
  getNotifications,
  getNotificationById,
  cancelNotification,
  retryNotification,
};
