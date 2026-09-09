import nodemailer from 'nodemailer';
import { logger } from '../utils/logger.js';

let transporterInstance = null;
let etherealTestAccount = null;

/**
 * Initializes and caches the Nodemailer transporter instance.
 * Automatically falls back to Ethereal Mail if no SMTP credentials are provided.
 */
export async function initializeTransporter() {
  if (transporterInstance) {
    return transporterInstance;
  }

  const {
    SMTP_HOST,
    SMTP_PORT,
    SMTP_USER,
    SMTP_PASS,
    SMTP_SECURE,
  } = process.env;

  const hasExplicitSmtp = Boolean(SMTP_HOST && SMTP_USER && SMTP_PASS);

  if (hasExplicitSmtp) {
    logger.info({ host: SMTP_HOST, port: SMTP_PORT || 587 }, 'Configuring SMTP transporter with provided credentials');
    transporterInstance = nodemailer.createTransport({
      host: SMTP_HOST,
      port: parseInt(SMTP_PORT || '587', 10),
      secure: SMTP_SECURE === 'true' || SMTP_PORT === '465',
      auth: {
        user: SMTP_USER,
        pass: SMTP_PASS,
      },
      pool: true,
      maxConnections: 5,
      maxMessages: 100,
    });
  } else {
    logger.warn('No custom SMTP credentials provided. Creating ephemeral Ethereal test account...');
    try {
      etherealTestAccount = await nodemailer.createTestAccount();
      logger.info(
        { user: etherealTestAccount.user, webUrl: 'https://ethereal.email' },
        'Ethereal test account created successfully'
      );

      transporterInstance = nodemailer.createTransport({
        host: etherealTestAccount.smtp.host,
        port: etherealTestAccount.smtp.port,
        secure: etherealTestAccount.smtp.secure,
        auth: {
          user: etherealTestAccount.user,
          pass: etherealTestAccount.pass,
        },
      });
    } catch (err) {
      logger.error({ err }, 'Failed to create Ethereal test account. Initializing JSON transporter fallback');
      transporterInstance = nodemailer.createTransport({
        jsonTransport: true,
      });
    }
  }

  try {
    await transporterInstance.verify();
    logger.info('Nodemailer transporter verified and ready to transmit emails');
  } catch (err) {
    logger.warn({ err: err.message }, 'Nodemailer transporter verification warning');
  }

  return transporterInstance;
}

/**
 * Retrieves the active transporter instance, initializing if needed.
 */
export async function getTransporter() {
  if (!transporterInstance) {
    return await initializeTransporter();
  }
  return transporterInstance;
}

/**
 * Returns preview URL generator for Ethereal test emails.
 */
export function getPreviewUrl(info) {
  return nodemailer.getTestMessageUrl(info) || null;
}

/**
 * Returns email configuration status for health checks.
 */
export function getEmailConfigStatus() {
  return {
    isConfigured: Boolean(transporterInstance),
    isEthereal: Boolean(etherealTestAccount),
    etherealUser: etherealTestAccount ? etherealTestAccount.user : null,
    defaultFrom: process.env.SMTP_FROM || 'Notification Service <noreply@example.com>',
  };
}

export default {
  initializeTransporter,
  getTransporter,
  getPreviewUrl,
  getEmailConfigStatus,
};
