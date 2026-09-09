import { z } from 'zod';

export const createNotificationSchema = z.object({
  recipient: z
    .string({ required_error: 'Recipient email is required' })
    .email('Invalid email address format')
    .max(254, 'Recipient email cannot exceed 254 characters')
    .trim(),
  subject: z
    .string({ required_error: 'Subject is required' })
    .min(1, 'Subject cannot be empty')
    .max(200, 'Subject cannot exceed 200 characters')
    .trim(),
  template: z
    .enum(['welcome', 'password_reset', 'transactional', 'alert', 'custom'], {
      errorMap: () => ({ message: "Template must be one of: 'welcome', 'password_reset', 'transactional', 'alert', 'custom'" }),
    })
    .default('custom'),
  content: z
    .object({
      body: z.string().optional(),
      html: z.string().optional(),
    })
    .optional()
    .default({}),
  data: z.record(z.any()).optional().default({}),
  scheduledAt: z
    .string()
    .datetime({ message: 'scheduledAt must be an ISO 8601 date string (e.g. 2026-09-05T12:00:00.000Z)' })
    .optional()
    .nullable()
    .refine(
      (val) => {
        if (!val) return true;
        return new Date(val).getTime() > Date.now() - 60000;
      },
      { message: 'scheduledAt cannot be in the past' }
    ),
  priority: z
    .number()
    .int('Priority must be an integer')
    .min(1, 'Priority must be between 1 (High) and 3 (Low)')
    .max(3, 'Priority must be between 1 (High) and 3 (Low)')
    .default(2),
  metadata: z.record(z.any()).optional().default({}),
});

export const notificationQuerySchema = z.object({
  page: z.coerce.number().int().positive().default(1),
  limit: z.coerce.number().int().positive().max(100).default(20),
  status: z
    .enum(['PENDING', 'QUEUED', 'PROCESSING', 'COMPLETED', 'FAILED', 'CANCELLED', 'pending', 'queued', 'processing', 'completed', 'failed', 'cancelled'])
    .optional(),
  recipient: z.string().trim().optional(),
  template: z.enum(['welcome', 'password_reset', 'transactional', 'alert', 'custom']).optional(),
  fromDate: z.string().datetime().optional(),
  toDate: z.string().datetime().optional(),
});

export const registerUserSchema = z.object({
  email: z.string({ required_error: 'Email is required' }).email('Invalid email address format').trim(),
  password: z
    .string({ required_error: 'Password is required' })
    .min(8, 'Password must be at least 8 characters')
    .regex(/[A-Z]/, 'Password must contain at least one uppercase letter')
    .regex(/[a-z]/, 'Password must contain at least one lowercase letter')
    .regex(/[0-9]/, 'Password must contain at least one number'),
  name: z.string({ required_error: 'Name is required' }).min(2, 'Name must be at least 2 characters').trim(),
  role: z.enum(['user', 'admin']).default('user'),
});

export const loginUserSchema = z.object({
  email: z.string({ required_error: 'Email is required' }).email('Invalid email address format').trim(),
  password: z.string({ required_error: 'Password is required' }).min(1, 'Password cannot be empty'),
});

export const idParamSchema = z.object({
  id: z
    .string({ required_error: 'ID parameter is required' })
    .regex(/^[0-9a-fA-F]{24}$/, 'Invalid MongoDB ObjectId format'),
});

export default {
  createNotificationSchema,
  notificationQuerySchema,
  registerUserSchema,
  loginUserSchema,
  idParamSchema,
};
