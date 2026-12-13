import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import {
  AnnouncementStatus,
  EnrollmentStatus,
  NotificationPriority,
  NotificationType,
  RoleCode,
} from '@cms/shared';
import type { AuthenticatedUser } from '../../core/auth/auth-context.interface';
import {
  buildPaginationMeta,
  getPaginationParams,
} from '../../core/dto/pagination-query.dto';
import { PrismaService } from '../../core/prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import type { RequestClientMeta } from '../auth/auth.types';
import type { ResolvedAccessScope } from '../authorization/authorization.types';
import {
  AnnouncementQueryDto,
  AnnouncementSortField,
  CreateAnnouncementDto,
  PublishAnnouncementDto,
  UpdateAnnouncementDto,
} from './dto/notifications.dto';
import { NotificationDispatcherService } from './notification-dispatcher.service';

const ANNOUNCEMENT_INCLUDE = {
  department: { select: { id: true, code: true, name: true } },
  createdByUser: { select: { id: true, fullName: true, email: true } },
} satisfies Prisma.AnnouncementInclude;

@Injectable()
export class AnnouncementsService {
  private readonly logger = new Logger(AnnouncementsService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly auditService: AuditService,
    private readonly dispatcher: NotificationDispatcherService,
  ) {}

  async create(
    actor: AuthenticatedUser,
    scope: ResolvedAccessScope,
    dto: CreateAnnouncementDto,
    meta: RequestClientMeta,
  ) {
    const targetDepartmentId = dto.departmentId ?? null;
    this.assertCanManageScope(scope, targetDepartmentId);

    if (targetDepartmentId) {
      const dept = await this.prisma.department.findFirst({
        where: { id: targetDepartmentId, institutionId: actor.institutionId, deletedAt: null },
        select: { id: true },
      });
      if (!dept) {
        throw new NotFoundException('Target department not found in your institution');
      }
    }

    const startsAt = dto.startsAt ? new Date(dto.startsAt) : null;
    const expiresAt = dto.expiresAt ? new Date(dto.expiresAt) : null;
    this.validateVisibilityWindow(startsAt, expiresAt);

    const now = new Date();
    const scheduledDate = dto.scheduledFor ? new Date(dto.scheduledFor) : null;
    let status: AnnouncementStatus = AnnouncementStatus.DRAFT;
    let publishedAt: Date | null = null;

    if (scheduledDate && scheduledDate > now) {
      status = AnnouncementStatus.SCHEDULED;
      publishedAt = scheduledDate;
    } else if (dto.publishNow) {
      if (startsAt && startsAt > now) {
        status = AnnouncementStatus.SCHEDULED;
        publishedAt = startsAt;
      } else {
        status = AnnouncementStatus.PUBLISHED;
        publishedAt = now;
      }
    }

    const { created, notificationId } = await this.prisma.$transaction(async (tx) => {
      const announcement = await tx.announcement.create({
        data: {
          institutionId: actor.institutionId,
          departmentId: targetDepartmentId,
          createdBy: actor.userId,
          title: dto.title.trim(),
          content: dto.content.trim(),
          category: dto.category.trim().toUpperCase(),
          priority: dto.priority,
          status,
          targetRoles: dto.targetRoles ?? [],
          startsAt,
          publishedAt,
          expiresAt,
          isActive: true,
        },
        include: ANNOUNCEMENT_INCLUDE,
      });

      await this.auditService.record(
        {
          institutionId: actor.institutionId,
          actorId: actor.userId,
          action: 'ANNOUNCEMENT_CREATED',
          entityType: 'Announcement',
          entityId: announcement.id,
          afterState: {
            title: announcement.title,
            departmentId: announcement.departmentId,
            targetRoles: announcement.targetRoles,
            status: announcement.status,
            priority: announcement.priority,
          },
          ...meta,
        },
        tx,
      );

      let dispatchedNotificationId: string | null = null;
      if (status === AnnouncementStatus.PUBLISHED) {
        await this.auditService.record(
          {
            institutionId: actor.institutionId,
            actorId: actor.userId,
            action: 'ANNOUNCEMENT_PUBLISHED',
            entityType: 'Announcement',
            entityId: announcement.id,
            afterState: { publishedAt: announcement.publishedAt },
            ...meta,
          },
          tx,
        );
        const dispatchRes = await this.dispatchPublishedNotificationTx(tx, announcement, actor.userId);
        dispatchedNotificationId = dispatchRes.notificationId;
      }

      return { created: announcement, notificationId: dispatchedNotificationId };
    });

    await this.dispatcher.flushAfterCommit(notificationId);
    return created;
  }

