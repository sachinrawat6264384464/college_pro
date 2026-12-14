import { BadRequestException, ForbiddenException } from '@nestjs/common';
import { AnnouncementStatus, NotificationPriority, RoleCode } from '@cms/shared';
import type { AuthenticatedUser } from '../../core/auth/auth-context.interface';
import { PrismaService } from '../../core/prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import type { ResolvedAccessScope } from '../authorization/authorization.types';
import { AnnouncementsService } from './announcements.service';
import { NotificationDispatcherService } from './notification-dispatcher.service';

describe('AnnouncementsService', () => {
  const adminActor: AuthenticatedUser = {
    userId: 'coord-1',
    institutionId: 'inst-1',
    email: 'coordinator@college.edu',
    roles: [RoleCode.DEPARTMENT_COORDINATOR],
  };

  const studentActor: AuthenticatedUser = {
    userId: 'stu-actor',
    institutionId: 'inst-1',
    email: 'student.actor@college.edu',
    roles: [RoleCode.STUDENT],
  };

  const studentActorScope: ResolvedAccessScope = {
    userId: 'stu-actor',
    institutionId: 'inst-1',
    roles: [RoleCode.STUDENT],
    isGlobalRead: false,
    isGlobalWrite: false,
    hodDepartmentIds: [],
    coordinatorAssignments: [],
    facultyDepartmentIds: [],
    studentProfileId: 'stu-prof-1',
  };

  const adminScope: ResolvedAccessScope = {
    userId: 'coord-1',
    institutionId: 'inst-1',
    roles: [RoleCode.DEPARTMENT_COORDINATOR],
    isGlobalRead: true,
    isGlobalWrite: true,
    hodDepartmentIds: [],
    coordinatorAssignments: [],
    facultyDepartmentIds: [],
    studentProfileId: null,
  };

  let prisma: {
    department: { findFirst: jest.Mock };
    announcement: {
      create: jest.Mock;
      findFirst: jest.Mock;
      update: jest.Mock;
      updateMany: jest.Mock;
      findMany: jest.Mock;
      count: jest.Mock;
    };
    announcementRead: { upsert: jest.Mock };
    studentEnrollment: { findMany: jest.Mock };
    studentProfile: { findFirst: jest.Mock };
    user: { findMany: jest.Mock };
    $transaction: jest.Mock;
  };
  let auditService: { record: jest.Mock };
  let dispatcher: { dispatchInTransaction: jest.Mock; flushAfterCommit: jest.Mock };
  let service: AnnouncementsService;

  beforeEach(() => {
    prisma = {
      department: { findFirst: jest.fn() },
      announcement: {
        create: jest.fn(),
        findFirst: jest.fn(),
        update: jest.fn(),
        updateMany: jest.fn().mockResolvedValue({ count: 0 }),
        findMany: jest.fn(),
        count: jest.fn(),
      },
      announcementRead: { upsert: jest.fn() },
      studentEnrollment: { findMany: jest.fn().mockResolvedValue([]) },
      studentProfile: { findFirst: jest.fn().mockResolvedValue(null) },
      user: { findMany: jest.fn().mockResolvedValue([]) },
      $transaction: jest.fn((cb: (tx: unknown) => Promise<unknown>) => cb(prisma)),
    };
    auditService = { record: jest.fn().mockResolvedValue(undefined) };
    dispatcher = {
      dispatchInTransaction: jest.fn().mockResolvedValue({ notificationId: 'n-1' }),
      flushAfterCommit: jest.fn().mockResolvedValue(undefined),
    };

    service = new AnnouncementsService(
      prisma as unknown as PrismaService,
      auditService as unknown as AuditService,
      dispatcher as unknown as NotificationDispatcherService,
    );
  });

  it('forbids Student from creating institution-wide or department announcements', async () => {
    await expect(
      service.create(
        studentActor,
        studentActorScope,
        {
          title: 'Campus Closed',
          content: 'Institution wide notice',
          category: 'GENERAL',
          priority: NotificationPriority.NORMAL,
          departmentId: null,
          targetRoles: [],
        },
        {},
      ),
    ).rejects.toThrow(ForbiddenException);

    await expect(
      service.create(
        studentActor,
        studentActorScope,
        {
          title: 'Mech Notice',
          content: 'Department notice',
          category: 'GENERAL',
          priority: NotificationPriority.NORMAL,
          departmentId: 'dept-mech',
          targetRoles: [],
        },
        {},
      ),
    ).rejects.toThrow(ForbiddenException);
  });

  it('rejects editing ARCHIVED announcements and invalid startsAt >= expiresAt windows', async () => {
    await expect(
      service.create(
        adminActor,
        adminScope,
        {
          title: 'Bad window',
          content: 'Invalid start and expiry',
          category: 'GENERAL',
          priority: NotificationPriority.NORMAL,
          targetRoles: [],
          startsAt: '2026-11-10T00:00:00.000Z',
          expiresAt: '2026-11-01T00:00:00.000Z',
        },
        {},
      ),
    ).rejects.toThrow(BadRequestException);

    prisma.announcement.findFirst.mockResolvedValue({
      id: 'ann-1',
      institutionId: 'inst-1',
      departmentId: null,
      status: AnnouncementStatus.ARCHIVED,
    });

    await expect(
      service.update(adminActor, adminScope, 'ann-1', { title: 'Edited' }, {}),
    ).rejects.toThrow(BadRequestException);
  });

  it('enforces cross-department and role audience visibility on getById', async () => {
    const stuCsScope: ResolvedAccessScope = {
      userId: 'stu-cs',
      institutionId: 'inst-1',
      roles: [RoleCode.STUDENT],
      isGlobalRead: false,
      isGlobalWrite: false,
      hodDepartmentIds: [],
      coordinatorAssignments: [],
      facultyDepartmentIds: [],
      studentProfileId: 'sp-cs',
    };
    const stuActor: AuthenticatedUser = {
      userId: 'stu-cs',
      institutionId: 'inst-1',
      email: 'stu.cs@college.edu',
      roles: [RoleCode.STUDENT],
    };

    prisma.studentEnrollment.findMany.mockResolvedValue([
      { branch: { program: { departmentId: 'dept-cs' } } },
    ]);

    // Mech department announcement denied to CS Student
    prisma.announcement.findFirst.mockResolvedValue({
      id: 'ann-mech',
      institutionId: 'inst-1',
      departmentId: 'dept-mech',
      status: AnnouncementStatus.PUBLISHED,
      isActive: true,
      startsAt: null,
      publishedAt: new Date(Date.now() - 1000),
      expiresAt: null,
      targetRoles: [],
      reads: [],
    });
    await expect(service.getById(stuActor, stuCsScope, 'ann-mech')).rejects.toThrow(
      ForbiddenException,
    );

    // Coordinator-only announcement denied to CS Student
    prisma.announcement.findFirst.mockResolvedValue({
      id: 'ann-coord',
      institutionId: 'inst-1',
      departmentId: 'dept-cs',
      status: AnnouncementStatus.PUBLISHED,
      isActive: true,
      startsAt: null,
      publishedAt: new Date(Date.now() - 1000),
      expiresAt: null,
      targetRoles: [RoleCode.DEPARTMENT_COORDINATOR],
      reads: [],
    });
    await expect(service.getById(stuActor, stuCsScope, 'ann-coord')).rejects.toThrow(
      ForbiddenException,
    );
  });

  it('publishes due SCHEDULED announcements atomically, archives expired ones, and skips concurrent duplicate claims', async () => {
    const fixedNow = new Date('2026-12-13T12:00:00.000Z');
    prisma.announcement.updateMany
      .mockResolvedValueOnce({ count: 1 }) // 1 expired scheduled archived
      .mockResolvedValueOnce({ count: 1 }) // worker claims ann-due-1
      .mockResolvedValueOnce({ count: 0 }); // ann-claimed-by-other lost race

    prisma.announcement.findMany.mockResolvedValue([
      {
        id: 'ann-due-1',
        institutionId: 'inst-1',
        departmentId: null,
        createdBy: 'admin-1',
        title: 'Scheduled Now Due',
        content: 'Visible now',
        priority: NotificationPriority.HIGH,
        targetRoles: [],
        publishedAt: fixedNow,
        expiresAt: new Date(fixedNow.getTime() + 86_400_000),
      },
      {
        id: 'ann-claimed-by-other',
        institutionId: 'inst-1',
        departmentId: null,
        createdBy: 'admin-1',
        title: 'Concurrent',
        content: 'Already claimed',
        priority: NotificationPriority.NORMAL,
        targetRoles: [],
        publishedAt: fixedNow,
        expiresAt: null,
      },
    ]);

    const res = await service.publishDueScheduledAnnouncements(fixedNow, 50);
    expect(res).toEqual({
      expiredArchivedCount: 1,
      publishedCount: 1,
      notificationIds: ['n-1'],
    });
    expect(dispatcher.dispatchInTransaction).toHaveBeenCalledTimes(1);
    expect(dispatcher.flushAfterCommit).toHaveBeenCalledWith('n-1');
  });
});
