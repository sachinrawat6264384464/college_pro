import {
  Injectable,
  Logger,
  OnModuleDestroy,
  OnModuleInit,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { NotificationChannel, NotificationDeliveryStatus } from '@cms/shared';
import { PrismaService } from '../../core/prisma/prisma.service';
import { MailService } from '../mail/mail.service';
import {
  computeEmailRetryBackoffMs,
  MAX_EMAIL_DELIVERY_ATTEMPTS,
} from './notification-policy.util';

export interface OutboxEmailPayload {
  recipientName: string;
  title: string;
  message: string;
  actionPath?: string;
  statusLabel?: string;
}

export interface OutboxRunSummary {
  processed: number;
  sent: number;
  failed: number;
}

@Injectable()
export class NotificationOutboxService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(NotificationOutboxService.name);
  private workerTimer?: NodeJS.Timeout;

  constructor(
    private readonly prisma: PrismaService,
    private readonly mailService: MailService,
    private readonly configService: ConfigService,
  ) {}

  onModuleInit(): void {
    const nodeEnv = this.configService.get<string>('NODE_ENV', 'development');
    const enableWorker = process.env.ENABLE_OUTBOX_WORKER === 'true';
    if (nodeEnv !== 'test' && enableWorker) {
      this.workerTimer = setInterval(() => {
        void this.processPendingEmails().catch((err) => {
          this.logger.warn(
            `Outbox worker tick failed: ${err instanceof Error ? err.message : 'Unknown error'}`,
          );
        });
      }, 60_000);
      this.workerTimer.unref();
    }
  }

  onModuleDestroy(): void {
    if (this.workerTimer) {
      clearInterval(this.workerTimer);
      this.workerTimer = undefined;
    }
  }

  async flushNotification(notificationId: string): Promise<OutboxRunSummary> {
    try {
      return await this.processPendingEmails(notificationId);
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Unknown error';
      this.logger.error(
        `Non-fatal outbox flush failure for notificationId=${notificationId}: ${message}`,
      );
      return { processed: 0, sent: 0, failed: 0 };
    }
  }

  async processPendingEmails(
    notificationId?: string,
    limit: number = 50,
  ): Promise<OutboxRunSummary> {
    const now = new Date();
    const candidates = await this.prisma.notificationLog.findMany({
      where: {
        channel: NotificationChannel.EMAIL,
        status: {
          in: [NotificationDeliveryStatus.PENDING, NotificationDeliveryStatus.FAILED],
        },
        attemptCount: { lt: MAX_EMAIL_DELIVERY_ATTEMPTS },
        ...(notificationId ? { notificationId } : {}),
        OR: [{ nextRetryAt: null }, { nextRetryAt: { lte: now } }],
      },
      orderBy: { createdAt: 'asc' },
      take: limit,
    });

    let processed = 0;
    let sent = 0;
    let failed = 0;

    for (const entry of candidates) {
      if (!entry.recipientEmail) {
        continue;
      }

      const nextAttempt = entry.attemptCount + 1;
      const leaseUntil = new Date(Date.now() + 60_000);
      const claimed = await this.prisma.notificationLog.updateMany({
        where: {
          id: entry.id,
          status: entry.status,
          attemptCount: entry.attemptCount,
        },
        data: {
          attemptCount: nextAttempt,
          nextRetryAt: leaseUntil,
        },
      });

      if (claimed.count !== 1) {
        continue;
      }

      processed += 1;
      const payload = (entry.payloadJson ?? {}) as Partial<OutboxEmailPayload>;

      try {
        const result = await this.mailService.sendWorkflowNotificationEmail({
          to: entry.recipientEmail,
          recipientName: payload.recipientName || 'User',
          title: payload.title || 'College Portal Update',
          message: payload.message || 'You have a new update on the College Management System.',
          actionPath: payload.actionPath,
          statusLabel: payload.statusLabel,
        });

        if (result.delivered) {
          sent += 1;
          await this.prisma.notificationLog.update({
            where: { id: entry.id },
            data: {
              status: NotificationDeliveryStatus.SENT,
              sentAt: new Date(),
              errorMessage: null,
              nextRetryAt: null,
            },
          });
        } else {
          failed += 1;
          const retryAt =
            nextAttempt >= MAX_EMAIL_DELIVERY_ATTEMPTS
              ? null
              : new Date(Date.now() + computeEmailRetryBackoffMs(nextAttempt));
          await this.prisma.notificationLog.update({
            where: { id: entry.id },
            data: {
              status: NotificationDeliveryStatus.FAILED,
              errorMessage: (result.errorMessage ?? 'Email delivery failed').slice(0, 500),
              nextRetryAt: retryAt,
            },
          });
        }
      } catch (error) {
        failed += 1;
        const message = error instanceof Error ? error.message : 'Unexpected mail error';
        const retryAt =
          nextAttempt >= MAX_EMAIL_DELIVERY_ATTEMPTS
            ? null
            : new Date(Date.now() + computeEmailRetryBackoffMs(nextAttempt));
        await this.prisma.notificationLog.update({
          where: { id: entry.id },
          data: {
            status: NotificationDeliveryStatus.FAILED,
            errorMessage: message.slice(0, 500),
            nextRetryAt: retryAt,
          },
        });
      }
    }

    return { processed, sent, failed };
  }
}