  async update(
    actor: AuthenticatedUser,
    scope: ResolvedAccessScope,
    announcementId: string,
    dto: UpdateAnnouncementDto,
    meta: RequestClientMeta,
  ) {
    const existing = await this.prisma.announcement.findFirst({
      where: { id: announcementId, institutionId: actor.institutionId, deletedAt: null },
    });
    if (!existing) {
      throw new NotFoundException('Announcement not found');
    }

    this.assertCanManageScope(scope, existing.departmentId);
    if (dto.departmentId !== undefined) {
      this.assertCanManageScope(scope, dto.departmentId ?? null);
      if (dto.departmentId) {
        const dept = await this.prisma.department.findFirst({
          where: { id: dto.departmentId, institutionId: actor.institutionId, deletedAt: null },
          select: { id: true },
        });
        if (!dept) {
          throw new NotFoundException('Target department not found in your institution');
        }
      }
    }

    if (
      existing.status !== AnnouncementStatus.DRAFT &&
      existing.status !== AnnouncementStatus.SCHEDULED
    ) {
      throw new BadRequestException(
        `Announcements in status "${existing.status}" cannot be edited`,
      );
    }

    const nextStartsAt =
      dto.startsAt !== undefined ? (dto.startsAt ? new Date(dto.startsAt) : null) : existing.startsAt;
    const nextExpiresAt =
      dto.expiresAt !== undefined
        ? dto.expiresAt
          ? new Date(dto.expiresAt)
          : null
        : existing.expiresAt;
    this.validateVisibilityWindow(nextStartsAt, nextExpiresAt);

    return this.prisma.$transaction(async (tx) => {
      const updated = await tx.announcement.update({
        where: { id: existing.id },
        data: {
          ...(dto.title !== undefined ? { title: dto.title.trim() } : {}),
          ...(dto.content !== undefined ? { content: dto.content.trim() } : {}),
          ...(dto.category !== undefined ? { category: dto.category.trim().toUpperCase() } : {}),
          ...(dto.priority !== undefined ? { priority: dto.priority } : {}),
          ...(dto.departmentId !== undefined ? { departmentId: dto.departmentId } : {}),
          ...(dto.targetRoles !== undefined ? { targetRoles: dto.targetRoles } : {}),
          ...(dto.startsAt !== undefined ? { startsAt: nextStartsAt } : {}),
          ...(dto.expiresAt !== undefined ? { expiresAt: nextExpiresAt } : {}),
        },
        include: ANNOUNCEMENT_INCLUDE,
      });

      await this.auditService.record(
        {
          institutionId: actor.institutionId,
          actorId: actor.userId,
          action: 'ANNOUNCEMENT_UPDATED',
          entityType: 'Announcement',
          entityId: existing.id,
          beforeState: {
            title: existing.title,
            departmentId: existing.departmentId,
            targetRoles: existing.targetRoles,
            priority: existing.priority,
          },
          afterState: {
            title: updated.title,
            departmentId: updated.departmentId,
            targetRoles: updated.targetRoles,
            priority: updated.priority,
          },
          ...meta,
        },
        tx,
      );

      return updated;
    });
  }

