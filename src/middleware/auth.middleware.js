import jwt from 'jsonwebtoken';
import { User } from '../models/User.js';
import { logger } from '../utils/logger.js';

const JWT_SECRET = process.env.JWT_SECRET;

/**
 * Authentication middleware supporting dual authentication schemes:
 * 1. Bearer Token (JWT via Authorization header)
 * 2. API Key (Server-to-Server via X-API-Key header)
 */
export async function authenticate(req, res, next) {
  try {
    let token = null;
    const authHeader = req.headers.authorization;
    const apiKey = req.headers['x-api-key'];

    // 1. Check for API Key (Server-to-Server)
    if (apiKey) {
      const user = await User.findOne({ apiKey, isActive: true }).select('+password');
      if (!user) {
        return res.status(401).json({
          status: 'fail',
          statusCode: 401,
          message: 'Invalid or revoked API Key provided',
        });
      }

      req.user = user;
      req.authMethod = 'api_key';
      return next();
    }

    // 2. Check for Bearer JWT Token
    if (authHeader && authHeader.startsWith('Bearer ')) {
      token = authHeader.split(' ')[1];
    }

    if (!token) {
      return res.status(401).json({
        status: 'fail',
        statusCode: 401,
        message: 'Authentication required. Please provide a Bearer token or X-API-Key header.',
      });
    }

    if (!JWT_SECRET) {
      logger.error('JWT_SECRET environment variable is not configured');
      return res.status(500).json({
        status: 'error',
        statusCode: 500,
        message: 'Server authentication configuration error',
      });
    }

    // Verify JWT token
    const decoded = jwt.verify(token, JWT_SECRET);
    const user = await User.findById(decoded.id);

    if (!user || !user.isActive) {
      return res.status(401).json({
        status: 'fail',
        statusCode: 401,
        message: 'User belonging to this token no longer exists or is inactive',
      });
    }

    req.user = user;
    req.authMethod = 'jwt';
    next();
  } catch (error) {
    logger.warn({ error: error.message }, 'Authentication verification failed');
    if (error.name === 'JsonWebTokenError') {
      return res.status(401).json({
        status: 'fail',
        statusCode: 401,
        message: 'Invalid authentication token signature',
      });
    }
    if (error.name === 'TokenExpiredError') {
      return res.status(401).json({
        status: 'fail',
        statusCode: 401,
        message: 'Authentication token has expired. Please login again.',
      });
    }
    next(error);
  }
}

/**
 * Role-Based Access Control (RBAC) middleware.
 * Restricts access to specified roles (e.g. 'admin').
 */
export function requireRole(...allowedRoles) {
  return (req, res, next) => {
    if (!req.user) {
      return res.status(401).json({
        status: 'fail',
        statusCode: 401,
        message: 'Authentication required prior to role verification',
      });
    }

    if (!allowedRoles.includes(req.user.role)) {
      return res.status(403).json({
        status: 'fail',
        statusCode: 403,
        message: `Forbidden: Insufficient privileges. Required role(s): [${allowedRoles.join(', ')}]`,
      });
    }

    next();
  };
}

/**
 * Optional authentication middleware for endpoints accessible publicly or enriched if credentials exist.
 */
export async function optionalAuth(req, res, next) {
  try {
    const authHeader = req.headers.authorization;
    const apiKey = req.headers['x-api-key'];

    if (apiKey) {
      const user = await User.findOne({ apiKey, isActive: true });
      if (user) {
        req.user = user;
        req.authMethod = 'api_key';
      }
      return next();
    }

    if (authHeader && authHeader.startsWith('Bearer ') && JWT_SECRET) {
      const token = authHeader.split(' ')[1];
      const decoded = jwt.verify(token, JWT_SECRET);
      const user = await User.findById(decoded.id);
      if (user && user.isActive) {
        req.user = user;
        req.authMethod = 'jwt';
      }
    }
    next();
  } catch {
    // Silently continue without user credentials for optional endpoints
    next();
  }
}

export default {
  authenticate,
  requireRole,
  optionalAuth,
};
