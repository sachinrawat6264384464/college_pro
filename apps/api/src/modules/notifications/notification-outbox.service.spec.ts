import { ConfigService } from '@nestjs/config';
import { NotificationChannel, NotificationDeliveryStatus } from '@cms/shared';
import { PrismaService } from '../../core/prisma/prisma.service';
import { MailService } from '../mail/mail.service';
import { NotificationOutboxService } from './notification-outbox.service';

describe('NotificationOutboxService', () => {
  let prisma: {
    notificationLog: {
      findMany: jest.Mock;
      updateMany: jest.Mock;
      update: jest.Mock;
    };
  };
  let mailService: { sendWorkflowNotificationEmail: jest.Mock };
  let outbox: NotificationOutboxService;

  beforeEach(() => {
    prisma = {
      notificationLog: {
        findMany: jest.fn(),
        updateMany: jest.fn(),
        update: jest.fn().mockResolvedValue({}),
      },
    };
    mailService = {
      sendWorkflowNotificationEmail: jest.fn(),
    };

    outbox = new NotificationOutboxService(
      prisma as unknown as PrismaService,
      mailService as unknown as MailService,
      new ConfigService({ NODE_ENV: 'test' }),
    );
  });

  it('delivers queued email logs cleanly and marks status SENT', async () => {
    prisma.notificationLog.findMany.mockResolvedValue([
      {
        id: 'log-1',
        notificationId: 'notif-1',
        channel: NotificationChannel.EMAIL,
        recipientEmail: 'stu@college.edu',
        status: NotificationDeliveryStatus.PENDING,
        attemptCount: 0,
        payloadJson: {
          recipientName: 'Student A',
          title: 'Achievement Approved',
          message: 'Congratulations',
          actionPath: '/achievements/submissions/sub-1',
          statusLabel: 'APPROVED',
        },
      },
    ]);
    prisma.notificationLog.updateMany.mockResolvedValue({ count: 1 });
    mailService.sendWorkflowNotificationEmail.mockResolvedValue({
      delivered: true,
      transport: 'console',
      messageId: 'msg-1',
    });

    const summary = await outbox.processPendingEmails('notif-1');
    expect(summary).toEqual({ processed: 1, sent: 1, failed: 0 });
    expect(prisma.notificationLog.update).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: 'log-1' },
        data: expect.objectContaining({
          status: NotificationDeliveryStatus.SENT,
          nextRetryAt: null,
        }),
      }),
    );
  });

  it('handles SMTP delivery failure gracefully with retry backoff without throwing', async () => {
    prisma.notificationLog.findMany.mockResolvedValue([
      {
        id: 'log-2',
        notificationId: 'notif-2',
        channel: NotificationChannel.EMAIL,
        recipientEmail: 'stu@college.edu',
        status: NotificationDeliveryStatus.PENDING,
        attemptCount: 0,
        payloadJson: { recipientName: 'Student', title: 'Alert', message: 'Check portal' },
      },
    ]);
    prisma.notificationLog.updateMany.mockResolvedValue({ count: 1 });
    mailService.sendWorkflowNotificationEmail.mockResolvedValue({
      delivered: false,
      transport: 'smtp',
      errorMessage: '421 Temporary SMTP failure',
    });

    const summary = await outbox.flushNotification('notif-2');
    expect(summary).toEqual({ processed: 1, sent: 0, failed: 1 });
    expect(prisma.notificationLog.update).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: 'log-2' },
        data: expect.objectContaining({
          status: NotificationDeliveryStatus.FAILED,
          errorMessage: '421 Temporary SMTP failure',
          nextRetryAt: expect.any(Date),
        }),
      }),
    );
  });

  it('skips sending duplicate emails if another worker already leased the row', async () => {
    prisma.notificationLog.findMany.mockResolvedValue([
      {
        id: 'log-3',
        channel: NotificationChannel.EMAIL,
        recipientEmail: 'stu@college.edu',
        status: NotificationDeliveryStatus.PENDING,
        attemptCount: 0,
        payloadJson: {},
      },
    ]);
    prisma.notificationLog.updateMany.mockResolvedValue({ count: 0 });

    const summary = await outbox.processPendingEmails();
    expect(summary).toEqual({ processed: 0, sent: 0, failed: 0 });
    expect(mailService.sendWorkflowNotificationEmail).not.toHaveBeenCalled();
  });
});