  async publish(
    actor: AuthenticatedUser,
    scope: ResolvedAccessScope,
    announcementId: string,
    dto: PublishAnnouncementDto,
    meta: RequestClientMeta,
  ) {
    const existing = await this.prisma.announcement.findFirst({
      where: { id: announcementId, institutionId: actor.institutionId, deletedAt: null },
    });
    if (!existing) {
      throw new NotFoundException('Announcement not found');
    }

    this.assertCanManageScope(scope, existing.departmentId);

    if (existing.status === AnnouncementStatus.ARCHIVED) {
      throw new BadRequestException('Archived announcements cannot be published');
    }
    if (existing.status === AnnouncementStatus.PUBLISHED) {
      throw new ConflictException('Announcement is already published');
    }

    const now = new Date();
    const scheduledDate = dto.scheduledFor ? new Date(dto.scheduledFor) : null;
    const isFutureSchedule = Boolean(
      (scheduledDate && scheduledDate > now) ||
        (!scheduledDate && existing.startsAt && existing.startsAt > now),
    );
    const nextStatus = isFutureSchedule
      ? AnnouncementStatus.SCHEDULED
      : AnnouncementStatus.PUBLISHED;
    const nextPublishedAt =
      scheduledDate && scheduledDate > now
        ? scheduledDate
        : isFutureSchedule && existing.startsAt
          ? existing.startsAt
          : now;

    const { published, notificationId } = await this.prisma.$transaction(async (tx) => {
      const updated = await tx.announcement.update({
        where: { id: existing.id },
        data: {
          status: nextStatus,
          publishedAt: nextPublishedAt,
          isActive: true,
        },
        include: ANNOUNCEMENT_INCLUDE,
      });

      await this.auditService.record(
        {
          institutionId: actor.institutionId,
          actorId: actor.userId,
          action: isFutureSchedule ? 'ANNOUNCEMENT_SCHEDULED' : 'ANNOUNCEMENT_PUBLISHED',
          entityType: 'Announcement',
          entityId: existing.id,
          beforeState: { status: existing.status, publishedAt: existing.publishedAt },
          afterState: { status: updated.status, publishedAt: updated.publishedAt },
          ...meta,
        },
        tx,
      );

      let dispatchedNotificationId: string | null = null;
      if (nextStatus === AnnouncementStatus.PUBLISHED) {
        const dispatchRes = await this.dispatchPublishedNotificationTx(tx, updated, actor.userId);
        dispatchedNotificationId = dispatchRes.notificationId;
      }

      return { published: updated, notificationId: dispatchedNotificationId };
    });

    await this.dispatcher.flushAfterCommit(notificationId);
    return published;
  }

  async archive(
    actor: AuthenticatedUser,
    scope: ResolvedAccessScope,
    announcementId: string,
    meta: RequestClientMeta,
  ) {
    const existing = await this.prisma.announcement.findFirst({
      where: { id: announcementId, institutionId: actor.institutionId, deletedAt: null },
    });
    if (!existing) {
      throw new NotFoundException('Announcement not found');
    }

    this.assertCanManageScope(scope, existing.departmentId);

    return this.prisma.$transaction(async (tx) => {
      const now = existing.archivedAt ?? new Date();
      const archived = await tx.announcement.update({
        where: { id: existing.id },
        data: {
          status: AnnouncementStatus.ARCHIVED,
          isActive: false,
          archivedAt: now,
        },
        include: ANNOUNCEMENT_INCLUDE,
      });

      await this.auditService.record(
        {
          institutionId: actor.institutionId,
          actorId: actor.userId,
          action: 'ANNOUNCEMENT_ARCHIVED',
          entityType: 'Announcement',
          entityId: existing.id,
          beforeState: { status: existing.status, isActive: existing.isActive },
          afterState: { status: archived.status, isActive: archived.isActive, archivedAt: now },
          ...meta,
        },
        tx,
      );

      return archived;
    });
  }

