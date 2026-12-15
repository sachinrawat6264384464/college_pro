export type MailTransportMode = 'console' | 'smtp';

export interface SendMailInput {
  to: string;
  subject: string;
  html: string;
  text: string;
  replyTo?: string;
  containsSensitiveToken?: boolean;
}

export interface NormalizedMailMessage extends SendMailInput {
  from: string;
}

export interface SendMailResult {
  delivered: boolean;
  transport: MailTransportMode;
  messageId?: string;
  errorMessage?: string;
}

export interface DevOutboxEntry {
  messageId: string;
  to: string;
  from: string;
  subject: string;
  text: string;
  html: string;
  sentAt: string;
}

export interface PasswordResetEmailPayload {
  to: string;
  recipientName: string;
  resetToken: string;
  expiresInMinutes: number;
}

export interface WorkflowNotificationEmailPayload {
  to: string;
  recipientName: string;
  title: string;
  message: string;
  actionPath?: string;
  statusLabel?: string;
}

export interface StudentOnboardingCredentialsEmailPayload {
  to: string;
  studentName: string;
  institutionName: string;
  enrollmentNumber: string;
  temporaryPassword: string;
  departmentName?: string;
  branchName?: string;
  academicYearLabel?: string;
  sectionName?: string;
  semesterLabel?: string;
}

export const MAIL_TRANSPORT_ADAPTER = Symbol('MAIL_TRANSPORT_ADAPTER');

export interface MailTransportAdapter {
  readonly mode: MailTransportMode;
  send(message: NormalizedMailMessage): Promise<SendMailResult>;
  getDevOutbox?(): DevOutboxEntry[];
  clearDevOutbox?(): void;
}
