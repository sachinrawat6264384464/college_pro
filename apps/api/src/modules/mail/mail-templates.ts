import type {
  PasswordResetEmailPayload,
  StudentOnboardingCredentialsEmailPayload,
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

export function buildStudentOnboardingCredentialsEmail(
  payload: StudentOnboardingCredentialsEmailPayload,
  webBaseUrl: string,
): { subject: string; text: string; html: string } {
  const loginUrl = `${normalizeBaseUrl(webBaseUrl)}/login`;
  const safeInstitution = escapeHtml(payload.institutionName);
  const safeStudentName = escapeHtml(payload.studentName);
  const safeEnrollment = escapeHtml(payload.enrollmentNumber);
  const safeEmail = escapeHtml(payload.to);
  const safePassword = escapeHtml(payload.temporaryPassword);
  const safeLoginUrl = escapeHtml(loginUrl);

  const scopeParts = [
    payload.departmentName,
    payload.branchName,
    payload.academicYearLabel,
    payload.sectionName ? `Section ${payload.sectionName}` : undefined,
    payload.semesterLabel,
  ].filter((part): part is string => Boolean(part));
  const cohortSummary = scopeParts.join(' • ');
  const safeCohortSummary = escapeHtml(cohortSummary);

  const subject = `[${payload.institutionName}] Student Portal Login Credentials (${payload.enrollmentNumber})`;

  const text = [
    `Hello ${payload.studentName},`,
    '',
    `Your student account on the ${payload.institutionName} College Management Portal is ready.`,
    ...(cohortSummary ? [`Academic Cohort: ${cohortSummary}`] : []),
    '',
    '--- LOGIN CREDENTIALS ---',
    `Portal URL: ${loginUrl}`,
    `Username (Enrollment Number): ${payload.enrollmentNumber}`,
    `Registered Email (also accepted): ${payload.to}`,
    `Temporary Password: ${payload.temporaryPassword}`,
    '-------------------------',
    '',
    'Step-by-Step Instructions:',
    `1. Open ${loginUrl} in your browser.`,
    `2. Enter your Enrollment Number (${payload.enrollmentNumber}) or registered email in the sign-in field, along with your Temporary Password above.`,
    '3. After signing in, open Profile & Settings -> Security and change your temporary password immediately.',
    '4. Use My Achievements to submit event details and upload certificates before semester deadlines.',
    '',
    'Keep your credentials confidential and do not share your password with anyone.',
  ].join('\n');

  const html = `
<!DOCTYPE html>
<html lang="en">
  <body style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Arial, sans-serif; background-color: #f8fafc; color: #0f172a; line-height: 1.55; margin: 0; padding: 24px;">
    <div style="max-width: 600px; margin: 0 auto; background-color: #ffffff; border: 1px solid #e2e8f0; border-radius: 12px; overflow: hidden;">
      <div style="background-color: #111214; color: #ffffff; padding: 20px 24px;">
        <p style="margin: 0; font-size: 11px; letter-spacing: 0.08em; text-transform: uppercase; color: #b7ff00; font-weight: 700;">
          ${safeInstitution}
        </p>
        <h2 style="margin: 6px 0 0; font-size: 20px; font-weight: 700; color: #ffffff;">
          Your Student Portal Credentials
        </h2>
      </div>
      <div style="padding: 24px;">
        <p style="margin-top: 0;">Hello <strong>${safeStudentName}</strong>,</p>
        <p style="color: #334155;">
          Your coordinator has activated your student portal credentials for submitting achievements, uploading certificates, and tracking approvals.
        </p>
        ${
          safeCohortSummary
            ? `<p style="background-color: #f1f5f9; border-radius: 6px; padding: 8px 12px; font-size: 13px; color: #1e293b;"><strong>Academic Scope:</strong> ${safeCohortSummary}</p>`
            : ''
        }
        <div style="background-color: #f8fafc; border: 1px solid #cbd5e1; border-radius: 8px; padding: 16px; margin: 20px 0;">
          <p style="margin: 0 0 10px; font-size: 12px; font-weight: 700; text-transform: uppercase; letter-spacing: 0.05em; color: #475569;">
            Account Credentials
          </p>
          <table style="width: 100%; border-collapse: collapse; font-size: 14px;">
            <tr>
              <td style="padding: 6px 0; color: #64748b; width: 45%;">Username (Enrollment #):</td>
              <td style="padding: 6px 0; font-family: monospace; font-weight: 700; color: #0f172a;">${safeEnrollment}</td>
            </tr>
            <tr>
              <td style="padding: 6px 0; color: #64748b;">Registered Email:</td>
              <td style="padding: 6px 0; font-weight: 500; color: #0f172a;">${safeEmail}</td>
            </tr>
            <tr>
              <td style="padding: 6px 0; color: #64748b;">Temporary Password:</td>
              <td style="padding: 6px 0; font-family: monospace; font-weight: 700; color: #0f172a; background-color: #ecfccb; padding-left: 8px; border-radius: 4px;">${safePassword}</td>
            </tr>
          </table>
        </div>
        <p style="margin: 22px 0;">
          <a href="${safeLoginUrl}" style="display: inline-block; background-color: #111214; color: #b7ff00; text-decoration: none; padding: 11px 22px; border-radius: 8px; font-weight: 700; font-size: 14px;">
            Sign In to Student Portal &rarr;
          </a>
        </p>
        <h3 style="font-size: 14px; margin: 20px 0 8px; color: #0f172a;">Instructions Before You Start</h3>
        <ol style="margin: 0; padding-left: 18px; color: #334155; font-size: 13px;">
          <li style="margin-bottom: 6px;">Visit <a href="${safeLoginUrl}" style="color: #0f172a;">${safeLoginUrl}</a>.</li>
          <li style="margin-bottom: 6px;">Sign in using your Enrollment Number (<strong>${safeEnrollment}</strong>) or email address along with your temporary password above.</li>
          <li style="margin-bottom: 6px;">Open <strong>Profile &amp; Settings &rarr; Security</strong> after your first login and set a new personal password.</li>
          <li>Keep your login details private and submit your achievement certificates before the active semester deadline.</li>
        </ol>
      </div>
    </div>
  </body>
</html>`.trim();

  return { subject, text, html };
}
