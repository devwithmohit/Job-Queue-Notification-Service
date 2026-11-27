import Redis from 'ioredis';
import { logger } from '../utils/logger.js';

const redisUrl = process.env.REDIS_URL;

const commonRedisOptions = {
  maxRetriesPerRequest: null, // Required by BullMQ
  enableReadyCheck: false,    // Required by BullMQ
  connectTimeout: 10000,
  lazyConnect: false,
  retryStrategy(times) {
    const maxDelay = 3000;
    const delay = Math.min(times * 150, maxDelay);
    logger.debug({ times, delay }, 'Redis reconnecting in %d ms', delay);
    return delay;
  },
};

let redisConnection;

if (redisUrl) {
  const isTls = redisUrl.startsWith('rediss://');
  redisConnection = new Redis(redisUrl, {
    ...commonRedisOptions,
    ...(isTls ? { tls: { rejectUnauthorized: false } } : {}),
  });
} else {
  redisConnection = new Redis({
    host: process.env.REDIS_HOST || '127.0.0.1',
    port: parseInt(process.env.REDIS_PORT || '6379', 10),
    password: process.env.REDIS_PASSWORD || undefined,
    ...commonRedisOptions,
  });
}

export { redisConnection };

let redisReady = false;

redisConnection.on('connect', () => {
  const targetHost = redisUrl ? 'REDIS_URL' : `${process.env.REDIS_HOST || '127.0.0.1'}:${process.env.REDIS_PORT || '6379'}`;
  logger.info({ target: targetHost }, 'Redis connection established');
});

redisConnection.on('ready', () => {
  redisReady = true;
  logger.info('Redis client ready to process commands');
});

redisConnection.on('error', (err) => {
  redisReady = false;
  if (err.code === 'ECONNREFUSED') {
    logger.warn('Redis server connecting...');
  } else {
    logger.error({ err }, 'Redis connection error encountered');
  }
});

redisConnection.on('close', () => {
  redisReady = false;
  logger.warn('Redis connection closed');
});

redisConnection.on('reconnecting', (time) => {
  logger.info({ delay: time }, 'Redis client reconnecting');
});

redisConnection.on('end', () => {
  redisReady = false;
  logger.warn('Redis connection terminated (end)');
});

/**
 * Returns current Redis connection status for healthchecks.
 */
export async function getRedisStatus() {
  const host = redisConnection.options?.host || process.env.REDIS_HOST || 'redis';
  const port = redisConnection.options?.port || parseInt(process.env.REDIS_PORT || '6379', 10);
  try {
    const status = redisConnection.status;
    let pingLatencyMs = null;
    if (status === 'ready') {
      const start = Date.now();
      await redisConnection.ping();
      pingLatencyMs = Date.now() - start;
    }
    return {
      status,
      isReady: redisReady || status === 'ready',
      host,
      port,
      pingLatencyMs,
    };
  } catch (err) {
    return {
      status: redisConnection.status,
      isReady: false,
      host,
      port,
      error: err.message,
    };
  }
}

/**
 * Gracefully terminates Redis connection.
 */
export async function closeRedis() {
  logger.info('Disconnecting Redis client gracefully...');
  try {
    await redisConnection.quit();
    logger.info('Redis client successfully disconnected');
  } catch (err) {
    logger.warn({ err }, 'Forced Redis disconnection via disconnect()');
    redisConnection.disconnect();
  }
}

export default redisConnection;
