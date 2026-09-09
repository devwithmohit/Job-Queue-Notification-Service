import express from 'express';
import helmet from 'helmet';
import cors from 'cors';
import compression from 'compression';
import pinoHttp from 'pino-http';
import dotenv from 'dotenv';

import { logger } from './utils/logger.js';
import { connectDB, disconnectDB } from './config/db.js';
import { closeRedis } from './config/redis.js';
import { closeQueues } from './queues/email.queue.js';
import { startEmailWorker, closeWorker } from './workers/email.worker.js';
import { initializeTransporter } from './config/email.js';
import { setupSwagger } from './docs/swagger.js';

import authRoutes from './routes/auth.routes.js';
import notificationRoutes from './routes/notification.routes.js';
import adminRoutes from './routes/admin.routes.js';
import { errorHandler, notFoundHandler } from './middleware/error.middleware.js';

dotenv.config();

const app = express();
const PORT = parseInt(process.env.PORT || '3000', 10);
const HOST = '0.0.0.0';

// 1. Security & Performance Baseline
app.use(
  helmet({
    contentSecurityPolicy: false, // Permit Swagger UI inline scripts/styles
    crossOriginEmbedderPolicy: false,
  })
);
app.use(cors({ origin: '*', methods: ['GET', 'POST', 'PUT', 'DELETE', 'PATCH', 'OPTIONS'] }));
app.use(compression());
app.use(express.json({ limit: '1mb' }));
app.use(express.urlencoded({ extended: true, limit: '1mb' }));

// 2. Structured JSON HTTP Request Logging
app.use(
  pinoHttp({
    logger,
    autoLogging: {
      ignore: (req) => req.url.startsWith('/api/docs') || req.url === '/api/health',
    },
  })
);

// 3. Mount OpenAPI 3.0 / Swagger UI Documentation
setupSwagger(app);

// 4. Root Welcome & Interactive Portal
app.get('/', (req, res) => {
  res.send(`
    <!DOCTYPE html>
    <html lang="en">
    <head>
      <meta charset="UTF-8">
      <meta name="viewport" content="width=device-width, initial-scale=1.0">
      <title>Job Queue &amp; Asynchronous Email Notification Service</title>
      <style>
        * { box-sizing: border-box; }
        body { font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; background: #0b0f19; color: #f1f5f9; margin: 0; padding: 40px 20px; line-height: 1.5; }
        .container { max-width: 900px; margin: 0 auto; background: #131b2e; border: 1px solid #1e293b; border-radius: 12px; padding: 40px; box-shadow: 0 10px 25px rgba(0,0,0,0.5); }
        h1 { margin-top: 0; font-size: 28px; color: #ffffff; letter-spacing: -0.02em; }
        p.subtitle { color: #94a3b8; font-size: 16px; margin-bottom: 28px; }
        .grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(240px, 1fr)); gap: 16px; margin: 24px 0; }
        .card { background: #1e293b; border: 1px solid #334155; border-radius: 8px; padding: 20px; text-decoration: none; color: inherit; transition: transform 0.15s, border-color 0.15s; }
        .card:hover { transform: translateY(-2px); border-color: #3b82f6; }
        .card h3 { margin: 0 0 8px 0; font-size: 18px; color: #60a5fa; }
        .card p { margin: 0; font-size: 14px; color: #cbd5e1; }
        .badge { display: inline-block; background: #065f46; color: #34d399; font-size: 12px; font-weight: 700; padding: 3px 10px; border-radius: 9999px; margin-bottom: 16px; }
        pre { background: #090d16; border: 1px solid #1e293b; border-radius: 6px; padding: 16px; font-family: 'Courier New', monospace; font-size: 13px; color: #38bdf8; overflow-x: auto; }
        .footer { margin-top: 32px; border-top: 1px solid #1e293b; padding-top: 20px; font-size: 13px; color: #64748b; text-align: center; }
      </style>
    </head>
    <body>
      <div class="container">
        <span class="badge">&bull; SYSTEM OPERATIONAL</span>
        <h1>Job Queue &amp; Asynchronous Email Notification Service</h1>
        <p class="subtitle">Distributed backend powered by Node.js 20+, Express, BullMQ, Redis, MongoDB, and Nodemailer.</p>
        
        <div class="grid">
          <a href="/api/docs" class="card" target="_blank">
            <h3>&rarr; Swagger OpenAPI Docs</h3>
            <p>Interactive API explorer mounted at /api/docs with full request/response schemas.</p>
          </a>
          <a href="/api/health" class="card" target="_blank">
            <h3>&rarr; Deep Healthcheck</h3>
            <p>Real-time status of MongoDB, Redis ping, BullMQ worker, and memory usage.</p>
          </a>
          <a href="/api/jobs" class="card" target="_blank">
            <h3>&rarr; Queue Metrics API</h3>
            <p>Live BullMQ &amp; DLQ telemetry: active, waiting, delayed, completed, and failed jobs.</p>
          </a>
        </div>

        <h3 style="color: #e2e8f0; margin-top: 32px;">Quickstart API Endpoints</h3>
        <pre># 1. Register Account / Obtain JWT
POST /api/auth/register
Body: { "email": "admin@example.com", "password": "AdminPassword123!", "name": "Admin", "role": "admin" }

# 2. Enqueue Immediate or Delayed Email
POST /api/notifications
Headers: Authorization: Bearer &lt;token&gt;  (or X-API-Key: &lt;key&gt;)
Body: {
  "recipient": "client@example.com",
  "subject": "System Deployment Ready",
  "template": "welcome",
  "data": { "name": "Alex", "actionUrl": "https://example.com/login" },
  "priority": 1
}

# 3. Inspect Live Queue Status
GET /api/jobs</pre>

        <div class="footer">
          Node.js ${process.version} &bull; ES Modules Only &bull; Built with BullMQ &amp; Redis
        </div>
      </div>
    </body>
    </html>
  `);
});

