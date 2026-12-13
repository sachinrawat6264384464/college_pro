import { ForbiddenException } from '@nestjs/common';
import { RoleCode } from '@cms/shared';
import type { AuthenticatedUser } from '../../core/auth/auth-context.interface';
import { PrismaService } from '../../core/prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import { NotificationDispatcherService } from './notification-dispatcher.service';
import { DEFAULT_NOTIFICATION_PREFERENCES } from './notification-policy.util';
import { NotificationsService } from './notifications.service';

describe('NotificationsService', () => {
  const actor: AuthenticatedUser = {
    userId: 'user-1',
    institutionId: 'inst-1',
    email: 'stu1@college.edu',
    sessionId: 'sess-1',
    roles: [RoleCode.STUDENT],
  };

  let prisma: {
    notificationRecipient: {
      findMany: jest.Mock;
      count: jest.Mock;
      findFirst: jest.Mock;
      update: jest.Mock;
      updateMany: jest.Mock;
    };
    userNotificationPreference: {
      findUnique: jest.Mock;
      upsert: jest.Mock;
    };
    $transaction: jest.Mock;
  };
  let auditService: { record: jest.Mock };
  let dispatcher: { dispatchUpcomingDeadlineReminders: jest.Mock };
  let service: NotificationsService;

  beforeEach(() => {
    prisma = {
      notificationRecipient: {
        findMany: jest.fn(),
        count: jest.fn(),
        findFirst: jest.fn(),
        update: jest.fn(),
        updateMany: jest.fn(),
      },
      userNotificationPreference: {
        findUnique: jest.fn(),
        upsert: jest.fn(),
      },
      $transaction: jest.fn((cb: (tx: unknown) => Promise<unknown>) => cb(prisma)),
    };
    auditService = { record: jest.fn().mockResolvedValue(undefined) };
    dispatcher = { dispatchUpcomingDeadlineReminders: jest.fn() };

    service = new NotificationsService(
      prisma as unknown as PrismaService,
      auditService as unknown as AuditService,
      dispatcher as unknown as NotificationDispatcherService,
    );
  });

  it('denies access with 403 when attempting to read or delete another user notification', async () => {
    prisma.notificationRecipient.findFirst
      .mockResolvedValueOnce(null) // owned lookup
      .mockResolvedValueOnce({ id: 'rec-foreign', userId: 'other-user' }); // foreign lookup

    await expect(service.markAsRead(actor, 'rec-foreign')).rejects.toThrow(ForbiddenException);

    prisma.notificationRecipient.findFirst
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce({ id: 'rec-foreign', userId: 'other-user' });
    await expect(service.deleteMyNotification(actor, 'rec-foreign')).rejects.toThrow(
      ForbiddenException,
    );
  });

  it('returns unread count and marks all unread notifications as read for current user only', async () => {
    prisma.notificationRecipient.count.mockResolvedValue(4);
    expect(await service.getUnreadCount(actor)).toEqual({ unreadCount: 4 });

    prisma.notificationRecipient.updateMany.mockResolvedValue({ count: 4 });
    expect(await service.markAllAsRead(actor)).toEqual({ updatedCount: 4 });
    expect(prisma.notificationRecipient.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({ userId: actor.userId, isRead: false }),
      }),
    );
  });

  it('returns sensible default preferences and audits self-only updates', async () => {
    prisma.userNotificationPreference.findUnique.mockResolvedValue(null);
    const defaults = await service.getMyPreferences(actor);
    expect(defaults).toMatchObject({
      ...DEFAULT_NOTIFICATION_PREFERENCES,
      isDefault: true,
    });

    prisma.userNotificationPreference.upsert.mockResolvedValue({
      id: 'pref-1',
      institutionId: actor.institutionId,
      userId: actor.userId,
      inAppEnabled: true,
      emailEnabled: false,
      announcementEmailEnabled: false,
      deadlineRemindersEnabled: true,
      updatedAt: new Date(),
    });

    const updated = await service.updateMyPreferences(
      actor,
      { emailEnabled: false, announcementEmailEnabled: false },
      {},
    );
    expect(updated.emailEnabled).toBe(false);
    expect(auditService.record).toHaveBeenCalledWith(
      expect.objectContaining({
        action: 'NOTIFICATION_PREFERENCES_UPDATED',
        actorId: actor.userId,
      }),
      prisma,
    );
  });
});
