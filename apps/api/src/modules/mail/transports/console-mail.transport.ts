import { Logger } from '@nestjs/common';
import nodemailer from 'nodemailer';
import type {
  DevOutboxEntry,
  MailTransportAdapter,
  NormalizedMailMessage,
  SendMailResult,
} from '../mail.types';

const MAX_DEV_OUTBOX_SIZE = 50;

/**
 * Development & test mail transport using Nodemailer jsonTransport.
 * Captures rendered emails in a bounded in-memory outbox (non-production only)
 * and logs metadata without exposing sensitive reset tokens.
 */
export class ConsoleMailTransport implements MailTransportAdapter {
  public readonly mode = 'console' as const;
  private readonly logger = new Logger(ConsoleMailTransport.name);
  private readonly transporter = nodemailer.createTransport({ jsonTransport: true });
  private readonly devOutbox: DevOutboxEntry[] = [];

  constructor(private readonly nodeEnv: string) {
    if (this.nodeEnv === 'production') {
      this.logger.warn(
        'ConsoleMailTransport is active in production mode; configure MAIL_TRANSPORT=smtp for real delivery.',
      );
    }
  }

  async send(message: NormalizedMailMessage): Promise<SendMailResult> {
    const info = await this.transporter.sendMail({
      from: message.from,
      to: message.to,
      replyTo: message.replyTo,
      subject: message.subject,
      text: message.text,
      html: message.html,
    });

    if (this.nodeEnv !== 'production') {
      this.devOutbox.push({
        messageId: info.messageId,
        to: message.to,
        from: message.from,
        subject: message.subject,
        text: message.text,
        html: message.html,
        sentAt: new Date().toISOString(),
      });
      if (this.devOutbox.length > MAX_DEV_OUTBOX_SIZE) {
        this.devOutbox.shift();
      }
    }

    const tokenNote = message.containsSensitiveToken ? ' [body omitted: contains sensitive token]' : '';
    this.logger.log(
      `[DEV MAIL] to=${message.to} subject="${message.subject}" messageId=${info.messageId}${tokenNote}`,
    );

    return {
      delivered: true,
      transport: this.mode,
      messageId: info.messageId,
    };
  }

  getDevOutbox(): DevOutboxEntry[] {
    if (this.nodeEnv === 'production') {
      return [];
    }
    return [...this.devOutbox];
  }

  clearDevOutbox(): void {
    this.devOutbox.length = 0;
  }
}
