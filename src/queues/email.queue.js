import { Queue } from 'bullmq';
import { redisConnection } from '../config/redis.js';
import { logger } from '../utils/logger.js';

export const QUEUE_NAME = 'email-notifications';
export const DLQ_NAME = 'email-notifications-dlq';

/**
 * Default BullMQ job configuration with exponential backoff.
 * Backoff: 2s, 4s, 8s, 16s, 32s...
 */
export const DEFAULT_JOB_OPTIONS = {
  attempts: 5,
  backoff: {
    type: 'exponential',
    delay: 2000,
  },
  removeOnComplete: {
    age: 24 * 3600, // keep completed jobs for 24 hours
    count: 5000,
  },
  removeOnFail: false, // retain failed jobs for analysis and DLQ processing
};

// Main email dispatch queue
export const emailQueue = new Queue(QUEUE_NAME, {
  connection: redisConnection,
  defaultJobOptions: DEFAULT_JOB_OPTIONS,
});

// Dedicated Dead Letter Queue (DLQ)
export const emailDlqQueue = new Queue(DLQ_NAME, {
  connection: redisConnection,
  defaultJobOptions: {
    removeOnComplete: false,
    removeOnFail: false,
  },
});

emailQueue.on('error', (err) => {
  if (err.code === 'ECONNREFUSED') {
    logger.warn('BullMQ email queue waiting for Redis connection...');
  } else {
    logger.error({ err }, 'Error in BullMQ email queue');
  }
});

emailDlqQueue.on('error', (err) => {
  if (err.code === 'ECONNREFUSED') {
    logger.warn('BullMQ email DLQ waiting for Redis connection...');
  } else {
    logger.error({ err }, 'Error in BullMQ email DLQ');
  }
});

/**
 * Pushes an email notification job to the BullMQ queue.
 */
export async function addEmailJob(notificationId, payload, options = {}) {
  const jobOptions = {
    ...DEFAULT_JOB_OPTIONS,
    jobId: notificationId.toString(),
    ...options,
  };

  logger.info(
    { notificationId, delay: options.delay || 0, priority: options.priority },
    'Enqueuing email job in BullMQ'
  );

  const job = await emailQueue.add(
    'send-email',
    {
      notificationId: notificationId.toString(),
      ...payload,
    },
    jobOptions
  );

  return job;
}

/**
 * Moves an exhausted/failed job into the Dead Letter Queue (DLQ).
 */
export async function moveToDeadLetterQueue(jobData, failureReason) {
  logger.warn(
    { notificationId: jobData.notificationId, failureReason },
    'Routing permanently failed job to Dead Letter Queue (DLQ)'
  );

  const dlqJob = await emailDlqQueue.add('dead-letter-email', {
    ...jobData,
    failedAt: new Date().toISOString(),
    failureReason: failureReason?.message || failureReason || 'Max retries exhausted',
    stack: failureReason?.stack || null,
  });

  return dlqJob;
}

/**
 * Retrieves a job by ID from the queue.
 */
export async function getJobById(jobId) {
  return await emailQueue.getJob(jobId);
}

/**
 * Cancels and removes a pending or delayed job from the queue.
 */
export async function cancelJob(jobId) {
  const job = await emailQueue.getJob(jobId);
  if (!job) {
    return { success: false, message: 'Job not found in queue' };
  }

  const state = await job.getState();
  if (['active', 'completed'].includes(state)) {
    return {
      success: false,
      message: `Cannot cancel job currently in state "${state}"`,
      state,
    };
  }

  await job.remove();
  logger.info({ jobId, previousState: state }, 'Job cancelled and removed from BullMQ queue');
  return { success: true, message: 'Job successfully cancelled', state };
}

/**
 * Manually retries a failed job by removing any stale state and re-enqueuing.
 */
export async function retryJob(jobId) {
  const job = await emailQueue.getJob(jobId);
  if (job) {
    await job.retry();
    return { success: true, message: 'Existing failed job restarted', job };
  }
  return { success: false, message: 'Job not found in queue' };
}

/**
 * Retrieves queue metrics (active, waiting, delayed, completed, failed, dlq).
 */
export async function getQueueMetrics() {
  try {
    const [counts, dlqCounts] = await Promise.all([
      emailQueue.getJobCounts('active', 'waiting', 'delayed', 'completed', 'failed', 'paused'),
      emailDlqQueue.getJobCounts('waiting', 'completed', 'failed'),
    ]);

    return {
      queueName: QUEUE_NAME,
      metrics: {
        active: counts.active || 0,
        waiting: counts.waiting || 0,
        delayed: counts.delayed || 0,
        completed: counts.completed || 0,
        failed: counts.failed || 0,
        paused: counts.paused || 0,
        total: (counts.active || 0) + (counts.waiting || 0) + (counts.delayed || 0) + (counts.completed || 0) + (counts.failed || 0),
      },
      deadLetterQueue: {
        name: DLQ_NAME,
        totalInDlq: (dlqCounts.waiting || 0) + (dlqCounts.failed || 0),
      },
      timestamp: new Date().toISOString(),
    };
  } catch (err) {
    logger.error({ err }, 'Failed to fetch queue metrics');
    return {
      queueName: QUEUE_NAME,
      error: err.message,
      metrics: { active: 0, waiting: 0, delayed: 0, completed: 0, failed: 0, paused: 0, total: 0 },
      deadLetterQueue: { name: DLQ_NAME, totalInDlq: 0 },
    };
  }
}

/**
 * Gracefully closes both queues.
 */
export async function closeQueues() {
  logger.info('Closing BullMQ email and DLQ queues...');
  await Promise.allSettled([emailQueue.close(), emailDlqQueue.close()]);
  logger.info('BullMQ queues closed');
}

export default {
  emailQueue,
  emailDlqQueue,
  addEmailJob,
  moveToDeadLetterQueue,
  getJobById,
  cancelJob,
  retryJob,
  getQueueMetrics,
  closeQueues,
};
