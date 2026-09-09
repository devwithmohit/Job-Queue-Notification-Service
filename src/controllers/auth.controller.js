import jwt from 'jsonwebtoken';
import { User } from '../models/User.js';
import { logger } from '../utils/logger.js';

const JWT_SECRET = process.env.JWT_SECRET || 'dev-insecure-jwt-secret-key-replace-in-production-min32chars';
const JWT_EXPIRES_IN = process.env.JWT_EXPIRES_IN || '7d';

/**
 * Sign JWT token for user authentication.
 */
function signToken(userId, role) {
  return jwt.sign({ id: userId, role }, JWT_SECRET, {
    expiresIn: JWT_EXPIRES_IN,
  });
}

/**
 * Register a new user account.
 */
export async function register(req, res, next) {
  try {
    const { email, password, name, role } = req.body;

    // Check if email is already in use
    const existingUser = await User.findOne({ email });
    if (existingUser) {
      return res.status(409).json({
        status: 'fail',
        statusCode: 409,
        message: 'An account with this email address already exists',
      });
    }

    // First user or explicitly designated admin can have admin role, otherwise standard 'user'
    const userRole = role === 'admin' ? 'admin' : 'user';

    const user = new User({
      email,
      password,
      name,
      role: userRole,
    });

    await user.save();

    const token = signToken(user._id, user.role);

    logger.info({ userId: user._id, email: user.email, role: user.role }, 'New user account registered');

    res.status(201).json({
      status: 'success',
      statusCode: 201,
      message: 'Account registered successfully',
      data: {
        user: {
          id: user._id,
          name: user.name,
          email: user.email,
          role: user.role,
          apiKey: user.apiKey,
          createdAt: user.createdAt,
        },
        token,
      },
    });
  } catch (error) {
    next(error);
  }
}

/**
 * Log in with email and password.
 */
export async function login(req, res, next) {
  try {
    const { email, password } = req.body;

    const user = await User.findOne({ email }).select('+password');
    if (!user) {
      return res.status(401).json({
        status: 'fail',
        statusCode: 401,
        message: 'Invalid email or password credentials',
      });
    }

    const isMatch = await user.comparePassword(password);
    if (!isMatch) {
      return res.status(401).json({
        status: 'fail',
        statusCode: 401,
        message: 'Invalid email or password credentials',
      });
    }

    if (!user.isActive) {
      return res.status(403).json({
        status: 'fail',
        statusCode: 403,
        message: 'User account has been deactivated',
      });
    }

    const token = signToken(user._id, user.role);

    logger.info({ userId: user._id, email: user.email }, 'User logged in successfully');

    res.status(200).json({
      status: 'success',
      statusCode: 200,
      message: 'Authentication successful',
      data: {
        user: {
          id: user._id,
          name: user.name,
          email: user.email,
          role: user.role,
          apiKey: user.apiKey,
        },
        token,
      },
    });
  } catch (error) {
    next(error);
  }
}

/**
 * Retrieve current user profile.
 */
export async function me(req, res) {
  res.status(200).json({
    status: 'success',
    statusCode: 200,
    data: {
      user: {
        id: req.user._id,
        name: req.user.name,
        email: req.user.email,
        role: req.user.role,
        apiKey: req.user.apiKey,
        authMethod: req.authMethod,
        createdAt: req.user.createdAt,
      },
    },
  });
}

/**
 * Regenerate API Key for the authenticated user.
 */
export async function regenerateApiKey(req, res, next) {
  try {
    const user = await User.findById(req.user._id);
    if (!user) {
      return res.status(404).json({
        status: 'fail',
        statusCode: 404,
        message: 'User not found',
      });
    }

    const newApiKey = user.generateApiKey();
    await user.save();

    logger.info({ userId: user._id }, 'API key regenerated for user');

    res.status(200).json({
      status: 'success',
      statusCode: 200,
      message: 'New API Key generated successfully',
      data: {
        apiKey: newApiKey,
      },
    });
  } catch (error) {
    next(error);
  }
}

export default {
  register,
  login,
  me,
  regenerateApiKey,
};