  async list(actor: AuthenticatedUser, scope: ResolvedAccessScope, query: AnnouncementQueryDto) {
    const { skip, take, page, limit, sortOrder } = getPaginationParams(query);
    const now = new Date();
    const search = query.search?.trim();

    if (query.includeManageView) {
      if (!scope.isGlobalWrite && scope.hodDepartmentIds.length === 0) {
        throw new ForbiddenException(
          'Only Admins and Department HODs can access announcement management views',
        );
      }

      if (
        !scope.isGlobalWrite &&
        query.departmentId &&
        !scope.hodDepartmentIds.includes(query.departmentId)
      ) {
        throw new ForbiddenException(
          'Access denied: requested department is outside your HOD scope',
        );
      }

      const manageWhere: Prisma.AnnouncementWhereInput = {
        institutionId: actor.institutionId,
        deletedAt: null,
        ...(!scope.isGlobalWrite ? { departmentId: { in: scope.hodDepartmentIds } } : {}),
        ...(query.departmentId ? { departmentId: query.departmentId } : {}),
        ...(query.status ? { status: query.status } : {}),
        ...(query.category ? { category: query.category.trim().toUpperCase() } : {}),
        ...(query.priority ? { priority: query.priority } : {}),
        ...(search
          ? {
              OR: [
                { title: { contains: search, mode: 'insensitive' } },
                { content: { contains: search, mode: 'insensitive' } },
              ],
            }
          : {}),
      };

      const sortBy = query.sortBy ?? AnnouncementSortField.CREATED_AT;
      const [items, total] = await Promise.all([
        this.prisma.announcement.findMany({
          where: manageWhere,
          skip,
          take,
          orderBy: { [sortBy]: sortOrder },
          include: {
            ...ANNOUNCEMENT_INCLUDE,
            reads: {
              where: { userId: actor.userId },
              select: { readAt: true },
            },
          },
        }),
        this.prisma.announcement.count({ where: manageWhere }),
      ]);

      return {
        items: items.map((row) => ({
          ...row,
          reads: undefined,
          isRead: row.reads.length > 0,
          readAt: row.reads[0]?.readAt ?? null,
        })),
        meta: buildPaginationMeta(page, limit, total),
      };
    }

    const userDeptIds = await this.resolveUserDepartmentIds(actor.institutionId, actor.userId, scope);
    const andConditions: Prisma.AnnouncementWhereInput[] = [
      {
        OR: [
          { status: AnnouncementStatus.PUBLISHED },
          {
            AND: [
              { status: AnnouncementStatus.SCHEDULED },
              { publishedAt: { lte: now } },
            ],
          },
        ],
      },
      { OR: [{ startsAt: null }, { startsAt: { lte: now } }] },
      { OR: [{ expiresAt: null }, { expiresAt: { gt: now } }] },
    ];

    if (!scope.isGlobalRead && !scope.isGlobalWrite) {
      andConditions.push({
        OR: [
          { departmentId: null },
          ...(userDeptIds.length > 0 ? [{ departmentId: { in: userDeptIds } }] : []),
        ],
      });
      andConditions.push({
        OR: [
          { targetRoles: { isEmpty: true } },
          { targetRoles: { hasSome: actor.roles } },
        ],
      });
    }

    if (query.unreadOnly === true) {
      andConditions.push({
        reads: { none: { userId: actor.userId } },
      });
    } else if (query.unreadOnly === false) {
      andConditions.push({
        reads: { some: { userId: actor.userId } },
      });
    }

    if (search) {
      andConditions.push({
        OR: [
          { title: { contains: search, mode: 'insensitive' } },
          { content: { contains: search, mode: 'insensitive' } },
        ],
      });
    }

    const feedWhere: Prisma.AnnouncementWhereInput = {
      institutionId: actor.institutionId,
      deletedAt: null,
      isActive: true,
      ...(query.departmentId ? { departmentId: query.departmentId } : {}),
      ...(query.category ? { category: query.category.trim().toUpperCase() } : {}),
      ...(query.priority ? { priority: query.priority } : {}),
      AND: andConditions,
    };

    const sortBy = query.sortBy ?? AnnouncementSortField.PUBLISHED_AT;
    const [items, total] = await Promise.all([
      this.prisma.announcement.findMany({
        where: feedWhere,
        skip,
        take,
        orderBy: { [sortBy]: sortOrder },
        include: {
          ...ANNOUNCEMENT_INCLUDE,
          reads: {
            where: { userId: actor.userId },
            select: { readAt: true },
          },
        },
      }),
      this.prisma.announcement.count({ where: feedWhere }),
    ]);

    return {
      items: items.map((row) => ({
        ...row,
        reads: undefined,
        isRead: row.reads.length > 0,
        readAt: row.reads[0]?.readAt ?? null,
      })),
      meta: buildPaginationMeta(page, limit, total),
    };
  }

