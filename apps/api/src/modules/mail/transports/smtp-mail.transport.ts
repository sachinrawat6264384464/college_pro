import { Logger } from '@nestjs/common';
import nodemailer, { type Transporter } from 'nodemailer';
import type { MailTransportAdapter, NormalizedMailMessage, SendMailResult } from '../mail.types';

export interface SmtpTransportConfig {
  host: string;
  port: number;
  secure: boolean;
  user?: string;
  pass?: string;
}

export class SmtpMailTransport implements MailTransportAdapter {
  public readonly mode = 'smtp' as const;
  private readonly logger = new Logger(SmtpMailTransport.name);
  private readonly transporter: Transporter;

  constructor(config: SmtpTransportConfig, transporterOverride?: Transporter) {
    this.transporter =
      transporterOverride ??
      nodemailer.createTransport({
        host: config.host,
        port: config.port,
        secure: config.secure,
        ...(config.user && config.pass
          ? {
              auth: {
                user: config.user,
                pass: config.pass,
              },
            }
          : {}),
      });
  }

  async send(message: NormalizedMailMessage): Promise<SendMailResult> {
    try {
      const info = await this.transporter.sendMail({
        from: message.from,
        to: message.to,
        replyTo: message.replyTo,
        subject: message.subject,
        text: message.text,
        html: message.html,
      });

      return {
        delivered: true,
        transport: this.mode,
        messageId: info.messageId,
      };
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : 'Unknown SMTP transport error';
      this.logger.error(`SMTP delivery failed for recipient=${message.to}: ${errorMessage}`);
      return {
        delivered: false,
        transport: this.mode,
        errorMessage,
      };
    }
  }
}