// 5. Mount API Routers
app.use('/api/auth', authRoutes);
app.use('/api/notifications', notificationRoutes);
app.use('/api', adminRoutes);

// 6. Centralized Error Handlers
app.use(notFoundHandler);
app.use(errorHandler);

// 7. Lifecycle Startup & Graceful Shutdown Orchestration
let serverInstance = null;

async function bootstrap() {
  try {
    logger.info('Bootstrapping Job Queue & Asynchronous Email Notification Service...');

    // Initialize Database connection
    await connectDB();

    // Initialize Email Transporter (SMTP / Ethereal fallback)
    await initializeTransporter();

    // Start BullMQ Worker
    startEmailWorker();

    // Start Express HTTP Server
    serverInstance = app.listen(PORT, HOST, () => {
      logger.info(
        { port: PORT, host: HOST, env: process.env.NODE_ENV || 'development' },
        `🚀 Server successfully listening at http://${HOST}:${PORT}`
      );
      logger.info(`📖 OpenAPI Swagger documentation accessible at http://${HOST}:${PORT}/api/docs`);
      logger.info(`🩺 Deep healthcheck accessible at http://${HOST}:${PORT}/api/health`);
    });
  } catch (error) {
    logger.fatal({ error }, 'Fatal error encountered during service initialization');
    process.exit(1);
  }
}

/**
 * Graceful shutdown procedure on SIGTERM / SIGINT
 */
async function gracefulShutdown(signal) {
  logger.info({ signal }, 'Received termination signal. Commencing graceful shutdown sequence...');

  // 1. Stop accepting new incoming HTTP connections
  if (serverInstance) {
    await new Promise((resolve) => {
      serverInstance.close(() => {
        logger.info('HTTP server stopped accepting new connections');
        resolve();
      });
    });
  }

  // 2. Shut down BullMQ worker (drain active jobs cleanly)
  await closeWorker();

  // 3. Close BullMQ queue instances
  await closeQueues();

  // 4. Disconnect Redis client
  await closeRedis();

  // 5. Disconnect MongoDB Mongoose connection
  await disconnectDB();

  logger.info('Graceful shutdown complete. Exiting process safely.');
  process.exit(0);
}

process.on('SIGTERM', () => gracefulShutdown('SIGTERM'));
process.on('SIGINT', () => gracefulShutdown('SIGINT'));

process.on('unhandledRejection', (reason, promise) => {
  logger.error({ reason, promise }, 'Unhandled Promise Rejection detected');
});

process.on('uncaughtException', (err) => {
  logger.fatal({ err }, 'Uncaught Exception detected in process runtime');
  gracefulShutdown('uncaughtException');
});

// Launch service
bootstrap();

export default app;
