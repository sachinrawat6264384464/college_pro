import { ForbiddenException } from '@nestjs/common';
import { RoleCode } from '@cms/shared';
import type { PrismaService } from '../../core/prisma/prisma.service';
import type { ResolvedAccessScope } from './authorization.types';
import { ScopeResolverService } from './scope-resolver.service';

describe('ScopeResolverService', () => {
  const mockPrisma = {
    department: { findMany: jest.fn(), findFirst: jest.fn() },
    coordinatorAssignment: { findMany: jest.fn() },
    studentProfile: { findFirst: jest.fn() },
    user: { findFirst: jest.fn() },
    section: { findFirst: jest.fn() },
    branch: { findFirst: jest.fn() },
    program: { findFirst: jest.fn() },
    academicYear: { findFirst: jest.fn() },
  };

  let service: ScopeResolverService;

  beforeEach(() => {
    jest.clearAllMocks();
    service = new ScopeResolverService(mockPrisma as unknown as PrismaService);
  });

  it('resolves institution-wide read and write access for ADMIN and strict isolation for DEPARTMENT_COORDINATOR', async () => {
    const adminScope = await service.resolveForUser({
      userId: 'admin-1',
      institutionId: 'inst-1',
      email: 'admin@college.edu',
      roles: [RoleCode.ADMIN],
    });

    expect(adminScope.isGlobalRead).toBe(true);
    expect(adminScope.isGlobalWrite).toBe(true);
    expect(service.buildEnrollmentWhereFilter(adminScope)).toEqual({
      deletedAt: null,
      student: { institutionId: 'inst-1', deletedAt: null },
    });

    mockPrisma.coordinatorAssignment.findMany.mockResolvedValueOnce([
      {
        id: 'assign-1',
        departmentId: 'dept-it',
        branchId: 'branch-it1',
        academicYearId: 'year-2nd',
        sectionId: 'sec-a',
      },
    ]);
    const coordScope = await service.resolveForUser({
      userId: 'coord-1',
      institutionId: 'inst-1',
      email: 'coord@college.edu',
      roles: [RoleCode.DEPARTMENT_COORDINATOR],
    });

    expect(coordScope.isGlobalRead).toBe(false);
    expect(coordScope.isGlobalWrite).toBe(false);
    expect(service.buildEnrollmentWhereFilter(coordScope)).toEqual({
      deletedAt: null,
      student: { institutionId: 'inst-1', deletedAt: null },
      OR: [
        {
          branch: { program: { departmentId: 'dept-it' } },
          branchId: 'branch-it1',
          academicYearId: 'year-2nd',
          sectionId: 'sec-a',
        },
      ],
    });
  });

  it('builds fail-closed Prisma enrollment filter when scoped rules are explicitly evaluated', () => {
    const scope: ResolvedAccessScope = {
      userId: 'coord-1',
      institutionId: 'inst-1',
      roles: [RoleCode.DEPARTMENT_COORDINATOR],
      isGlobalRead: false,
      isGlobalWrite: false,
      hodDepartmentIds: [],
      coordinatorAssignments: [
        {
          assignmentId: 'assign-1',
          departmentId: 'dept-cs',
          branchId: 'branch-csai',
          academicYearId: 'year-2026',
          sectionId: 'sec-a',
        },
      ],
      facultyDepartmentIds: [],
      studentProfileId: null,
    };

    const filter = service.buildEnrollmentWhereFilter(scope);
    expect(filter).toEqual({
      deletedAt: null,
      student: { institutionId: 'inst-1', deletedAt: null },
      OR: [
        {
          branch: { program: { departmentId: 'dept-cs' } },
          branchId: 'branch-csai',
          academicYearId: 'year-2026',
          sectionId: 'sec-a',
        },
      ],
    });
  });

  it('enforces Coordinator institutional access and blocks cross-institution targets', async () => {
    const coordScope: ResolvedAccessScope = {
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

    mockPrisma.department.findFirst.mockResolvedValueOnce({ id: 'dept-cs' });
    await expect(
      service.verifyTargetAccess(coordScope, { departmentId: 'dept-cs' }, {}, 'WRITE'),
    ).resolves.toBeUndefined();

    // Denied: department belongs to a foreign institution
    mockPrisma.department.findFirst.mockResolvedValueOnce(null);
    await expect(
      service.verifyTargetAccess(coordScope, { departmentId: 'dept-foreign' }, {}, 'READ'),
    ).rejects.toThrow(ForbiddenException);
  });

  it('blocks Student from foreign studentId and academic containers (anti-IDOR)', async () => {
    const studentScope: ResolvedAccessScope = {
      userId: 'stu-user-1',
      institutionId: 'inst-1',
      roles: [RoleCode.STUDENT],
      isGlobalRead: false,
      isGlobalWrite: false,
      hodDepartmentIds: [],
      coordinatorAssignments: [],
      facultyDepartmentIds: [],
      studentProfileId: 'stu-prof-1',
    };

    // Allowed: own studentId
    await expect(
      service.verifyTargetAccess(
        studentScope,
        { studentId: 'stu-prof-1' },
        { allowSelfStudent: true },
        'READ',
      ),
    ).resolves.toBeUndefined();

    // Denied: foreign studentId
    mockPrisma.studentProfile.findFirst.mockResolvedValueOnce(null);
    await expect(
      service.verifyTargetAccess(
        studentScope,
        { studentId: 'stu-prof-other' },
        { allowSelfStudent: true },
        'READ',
      ),
    ).rejects.toThrow(ForbiddenException);

    // Denied: department WRITE
    mockPrisma.department.findFirst.mockResolvedValueOnce({ id: 'dept-cs' });
    await expect(
      service.verifyTargetAccess(
        studentScope,
        { departmentId: 'dept-cs' },
        { allowSelfStudent: true },
        'WRITE',
      ),
    ).rejects.toThrow(ForbiddenException);
  });
});
