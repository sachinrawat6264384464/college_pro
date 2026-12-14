import { BadRequestException, ConflictException, ForbiddenException } from '@nestjs/common';
import { AchievementLevel, RoleCode, SemesterStatus, SubmissionStatus } from '@cms/shared';
import type { AuthenticatedUser } from '../../core/auth/auth-context.interface';
import type { PrismaService } from '../../core/prisma/prisma.service';
import type { AuditService } from '../audit/audit.service';
import type { ScopeResolverService } from '../authorization/scope-resolver.service';
import { AchievementsService } from './achievements.service';

describe('AchievementsService', () => {
  const mockPrisma = {
    achievementCategory: {
      findFirst: jest.fn(),
      findMany: jest.fn(),
      count: jest.fn(),
      create: jest.fn(),
      update: jest.fn(),
    },
    achievement: {
      findFirst: jest.fn(),
      findMany: jest.fn(),
      count: jest.fn(),
      create: jest.fn(),
    },
    studentProfile: {
      findFirst: jest.fn(),
    },
    studentEnrollment: {
      findFirst: jest.fn(),
    },
    achievementSubmission: {
      findFirst: jest.fn(),
      findMany: jest.fn(),
      count: jest.fn(),
      create: jest.fn(),
      update: jest.fn(),
    },
    achievementStatusHistory: {
      create: jest.fn(),
    },
    certificate: {
      count: jest.fn(),
    },
    $transaction: jest.fn(),
  };

  const mockAudit = { record: jest.fn().mockResolvedValue({ id: 'audit-1' }) };
  const mockScopeResolver = {
    buildEnrollmentWhereFilter: jest.fn().mockReturnValue({ deletedAt: null }),
  };

  let service: AchievementsService;

  const adminUser: AuthenticatedUser = {
    userId: 'coord-1',
    institutionId: 'inst-1',
    email: 'coordinator@college.edu',
    roles: [RoleCode.DEPARTMENT_COORDINATOR],
  };

  const studentUser: AuthenticatedUser = {
    userId: 'stu-user-1',
    institutionId: 'inst-1',
    email: 'stu@college.edu',
    roles: [RoleCode.STUDENT],
  };

  beforeEach(() => {
    jest.clearAllMocks();
    mockPrisma.$transaction.mockImplementation(
      async (cb: (tx: typeof mockPrisma) => Promise<unknown>) => cb(mockPrisma),
    );
    service = new AchievementsService(
      mockPrisma as unknown as PrismaService,
      mockAudit as unknown as AuditService,
      mockScopeResolver as unknown as ScopeResolverService,
    );
  });

  it('rejects duplicate category codes on createCategory', async () => {
    mockPrisma.achievementCategory.findFirst.mockResolvedValue({ id: 'cat-1' });

    await expect(
      service.createCategory(
        adminUser,
        { code: 'hackathon', name: 'Hackathons', requiresCertificate: true },
        {},
      ),
    ).rejects.toThrow(ConflictException);
  });

  it('creates a DRAFT submission with status history and audit log', async () => {
    mockPrisma.studentProfile.findFirst.mockResolvedValue({ id: 'prof-1' });
    mockPrisma.achievementCategory.findFirst.mockResolvedValue({
      id: 'cat-1',
      requiresCertificate: true,
      isActive: true,
    });
    mockPrisma.studentEnrollment.findFirst.mockResolvedValue({
      id: 'enr-1',
      semesterId: 'sem-1',
      semester: {
        status: SemesterStatus.ACTIVE,
        closedAt: null,
        submissionDeadline: null,
        allowLateSubmissions: false,
        lateSubmissionUntil: null,
      },
    });
    mockPrisma.achievementSubmission.create.mockResolvedValue({ id: 'sub-1' });
    mockPrisma.achievementSubmission.findFirst.mockResolvedValue({
      id: 'sub-1',
      status: SubmissionStatus.DRAFT,
    });

    const created = await service.createSubmission(
      studentUser,
      {
        categoryId: 'cat-1',
        eventName: 'Smart India Hackathon',
        organizerName: 'MoE',
        level: AchievementLevel.NATIONAL,
        achievementDate: '2026-10-10',
      },
      {},
    );

    expect(created.id).toBe('sub-1');
    expect(mockAudit.record).toHaveBeenCalledWith(
      expect.objectContaining({ action: 'ACHIEVEMENT_SUBMISSION_DRAFT_CREATED' }),
      mockPrisma,
    );
  });

  it('blocks submitNow when category requires certificate and blocks submitSubmission with 0 certificates', async () => {
    mockPrisma.studentProfile.findFirst.mockResolvedValue({ id: 'prof-1' });
    mockPrisma.achievementCategory.findFirst.mockResolvedValue({
      id: 'cat-1',
      requiresCertificate: true,
      isActive: true,
    });
    mockPrisma.studentEnrollment.findFirst.mockResolvedValue({
      id: 'enr-1',
      semesterId: 'sem-1',
      semester: {
        status: SemesterStatus.ACTIVE,
        closedAt: null,
        submissionDeadline: null,
        allowLateSubmissions: false,
        lateSubmissionUntil: null,
      },
    });

    await expect(
      service.createSubmission(
        studentUser,
        {
          categoryId: 'cat-1',
          eventName: 'Hackathon',
          organizerName: 'IEEE',
          level: AchievementLevel.COLLEGE,
          achievementDate: '2026-10-10',
          submitNow: true,
        },
        {},
      ),
    ).rejects.toThrow(BadRequestException);

    mockPrisma.achievementSubmission.findFirst.mockResolvedValue({
      id: 'sub-1',
      studentId: 'prof-1',
      status: SubmissionStatus.DRAFT,
      submissionVersion: 1,
      category: { requiresCertificate: true, isActive: true, deletedAt: null },
      semester: {
        status: SemesterStatus.ACTIVE,
        closedAt: null,
        submissionDeadline: null,
        allowLateSubmissions: false,
        lateSubmissionUntil: null,
      },
    });
    mockPrisma.certificate.count.mockResolvedValue(0);

    await expect(service.submitSubmission(studentUser, 'sub-1', {})).rejects.toThrow(
      BadRequestException,
    );
  });

  it('increments submissionVersion and flags isLate when resubmitting CHANGES_REQUESTED during grace period', async () => {
    mockPrisma.studentProfile.findFirst.mockResolvedValue({ id: 'prof-1' });
    mockPrisma.achievementSubmission.findFirst
      .mockResolvedValueOnce({
        id: 'sub-1',
        studentId: 'prof-1',
        status: SubmissionStatus.CHANGES_REQUESTED,
        submissionVersion: 1,
        category: { requiresCertificate: false, isActive: true, deletedAt: null },
        semester: {
          status: SemesterStatus.ACTIVE,
          closedAt: null,
          submissionDeadline: new Date(Date.now() - 60_000),
          allowLateSubmissions: true,
          lateSubmissionUntil: new Date(Date.now() + 600_000),
        },
      })
      .mockResolvedValueOnce({
        id: 'sub-1',
        status: SubmissionStatus.SUBMITTED,
        submissionVersion: 2,
        isLate: true,
      });

    const resubmitted = await service.submitSubmission(studentUser, 'sub-1', {});
    expect(resubmitted.submissionVersion).toBe(2);
    expect(resubmitted.isLate).toBe(true);
    expect(mockPrisma.achievementSubmission.update).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          status: SubmissionStatus.SUBMITTED,
          isLate: true,
          submissionVersion: 2,
        }),
      }),
    );
    expect(mockAudit.record).toHaveBeenCalledWith(
      expect.objectContaining({ action: 'ACHIEVEMENT_SUBMISSION_RESUBMITTED' }),
      mockPrisma,
    );
  });

  it('prevents editing or deleting non-editable submissions and blocks foreign student ownership', async () => {
    mockPrisma.studentProfile.findFirst.mockResolvedValue({ id: 'prof-1' });
    mockPrisma.achievementSubmission.findFirst.mockResolvedValueOnce({
      id: 'sub-other',
      studentId: 'prof-2',
      status: SubmissionStatus.DRAFT,
    });

    await expect(
      service.updateSubmission(studentUser, 'sub-other', { eventName: 'Hacked' }, {}),
    ).rejects.toThrow(ForbiddenException);

    mockPrisma.achievementSubmission.findFirst.mockResolvedValueOnce({
      id: 'sub-submitted',
      studentId: 'prof-1',
      status: SubmissionStatus.SUBMITTED,
    });

    await expect(
      service.updateSubmission(studentUser, 'sub-submitted', { eventName: 'Edit' }, {}),
    ).rejects.toThrow(BadRequestException);

    mockPrisma.achievementSubmission.findFirst.mockResolvedValueOnce({
      id: 'sub-submitted',
      studentId: 'prof-1',
      status: SubmissionStatus.SUBMITTED,
    });

    await expect(service.deleteDraftSubmission(studentUser, 'sub-submitted', {})).rejects.toThrow(
      BadRequestException,
    );
  });
});
