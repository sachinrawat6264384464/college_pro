import { Injectable, Logger } from '@nestjs/common';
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
export class NotificationOutboxService {
  private readonly logger = new Logger(NotificationOutboxService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly mailService: MailService,
  ) {}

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
    now: Date = new Date(),
  ): Promise<OutboxRunSummary> {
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
      const nextAttempt = entry.attemptCount + 1;
      const leaseUntil = new Date(now.getTime() + 60_000);
      const claimed = await this.prisma.notificationLog.updateMany({
        where: {
          id: entry.id,
          status: entry.status,
          attemptCount: entry.attemptCount,
          OR: [{ nextRetryAt: null }, { nextRetryAt: { lte: now } }],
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

      if (!entry.recipientEmail) {
        failed += 1;
        await this.prisma.notificationLog.update({
          where: { id: entry.id },
          data: {
            status: NotificationDeliveryStatus.FAILED,
            errorMessage: 'Recipient email address is missing',
            nextRetryAt: null,
          },
        });
        continue;
      }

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
              sentAt: now,
              errorMessage: null,
              nextRetryAt: null,
            },
          });
        } else {
          failed += 1;
          const retryAt =
            nextAttempt >= MAX_EMAIL_DELIVERY_ATTEMPTS
              ? null
              : new Date(now.getTime() + computeEmailRetryBackoffMs(nextAttempt));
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
            : new Date(now.getTime() + computeEmailRetryBackoffMs(nextAttempt));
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
