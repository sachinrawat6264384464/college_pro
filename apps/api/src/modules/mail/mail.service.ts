import { Inject, Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  buildPasswordResetEmail,
  buildStudentOnboardingCredentialsEmail,
  buildWorkflowNotificationEmail,
} from './mail-templates';
import {
  type DevOutboxEntry,
  MAIL_TRANSPORT_ADAPTER,
  type MailTransportAdapter,
  type PasswordResetEmailPayload,
  type SendMailInput,
  type SendMailResult,
  type StudentOnboardingCredentialsEmailPayload,
  type WorkflowNotificationEmailPayload,
} from './mail.types';

@Injectable()
export class MailService {
  private readonly fromAddress: string;
  private readonly webBaseUrl: string;

  constructor(
    @Inject(MAIL_TRANSPORT_ADAPTER)
    private readonly transport: MailTransportAdapter,
    configService: ConfigService,
  ) {
    this.fromAddress = configService.get<string>('SMTP_FROM', 'no-reply@college.edu');
    this.webBaseUrl = configService.get<string>('APP_WEB_URL', 'http://localhost:3000');
  }

  async sendMail(input: SendMailInput): Promise<SendMailResult> {
    return this.transport.send({
      ...input,
      from: this.fromAddress,
    });
  }

  async sendPasswordResetEmail(payload: PasswordResetEmailPayload): Promise<SendMailResult> {
    const rendered = buildPasswordResetEmail(payload, this.webBaseUrl);
    return this.sendMail({
      to: payload.to,
      subject: rendered.subject,
      text: rendered.text,
      html: rendered.html,
      containsSensitiveToken: true,
    });
  }

  async sendWorkflowNotificationEmail(
    payload: WorkflowNotificationEmailPayload,
  ): Promise<SendMailResult> {
    const rendered = buildWorkflowNotificationEmail(payload, this.webBaseUrl);
    return this.sendMail({
      to: payload.to,
      subject: rendered.subject,
      text: rendered.text,
      html: rendered.html,
    });
  }

  async sendStudentOnboardingCredentialsEmail(
    payload: StudentOnboardingCredentialsEmailPayload,
  ): Promise<SendMailResult> {
    const rendered = buildStudentOnboardingCredentialsEmail(payload, this.webBaseUrl);
    return this.sendMail({
      to: payload.to,
      subject: rendered.subject,
      text: rendered.text,
      html: rendered.html,
      containsSensitiveToken: true,
    });
  }

  getDevOutbox(): DevOutboxEntry[] {
    return this.transport.getDevOutbox ? this.transport.getDevOutbox() : [];
  }

  clearDevOutbox(): void {
    this.transport.clearDevOutbox?.();
  }
}
