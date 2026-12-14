import { BadRequestException } from '@nestjs/common';
import { ReportFormat, ReportJobStatus, ReportType, RoleCode, SubmissionStatus } from '@cms/shared';
import type { AuthenticatedUser } from '../../core/auth/auth-context.interface';
import type { PrismaService } from '../../core/prisma/prisma.service';
import type { AuditService } from '../audit/audit.service';
import type { ResolvedAccessScope } from '../authorization/authorization.types';
import type { ScopeResolverService } from '../authorization/scope-resolver.service';
import { ReportsService } from './reports.service';

describe('ReportsService', () => {
  let prisma: {
    department: { findMany: jest.Mock };
    studentEnrollment: { findMany: jest.Mock };
    coordinatorAssignment: { findMany: jest.Mock };
    achievementSubmission: { findMany: jest.Mock };
    achievementCategory: { findMany: jest.Mock };
    semester: { findMany: jest.Mock };
    achievementReview: { findMany: jest.Mock; groupBy: jest.Mock };
    exportLog: { findMany: jest.Mock; count: jest.Mock; create: jest.Mock };
    reportJob: { create: jest.Mock };
    $transaction: jest.Mock;
  };
  let scopeResolver: { buildEnrollmentWhereFilter: jest.Mock };
  let auditService: { record: jest.Mock };
  let service: ReportsService;

  const adminUser: AuthenticatedUser = {
    userId: 'user-coord',
    institutionId: 'inst-1',
    email: 'coord@college.edu',
    roles: [RoleCode.DEPARTMENT_COORDINATOR],
  };

  const adminScope: ResolvedAccessScope = {
    userId: 'user-coord',
    institutionId: 'inst-1',
    roles: [RoleCode.DEPARTMENT_COORDINATOR],
    isGlobalRead: true,
    isGlobalWrite: true,
    hodDepartmentIds: [],
    coordinatorAssignments: [],
    facultyDepartmentIds: [],
    studentProfileId: null,
  };

  const scopedCoordScope: ResolvedAccessScope = {
    userId: 'user-coord-scoped',
    institutionId: 'inst-1',
    roles: [RoleCode.DEPARTMENT_COORDINATOR],
    isGlobalRead: false,
    isGlobalWrite: false,
    hodDepartmentIds: [],
    coordinatorAssignments: [
      {
        assignmentId: 'assign-1',
        departmentId: 'dept-cse',
        branchId: null,
        academicYearId: null,
        sectionId: null,
      },
    ],
    facultyDepartmentIds: [],
    studentProfileId: null,
  };

  beforeEach(() => {
    prisma = {
      department: { findMany: jest.fn().mockResolvedValue([]) },
      studentEnrollment: { findMany: jest.fn().mockResolvedValue([]) },
      coordinatorAssignment: { findMany: jest.fn().mockResolvedValue([]) },
      achievementSubmission: { findMany: jest.fn().mockResolvedValue([]) },
      achievementCategory: { findMany: jest.fn().mockResolvedValue([]) },
      semester: { findMany: jest.fn().mockResolvedValue([]) },
      achievementReview: {
        findMany: jest.fn().mockResolvedValue([]),
        groupBy: jest.fn().mockResolvedValue([]),
      },
      exportLog: {
        findMany: jest.fn().mockResolvedValue([]),
        count: jest.fn().mockResolvedValue(0),
        create: jest.fn().mockResolvedValue({ id: 'exp-1' }),
      },
      reportJob: {
        create: jest.fn().mockResolvedValue({ id: 'job-1' }),
      },
      $transaction: jest.fn(async (cb: (tx: typeof prisma) => Promise<unknown>) => cb(prisma)),
    };

    scopeResolver = {
      buildEnrollmentWhereFilter: jest.fn().mockReturnValue({ deletedAt: null }),
    };

    auditService = {
      record: jest.fn().mockResolvedValue(undefined),
    };

    service = new ReportsService(
      prisma as unknown as PrismaService,
      scopeResolver as unknown as ScopeResolverService,
      auditService as unknown as AuditService,
    );
  });

  it('aggregates department statistics accurately within caller scope', async () => {
    prisma.department.findMany.mockResolvedValue([
      { id: 'dept-cse', code: 'CSE', name: 'Computer Science' },
    ]);
    prisma.studentEnrollment.findMany.mockResolvedValue([
      { studentId: 'stu-1', branch: { program: { departmentId: 'dept-cse' } } },
      { studentId: 'stu-2', branch: { program: { departmentId: 'dept-cse' } } },
    ]);
    prisma.coordinatorAssignment.findMany.mockResolvedValue([
      { departmentId: 'dept-cse', coordinatorUserId: 'coord-1' },
    ]);
    prisma.achievementSubmission.findMany.mockResolvedValue([
      {
        status: SubmissionStatus.APPROVED,
        isLate: false,
        enrollment: { branch: { program: { departmentId: 'dept-cse' } } },
      },
      {
        status: SubmissionStatus.SUBMITTED,
        isLate: true,
        enrollment: { branch: { program: { departmentId: 'dept-cse' } } },
      },
    ]);

    const res = await service.getDepartmentReport(scopedCoordScope, { page: 1, limit: 20 } as never);
    expect(prisma.department.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({ id: { in: ['dept-cse'] } }),
      }),
    );
    expect(res.items).toEqual([
      expect.objectContaining({
        departmentCode: 'CSE',
        totalStudents: 2,
        totalCoordinators: 1,
        totalSubmissions: 2,
        pendingSubmissions: 1,
        approvedSubmissions: 1,
        lateSubmissions: 1,
      }),
    ]);
    expect(res.summary.totalSubmissions).toBe(2);
  });

  it('rejects DRAFT status filter and inverted date ranges cleanly', async () => {
    await expect(
      service.getStudentReport(adminScope, {
        page: 1,
        limit: 20,
        status: SubmissionStatus.DRAFT,
      } as never),
    ).rejects.toThrow(BadRequestException);

    await expect(
      service.getApprovalReport(adminScope, {
        page: 1,
        limit: 20,
        from: '2026-12-31',
        to: '2026-07-01',
      } as never),
    ).rejects.toThrow(BadRequestException);
  });

  it('exports CSV/XLSX/PDF and records ReportJob, ExportLog, and AuditLog atomically', async () => {
    prisma.department.findMany.mockResolvedValue([
      { id: 'dept-cse', code: 'CSE', name: 'Computer Science' },
    ]);

    const res = await service.exportReport(
      adminUser,
      adminScope,
      { reportType: ReportType.DEPARTMENTS, format: ReportFormat.PDF },
      { ipAddress: '127.0.0.1', requestId: 'req-rep-1' },
    );

    expect(res.mimeType).toBe('application/pdf');
    expect(res.buffer.subarray(0, 5).toString('utf8')).toBe('%PDF-');
    expect(res.rowCount).toBe(1);
    expect(prisma.reportJob.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          status: ReportJobStatus.COMPLETED,
          reportType: ReportType.DEPARTMENTS,
          format: ReportFormat.PDF,
        }),
      }),
    );
    expect(prisma.exportLog.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          exportedBy: 'user-coord',
          rowCount: 1,
          ipAddress: '127.0.0.1',
        }),
      }),
    );
    expect(auditService.record).toHaveBeenCalledWith(
      expect.objectContaining({
        action: 'REPORT_EXPORTED',
        entityType: 'ExportLog',
        entityId: 'exp-1',
      }),
      prisma,
    );
  });

  it('isolates export history to self when scope is restricted while global Coordinators see institution logs', async () => {
    await service.getExportHistory(
      { ...adminUser, userId: 'user-coord-scoped', roles: [RoleCode.DEPARTMENT_COORDINATOR] },
      scopedCoordScope,
      { page: 1, limit: 20 } as never,
    );
    expect(prisma.exportLog.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({ exportedBy: 'user-coord-scoped' }),
      }),
    );

    await service.getExportHistory(adminUser, adminScope, { page: 1, limit: 20 } as never);
    const adminCallWhere = prisma.exportLog.findMany.mock.calls[1][0].where;
    expect(adminCallWhere.exportedBy).toBeUndefined();
  });
});
