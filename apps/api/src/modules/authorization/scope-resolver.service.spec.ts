import { ForbiddenException } from '@nestjs/common';
import { RoleCode } from '@cms/shared';
import type { PrismaService } from '../../core/prisma/prisma.service';
import type { ResolvedAccessScope } from './authorization.types';
import { ScopeResolverService } from './scope-resolver.service';

describe('ScopeResolverService', () => {
  const mockPrisma = {
    department: { findMany: jest.fn(), findFirst: jest.fn() },
    coordinatorAssignment: { findMany: jest.fn() },
    facultyProfile: { findMany: jest.fn() },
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

  it('builds fail-closed Prisma enrollment filter for Coordinator with section & year isolation', () => {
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

  it('returns impossible Prisma filter when scoped user has zero assignments', () => {
    const emptyCoordScope: ResolvedAccessScope = {
      userId: 'coord-empty',
      institutionId: 'inst-1',
      roles: [RoleCode.DEPARTMENT_COORDINATOR],
      isGlobalRead: false,
      isGlobalWrite: false,
      hodDepartmentIds: [],
      coordinatorAssignments: [],
      facultyDepartmentIds: [],
      studentProfileId: null,
    };

    expect(service.buildEnrollmentWhereFilter(emptyCoordScope)).toEqual({ id: { in: [] } });
  });

  it('blocks Coordinator from unassigned section, unassigned year, and inconsistent forged parent IDs', async () => {
    const coordScope: ResolvedAccessScope = {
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

    // Allowed: exact assigned section
    mockPrisma.section.findFirst.mockResolvedValueOnce({
      id: 'sec-a',
      branchId: 'branch-csai',
      academicYearId: 'year-2026',
      branch: { program: { id: 'prog-btech', departmentId: 'dept-cs' } },
    });
    await expect(
      service.verifyTargetAccess(coordScope, { sectionId: 'sec-a' }, {}, 'READ'),
    ).resolves.toBeUndefined();

    // Denied: section B in same branch/dept
    mockPrisma.section.findFirst.mockResolvedValueOnce({
      id: 'sec-b',
      branchId: 'branch-csai',
      academicYearId: 'year-2026',
      branch: { program: { id: 'prog-btech', departmentId: 'dept-cs' } },
    });
    await expect(
      service.verifyTargetAccess(coordScope, { sectionId: 'sec-b' }, {}, 'READ'),
    ).rejects.toThrow(ForbiddenException);

    // Denied: client passes section sec-a while forging a different departmentId
    mockPrisma.section.findFirst.mockResolvedValueOnce({
      id: 'sec-a',
      branchId: 'branch-csai',
      academicYearId: 'year-2026',
      branch: { program: { id: 'prog-btech', departmentId: 'dept-cs' } },
    });
    await expect(
      service.verifyTargetAccess(
        coordScope,
        { sectionId: 'sec-a', departmentId: 'dept-mech' },
        {},
        'READ',
      ),
    ).rejects.toThrow(ForbiddenException);

    // Denied: section-restricted coordinator accessing whole department without allowNarrowedParentList
    mockPrisma.department.findFirst.mockResolvedValueOnce({ id: 'dept-cs' });
    await expect(
      service.verifyTargetAccess(coordScope, { departmentId: 'dept-cs' }, {}, 'READ'),
    ).rejects.toThrow(ForbiddenException);
  });

  it('blocks HOD and Faculty on WRITE and blocks Student from foreign studentId', async () => {
    const hodScope: ResolvedAccessScope = {
      userId: 'hod-1',
      institutionId: 'inst-1',
      roles: [RoleCode.HOD],
      isGlobalRead: false,
      isGlobalWrite: false,
      hodDepartmentIds: ['dept-cs'],
      coordinatorAssignments: [],
      facultyDepartmentIds: [],
      studentProfileId: null,
    };

    mockPrisma.department.findFirst.mockResolvedValue({ id: 'dept-cs' });
    await expect(
      service.verifyTargetAccess(hodScope, { departmentId: 'dept-cs' }, {}, 'READ'),
    ).resolves.toBeUndefined();
    await expect(
      service.verifyTargetAccess(hodScope, { departmentId: 'dept-cs' }, {}, 'WRITE'),
    ).rejects.toThrow(ForbiddenException);

    const facultyScope: ResolvedAccessScope = {
      userId: 'fac-1',
      institutionId: 'inst-1',
      roles: [RoleCode.FACULTY],
      isGlobalRead: false,
      isGlobalWrite: false,
      hodDepartmentIds: [],
      coordinatorAssignments: [],
      facultyDepartmentIds: ['dept-cs'],
      studentProfileId: null,
    };

    await expect(
      service.verifyTargetAccess(facultyScope, { departmentId: 'dept-cs' }, {}, 'WRITE'),
    ).rejects.toThrow(ForbiddenException);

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

    // Denied: foreign studentId (anti-IDOR)
    mockPrisma.studentProfile.findFirst.mockResolvedValueOnce(null);
    await expect(
      service.verifyTargetAccess(
        studentScope,
        { studentId: 'stu-prof-other' },
        { allowSelfStudent: true },
        'READ',
      ),
    ).rejects.toThrow(ForbiddenException);
  });

  it('denies Auditor WRITE access even though Auditor has global read access', async () => {
    const auditorScope: ResolvedAccessScope = {
      userId: 'aud-1',
      institutionId: 'inst-1',
      roles: [RoleCode.AUDITOR],
      isGlobalRead: true,
      isGlobalWrite: false,
      hodDepartmentIds: [],
      coordinatorAssignments: [],
      facultyDepartmentIds: [],
      studentProfileId: null,
    };

    mockPrisma.department.findFirst.mockResolvedValue({ id: 'dept-cs' });
    await expect(
      service.verifyTargetAccess(auditorScope, { departmentId: 'dept-cs' }, {}, 'READ'),
    ).resolves.toBeUndefined();
    await expect(
      service.verifyTargetAccess(auditorScope, { departmentId: 'dept-cs' }, {}, 'WRITE'),
    ).rejects.toThrow(ForbiddenException);
  });
});
