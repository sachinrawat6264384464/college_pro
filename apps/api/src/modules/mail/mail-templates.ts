import type {
  PasswordResetEmailPayload,
  WorkflowNotificationEmailPayload,
} from './mail.types';

export function escapeHtml(input: string): string {
  return input
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function normalizeBaseUrl(baseUrl: string): string {
  return baseUrl.replace(/\/+$/, '');
}

export function buildPasswordResetEmail(
  payload: PasswordResetEmailPayload,
  webBaseUrl: string,
): { subject: string; text: string; html: string } {
  const safeName = escapeHtml(payload.recipientName);
  const resetUrl = `${normalizeBaseUrl(webBaseUrl)}/reset-password?token=${encodeURIComponent(payload.resetToken)}`;
  const safeResetUrl = escapeHtml(resetUrl);

  const subject = 'Reset your College Management System password';
  const text = [
    `Hello ${payload.recipientName},`,
    '',
    'We received a request to reset your College Management System password.',
    `Use the link below within ${payload.expiresInMinutes} minutes to set a new password:`,
    resetUrl,
    '',
    'If you did not request this change, you can safely ignore this email.',
  ].join('\n');

  const html = `
<!DOCTYPE html>
<html lang="en">
  <body style="font-family: Arial, sans-serif; color: #0f172a; line-height: 1.5; margin: 0; padding: 24px;">
    <div style="max-width: 560px; margin: 0 auto; border: 1px solid #e2e8f0; border-radius: 8px; padding: 24px;">
      <h2 style="margin-top: 0; color: #1e293b;">Password Reset Request</h2>
      <p>Hello ${safeName},</p>
      <p>We received a request to reset your College Management System password. This link expires in <strong>${payload.expiresInMinutes} minutes</strong>.</p>
      <p style="margin: 24px 0;">
        <a href="${safeResetUrl}" style="display: inline-block; background-color: #1e293b; color: #ffffff; text-decoration: none; padding: 10px 18px; border-radius: 6px; font-weight: 600;">
          Reset Password
        </a>
      </p>
      <p style="font-size: 13px; color: #475569;">If the button does not work, copy and paste this URL into your browser:</p>
      <p style="font-size: 12px; color: #475569; word-break: break-all;">${safeResetUrl}</p>
      <p style="font-size: 13px; color: #64748b; margin-top: 24px;">If you did not request this change, you can safely ignore this email.</p>
    </div>
  </body>
</html>`.trim();

  return { subject, text, html };
}

export function buildWorkflowNotificationEmail(
  payload: WorkflowNotificationEmailPayload,
  webBaseUrl: string,
): { subject: string; text: string; html: string } {
  const safeName = escapeHtml(payload.recipientName);
  const safeTitle = escapeHtml(payload.title);
  const safeMessage = escapeHtml(payload.message);
  const safeBadge = payload.statusLabel ? escapeHtml(payload.statusLabel) : undefined;

  const normalizedPath = payload.actionPath
    ? `/${payload.actionPath.replace(/^\/+/, '')}`
    : undefined;
  const actionUrl = normalizedPath ? `${normalizeBaseUrl(webBaseUrl)}${normalizedPath}` : undefined;
  const safeActionUrl = actionUrl ? escapeHtml(actionUrl) : undefined;

  const subject = payload.statusLabel
    ? `[CMS] ${payload.title} (${payload.statusLabel})`
    : `[CMS] ${payload.title}`;

  const textLines = [
    `Hello ${payload.recipientName},`,
    '',
    payload.title,
    ...(payload.statusLabel ? [`Status: ${payload.statusLabel}`] : []),
    '',
    payload.message,
    ...(actionUrl ? ['', `View details: ${actionUrl}`] : []),
  ];

  const html = `
<!DOCTYPE html>
<html lang="en">
  <body style="font-family: Arial, sans-serif; color: #0f172a; line-height: 1.5; margin: 0; padding: 24px;">
    <div style="max-width: 560px; margin: 0 auto; border: 1px solid #e2e8f0; border-radius: 8px; padding: 24px;">
      <h2 style="margin-top: 0; color: #1e293b;">${safeTitle}</h2>
      ${safeBadge ? `<p style="display: inline-block; background: #f1f5f9; color: #1e293b; padding: 4px 10px; border-radius: 4px; font-size: 12px; font-weight: 600;">${safeBadge}</p>` : ''}
      <p>Hello ${safeName},</p>
      <p>${safeMessage}</p>
      ${
        safeActionUrl
          ? `<p style="margin: 24px 0;"><a href="${safeActionUrl}" style="display: inline-block; background-color: #1e293b; color: #ffffff; text-decoration: none; padding: 10px 18px; border-radius: 6px; font-weight: 600;">Open Portal</a></p>`
          : ''
      }
    </div>
  </body>
</html>`.trim();

  return {
    subject,
    text: textLines.join('\n'),
    html,
  };
}
