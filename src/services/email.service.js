import { getTransporter, getPreviewUrl } from '../config/email.js';
import { logger } from '../utils/logger.js';

/**
 * Escapes HTML characters for safe template rendering.
 */
function escapeHtml(text) {
  if (typeof text !== 'string') return '';
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;');
}

/**
 * Base email layout wrapper ensuring consistent typography, branding, and mobile responsiveness.
 */
function wrapInLayout(title, contentHtml) {
  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>${escapeHtml(title)}</title>
  <style>
    body { margin: 0; padding: 0; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif; background-color: #f4f5f7; color: #1e293b; line-height: 1.6; }
    .container { max-width: 600px; margin: 30px auto; background: #ffffff; border-radius: 8px; border: 1px solid #e2e8f0; overflow: hidden; box-shadow: 0 4px 6px -1px rgba(0,0,0,0.05); }
    .header { background: #0f172a; color: #ffffff; padding: 24px 32px; text-align: left; }
    .header h1 { margin: 0; font-size: 20px; font-weight: 600; letter-spacing: -0.025em; }
    .body-content { padding: 32px; font-size: 16px; color: #334155; }
    .footer { background: #f8fafc; border-top: 1px solid #e2e8f0; padding: 20px 32px; text-align: center; font-size: 13px; color: #64748b; }
    .btn { display: inline-block; background-color: #2563eb; color: #ffffff !important; padding: 12px 24px; font-weight: 600; border-radius: 6px; text-decoration: none; margin-top: 16px; }
    .btn:hover { background-color: #1d4ed8; }
    .badge { display: inline-block; padding: 4px 10px; border-radius: 4px; font-size: 12px; font-weight: 700; text-transform: uppercase; }
    .badge-alert { background: #fee2e2; color: #991b1b; }
    .badge-info { background: #e0f2fe; color: #075985; }
    .code-box { background: #f1f5f9; border: 1px solid #cbd5e1; border-radius: 6px; padding: 16px; font-family: 'Courier New', Courier, monospace; font-size: 18px; font-weight: 700; text-align: center; letter-spacing: 4px; color: #0f172a; margin: 20px 0; }
  </style>
</head>
<body>
  <div class="container">
    <div class="header">
      <h1>Notification Service</h1>
    </div>
    <div class="body-content">
      ${contentHtml}
    </div>
    <div class="footer">
      <p style="margin: 0 0 8px 0;">This is an automated notification from Job Queue &amp; Email Service.</p>
      <p style="margin: 0;">&copy; ${new Date().getFullYear()} All rights reserved.</p>
    </div>
  </div>
</body>
</html>`;
}

/**
 * Template generators for different notification categories.
 */
export const emailTemplates = {
  welcome: ({ name = 'there', actionUrl = '#' }) => {
    const title = 'Welcome to Our Platform';
    const innerHtml = `
      <h2 style="margin-top: 0; color: #0f172a; font-size: 22px;">Welcome, ${escapeHtml(name)}!</h2>
      <p>Thank you for joining our platform. Your account is fully active and ready to deliver blazing-fast asynchronous jobs and notifications.</p>
      <p>Click the button below to get started exploring your developer dashboard:</p>
      <p style="text-align: center; margin: 30px 0;">
        <a href="${escapeHtml(actionUrl)}" class="btn" target="_blank" rel="noopener noreferrer">Access Dashboard</a>
      </p>
      <p style="font-size: 14px; color: #64748b;">If you did not initiate this registration, please contact our security team immediately.</p>
    `;
    return {
      subject: 'Welcome to Our Platform!',
      html: wrapInLayout(title, innerHtml),
      text: `Welcome, ${name}!\n\nThank you for joining. Visit your dashboard here: ${actionUrl}`,
    };
  },

  password_reset: ({ name = 'User', resetCode, resetUrl = '#' }) => {
    const title = 'Password Reset Request';
    const innerHtml = `
      <h2 style="margin-top: 0; color: #0f172a; font-size: 22px;">Password Reset Request</h2>
      <p>Hello ${escapeHtml(name)},</p>
      <p>We received a request to reset your password. Use the single-use verification code below:</p>
      <div class="code-box">${escapeHtml(resetCode || '123456')}</div>
      <p>Or click the secure reset link below to update your password credentials:</p>
      <p style="text-align: center; margin: 25px 0;">
        <a href="${escapeHtml(resetUrl)}" class="btn" target="_blank" rel="noopener noreferrer">Reset Password</a>
      </p>
      <p style="font-size: 13px; color: #94a3b8;">This code will expire in 15 minutes. If you did not request this, you can safely ignore this email.</p>
    `;
    return {
      subject: 'Security Alert: Password Reset Request',
      html: wrapInLayout(title, innerHtml),
      text: `Hello ${name},\n\nYour password reset code is: ${resetCode}\nOr reset here: ${resetUrl}`,
    };
  },

  alert: ({ title = 'System Alert', message = '', severity = 'HIGH', details = {} }) => {
    const innerHtml = `
      <p><span class="badge badge-alert">${escapeHtml(severity)} PRIORITY ALERT</span></p>
      <h2 style="margin-top: 12px; color: #991b1b; font-size: 22px;">${escapeHtml(title)}</h2>
      <p style="font-size: 16px;">${escapeHtml(message)}</p>
      ${
        Object.keys(details).length > 0
          ? `<div style="background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 6px; padding: 16px; margin: 20px 0;">
               <h4 style="margin: 0 0 10px 0; font-size: 14px; text-transform: uppercase; color: #475569;">Incident Metadata</h4>
               <pre style="margin: 0; font-size: 13px; white-space: pre-wrap; font-family: monospace;">${escapeHtml(
                 JSON.stringify(details, null, 2)
               )}</pre>
             </div>`
          : ''
      }
      <p style="font-size: 13px; color: #64748b;">Automated monitoring notification generated at ${new Date().toISOString()}.</p>
    `;
    return {
      subject: `[ALERT: ${severity}] ${title}`,
      html: wrapInLayout(title, innerHtml),
      text: `ALERT [${severity}]: ${title}\n\n${message}\n\nDetails: ${JSON.stringify(details, null, 2)}`,
    };
  },

  transactional: ({ orderId = 'N/A', amount = '$0.00', items = [], customerName = 'Customer' }) => {
    const title = `Order Confirmation #${orderId}`;
    const itemsHtml = Array.isArray(items) && items.length > 0
      ? `<table style="width: 100%; border-collapse: collapse; margin: 20px 0;">
          <thead>
            <tr style="border-bottom: 2px solid #e2e8f0; text-align: left; font-size: 13px; color: #64748b;">
              <th style="padding: 8px;">Item</th>
              <th style="padding: 8px; text-align: right;">Price</th>
            </tr>
          </thead>
          <tbody>
            ${items
              .map(
                (item) => `
                <tr style="border-bottom: 1px solid #f1f5f9;">
                  <td style="padding: 10px 8px;">${escapeHtml(item.name || 'Item')}</td>
                  <td style="padding: 10px 8px; text-align: right; font-weight: 600;">${escapeHtml(item.price || '')}</td>
                </tr>`
              )
              .join('')}
          </tbody>
        </table>`
      : '';

    const innerHtml = `
      <p><span class="badge badge-info">TRANSACTION RECEIPT</span></p>
      <h2 style="margin-top: 12px; color: #0f172a; font-size: 22px;">Thank you for your order, ${escapeHtml(customerName)}!</h2>
      <p>We've received your transaction. Your order reference ID is <strong>#${escapeHtml(orderId)}</strong>.</p>
      ${itemsHtml}
      <p style="font-size: 18px; font-weight: 700; text-align: right; margin: 20px 0; color: #0f172a;">Total: ${escapeHtml(amount)}</p>
    `;
    return {
      subject: `Order Confirmation #${orderId}`,
      html: wrapInLayout(title, innerHtml),
      text: `Order Confirmation #${orderId}\nTotal: ${amount}`,
    };
  },

  custom: ({ subject, body, html }) => {
    const contentHtml = html || `<p style="white-space: pre-line;">${escapeHtml(body || '')}</p>`;
    return {
      subject: subject || 'Notification',
      html: wrapInLayout(subject || 'Notification', contentHtml),
      text: body || 'Notification message',
    };
  },
};

/**
 * Sends notification email via Nodemailer.
 * Renders templates dynamically and handles fallback Ethereal preview URLs.
 */
export async function sendNotificationEmail({ recipient, subject, template = 'custom', content = {}, data = {} }) {
  const transporter = await getTransporter();

  let rendered = { subject, text: content.body || '', html: content.html || '' };

  if (emailTemplates[template]) {
    const templateRenderer = emailTemplates[template];
    const templateArgs = { subject, ...content, ...data };
    rendered = templateRenderer(templateArgs);
  } else {
    rendered = emailTemplates.custom({ subject, ...content, ...data });
  }

  const mailOptions = {
    from: process.env.SMTP_FROM || '"Job Queue Service" <notifications@example.com>',
    to: recipient,
    subject: subject || rendered.subject,
    text: rendered.text,
    html: rendered.html,
  };

  logger.info({ recipient, subject: mailOptions.subject, template }, 'Dispatching email via Nodemailer');

  const info = await transporter.sendMail(mailOptions);
  const previewUrl = getPreviewUrl(info);

  if (previewUrl) {
    logger.info({ previewUrl, messageId: info.messageId }, 'Ethereal email preview generated');
  } else {
    logger.info({ messageId: info.messageId }, 'Email successfully handed off to SMTP server');
  }

  return {
    messageId: info.messageId,
    previewUrl,
    response: info.response || 'Delivered',
  };
}

export default {
  emailTemplates,
  sendNotificationEmail,
};