  async getById(actor: AuthenticatedUser, scope: ResolvedAccessScope, announcementId: string) {
    const announcement = await this.prisma.announcement.findFirst({
      where: { id: announcementId, institutionId: actor.institutionId, deletedAt: null },
      include: {
        ...ANNOUNCEMENT_INCLUDE,
        reads: {
          where: { userId: actor.userId },
          select: { readAt: true },
        },
      },
    });

    if (!announcement) {
      throw new NotFoundException('Announcement not found');
    }

    const canManageThis =
      scope.isGlobalWrite ||
      (announcement.departmentId !== null &&
        scope.hodDepartmentIds.includes(announcement.departmentId));

    if (!canManageThis && !scope.isGlobalRead) {
      const now = new Date();
      const isPublishedWindow =
        announcement.isActive &&
        (announcement.status === AnnouncementStatus.PUBLISHED ||
          (announcement.status === AnnouncementStatus.SCHEDULED &&
            announcement.publishedAt !== null &&
            announcement.publishedAt <= now)) &&
        (!announcement.startsAt || announcement.startsAt <= now) &&
        (!announcement.expiresAt || announcement.expiresAt > now);

      if (!isPublishedWindow) {
        throw new ForbiddenException('Access denied: announcement is not published or active');
      }

      if (announcement.departmentId !== null) {
        const userDeptIds = await this.resolveUserDepartmentIds(
          actor.institutionId,
          actor.userId,
          scope,
        );
        if (!userDeptIds.includes(announcement.departmentId)) {
          throw new ForbiddenException(
            'Access denied: announcement belongs to another department',
          );
        }
      }

      if (
        announcement.targetRoles.length > 0 &&
        !announcement.targetRoles.some((role) => actor.roles.includes(role as RoleCode))
      ) {
        throw new ForbiddenException(
          'Access denied: announcement is not targeted to your role',
        );
      }
    }

    return {
      ...announcement,
      reads: undefined,
      isRead: announcement.reads.length > 0,
      readAt: announcement.reads[0]?.readAt ?? null,
    };
  }

  async markAsRead(actor: AuthenticatedUser, scope: ResolvedAccessScope, announcementId: string) {
    await this.getById(actor, scope, announcementId);

    const now = new Date();
    const record = await this.prisma.announcementRead.upsert({
      where: {
        announcementId_userId: {
          announcementId,
          userId: actor.userId,
        },
      },
      create: {
        announcementId,
        userId: actor.userId,
        readAt: now,
      },
      update: {},
    });

    return {
      announcementId: record.announcementId,
      isRead: true,
      readAt: record.readAt,
    };
  }

