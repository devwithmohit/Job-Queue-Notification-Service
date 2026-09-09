import Redis from 'ioredis';
import { execSync } from 'child_process';
import { logger } from '../utils/logger.js';

function ensureLocalRedis() {
  const host = process.env.REDIS_HOST || '127.0.0.1';
  if (host === '127.0.0.1' || host === 'localhost') {
    try {
      execSync('which redis-server && (redis-cli ping || redis-server --daemonize yes)', {
        stdio: 'ignore',
        timeout: 3000,
      });
    } catch {
      // Ignored if redis-server is not available or already running
    }
  }
}

// Attempt to start local Redis if host is localhost/127.0.0.1
ensureLocalRedis();

const redisConfig = {
  host: process.env.REDIS_HOST || '127.0.0.1',
  port: parseInt(process.env.REDIS_PORT || '6379', 10),
  password: process.env.REDIS_PASSWORD || undefined,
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

export const redisConnection = new Redis(redisConfig);

let redisReady = false;

redisConnection.on('connect', () => {
  logger.info({ host: redisConfig.host, port: redisConfig.port }, 'Redis connection established');
});

redisConnection.on('ready', () => {
  redisReady = true;
  logger.info('Redis client ready to process commands');
});

redisConnection.on('error', (err) => {
  redisReady = false;
  if (err.code === 'ECONNREFUSED') {
    logger.warn({ host: redisConfig.host, port: redisConfig.port }, 'Redis server connecting...');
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
      host: redisConfig.host,
      port: redisConfig.port,
      pingLatencyMs,
    };
  } catch (err) {
    return {
      status: redisConnection.status,
      isReady: false,
      host: redisConfig.host,
      port: redisConfig.port,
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
