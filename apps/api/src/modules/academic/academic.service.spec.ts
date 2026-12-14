import { BadRequestException, ConflictException } from '@nestjs/common';
import { RoleCode, SemesterStatus } from '@cms/shared';
import type { AuthenticatedUser } from '../../core/auth/auth-context.interface';
import type { PrismaService } from '../../core/prisma/prisma.service';
import type { AuditService } from '../audit/audit.service';
import { AcademicService } from './academic.service';

describe('AcademicService', () => {
  const mockPrisma = {
    campus: { findFirst: jest.fn(), create: jest.fn(), update: jest.fn() },
    department: { findFirst: jest.fn(), create: jest.fn(), update: jest.fn(), count: jest.fn() },
    program: { findFirst: jest.fn(), create: jest.fn(), update: jest.fn() },
    branch: { findFirst: jest.fn(), create: jest.fn(), update: jest.fn(), count: jest.fn() },
    section: { findFirst: jest.fn(), create: jest.fn(), update: jest.fn(), count: jest.fn() },
    user: { findFirst: jest.fn() },
    academicYear: { findFirst: jest.fn(), updateMany: jest.fn(), create: jest.fn(), update: jest.fn() },
    semester: { findFirst: jest.fn(), create: jest.fn(), update: jest.fn(), count: jest.fn() },
    studentEnrollment: { count: jest.fn() },
    coordinatorAssignment: { count: jest.fn() },
    $transaction: jest.fn(),
  };

  const mockAudit = { record: jest.fn().mockResolvedValue({ id: 'audit-1' }) };
  let service: AcademicService;

  const admin: AuthenticatedUser = {
    userId: 'coord-1',
    institutionId: 'inst-1',
    email: 'coordinator@college.edu',
    roles: [RoleCode.DEPARTMENT_COORDINATOR],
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

  it('blocks archiving campus, program, branch, or current academic year with active dependents and audits clean archive', async () => {
    const superAdmin: AuthenticatedUser = {
      userId: 'coord-1',
      institutionId: 'inst-1',
      email: 'coordinator@college.edu',
      roles: [RoleCode.DEPARTMENT_COORDINATOR],
    };

    mockPrisma.campus.findFirst.mockResolvedValue({ id: 'camp-1', isActive: true });
    mockPrisma.department.count.mockResolvedValueOnce(1);
    await expect(service.archiveCampus(superAdmin, 'camp-1', {})).rejects.toThrow(ConflictException);

    mockPrisma.department.count.mockResolvedValueOnce(0);
    mockPrisma.campus.update.mockResolvedValue({ id: 'camp-1', isActive: false });
    const campRes = await service.archiveCampus(superAdmin, 'camp-1', {});
    expect(campRes.id).toBe('camp-1');
    expect(mockAudit.record).toHaveBeenCalledWith(
      expect.objectContaining({ action: 'CAMPUS_ARCHIVED', entityId: 'camp-1' }),
      mockPrisma,
    );

    mockPrisma.program.findFirst.mockResolvedValue({ id: 'prog-1', isActive: true });
    mockPrisma.branch.count.mockResolvedValueOnce(2);
    await expect(service.archiveProgram(admin, 'prog-1', {})).rejects.toThrow(ConflictException);

    mockPrisma.branch.findFirst.mockResolvedValue({ id: 'br-1', isActive: true });
    mockPrisma.section.count.mockResolvedValueOnce(0);
    mockPrisma.studentEnrollment.count.mockResolvedValueOnce(1);
    mockPrisma.coordinatorAssignment.count.mockResolvedValueOnce(0);
    await expect(service.archiveBranch(admin, 'br-1', {})).rejects.toThrow(ConflictException);

    mockPrisma.academicYear.findFirst.mockResolvedValue({
      id: 'ay-curr',
      label: '2026-2027',
      isCurrent: true,
    });
    await expect(service.archiveAcademicYear(admin, 'ay-curr', {})).rejects.toThrow(
      ConflictException,
    );

    mockPrisma.section.findFirst.mockResolvedValue({
      id: 'sec-1',
      branchId: 'br-1',
      academicYearId: 'ay-1',
      name: 'A',
      capacity: 60,
      isActive: true,
    });
    mockPrisma.studentEnrollment.count.mockResolvedValueOnce(0);
    mockPrisma.coordinatorAssignment.count.mockResolvedValueOnce(0);
    mockPrisma.section.update.mockResolvedValue({ id: 'sec-1', isActive: false });
    const secRes = await service.archiveSection(admin, 'sec-1', {});
    expect(secRes.id).toBe('sec-1');
    expect(mockAudit.record).toHaveBeenCalledWith(
      expect.objectContaining({ action: 'SECTION_ARCHIVED', entityId: 'sec-1' }),
      mockPrisma,
    );
  });

  it('updates section capacity cleanly with audit trail and rejects duplicate section rename', async () => {
    mockPrisma.section.findFirst
      .mockResolvedValueOnce({
        id: 'sec-1',
        branchId: 'br-1',
        academicYearId: 'ay-1',
        name: 'A',
        capacity: 60,
        isActive: true,
      })
      .mockResolvedValueOnce({ id: 'sec-2' });

    await expect(
      service.updateSection(admin, 'sec-1', { name: 'B' }, {}),
    ).rejects.toThrow(ConflictException);

    mockPrisma.section.findFirst.mockResolvedValueOnce({
      id: 'sec-1',
      branchId: 'br-1',
      academicYearId: 'ay-1',
      name: 'A',
      capacity: 60,
      isActive: true,
    });
    mockPrisma.section.update.mockResolvedValue({
      id: 'sec-1',
      name: 'A',
      capacity: 75,
      isActive: true,
    });
    const updated = await service.updateSection(admin, 'sec-1', { capacity: 75 }, {});
    expect(updated.capacity).toBe(75);
    expect(mockAudit.record).toHaveBeenCalledWith(
      expect.objectContaining({ action: 'SECTION_UPDATED', entityId: 'sec-1' }),
      mockPrisma,
    );
  });
});
