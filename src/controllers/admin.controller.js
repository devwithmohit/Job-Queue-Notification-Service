import { getQueueMetrics, emailQueue, emailDlqQueue } from '../queues/email.queue.js';
import { getDBStatus } from '../config/db.js';
import { getRedisStatus } from '../config/redis.js';
import { getWorkerStatus } from '../workers/email.worker.js';
import { getEmailConfigStatus } from '../config/email.js';
import { logger } from '../utils/logger.js';

/**
 * Queue metrics and health overview.
 * GET /api/jobs
 */
export async function getQueueHealth(req, res, next) {
  try {
    const queueData = await getQueueMetrics();
    const workerData = getWorkerStatus();

    res.status(200).json({
      status: 'success',
      statusCode: 200,
      data: {
        queue: queueData,
        worker: workerData,
      },
    });
  } catch (error) {
    next(error);
  }
}

/**
 * Deep System Healthcheck.
 * Verifies MongoDB, Redis connection, BullMQ worker status, and memory metrics.
 * GET /api/health
 */
export async function getDeepHealthcheck(req, res) {
  const dbStatus = getDBStatus();
  const redisStatus = await getRedisStatus();
  const workerStatus = getWorkerStatus();
  const emailStatus = getEmailConfigStatus();

  const isHealthy = dbStatus.isConnected && redisStatus.isReady;
  const statusCode = isHealthy ? 200 : 503;

  const memoryUsage = process.memoryUsage();

  res.status(statusCode).json({
    status: isHealthy ? 'healthy' : 'degraded',
    statusCode,
    timestamp: new Date().toISOString(),
    uptimeSeconds: Math.floor(process.uptime()),
    components: {
      mongodb: {
        status: dbStatus.isConnected ? 'UP' : 'DOWN',
        details: dbStatus,
      },
      redis: {
        status: redisStatus.isReady ? 'UP' : 'DOWN',
        details: redisStatus,
      },
      worker: {
        status: workerStatus.isRunning ? 'RUNNING' : 'STOPPED',
        details: workerStatus,
      },
      emailTransport: {
        status: emailStatus.isConfigured ? 'UP' : 'CONFIG_FALLBACK',
        details: emailStatus,
      },
    },
    system: {
      nodeVersion: process.version,
      platform: process.platform,
      memory: {
        rssMb: Math.round(memoryUsage.rss / 1024 / 1024),
        heapTotalMb: Math.round(memoryUsage.heapTotal / 1024 / 1024),
        heapUsedMb: Math.round(memoryUsage.heapUsed / 1024 / 1024),
      },
    },
  });
}

/**
 * Clean old jobs from the queue (completed / failed).
 * POST /api/jobs/clean
 */
export async function cleanQueue(req, res, next) {
  try {
    const { gracePeriodMs = 86400000, limit = 500, type = 'completed' } = req.body;

    const cleaned = await emailQueue.clean(gracePeriodMs, limit, type);
    logger.info({ cleanedCount: cleaned.length, type }, 'Cleaned queue jobs');

    res.status(200).json({
      status: 'success',
      statusCode: 200,
      message: `Cleaned ${cleaned.length} ${type} jobs from email queue`,
      data: {
        cleanedCount: cleaned.length,
        type,
      },
    });
  } catch (error) {
    next(error);
  }
}

export default {
  getQueueHealth,
  getDeepHealthcheck,
  cleanQueue,
};