  private assertCanManageScope(scope: ResolvedAccessScope, departmentId: string | null): void {
    if (scope.isGlobalWrite) {
      return;
    }
    if (scope.hodDepartmentIds.length > 0) {
      if (departmentId === null) {
        throw new ForbiddenException(
          'HODs can only publish department-level announcements; institution-wide announcements require Admin access',
        );
      }
      if (!scope.hodDepartmentIds.includes(departmentId)) {
        throw new ForbiddenException(
          'Access denied: target department is outside your HOD scope',
        );
      }
      return;
    }
    throw new ForbiddenException('You are not authorized to manage announcements');
  }

  private validateVisibilityWindow(startsAt: Date | null, expiresAt: Date | null): void {
    if (startsAt && expiresAt && startsAt >= expiresAt) {
      throw new BadRequestException('Announcement startsAt must be earlier than expiresAt');
    }
  }

  private async resolveUserDepartmentIds(
    institutionId: string,
    userId: string,
    scope: ResolvedAccessScope,
  ): Promise<string[]> {
    const deptIds = new Set<string>([
      ...scope.hodDepartmentIds,
      ...scope.facultyDepartmentIds,
      ...scope.coordinatorAssignments.map((a) => a.departmentId),
    ]);

    if (scope.studentProfileId) {
      const enrollments = await this.prisma.studentEnrollment.findMany({
        where: {
          studentId: scope.studentProfileId,
          deletedAt: null,
          status: EnrollmentStatus.ACTIVE,
          student: { institutionId, deletedAt: null },
        },
        select: {
          branch: {
            select: { program: { select: { departmentId: true } } },
          },
        },
      });
      for (const e of enrollments) {
        deptIds.add(e.branch.program.departmentId);
      }
    } else if (userId) {
      const student = await this.prisma.studentProfile.findFirst({
        where: { userId, institutionId, deletedAt: null },
        select: {
          enrollments: {
            where: { deletedAt: null, status: EnrollmentStatus.ACTIVE },
            select: { branch: { select: { program: { select: { departmentId: true } } } } },
          },
        },
      });
      for (const e of student?.enrollments ?? []) {
        deptIds.add(e.branch.program.departmentId);
      }
    }

    return Array.from(deptIds);
  }

  private async dispatchPublishedNotificationTx(
    tx: Prisma.TransactionClient,
    announcement: {
      id: string;
      institutionId: string;
      departmentId: string | null;
      title: string;
      content: string;
      priority: NotificationPriority | string;
      targetRoles: Array<RoleCode | string>;
      expiresAt: Date | null;
    },
    publisherUserId: string,
  ) {
    const roleFilter: Prisma.UserWhereInput =
      announcement.targetRoles.length > 0
        ? {
            userRoles: {
              some: {
                role: { code: { in: announcement.targetRoles as RoleCode[] } },
              },
            },
          }
        : {};

    const departmentFilter: Prisma.UserWhereInput = announcement.departmentId
      ? {
          OR: [
            { hodDepartments: { some: { id: announcement.departmentId, deletedAt: null } } },
            { facultyProfile: { departmentId: announcement.departmentId, deletedAt: null } },
            {
              coordinatorAssignments: {
                some: {
                  departmentId: announcement.departmentId,
                  isActive: true,
                  deletedAt: null,
                },
              },
            },
            {
              studentProfile: {
                deletedAt: null,
                enrollments: {
                  some: {
                    deletedAt: null,
                    status: EnrollmentStatus.ACTIVE,
                    branch: {
                      program: { departmentId: announcement.departmentId },
                    },
                  },
                },
              },
            },
          ],
        }
      : {};

    const users = await tx.user.findMany({
      where: {
        institutionId: announcement.institutionId,
        isActive: true,
        deletedAt: null,
        id: { not: publisherUserId },
        ...roleFilter,
        ...departmentFilter,
      },
      select: { id: true },
    });

    const recipientUserIds = users.map((u) => u.id);

    return this.dispatcher.dispatchInTransaction(tx, {
      institutionId: announcement.institutionId,
      type: NotificationType.ANNOUNCEMENT_PUBLISHED,
      priority: announcement.priority as NotificationPriority,
      title: announcement.title,
      message: announcement.content.slice(0, 400),
      entityType: 'Announcement',
      entityId: announcement.id,
      idempotencyKey: `${NotificationType.ANNOUNCEMENT_PUBLISHED}:${announcement.id}`,
      expiresAt: announcement.expiresAt,
      statusLabel: 'ANNOUNCEMENT',
      recipientUserIds,
    });
  }

