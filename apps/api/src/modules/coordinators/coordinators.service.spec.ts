import { BadRequestException, ConflictException, ForbiddenException } from '@nestjs/common';
import { RoleCode } from '@cms/shared';
import type { AuthenticatedUser } from '../../core/auth/auth-context.interface';
import type { PrismaService } from '../../core/prisma/prisma.service';
import type { AuditService } from '../audit/audit.service';
import type { ResolvedAccessScope } from '../authorization/authorization.types';
import type { ScopeResolverService } from '../authorization/scope-resolver.service';
import { CoordinatorsService } from './coordinators.service';

describe('CoordinatorsService', () => {
  const mockPrisma = {
    user: { findFirst: jest.fn() },
    department: { findFirst: jest.fn() },
    branch: { findFirst: jest.fn() },
    academicYear: { findFirst: jest.fn() },
    section: { findFirst: jest.fn() },
    coordinatorAssignment: {
      findMany: jest.fn(),
      count: jest.fn(),
      findFirst: jest.fn(),
      create: jest.fn(),
      update: jest.fn(),
    },
    $transaction: jest.fn(),
  };

  const mockAudit = { record: jest.fn().mockResolvedValue({ id: 'audit-1' }) };
  const mockScopeResolver = {
    buildEnrollmentWhereFilter: jest.fn().mockReturnValue({ sectionId: 'sec-a' }),
  };

  let service: CoordinatorsService;

  const coordinatorActor: AuthenticatedUser = {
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
    service = new CoordinatorsService(
      mockPrisma as unknown as PrismaService,
      mockAudit as unknown as AuditService,
      mockScopeResolver as unknown as ScopeResolverService,
    );
  });

  it('rejects assigning a user who does not hold DEPARTMENT_COORDINATOR role', async () => {
    mockPrisma.user.findFirst.mockResolvedValue(null);

    await expect(
      service.createAssignment(
        coordinatorActor,
        { coordinatorUserId: 'stu-1', departmentId: 'dept-cs' },
        {},
      ),
    ).rejects.toThrow(BadRequestException);
  });

  it('rejects duplicate active coordinator assignments', async () => {
    mockPrisma.user.findFirst.mockResolvedValue({ id: 'coord-1' });
    mockPrisma.department.findFirst.mockResolvedValue({ id: 'dept-cs' });
    mockPrisma.coordinatorAssignment.findFirst.mockResolvedValue({ id: 'existing-assign' });

    await expect(
      service.createAssignment(
        coordinatorActor,
        { coordinatorUserId: 'coord-1', departmentId: 'dept-cs' },
        {},
      ),
    ).rejects.toThrow(ConflictException);
  });

  it('blocks Student from listing coordinator assignments', async () => {
    const student: AuthenticatedUser = {
      userId: 'stu-1',
      institutionId: 'inst-1',
      email: 'student@college.edu',
      roles: [RoleCode.STUDENT],
    };
    const studentScope: ResolvedAccessScope = {
      userId: 'stu-1',
      institutionId: 'inst-1',
      roles: [RoleCode.STUDENT],
      isGlobalRead: false,
      isGlobalWrite: false,
      hodDepartmentIds: [],
      coordinatorAssignments: [],
      facultyDepartmentIds: [],
      studentProfileId: 'prof-1',
    };

    await expect(
      service.listAssignments(student, studentScope, {
        page: 1,
        limit: 20,
        sortOrder: 'desc' as never,
        departmentId: 'dept-mech',
      }),
    ).rejects.toThrow(ForbiddenException);
  });
});
