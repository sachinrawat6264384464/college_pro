import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import { RoleCode } from '@cms/shared';
import type { AuthenticatedUser } from '../../core/auth/auth-context.interface';
import {
  buildPaginationMeta,
  getPaginationParams,
  PaginationQueryDto,
} from '../../core/dto/pagination-query.dto';
import { PrismaService } from '../../core/prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import type { RequestClientMeta } from '../auth/auth.types';
import type { ResolvedAccessScope } from '../authorization/authorization.types';
import { ScopeResolverService } from '../authorization/scope-resolver.service';
import {
  CoordinatorAssignmentQueryDto,
  CreateCoordinatorAssignmentDto,
} from './dto/coordinators.dto';

@Injectable()
export class CoordinatorsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly auditService: AuditService,
    private readonly scopeResolver: ScopeResolverService,
  ) {}

  async listAssignments(
    actor: AuthenticatedUser,
    scope: ResolvedAccessScope,
    query: CoordinatorAssignmentQueryDto,
  ) {
    const { skip, take, page, limit, sortOrder } = getPaginationParams(query);

    const where: Prisma.CoordinatorAssignmentWhereInput = {
      institutionId: actor.institutionId,
      deletedAt: null,
      ...(query.isActive !== undefined ? { isActive: query.isActive } : {}),
      ...(query.branchId ? { branchId: query.branchId } : {}),
      ...(query.academicYearId ? { academicYearId: query.academicYearId } : {}),
      ...(query.sectionId ? { sectionId: query.sectionId } : {}),
    };

    if (scope.isGlobalRead) {
      if (query.departmentId) where.departmentId = query.departmentId;
      if (query.coordinatorUserId) where.coordinatorUserId = query.coordinatorUserId;
    } else if (actor.roles.includes(RoleCode.HOD)) {
      if (query.departmentId && !scope.hodDepartmentIds.includes(query.departmentId)) {
        throw new ForbiddenException('Access denied: department outside HOD scope');
      }
      where.departmentId = query.departmentId
        ? query.departmentId
        : { in: scope.hodDepartmentIds };
      if (query.coordinatorUserId) where.coordinatorUserId = query.coordinatorUserId;
    } else if (actor.roles.includes(RoleCode.DEPARTMENT_COORDINATOR)) {
      where.coordinatorUserId = actor.userId;
      if (query.departmentId) where.departmentId = query.departmentId;
    } else {
      throw new ForbiddenException('Insufficient role to view coordinator assignments');
    }

    const [items, total] = await Promise.all([
      this.prisma.coordinatorAssignment.findMany({
        where,
        skip,
        take,
        orderBy: { createdAt: sortOrder },
        include: {
          coordinator: { select: { id: true, fullName: true, email: true } },
          department: { select: { id: true, code: true, name: true } },
          branch: { select: { id: true, code: true, name: true } },
          academicYear: { select: { id: true, label: true } },
          section: { select: { id: true, name: true } },
        },
      }),
      this.prisma.coordinatorAssignment.count({ where }),
    ]);

    return { items, meta: buildPaginationMeta(page, limit, total) };
  }

  async createAssignment(
    actor: AuthenticatedUser,
    dto: CreateCoordinatorAssignmentDto,
    meta: RequestClientMeta,
  ) {
    const coordinatorUser = await this.prisma.user.findFirst({
      where: {
        id: dto.coordinatorUserId,
        institutionId: actor.institutionId,
        deletedAt: null,
        isActive: true,
        userRoles: { some: { role: { code: RoleCode.DEPARTMENT_COORDINATOR } } },
      },
      select: { id: true, email: true, fullName: true },
    });
    if (!coordinatorUser) {
      throw new BadRequestException(
        'Target user must be an active user with DEPARTMENT_COORDINATOR role',
      );
    }

    const department = await this.prisma.department.findFirst({
      where: { id: dto.departmentId, institutionId: actor.institutionId, deletedAt: null },
      select: { id: true },
    });
    if (!department) {
      throw new NotFoundException('Department not found');
    }

    if (dto.branchId) {
      const branch = await this.prisma.branch.findFirst({
        where: {
          id: dto.branchId,
          institutionId: actor.institutionId,
          deletedAt: null,
          program: { departmentId: department.id },
        },
        select: { id: true },
      });
      if (!branch) {
        throw new BadRequestException('Branch does not belong to the selected department');
      }
    }

    if (dto.academicYearId) {
      const year = await this.prisma.academicYear.findFirst({
        where: { id: dto.academicYearId, institutionId: actor.institutionId, deletedAt: null },
        select: { id: true },
      });
      if (!year) {
        throw new NotFoundException('Academic year not found');
      }
    }

    if (dto.sectionId) {
      const section = await this.prisma.section.findFirst({
        where: {
          id: dto.sectionId,
          institutionId: actor.institutionId,
          deletedAt: null,
          branch: { program: { departmentId: department.id } },
          ...(dto.branchId ? { branchId: dto.branchId } : {}),
          ...(dto.academicYearId ? { academicYearId: dto.academicYearId } : {}),
        },
        select: { id: true, branchId: true, academicYearId: true },
      });
      if (!section) {
        throw new BadRequestException(
          'Section does not match the selected department, branch, and academic year',
        );
      }
    }

    const effectiveFrom = dto.effectiveFrom ? new Date(dto.effectiveFrom) : new Date();
    const effectiveTo = dto.effectiveTo ? new Date(dto.effectiveTo) : null;
    if (effectiveTo && effectiveTo <= effectiveFrom) {
      throw new BadRequestException('effectiveTo must be after effectiveFrom');
    }

    const duplicate = await this.prisma.coordinatorAssignment.findFirst({
      where: {
        institutionId: actor.institutionId,
        coordinatorUserId: coordinatorUser.id,
        departmentId: department.id,
        branchId: dto.branchId ?? null,
        academicYearId: dto.academicYearId ?? null,
        sectionId: dto.sectionId ?? null,
        isActive: true,
        deletedAt: null,
      },
      select: { id: true },
    });
    if (duplicate) {
      throw new ConflictException('An identical active coordinator assignment already exists');
    }

    return this.prisma.$transaction(async (tx) => {
      const assignment = await tx.coordinatorAssignment.create({
        data: {
          institutionId: actor.institutionId,
          coordinatorUserId: coordinatorUser.id,
          departmentId: department.id,
          branchId: dto.branchId ?? null,
          academicYearId: dto.academicYearId ?? null,
          sectionId: dto.sectionId ?? null,
          assignedBy: actor.userId,
          effectiveFrom,
          effectiveTo,
          isActive: true,
        },
        include: {
          coordinator: { select: { id: true, fullName: true, email: true } },
          department: { select: { id: true, code: true, name: true } },
          branch: { select: { id: true, code: true, name: true } },
          academicYear: { select: { id: true, label: true } },
          section: { select: { id: true, name: true } },
        },
      });

      await this.auditService.record(
        {
          institutionId: actor.institutionId,
          actorId: actor.userId,
          action: 'COORDINATOR_ASSIGNMENT_CREATED',
          entityType: 'CoordinatorAssignment',
          entityId: assignment.id,
          afterState: {
            coordinatorUserId: assignment.coordinatorUserId,
            departmentId: assignment.departmentId,
            branchId: assignment.branchId,
            academicYearId: assignment.academicYearId,
            sectionId: assignment.sectionId,
          },
          ...meta,
        },
        tx,
      );

      return assignment;
    });
  }

  async deactivateAssignment(
    actor: AuthenticatedUser,
    assignmentId: string,
    meta: RequestClientMeta,
  ) {
    const existing = await this.prisma.coordinatorAssignment.findFirst({
      where: { id: assignmentId, institutionId: actor.institutionId, deletedAt: null },
    });
    if (!existing) {
      throw new NotFoundException('Coordinator assignment not found');
    }
    if (!existing.isActive) {
      throw new BadRequestException('Coordinator assignment is already inactive');
    }

    const now = new Date();
    return this.prisma.$transaction(async (tx) => {
      const updated = await tx.coordinatorAssignment.update({
        where: { id: existing.id },
        data: {
          isActive: false,
          effectiveTo: now,
        },
      });

      await this.auditService.record(
        {
          institutionId: actor.institutionId,
          actorId: actor.userId,
          action: 'COORDINATOR_ASSIGNMENT_DEACTIVATED',
          entityType: 'CoordinatorAssignment',
          entityId: existing.id,
          beforeState: { isActive: true, effectiveTo: existing.effectiveTo },
          afterState: { isActive: false, effectiveTo: now },
          ...meta,
        },
        tx,
      );

      return updated;
    });
  }

  async getMyAssignedStudents(scope: ResolvedAccessScope, query: PaginationQueryDto) {
    const { skip, take, page, limit, sortOrder } = getPaginationParams(query);
    const search = query.search?.trim();
    const enrollmentScopeFilter = this.scopeResolver.buildEnrollmentWhereFilter(scope);

    const where: Prisma.StudentEnrollmentWhereInput = {
      ...enrollmentScopeFilter,
      status: 'ACTIVE',
      ...(search
        ? {
            student: {
              institutionId: scope.institutionId,
              deletedAt: null,
              OR: [
                { enrollmentNumber: { contains: search, mode: 'insensitive' } },
                { user: { fullName: { contains: search, mode: 'insensitive' } } },
                { user: { email: { contains: search, mode: 'insensitive' } } },
              ],
            },
          }
        : {}),
    };

    const [items, total] = await Promise.all([
      this.prisma.studentEnrollment.findMany({
        where,
        skip,
        take,
        orderBy: { createdAt: sortOrder },
        include: {
          student: {
            select: {
              id: true,
              enrollmentNumber: true,
              rollNumber: true,
              status: true,
              user: { select: { id: true, fullName: true, email: true, phone: true } },
            },
          },
          branch: { select: { id: true, code: true, name: true } },
          academicYear: { select: { id: true, label: true } },
          section: { select: { id: true, name: true } },
          semester: { select: { id: true, number: true, name: true } },
        },
      }),
      this.prisma.studentEnrollment.count({ where }),
    ]);

    return { items, meta: buildPaginationMeta(page, limit, total) };
  }

  async getWorkloadReport(actor: AuthenticatedUser, scope: ResolvedAccessScope, departmentId?: string) {
    if (!scope.isGlobalRead && actor.roles.includes(RoleCode.HOD)) {
      if (departmentId && !scope.hodDepartmentIds.includes(departmentId)) {
        throw new ForbiddenException('Access denied: department outside HOD scope');
      }
    }

    const deptFilter: Prisma.CoordinatorAssignmentWhereInput = {
      institutionId: actor.institutionId,
      deletedAt: null,
      isActive: true,
      ...(departmentId
        ? { departmentId }
        : !scope.isGlobalRead && actor.roles.includes(RoleCode.HOD)
          ? { departmentId: { in: scope.hodDepartmentIds } }
          : {}),
    };

    const assignments = await this.prisma.coordinatorAssignment.findMany({
      where: deptFilter,
      include: {
        coordinator: { select: { id: true, fullName: true, email: true } },
        department: { select: { id: true, code: true, name: true } },
      },
    });

    const coordinatorIds = Array.from(new Set(assignments.map((a) => a.coordinatorUserId)));
    const reviewCounts =
      coordinatorIds.length > 0
        ? await this.prisma.achievementReview.groupBy({
            by: ['reviewerId'],
            where: {
              reviewerId: { in: coordinatorIds },
            },
            _count: { id: true },
          })
        : [];

    const reviewsByCoordinator = new Map(
      reviewCounts.map((entry) => [entry.reviewerId, entry._count.id]),
    );

    const byCoordinator = new Map<
      string,
      {
        coordinator: { id: string; fullName: string; email: string };
        activeAssignmentsCount: number;
        departments: Set<string>;
        reviewsCompletedCount: number;
      }
    >();

    for (const assignment of assignments) {
      const existing = byCoordinator.get(assignment.coordinatorUserId) ?? {
        coordinator: assignment.coordinator,
        activeAssignmentsCount: 0,
        departments: new Set<string>(),
        reviewsCompletedCount: reviewsByCoordinator.get(assignment.coordinatorUserId) ?? 0,
      };
      existing.activeAssignmentsCount += 1;
      existing.departments.add(assignment.department.code);
      byCoordinator.set(assignment.coordinatorUserId, existing);
    }

    return Array.from(byCoordinator.values()).map((entry) => ({
      coordinator: entry.coordinator,
      activeAssignmentsCount: entry.activeAssignmentsCount,
      departments: Array.from(entry.departments),
      reviewsCompletedCount: entry.reviewsCompletedCount,
    }));
  }
}