  /**
   * Automatically archives expired SCHEDULED announcements and atomically publishes
   * eligible due SCHEDULED announcements across institutions with idempotent fan-out.
   */
  async publishDueScheduledAnnouncements(
    now: Date = new Date(),
    limit: number = 50,
  ): Promise<{ expiredArchivedCount: number; publishedCount: number; notificationIds: string[] }> {
    const expiredResult = await this.prisma.announcement.updateMany({
      where: {
        status: AnnouncementStatus.SCHEDULED,
        isActive: true,
        deletedAt: null,
        expiresAt: { lte: now },
      },
      data: {
        status: AnnouncementStatus.ARCHIVED,
        isActive: false,
        archivedAt: now,
      },
    });

    const candidates = await this.prisma.announcement.findMany({
      where: {
        status: AnnouncementStatus.SCHEDULED,
        isActive: true,
        deletedAt: null,
        AND: [
          {
            OR: [
              { publishedAt: { lte: now } },
              { AND: [{ publishedAt: null }, { startsAt: { lte: now } }] },
            ],
          },
          { OR: [{ startsAt: null }, { startsAt: { lte: now } }] },
          { OR: [{ expiresAt: null }, { expiresAt: { gt: now } }] },
        ],
      },
      orderBy: { publishedAt: 'asc' },
      take: limit,
    });

    let publishedCount = 0;
    const notificationIds: string[] = [];

    for (const candidate of candidates) {
      try {
        const result = await this.prisma.$transaction(async (tx) => {
          const claimed = await tx.announcement.updateMany({
            where: {
              id: candidate.id,
              institutionId: candidate.institutionId,
              status: AnnouncementStatus.SCHEDULED,
              isActive: true,
              deletedAt: null,
              AND: [
                { OR: [{ startsAt: null }, { startsAt: { lte: now } }] },
                { OR: [{ expiresAt: null }, { expiresAt: { gt: now } }] },
              ],
            },
            data: {
              status: AnnouncementStatus.PUBLISHED,
              publishedAt: candidate.publishedAt ?? now,
            },
          });

          if (claimed.count !== 1) {
            return { published: false, notificationId: null };
          }

          await this.auditService.record(
            {
              institutionId: candidate.institutionId,
              actorId: candidate.createdBy,
              action: 'ANNOUNCEMENT_PUBLISHED',
              entityType: 'Announcement',
              entityId: candidate.id,
              beforeState: {
                status: AnnouncementStatus.SCHEDULED,
                publishedAt: candidate.publishedAt,
              },
              afterState: {
                status: AnnouncementStatus.PUBLISHED,
                publishedAt: candidate.publishedAt ?? now,
                publishedByScheduler: true,
              },
            },
            tx,
          );

          const dispatchRes = await this.dispatchPublishedNotificationTx(
            tx,
            candidate,
            candidate.createdBy,
          );
          return { published: true, notificationId: dispatchRes.notificationId };
        });

        if (result.published) {
          publishedCount += 1;
          if (result.notificationId) {
            notificationIds.push(result.notificationId);
          }
        }
      } catch (error) {
        const msg = error instanceof Error ? error.message : 'Unknown error';
        this.logger.error(
          `Scheduled announcement publish failed for announcementId=${candidate.id}: ${msg}`,
        );
      }
    }

    for (const notificationId of notificationIds) {
      await this.dispatcher.flushAfterCommit(notificationId);
    }

    return {
      expiredArchivedCount: expiredResult.count,
      publishedCount,
      notificationIds,
    };
  }
}
