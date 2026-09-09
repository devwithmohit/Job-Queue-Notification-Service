import { Router } from 'express';
import * as adminController from '../controllers/admin.controller.js';
import { authenticate, requireRole } from '../middleware/auth.middleware.js';

const router = Router();

/**
 * @openapi
 * /api/jobs:
 *   get:
 *     summary: Admin Queue Health API exposing BullMQ and Dead Letter Queue (DLQ) metrics
 *     tags: [Admin & Monitoring]
 *     responses:
 *       200:
 *         description: Live queue metrics, job states, and worker status
 */
router.get('/jobs', adminController.getQueueHealth);

/**
 * @openapi
 * /api/jobs/clean:
 *   post:
 *     summary: Clean old jobs from queue (completed / failed)
 *     tags: [Admin & Monitoring]
 *     security:
 *       - BearerAuth: []
 *       - ApiKeyAuth: []
 *     requestBody:
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             properties:
 *               gracePeriodMs: { type: integer, default: 86400000 }
 *               limit: { type: integer, default: 500 }
 *               type: { type: string, enum: [completed, failed], default: "completed" }
 *     responses:
 *       200:
 *         description: Jobs cleaned successfully
 */
router.post('/jobs/clean', authenticate, requireRole('admin'), adminController.cleanQueue);

/**
 * @openapi
 * /api/health:
 *   get:
 *     summary: Deep System Healthcheck verifying MongoDB, Redis, and BullMQ worker readiness
 *     tags: [Admin & Monitoring]
 *     responses:
 *       200:
 *         description: All core infrastructure components healthy
 *       503:
 *         description: One or more components degraded or down
 */
router.get('/health', adminController.getDeepHealthcheck);

export default router;
