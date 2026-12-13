import {
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import type { AuthenticatedUser } from '../../core/auth/auth-context.interface';
import {
  buildPaginationMeta,
  getPaginationParams,
} from '../../core/dto/pagination-query.dto';
import { PrismaService } from '../../core/prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import type { RequestClientMeta } from '../auth/auth.types';
import {
  NotificationSortField,
  NotificationsQueryDto,
  UpdateNotificationPreferencesDto,
} from './dto/notifications.dto';
import { NotificationDispatcherService } from './notification-dispatcher.service';
import { DEFAULT_NOTIFICATION_PREFERENCES } from './notification-policy.util';

@Injectable()
export class NotificationsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly auditService: AuditService,
    private readonly dispatcher: NotificationDispatcherService,
  ) {}

  async listMyNotifications(actor: AuthenticatedUser, query: NotificationsQueryDto) {
    const { skip, take, page, limit, sortOrder } = getPaginationParams(query);
    const now = new Date();
    const search = query.search?.trim();

    const where: Prisma.NotificationRecipientWhereInput = {
      userId: actor.userId,
      deletedAt: null,
      ...(query.includeArchived ? {} : { archivedAt: null }),
      ...(query.isRead !== undefined ? { isRead: query.isRead } : {}),
      notification: {
        institutionId: actor.institutionId,
        ...(query.type ? { type: query.type } : {}),
        ...(query.priority ? { priority: query.priority } : {}),
        ...(query.includeExpired
          ? {}
          : {
              OR: [{ expiresAt: null }, { expiresAt: { gt: now } }],
            }),
        ...(search
          ? {
              AND: [
                {
                  OR: [
                    { title: { contains: search, mode: 'insensitive' } },
                    { message: { contains: search, mode: 'insensitive' } },
                  ],
                },
              ],
            }
          : {}),
      },
    };

    const orderBy: Prisma.NotificationRecipientOrderByWithRelationInput =
      query.sortBy === NotificationSortField.PRIORITY
        ? { notification: { priority: sortOrder } }
        : { createdAt: sortOrder };

    const [rows, total] = await Promise.all([
      this.prisma.notificationRecipient.findMany({
        where,
        skip,
        take,
        orderBy,
        include: {
          notification: {
            select: {
              id: true,
              type: true,
              priority: true,
              title: true,
              message: true,
              entityType: true,
              entityId: true,
              expiresAt: true,
              createdAt: true,
            },
          },
        },
      }),
      this.prisma.notificationRecipient.count({ where }),
    ]);

    const items = rows.map((row) => ({
      id: row.id,
      notificationId: row.notificationId,
      type: row.notification.type,
      priority: row.notification.priority,
      title: row.notification.title,
      message: row.notification.message,
      entityType: row.notification.entityType,
      entityId: row.notification.entityId,
      expiresAt: row.notification.expiresAt,
      isRead: row.isRead,
      readAt: row.readAt,
      archivedAt: row.archivedAt,
      createdAt: row.createdAt,
    }));

    return { items, meta: buildPaginationMeta(page, limit, total) };
  }

  async getUnreadCount(actor: AuthenticatedUser) {
    const now = new Date();
    const unreadCount = await this.prisma.notificationRecipient.count({
      where: {
        userId: actor.userId,
        deletedAt: null,
        archivedAt: null,
        isRead: false,
        notification: {
          institutionId: actor.institutionId,
          OR: [{ expiresAt: null }, { expiresAt: { gt: now } }],
        },
      },
    });

    return { unreadCount };
  }

  async markAsRead(actor: AuthenticatedUser, id: string) {
    const recipient = await this.findOwnedRecipientOrThrow(actor, id);
    const now = recipient.readAt ?? new Date();

    const updated = await this.prisma.notificationRecipient.update({
      where: { id: recipient.id },
      data: {
        isRead: true,
        readAt: now,
      },
      include: {
        notification: {
          select: {
            id: true,
            type: true,
            priority: true,
            title: true,
            message: true,
            entityType: true,
            entityId: true,
          },
        },
      },
    });

    return {
      id: updated.id,
      notificationId: updated.notificationId,
      isRead: updated.isRead,
      readAt: updated.readAt,
      title: updated.notification.title,
      type: updated.notification.type,
    };
  }

  async markAllAsRead(actor: AuthenticatedUser) {
    const now = new Date();
    const res = await this.prisma.notificationRecipient.updateMany({
      where: {
        userId: actor.userId,
        deletedAt: null,
        isRead: false,
        notification: {
          institutionId: actor.institutionId,
        },
      },
      data: {
        isRead: true,
        readAt: now,
      },
    });

    return { updatedCount: res.count };
  }

  async deleteMyNotification(actor: AuthenticatedUser, id: string) {
    const recipient = await this.findOwnedRecipientOrThrow(actor, id);
    const now = new Date();
    await this.prisma.notificationRecipient.update({
      where: { id: recipient.id },
      data: {
        deletedAt: now,
        archivedAt: recipient.archivedAt ?? now,
      },
    });

    return { message: 'Notification removed' };
  }

  async getMyPreferences(actor: AuthenticatedUser) {
    const existing = await this.prisma.userNotificationPreference.findUnique({
      where: { userId: actor.userId },
      select: {
        id: true,
        userId: true,
        institutionId: true,
        inAppEnabled: true,
        emailEnabled: true,
        announcementEmailEnabled: true,
        deadlineRemindersEnabled: true,
        updatedAt: true,
      },
    });

    if (!existing) {
      return {
        userId: actor.userId,
        institutionId: actor.institutionId,
        ...DEFAULT_NOTIFICATION_PREFERENCES,
        isDefault: true,
        updatedAt: null,
      };
    }

    return {
      ...existing,
      isDefault: false,
    };
  }

  async updateMyPreferences(
    actor: AuthenticatedUser,
    dto: UpdateNotificationPreferencesDto,
    meta: RequestClientMeta,
  ) {
    const before = await this.getMyPreferences(actor);

    const updated = await this.prisma.$transaction(async (tx) => {
      const saved = await tx.userNotificationPreference.upsert({
        where: { userId: actor.userId },
        create: {
          institutionId: actor.institutionId,
          userId: actor.userId,
          inAppEnabled: dto.inAppEnabled ?? DEFAULT_NOTIFICATION_PREFERENCES.inAppEnabled,
          emailEnabled: dto.emailEnabled ?? DEFAULT_NOTIFICATION_PREFERENCES.emailEnabled,
          announcementEmailEnabled:
            dto.announcementEmailEnabled ??
            DEFAULT_NOTIFICATION_PREFERENCES.announcementEmailEnabled,
          deadlineRemindersEnabled:
            dto.deadlineRemindersEnabled ??
            DEFAULT_NOTIFICATION_PREFERENCES.deadlineRemindersEnabled,
        },
        update: {
          ...(dto.inAppEnabled !== undefined ? { inAppEnabled: dto.inAppEnabled } : {}),
          ...(dto.emailEnabled !== undefined ? { emailEnabled: dto.emailEnabled } : {}),
          ...(dto.announcementEmailEnabled !== undefined
            ? { announcementEmailEnabled: dto.announcementEmailEnabled }
            : {}),
          ...(dto.deadlineRemindersEnabled !== undefined
            ? { deadlineRemindersEnabled: dto.deadlineRemindersEnabled }
            : {}),
        },
      });

      await this.auditService.record(
        {
          institutionId: actor.institutionId,
          actorId: actor.userId,
          action: 'NOTIFICATION_PREFERENCES_UPDATED',
          entityType: 'UserNotificationPreference',
          entityId: saved.id,
          beforeState: {
            inAppEnabled: before.inAppEnabled,
            emailEnabled: before.emailEnabled,
            announcementEmailEnabled: before.announcementEmailEnabled,
            deadlineRemindersEnabled: before.deadlineRemindersEnabled,
          },
          afterState: {
            inAppEnabled: saved.inAppEnabled,
            emailEnabled: saved.emailEnabled,
            announcementEmailEnabled: saved.announcementEmailEnabled,
            deadlineRemindersEnabled: saved.deadlineRemindersEnabled,
          },
          ...meta,
        },
        tx,
      );

      return saved;
    });

    return {
      id: updated.id,
      userId: updated.userId,
      institutionId: updated.institutionId,
      inAppEnabled: updated.inAppEnabled,
      emailEnabled: updated.emailEnabled,
      announcementEmailEnabled: updated.announcementEmailEnabled,
      deadlineRemindersEnabled: updated.deadlineRemindersEnabled,
      isDefault: false,
      updatedAt: updated.updatedAt,
    };
  }

  async dispatchDeadlineReminders(actor: AuthenticatedUser, withinHours: number) {
    return this.dispatcher.dispatchUpcomingDeadlineReminders(actor.institutionId, withinHours);
  }

  private async findOwnedRecipientOrThrow(actor: AuthenticatedUser, id: string) {
    const owned = await this.prisma.notificationRecipient.findFirst({
      where: {
        deletedAt: null,
        notification: { institutionId: actor.institutionId },
        OR: [
          { id, userId: actor.userId },
          { notificationId: id, userId: actor.userId },
        ],
      },
    });
    if (owned) {
      return owned;
    }

    const foreign = await this.prisma.notificationRecipient.findFirst({
      where: { id, deletedAt: null },
      select: { id: true, userId: true },
    });
    if (foreign && foreign.userId !== actor.userId) {
      throw new ForbiddenException(
        'Access denied: you cannot access or modify another user notification',
      );
    }

    throw new NotFoundException('Notification not found');
  }
}
