import { Router } from 'express';
import * as authController from '../controllers/auth.controller.js';
import { validate } from '../middleware/validate.middleware.js';
import { authenticate } from '../middleware/auth.middleware.js';
import { registerUserSchema, loginUserSchema } from '../validators/notification.validator.js';

const router = Router();

/**
 * @openapi
 * /api/auth/register:
 *   post:
 *     summary: Register a new user account
 *     tags: [Authentication]
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required: [email, password, name]
 *             properties:
 *               email: { type: string, format: email, example: "developer@example.com" }
 *               password: { type: string, minLength: 8, example: "SecurePass123!" }
 *               name: { type: string, example: "Alex Developer" }
 *               role: { type: string, enum: [user, admin], default: "user" }
 *     responses:
 *       201:
 *         description: User registered successfully
 *       400:
 *         description: Validation error
 *       409:
 *         description: Email already in use
 */
router.post('/register', validate(registerUserSchema, 'body'), authController.register);

/**
 * @openapi
 * /api/auth/login:
 *   post:
 *     summary: Login and obtain JWT token
 *     tags: [Authentication]
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required: [email, password]
 *             properties:
 *               email: { type: string, format: email, example: "developer@example.com" }
 *               password: { type: string, example: "SecurePass123!" }
 *     responses:
 *       200:
 *         description: Authentication successful
 *       401:
 *         description: Invalid credentials
 */
router.post('/login', validate(loginUserSchema, 'body'), authController.login);

/**
 * @openapi
 * /api/auth/me:
 *   get:
 *     summary: Get profile of authenticated user
 *     tags: [Authentication]
 *     security:
 *       - BearerAuth: []
 *       - ApiKeyAuth: []
 *     responses:
 *       200:
 *         description: User profile retrieved
 *       401:
 *         description: Unauthorized
 */
router.get('/me', authenticate, authController.me);

/**
 * @openapi
 * /api/auth/api-key:
 *   post:
 *     summary: Generate a new API Key for server-to-server operations
 *     tags: [Authentication]
 *     security:
 *       - BearerAuth: []
 *     responses:
 *       200:
 *         description: New API Key generated
 *       401:
 *         description: Unauthorized
 */
router.post('/api-key', authenticate, authController.regenerateApiKey);

export default router;
