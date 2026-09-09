import pino from 'pino';

const isProduction = process.env.NODE_ENV === 'production';
const logLevel = process.env.LOG_LEVEL || (isProduction ? 'info' : 'debug');

/**
 * Production-ready Pino logger instance with structured JSON logging,
 * ISO timestamps, and standard error serializers.
 */
export const logger = pino({
  level: logLevel,
  base: {
    service: 'notification-job-service',
    env: process.env.NODE_ENV || 'development',
    pid: process.pid,
  },
  timestamp: pino.stdTimeFunctions.isoTime,
  serializers: {
    err: pino.stdSerializers.err,
    error: pino.stdSerializers.err,
    req: (req) => ({
      id: req.id,
      method: req.method,
      url: req.url,
      remoteAddress: req.remoteAddress,
      headers: {
        host: req.headers?.host,
        'user-agent': req.headers?.['user-agent'],
      },
    }),
    res: (res) => ({
      statusCode: res.statusCode,
    }),
  },
  redact: {
    paths: [
      'req.headers.authorization',
      'req.headers["x-api-key"]',
      'password',
      '*.password',
      'apiKey',
      '*.apiKey',
      'token',
      '*.token',
    ],
    censor: '[REDACTED]',
  },
});

export default logger;
