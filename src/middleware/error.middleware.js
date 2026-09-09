import { logger } from '../utils/logger.js';

/**
 * 404 Route Not Found handler.
 */
export function notFoundHandler(req, res, next) {
  res.status(404).json({
    status: 'fail',
    statusCode: 404,
    message: `Resource not found: Cannot ${req.method} ${req.originalUrl}`,
    path: req.originalUrl,
  });
}

/**
 * Production-ready Global Error Handling Middleware.
 */
export function errorHandler(err, req, res, next) {
  let statusCode = err.statusCode || (res.statusCode >= 400 ? res.statusCode : 500);
  let message = err.message || 'Internal Server Error';
  let details = null;

  // 1. Mongoose Bad ObjectId (CastError)
  if (err.name === 'CastError' && err.kind === 'ObjectId') {
    statusCode = 400;
    message = `Invalid format for resource identifier: ${err.value}`;
  }

  // 2. Mongoose Duplicate Key Error (Code 11000)
  if (err.code === 11000) {
    statusCode = 409;
    const duplicatedFields = Object.keys(err.keyPattern || err.keyValue || {});
    message = `Duplicate field value detected for: [${duplicatedFields.join(', ')}]. Value must be unique.`;
  }

  // 3. Mongoose Validation Error
  if (err.name === 'ValidationError') {
    statusCode = 400;
    message = 'Database model validation failed';
    details = Object.values(err.errors || {}).map((e) => ({
      field: e.path,
      message: e.message,
    }));
  }

  // 4. JSON Web Token Error
  if (err.name === 'JsonWebTokenError') {
    statusCode = 401;
    message = 'Invalid authentication token';
  }

  // 5. Token Expired
  if (err.name === 'TokenExpiredError') {
    statusCode = 401;
    message = 'Authentication token expired';
  }

  // Structured Logging via Pino
  if (statusCode >= 500) {
    logger.error(
      {
        err,
        statusCode,
        method: req.method,
        url: req.originalUrl,
        ip: req.ip,
      },
      'Unhandled Server Error: %s',
      message
    );
  } else {
    logger.warn(
      {
        statusCode,
        method: req.method,
        url: req.originalUrl,
        message,
        details,
      },
      'Client Request Error: %s',
      message
    );
  }

  const isDev = process.env.NODE_ENV !== 'production';

  res.status(statusCode).json({
    status: statusCode >= 500 ? 'error' : 'fail',
    statusCode,
    message,
    ...(details && { errors: details }),
    ...(isDev && { stack: err.stack }),
  });
}

export default {
  notFoundHandler,
  errorHandler,
};
