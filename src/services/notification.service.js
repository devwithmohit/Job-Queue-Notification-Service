import { Notification } from '../models/Notification.js';
import { addEmailJob, cancelJob, getJobById } from '../queues/email.queue.js';
import { logger } from '../utils/logger.js';

/**
 * Creates and queues a new notification.
 */
export async function createNotification({
  recipient,
  subject,
  template = 'custom',
  content = {},
  data = {},
  scheduledAt = null,
  priority = 2,
  userId = null,
  metadata = {},
}) {
  let delay = 0;
  if (scheduledAt) {
    const scheduledTime = new Date(scheduledAt).getTime();
    const now = Date.now();
    if (scheduledTime > now) {
      delay = scheduledTime - now;
    }
  }

  // 1. Persist notification intent in MongoDB with status PENDING
  const notification = new Notification({
    recipient,
    subject,
    template,
    content,
    data,
    status: 'PENDING',
    priority,
    scheduledAt: scheduledAt ? new Date(scheduledAt) : null,
    userId,
    metadata,
  });

  await notification.save();
  logger.info({ notificationId: notification._id, recipient, template }, 'Notification record saved with status PENDING');

  // 2. Push job to BullMQ queue backed by Redis
  try {
    const job = await addEmailJob(
      notification._id,
      {
        recipient,
        subject,
        template,
        content,
        data,
      },
      {
        delay,
        priority, // In BullMQ, lower priority value is processed first
      }
    );

    // 3. Transition status from PENDING to QUEUED
    notification.status = 'QUEUED';
    notification.jobId = job.id.toString();
    await notification.save();

    logger.info(
      { notificationId: notification._id, jobId: job.id, delay },
      'Notification transition to QUEUED complete'
    );

    return notification;
  } catch (queueErr) {
    logger.error({ queueErr, notificationId: notification._id }, 'Failed to enqueue job in BullMQ');
    notification.status = 'FAILED';
    notification.errors.push({
      attempt: 0,
      error: `Queue Enqueue Failure: ${queueErr.message}`,
      timestamp: new Date(),
    });
    await notification.save();
    throw queueErr;
  }
}

/**
 * Retrieves a single notification by ID, augmenting with real-time BullMQ job state.
 */
export async function getNotificationById(id) {
  const notification = await Notification.findById(id).lean();
  if (!notification) {
    return null;
  }

  let queueState = null;
  if (notification.jobId) {
    try {
      const job = await getJobById(notification.jobId);
      if (job) {
        queueState = {
          state: await job.getState(),
          progress: job.progress,
          attemptsMade: job.attemptsMade,
          failedReason: job.failedReason,
        };
      }
    } catch (err) {
      logger.warn({ err: err.message, jobId: notification.jobId }, 'Could not retrieve BullMQ job state');
    }
  }

  return {
    ...notification,
    queueState,
  };
}

/**
 * Lists notifications with pagination and dynamic filtering.
 */
export async function listNotifications({
  page = 1,
  limit = 20,
  status,
  recipient,
  template,
  fromDate,
  toDate,
}) {
  const query = {};

  if (status) {
    query.status = status.toUpperCase();
  }

  if (recipient) {
    query.recipient = { $regex: recipient.trim(), $options: 'i' };
  }

  if (template) {
    query.template = template;
  }

  if (fromDate || toDate) {
    query.createdAt = {};
    if (fromDate) query.createdAt.$gte = new Date(fromDate);
    if (toDate) query.createdAt.$lte = new Date(toDate);
  }

  const numericPage = Math.max(1, parseInt(page, 10) || 1);
  const numericLimit = Math.min(100, Math.max(1, parseInt(limit, 10) || 20));
  const skip = (numericPage - 1) * numericLimit;

  const [total, items] = await Promise.all([
    Notification.countDocuments(query),
    Notification.find(query)
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(numericLimit)
      .lean(),
  ]);

  return {
    data: items,
    pagination: {
      total,
      page: numericPage,
      limit: numericLimit,
      totalPages: Math.ceil(total / numericLimit) || 1,
      hasNextPage: numericPage * numericLimit < total,
      hasPrevPage: numericPage > 1,
    },
  };
}

/**
 * Cancels a scheduled or waiting notification job.
 */
export async function cancelNotification(id) {
  const notification = await Notification.findById(id);
  if (!notification) {
    return { success: false, statusCode: 404, message: 'Notification not found' };
  }

  if (!['PENDING', 'QUEUED'].includes(notification.status)) {
    return {
      success: false,
      statusCode: 400,
      message: `Cannot cancel notification with status "${notification.status}". Only PENDING or QUEUED jobs can be cancelled.`,
    };
  }

  if (notification.jobId) {
    const queueResult = await cancelJob(notification.jobId);
    if (!queueResult.success && queueResult.state === 'active') {
      return {
        success: false,
        statusCode: 400,
        message: 'Notification is actively being processed by a worker and cannot be cancelled.',
      };
    }
  }

  notification.status = 'CANCELLED';
  await notification.save();

  logger.info({ notificationId: id }, 'Notification status updated to CANCELLED');
  return { success: true, statusCode: 200, message: 'Notification successfully cancelled', notification };
}

/**
 * Manually retries a failed notification.
 */
export async function retryFailedNotification(id) {
  const notification = await Notification.findById(id);
  if (!notification) {
    return { success: false, statusCode: 404, message: 'Notification not found' };
  }

  if (notification.status !== 'FAILED') {
    return {
      success: false,
      statusCode: 400,
      message: `Cannot retry notification with status "${notification.status}". Only FAILED notifications can be retried.`,
    };
  }

  // Reset status to PENDING and re-enqueue
  notification.status = 'PENDING';
  notification.attempts = 0;
  await notification.save();

  try {
    const job = await addEmailJob(
      notification._id,
      {
        recipient: notification.recipient,
        subject: notification.subject,
        template: notification.template,
        content: notification.content,
        data: notification.data,
      },
      {
        priority: notification.priority,
      }
    );

    notification.status = 'QUEUED';
    notification.jobId = job.id.toString();
    await notification.save();

    logger.info({ notificationId: id, newJobId: job.id }, 'Failed notification re-enqueued for manual retry');

    return {
      success: true,
      statusCode: 200,
      message: 'Notification successfully re-enqueued for delivery',
      notification,
    };
  } catch (err) {
    notification.status = 'FAILED';
    notification.errors.push({
      attempt: 0,
      error: `Manual Retry Enqueue Failed: ${err.message}`,
      timestamp: new Date(),
    });
    await notification.save();
    throw err;
  }
}

export default {
  createNotification,
  getNotificationById,
  listNotifications,
  cancelNotification,
  retryFailedNotification,
};
