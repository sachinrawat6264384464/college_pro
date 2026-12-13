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
    userId: 'admin-1',
    institutionId: 'inst-1',
    email: 'admin@college.edu',
    roles: [RoleCode.COLLEGE_ADMIN],
  };

  const hodActor: AuthenticatedUser = {
    userId: 'hod-cs',
    institutionId: 'inst-1',
    email: 'hod.cs@college.edu',
    roles: [RoleCode.HOD],
  };

  const hodScope: ResolvedAccessScope = {
    userId: 'hod-cs',
    institutionId: 'inst-1',
    roles: [RoleCode.HOD],
    isGlobalRead: false,
    isGlobalWrite: false,
    hodDepartmentIds: ['dept-cs'],
    coordinatorAssignments: [],
    facultyDepartmentIds: [],
    studentProfileId: null,
  };

  const adminScope: ResolvedAccessScope = {
    userId: 'admin-1',
    institutionId: 'inst-1',
    roles: [RoleCode.COLLEGE_ADMIN],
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

  it('forbids HOD from creating institution-wide or cross-department announcements', async () => {
    await expect(
      service.create(
        hodActor,
        hodScope,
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
        hodActor,
        hodScope,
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

    // CS Faculty-only announcement denied to CS Student
    prisma.announcement.findFirst.mockResolvedValue({
      id: 'ann-fac',
      institutionId: 'inst-1',
      departmentId: 'dept-cs',
      status: AnnouncementStatus.PUBLISHED,
      isActive: true,
      startsAt: null,
      publishedAt: new Date(Date.now() - 1000),
      expiresAt: null,
      targetRoles: [RoleCode.FACULTY],
      reads: [],
    });
    await expect(service.getById(stuActor, stuCsScope, 'ann-fac')).rejects.toThrow(
      ForbiddenException,
    );
  });
});
