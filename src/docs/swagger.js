import swaggerJsdoc from 'swagger-jsdoc';
import swaggerUi from 'swagger-ui-express';

const swaggerOptions = {
  definition: {
    openapi: '3.0.0',
    info: {
      title: 'Job Queue & Asynchronous Email Notification Service API',
      version: '1.0.0',
      description: `
## Enterprise Distributed Email Dispatch Engine
A resilient, production-hardened backend built on Node.js 20+ LTS, Express, MongoDB (Mongoose), BullMQ, Redis (ioredis), and Nodemailer.

### Key Capabilities:
- **Asynchronous Processing:** Non-blocking email dispatch via BullMQ queues.
- **Exponential Backoff:** Configurable retries (2s, 4s, 8s, 16s, 32s) with automatic Dead Letter Queue (DLQ) routing.
- **Delayed & Scheduled Delivery:** Native scheduling using BullMQ delay options.
- **Dual Authentication:** JWT Bearer tokens and Server-to-Server API Keys.
- **Transactional Templates:** Responsive HTML emails for Welcome, Password Reset, Alerts, and Orders with automated Ethereal fallback.
- **Observability:** Deep healthchecks, live BullMQ metrics, and structured JSON logging.
      `,
      contact: {
        name: 'Principal Distributed Systems Engineering Team',
        email: 'engineering@example.com',
      },
      license: {
        name: 'MIT',
        url: 'https://opensource.org/licenses/MIT',
      },
    },
    servers: [
      {
        url: '/',
        description: 'Current Environment Host',
      },
    ],
    components: {
      securitySchemes: {
        BearerAuth: {
          type: 'http',
          scheme: 'bearer',
          bearerFormat: 'JWT',
          description: 'Standard JSON Web Token. Format: `Bearer <token>`',
        },
        ApiKeyAuth: {
          type: 'apiKey',
          in: 'header',
          name: 'X-API-Key',
          description: 'Server-to-Server API Key (e.g. `sk_live_...`)',
        },
      },
      schemas: {
        Notification: {
          type: 'object',
          properties: {
            _id: { type: 'string', example: '65f2a1b9c8d7e6f5a4b3c2d1' },
            recipient: { type: 'string', format: 'email', example: 'client@example.com' },
            subject: { type: 'string', example: 'Your Deployment is Ready' },
            template: {
              type: 'string',
              enum: ['welcome', 'password_reset', 'transactional', 'alert', 'custom'],
              example: 'custom',
            },
            status: {
              type: 'string',
              enum: ['PENDING', 'QUEUED', 'PROCESSING', 'COMPLETED', 'FAILED', 'CANCELLED'],
              example: 'QUEUED',
            },
            priority: { type: 'integer', enum: [1, 2, 3], example: 2 },
            scheduledAt: { type: 'string', format: 'date-time', nullable: true },
            sentAt: { type: 'string', format: 'date-time', nullable: true },
            jobId: { type: 'string', example: '65f2a1b9c8d7e6f5a4b3c2d1' },
            attempts: { type: 'integer', example: 1 },
            maxAttempts: { type: 'integer', example: 5 },
            deliveryInfo: {
              type: 'object',
              properties: {
                messageId: { type: 'string' },
                previewUrl: { type: 'string' },
                response: { type: 'string' },
                timestamp: { type: 'string', format: 'date-time' },
              },
            },
            createdAt: { type: 'string', format: 'date-time' },
            updatedAt: { type: 'string', format: 'date-time' },
          },
        },
        ErrorResponse: {
          type: 'object',
          properties: {
            status: { type: 'string', example: 'fail' },
            statusCode: { type: 'integer', example: 400 },
            message: { type: 'string', example: 'Validation failed for request parameters' },
            errors: {
              type: 'array',
              items: {
                type: 'object',
                properties: {
                  field: { type: 'string' },
                  message: { type: 'string' },
                },
              },
            },
          },
        },
        HealthCheckResponse: {
          type: 'object',
          properties: {
            status: { type: 'string', example: 'healthy' },
            statusCode: { type: 'integer', example: 200 },
            timestamp: { type: 'string', format: 'date-time' },
            uptimeSeconds: { type: 'integer', example: 3600 },
            components: {
              type: 'object',
              properties: {
                mongodb: { type: 'object' },
                redis: { type: 'object' },
                worker: { type: 'object' },
                emailTransport: { type: 'object' },
              },
            },
          },
        },
      },
    },
  },
  apis: ['./src/routes/*.js'],
};

export const swaggerSpec = swaggerJsdoc(swaggerOptions);

export const swaggerUiOptions = {
  explorer: true,
  customCss: `
    .swagger-ui .topbar { background-color: #0f172a; padding: 12px 0; }
    .swagger-ui .topbar-wrapper img { content: url('https://bullmq.io/logo.svg'); height: 36px; }
    .swagger-ui .info { margin: 25px 0; }
    .swagger-ui .info .title { font-family: -apple-system, BlinkMacSystemFont, sans-serif; font-size: 32px; font-weight: 700; }
    .swagger-ui .btn.authorize { background-color: #2563eb; color: #fff; border-color: #2563eb; }
    .swagger-ui .btn.authorize svg { fill: #fff; }
  `,
  customSiteTitle: 'API Docs | Job Queue & Notification Service',
};

/**
 * Mounts Swagger UI and OpenAPI JSON spec routes.
 */
export function setupSwagger(app) {
  app.use('/api/docs', swaggerUi.serve, swaggerUi.setup(swaggerSpec, swaggerUiOptions));
  app.get('/api/docs.json', (req, res) => {
    res.setHeader('Content-Type', 'application/json');
    res.send(swaggerSpec);
  });
}

export default setupSwagger;
