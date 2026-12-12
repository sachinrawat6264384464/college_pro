import { BadRequestException, ConflictException } from '@nestjs/common';
import { RoleCode, SemesterStatus } from '@cms/shared';
import type { AuthenticatedUser } from '../../core/auth/auth-context.interface';
import type { PrismaService } from '../../core/prisma/prisma.service';
import type { AuditService } from '../audit/audit.service';
import { AcademicService } from './academic.service';

describe('AcademicService', () => {
  const mockPrisma = {
    campus: { findFirst: jest.fn(), create: jest.fn() },
    department: { findFirst: jest.fn(), create: jest.fn(), update: jest.fn() },
    user: { findFirst: jest.fn() },
    academicYear: { findFirst: jest.fn(), updateMany: jest.fn(), create: jest.fn() },
    semester: { findFirst: jest.fn(), create: jest.fn(), update: jest.fn() },
    $transaction: jest.fn(),
  };

  const mockAudit = { record: jest.fn().mockResolvedValue({ id: 'audit-1' }) };
  let service: AcademicService;

  const admin: AuthenticatedUser = {
    userId: 'admin-1',
    institutionId: 'inst-1',
    email: 'admin@college.edu',
    roles: [RoleCode.COLLEGE_ADMIN],
  };

  beforeEach(() => {
    jest.clearAllMocks();
    mockPrisma.$transaction.mockImplementation(
      async (cb: (tx: typeof mockPrisma) => Promise<unknown>) => cb(mockPrisma),
    );
    service = new AcademicService(
      mockPrisma as unknown as PrismaService,
      mockAudit as unknown as AuditService,
    );
  });

  it('validates that assigned HOD holds the HOD role', async () => {
    mockPrisma.department.findFirst.mockResolvedValue({ id: 'dept-1', hodUserId: null });
    mockPrisma.user.findFirst.mockResolvedValue(null);

    await expect(
      service.assignHod(admin, 'dept-1', { hodUserId: 'not-a-hod' }, {}),
    ).rejects.toThrow(BadRequestException);
  });

  it('rejects duplicate department codes in the same institution', async () => {
    mockPrisma.campus.findFirst.mockResolvedValue({ id: 'campus-1' });
    mockPrisma.department.findFirst.mockResolvedValue({ id: 'existing-dept' });

    await expect(
      service.createDepartment(
        admin,
        { campusId: 'campus-1', code: 'cse', name: 'Computer Science' },
        {},
      ),
    ).rejects.toThrow(ConflictException);
  });

  it('unsets prior isCurrent academic years atomically when creating a current academic year', async () => {
    mockPrisma.academicYear.findFirst.mockResolvedValue(null);
    mockPrisma.academicYear.create.mockResolvedValue({
      id: 'ay-2026',
      label: '2026-2027',
      isCurrent: true,
    });

    await service.createAcademicYear(
      admin,
      { label: '2026-2027', startDate: '2026-07-01', endDate: '2027-06-30', isCurrent: true },
      {},
    );

    expect(mockPrisma.academicYear.updateMany).toHaveBeenCalledWith({
      where: { institutionId: 'inst-1', isCurrent: true },
      data: { isCurrent: false },
    });
  });

  it('rejects semester where lateSubmissionUntil precedes submissionDeadline and logs closure', async () => {
    mockPrisma.academicYear.findFirst.mockResolvedValue({ id: 'ay-1' });

    await expect(
      service.createSemester(
        admin,
        {
          academicYearId: 'ay-1',
          number: 1,
          name: 'Sem 1',
          startDate: '2026-07-01',
          endDate: '2026-12-20',
          submissionDeadline: '2026-12-10T23:59:59.000Z',
          allowLateSubmissions: true,
          lateSubmissionUntil: '2026-12-05T23:59:59.000Z',
          status: SemesterStatus.ACTIVE,
        },
        {},
      ),
    ).rejects.toThrow(BadRequestException);

    mockPrisma.semester.findFirst.mockResolvedValue({
      id: 'sem-1',
      status: SemesterStatus.ACTIVE,
    });
    mockPrisma.semester.update.mockResolvedValue({
      id: 'sem-1',
      status: SemesterStatus.CLOSED,
      closedAt: new Date(),
    });

    const closed = await service.closeSemester(admin, 'sem-1', {});
    expect(closed.status).toBe(SemesterStatus.CLOSED);
    expect(mockAudit.record).toHaveBeenCalledWith(
      expect.objectContaining({ action: 'SEMESTER_CLOSED', entityId: 'sem-1' }),
      mockPrisma,
    );
  });
});
