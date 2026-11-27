import { Worker } from 'bullmq';
import { redisConnection } from '../config/redis.js';
import { QUEUE_NAME, moveToDeadLetterQueue } from '../queues/email.queue.js';
import { Notification } from '../models/Notification.js';
import { sendNotificationEmail } from '../services/email.service.js';
import { logger } from '../utils/logger.js';

let emailWorkerInstance = null;

/**
 * Worker processor function handling individual email notification jobs.
 */
export async function processEmailJob(job) {
  const { notificationId, recipient, subject, template, content, data } = job.data;
  const currentAttempt = job.attemptsMade + 1;
  const maxAttempts = job.opts.attempts || 5;

  logger.info(
    { jobId: job.id, notificationId, attempt: currentAttempt, maxAttempts },
    'Worker processing email job'
  );

  // Update notification status to PROCESSING in MongoDB
  let notification = null;
  try {
    notification = await Notification.findByIdAndUpdate(
      notificationId,
      {
        status: 'PROCESSING',
        attempts: currentAttempt,
        jobId: job.id,
      },
      { new: true }
    );
  } catch (dbErr) {
    logger.error({ dbErr, notificationId }, 'Failed to update notification to PROCESSING');
  }

  try {
    // Execute email dispatch via Nodemailer
    const deliveryInfo = await sendNotificationEmail({
      recipient,
      subject,
      template,
      content,
      data,
    });

    // Mark as COMPLETED in MongoDB
    await Notification.findByIdAndUpdate(notificationId, {
      status: 'COMPLETED',
      sentAt: new Date(),
      deliveryInfo: {
        messageId: deliveryInfo.messageId,
        previewUrl: deliveryInfo.previewUrl,
        response: deliveryInfo.response,
        timestamp: new Date(),
      },
    });

    logger.info(
      { jobId: job.id, notificationId, previewUrl: deliveryInfo.previewUrl },
      'Email job successfully completed'
    );

    return { success: true, ...deliveryInfo };
  } catch (error) {
    const isFinalAttempt = currentAttempt >= maxAttempts;
    logger.error(
      {
        jobId: job.id,
        notificationId,
        attempt: currentAttempt,
        maxAttempts,
        isFinalAttempt,
        err: error.message,
      },
      'Email transmission failed during job execution'
    );

    // Record error trace in MongoDB
    try {
      const errorEntry = {
        attempt: currentAttempt,
        error: error.message || 'Unknown email error',
        stack: error.stack,
        timestamp: new Date(),
      };

      const updatePayload = {
        $push: { errors: errorEntry },
      };

      if (isFinalAttempt) {
        updatePayload.status = 'FAILED';
      }

      await Notification.findByIdAndUpdate(notificationId, updatePayload);

      if (isFinalAttempt) {
        // Permanently exhausted -> Route to DLQ
        await moveToDeadLetterQueue(job.data, error);
      }
    } catch (updateErr) {
      logger.error({ updateErr, notificationId }, 'Failed to persist error trace in notification');
    }

    // Rethrow to trigger BullMQ retry logic with exponential backoff
    throw error;
  }
}

/**
 * Initializes and starts the BullMQ Worker.
 */
export function startEmailWorker() {
  if (emailWorkerInstance) {
    return emailWorkerInstance;
  }

  logger.info({ queue: QUEUE_NAME }, 'Initializing BullMQ email worker...');

  emailWorkerInstance = new Worker(QUEUE_NAME, processEmailJob, {
    connection: redisConnection,
    concurrency: parseInt(process.env.WORKER_CONCURRENCY || '5', 10),
    stalledInterval: 300000,
    drainDelay: 10,
    limiter: {
      max: 50,
      duration: 1000, // 50 emails per second max rate limit
    },
  });

  // Event Listeners for Worker Lifecycle Observability
  emailWorkerInstance.on('ready', () => {
    logger.info('Email worker is active and listening for jobs');
  });

  emailWorkerInstance.on('active', (job) => {
    logger.debug({ jobId: job.id, notificationId: job.data.notificationId }, 'Job became active');
  });

  emailWorkerInstance.on('completed', (job, returnvalue) => {
    logger.info(
      { jobId: job.id, notificationId: job.data.notificationId, returnvalue },
      'Job completed event fired'
    );
  });

  emailWorkerInstance.on('failed', async (job, err) => {
    if (!job) return;
    const isExhausted = job.attemptsMade >= (job.opts.attempts || 5);
    logger.warn(
      {
        jobId: job.id,
        attemptsMade: job.attemptsMade,
        isExhausted,
        err: err.message,
      },
      'Job failed event fired'
    );

    if (isExhausted && job.data?.notificationId) {
      try {
        await Notification.findByIdAndUpdate(job.data.notificationId, {
          status: 'FAILED',
          $push: {
            errors: {
              attempt: job.attemptsMade,
              error: err.message || 'Job attempts exhausted',
              stack: err.stack,
              timestamp: new Date(),
            },
          },
        });
      } catch (dbErr) {
        logger.error({ dbErr, notificationId: job.data.notificationId }, 'Failed to record exhausted state in failed handler');
      }
    }
  });

  emailWorkerInstance.on('stalled', (jobId) => {
    logger.warn({ jobId }, 'Job detected as stalled by worker');
  });

  emailWorkerInstance.on('error', (err) => {
    if (err.code === 'ECONNREFUSED') {
      logger.warn('Email worker waiting for Redis connection...');
    } else {
      logger.error({ err }, 'Unhandled worker internal error encountered');
    }
  });

  return emailWorkerInstance;
}

/**
 * Worker status getter for health check.
 */
export function getWorkerStatus() {
  if (!emailWorkerInstance) {
    return { isRunning: false, status: 'stopped' };
  }
  return {
    isRunning: emailWorkerInstance.isRunning(),
    isPaused: emailWorkerInstance.isPaused(),
    name: emailWorkerInstance.name,
    concurrency: emailWorkerInstance.opts.concurrency,
  };
}

/**
 * Gracefully shuts down the worker, waiting for active jobs to complete.
 */
export async function closeWorker() {
  if (emailWorkerInstance) {
    logger.info('Shutting down email worker gracefully...');
    await emailWorkerInstance.close();
    emailWorkerInstance = null;
    logger.info('Email worker stopped cleanly');
  }
}

export default {
  startEmailWorker,
  getWorkerStatus,
  closeWorker,
};
