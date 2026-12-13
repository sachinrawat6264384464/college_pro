import { ForbiddenException, Injectable } from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import { RoleCode } from '@cms/shared';
import type { AuthenticatedUser } from '../../core/auth/auth-context.interface';
import { PrismaService } from '../../core/prisma/prisma.service';
import type {
  CoordinatorScopeRule,
  ResolvedAccessScope,
  ScopeAccessType,
  ScopeCheckOptions,
  ScopeTargetHints,
} from './authorization.types';

interface AcademicTargetCoords {
  departmentId?: string;
  branchId?: string;
  academicYearId?: string;
  sectionId?: string;
}

@Injectable()
export class ScopeResolverService {
  constructor(private readonly prisma: PrismaService) {}

  async resolveForUser(user: AuthenticatedUser): Promise<ResolvedAccessScope> {
    const roles = user.roles ?? [];
    const isGlobalWrite =
      roles.includes(RoleCode.SUPER_ADMIN) || roles.includes(RoleCode.COLLEGE_ADMIN);
    const isGlobalRead = isGlobalWrite || roles.includes(RoleCode.AUDITOR);

    const now = new Date();

    const [hodDepartments, coordinatorAssignments, facultyProfiles, studentProfile] =
      await Promise.all([
        roles.includes(RoleCode.HOD)
          ? this.prisma.department.findMany({
              where: {
                institutionId: user.institutionId,
                hodUserId: user.userId,
                isActive: true,
                deletedAt: null,
              },
              select: { id: true },
            })
          : Promise.resolve([]),
        roles.includes(RoleCode.DEPARTMENT_COORDINATOR)
          ? this.prisma.coordinatorAssignment.findMany({
              where: {
                institutionId: user.institutionId,
                coordinatorUserId: user.userId,
                isActive: true,
                deletedAt: null,
                effectiveFrom: { lte: now },
                OR: [{ effectiveTo: null }, { effectiveTo: { gte: now } }],
              },
              select: {
                id: true,
                departmentId: true,
                branchId: true,
                academicYearId: true,
                sectionId: true,
              },
            })
          : Promise.resolve([]),
        roles.includes(RoleCode.FACULTY)
          ? this.prisma.facultyProfile.findMany({
              where: {
                institutionId: user.institutionId,
                userId: user.userId,
                isActive: true,
                deletedAt: null,
              },
              select: { departmentId: true },
            })
          : Promise.resolve([]),
        roles.includes(RoleCode.STUDENT)
          ? this.prisma.studentProfile.findFirst({
              where: {
                institutionId: user.institutionId,
                userId: user.userId,
                deletedAt: null,
              },
              select: { id: true },
            })
          : Promise.resolve(null),
      ]);

    return {
      userId: user.userId,
      institutionId: user.institutionId,
      roles,
      isGlobalRead,
      isGlobalWrite,
      hodDepartmentIds: hodDepartments.map((d) => d.id),
      coordinatorAssignments: coordinatorAssignments.map((a) => ({
        assignmentId: a.id,
        departmentId: a.departmentId,
        branchId: a.branchId,
        academicYearId: a.academicYearId,
        sectionId: a.sectionId,
      })),
      facultyDepartmentIds: facultyProfiles.map((f) => f.departmentId),
      studentProfileId: studentProfile?.id ?? null,
    };
  }

  /**
   * Builds a fail-closed Prisma filter on StudentEnrollment so list/search queries
   * never return records outside the caller's authorized scope.
   */
  buildEnrollmentWhereFilter(scope: ResolvedAccessScope): Prisma.StudentEnrollmentWhereInput {
    if (scope.isGlobalRead) {
      return {
        deletedAt: null,
        student: {
          institutionId: scope.institutionId,
          deletedAt: null,
        },
      };
    }

    const orFilters: Prisma.StudentEnrollmentWhereInput[] = [];

    if (scope.hodDepartmentIds.length > 0) {
      orFilters.push({
        branch: {
          program: {
            departmentId: { in: scope.hodDepartmentIds },
          },
        },
      });
    }

    for (const rule of scope.coordinatorAssignments) {
      orFilters.push({
        branch: {
          program: {
            departmentId: rule.departmentId,
          },
        },
        ...(rule.branchId ? { branchId: rule.branchId } : {}),
        ...(rule.academicYearId ? { academicYearId: rule.academicYearId } : {}),
        ...(rule.sectionId ? { sectionId: rule.sectionId } : {}),
      });
    }

    if (scope.facultyDepartmentIds.length > 0) {
      orFilters.push({
        branch: {
          program: {
            departmentId: { in: scope.facultyDepartmentIds },
          },
        },
      });
    }

    if (scope.studentProfileId) {
      orFilters.push({
        studentId: scope.studentProfileId,
      });
    }

    if (orFilters.length === 0) {
      return { id: { in: [] } };
    }

    return {
      deletedAt: null,
      student: {
        institutionId: scope.institutionId,
        deletedAt: null,
      },
      OR: orFilters,
    };
  }

  async verifyTargetAccess(
    scope: ResolvedAccessScope,
    hints: ScopeTargetHints,
    options: ScopeCheckOptions,
    accessType: ScopeAccessType,
  ): Promise<void> {
    const hasExplicitTarget = Boolean(
      hints.studentId ||
        hints.userId ||
        hints.submissionId ||
        hints.certificateId ||
        hints.sectionId ||
        hints.branchId ||
        hints.programId ||
        hints.departmentId ||
        hints.academicYearId,
    );

    if (scope.isGlobalWrite) {
      if (hasExplicitTarget) {
        await this.assertTargetExistsInInstitution(scope.institutionId, hints);
      }
      return;
    }

    if (scope.isGlobalRead && accessType === 'READ' && options.allowAuditorRead !== false) {
      if (hasExplicitTarget) {
        await this.assertTargetExistsInInstitution(scope.institutionId, hints);
      }
      return;
    }

    // Student self-access check (cannot access foreign studentId/userId/submissionId or org structures)
    if (options.allowSelfStudent && scope.studentProfileId) {
      const hasAcademicContainerTarget = Boolean(
        hints.departmentId ||
          hints.programId ||
          hints.branchId ||
          hints.sectionId ||
          hints.academicYearId,
      );
      const noForeignIds =
        (!hints.studentId || hints.studentId === scope.studentProfileId) &&
        (!hints.userId || hints.userId === scope.userId);

      if (!hasAcademicContainerTarget && noForeignIds) {
        if (hints.submissionId !== undefined) {
          const ownSubmission = await this.prisma.achievementSubmission.findFirst({
            where: {
              id: hints.submissionId,
              institutionId: scope.institutionId,
              deletedAt: null,
            },
            select: { studentId: true },
          });
          if (ownSubmission && ownSubmission.studentId === scope.studentProfileId) {
            return;
          }
          // Fall through only if caller also holds non-student scoped roles; pure Student will be denied below
        } else if (hints.certificateId !== undefined) {
          const ownCert = await this.prisma.certificate.findFirst({
            where: {
              id: hints.certificateId,
              institutionId: scope.institutionId,
              deletedAt: null,
            },
            select: {
              submission: {
                select: { studentId: true },
              },
            },
          });
          if (ownCert && ownCert.submission.studentId === scope.studentProfileId) {
            return;
          }
          // Fall through only if caller also holds non-student scoped roles; pure Student will be denied below
        } else if (
          (hints.studentId !== undefined && hints.studentId === scope.studentProfileId) ||
          (hints.userId !== undefined && hints.userId === scope.userId) ||
          (options.selfOnlyRoute === true &&
            hints.studentId === undefined &&
            hints.userId === undefined)
        ) {
          return;
        }
      }
    }

    // Resolve authoritative hierarchy for any targeted resource IDs
    const resolvedTargets = await this.resolveTargetCoordinates(scope.institutionId, hints);

    // HOD read-only department monitoring
    if (
      accessType === 'READ' &&
      options.allowHodRead !== false &&
      scope.hodDepartmentIds.length > 0
    ) {
      if (this.matchesDepartmentSet(scope.hodDepartmentIds, resolvedTargets)) {
        return;
      }
    }

    // Department Coordinator assignment isolation
    const coordinatorAllowed =
      (accessType === 'READ' && options.allowCoordinatorRead !== false) ||
      (accessType === 'WRITE' && options.allowCoordinatorWrite === true);

    if (coordinatorAllowed && scope.coordinatorAssignments.length > 0) {
      if (
        this.matchesAnyCoordinatorRule(
          scope.coordinatorAssignments,
          resolvedTargets,
          options.allowNarrowedParentList === true,
        )
      ) {
        return;
      }
    }

    // Faculty read-only department student access
    if (
      accessType === 'READ' &&
      options.allowFacultyRead !== false &&
      scope.facultyDepartmentIds.length > 0
    ) {
      if (this.matchesDepartmentSet(scope.facultyDepartmentIds, resolvedTargets)) {
        return;
      }
    }

    throw new ForbiddenException('Access denied: target resource is outside your authorized scope');
  }

  private matchesDepartmentSet(
    allowedDepartmentIds: readonly string[],
    targets: AcademicTargetCoords[],
  ): boolean {
    if (targets.length === 0) {
      return allowedDepartmentIds.length > 0;
    }
    return targets.some(
      (target) => target.departmentId !== undefined && allowedDepartmentIds.includes(target.departmentId),
    );
  }

  private matchesAnyCoordinatorRule(
    rules: readonly CoordinatorScopeRule[],
    targets: AcademicTargetCoords[],
    allowNarrowedParentList: boolean,
  ): boolean {
    if (targets.length === 0) {
      return rules.length > 0;
    }
    return targets.some((target) =>
      rules.some((rule) => this.ruleMatchesTarget(rule, target, allowNarrowedParentList)),
    );
  }

  private ruleMatchesTarget(
    rule: CoordinatorScopeRule,
    target: AcademicTargetCoords,
    allowNarrowedParentList: boolean,
  ): boolean {
    if (target.departmentId && rule.departmentId !== target.departmentId) {
      return false;
    }
    if (rule.branchId !== null && target.branchId !== undefined && rule.branchId !== target.branchId) {
      return false;
    }
    if (
      rule.academicYearId !== null &&
      target.academicYearId !== undefined &&
      rule.academicYearId !== target.academicYearId
    ) {
      return false;
    }
    if (
      rule.sectionId !== null &&
      target.sectionId !== undefined &&
      rule.sectionId !== target.sectionId
    ) {
      return false;
    }

    if (!allowNarrowedParentList) {
      // Prevent a section/branch/year-restricted coordinator from accessing full parent container endpoints
      if (
        rule.branchId !== null &&
        target.branchId === undefined &&
        target.departmentId !== undefined
      ) {
        return false;
      }
      if (
        rule.academicYearId !== null &&
        target.academicYearId === undefined &&
        (target.departmentId !== undefined || target.branchId !== undefined)
      ) {
        return false;
      }
      if (
        rule.sectionId !== null &&
        target.sectionId === undefined &&
        (target.departmentId !== undefined || target.branchId !== undefined)
      ) {
        return false;
      }
    }

    return true;
  }

  private async assertTargetExistsInInstitution(
    institutionId: string,
    hints: ScopeTargetHints,
  ): Promise<void> {
    await this.resolveTargetCoordinates(institutionId, hints);
  }

  private async resolveTargetCoordinates(
    institutionId: string,
    hints: ScopeTargetHints,
  ): Promise<AcademicTargetCoords[]> {
    if (hints.certificateId) {
      const certificate = await this.prisma.certificate.findFirst({
        where: {
          id: hints.certificateId,
          institutionId,
          deletedAt: null,
        },
        include: {
          submission: {
            include: {
              enrollment: {
                include: {
                  branch: {
                    include: {
                      program: {
                        select: { departmentId: true },
                      },
                    },
                  },
                },
              },
            },
          },
        },
      });

      if (!certificate || certificate.submission.deletedAt !== null) {
        throw new ForbiddenException('Target certificate is outside your institution or unavailable');
      }

      return [
        {
          departmentId: certificate.submission.enrollment.branch.program.departmentId,
          branchId: certificate.submission.enrollment.branchId,
          academicYearId: certificate.submission.enrollment.academicYearId,
          sectionId: certificate.submission.enrollment.sectionId,
        },
      ];
    }

    if (hints.submissionId) {
      const submission = await this.prisma.achievementSubmission.findFirst({
        where: {
          id: hints.submissionId,
          institutionId,
          deletedAt: null,
        },
        include: {
          enrollment: {
            include: {
              branch: {
                include: {
                  program: {
                    select: { departmentId: true },
                  },
                },
              },
            },
          },
        },
      });

      if (!submission) {
        throw new ForbiddenException('Target submission is outside your institution or unavailable');
      }

      return [
        {
          departmentId: submission.enrollment.branch.program.departmentId,
          branchId: submission.enrollment.branchId,
          academicYearId: submission.enrollment.academicYearId,
          sectionId: submission.enrollment.sectionId,
        },
      ];
    }

    if (hints.studentId) {
      const student = await this.prisma.studentProfile.findFirst({
        where: {
          id: hints.studentId,
          institutionId,
          deletedAt: null,
        },
        include: {
          enrollments: {
            where: { deletedAt: null },
            include: {
              branch: {
                include: {
                  program: {
                    select: { departmentId: true },
                  },
                },
              },
            },
          },
        },
      });

      if (!student) {
        throw new ForbiddenException('Target student is outside your institution or unavailable');
      }

      if (student.enrollments.length === 0) {
        return [{ departmentId: '__UNENROLLED__' }];
      }

      return student.enrollments.map((enrollment) => ({
        departmentId: enrollment.branch.program.departmentId,
        branchId: enrollment.branchId,
        academicYearId: enrollment.academicYearId,
        sectionId: enrollment.sectionId,
      }));
    }

    if (hints.userId) {
      const targetUser = await this.prisma.user.findFirst({
        where: {
          id: hints.userId,
          institutionId,
          deletedAt: null,
        },
        include: {
          studentProfile: {
            select: { id: true },
          },
        },
      });

      if (!targetUser) {
        throw new ForbiddenException('Target user is outside your institution or unavailable');
      }

      if (targetUser.studentProfile) {
        return this.resolveTargetCoordinates(institutionId, {
          studentId: targetUser.studentProfile.id,
        });
      }

      return [{ departmentId: '__NON_STUDENT_USER__' }];
    }

    if (hints.sectionId) {
      const section = await this.prisma.section.findFirst({
        where: {
          id: hints.sectionId,
          institutionId,
          deletedAt: null,
        },
        include: {
          branch: {
            include: {
              program: {
                select: { id: true, departmentId: true },
              },
            },
          },
        },
      });

      if (!section) {
        throw new ForbiddenException('Target section is outside your institution or unavailable');
      }

      if (
        (hints.branchId && section.branchId !== hints.branchId) ||
        (hints.academicYearId && section.academicYearId !== hints.academicYearId) ||
        (hints.programId && section.branch.program.id !== hints.programId) ||
        (hints.departmentId && section.branch.program.departmentId !== hints.departmentId)
      ) {
        throw new ForbiddenException('Inconsistent academic hierarchy identifiers supplied');
      }

      return [
        {
          departmentId: section.branch.program.departmentId,
          branchId: section.branchId,
          academicYearId: section.academicYearId,
          sectionId: section.id,
        },
      ];
    }

    if (hints.branchId) {
      const branch = await this.prisma.branch.findFirst({
        where: {
          id: hints.branchId,
          institutionId,
          deletedAt: null,
        },
        include: {
          program: {
            select: { id: true, departmentId: true },
          },
        },
      });

      if (!branch) {
        throw new ForbiddenException('Target branch is outside your institution or unavailable');
      }

      if (
        (hints.programId && branch.program.id !== hints.programId) ||
        (hints.departmentId && branch.program.departmentId !== hints.departmentId)
      ) {
        throw new ForbiddenException('Inconsistent academic hierarchy identifiers supplied');
      }

      return [
        {
          departmentId: branch.program.departmentId,
          branchId: branch.id,
          academicYearId: hints.academicYearId,
        },
      ];
    }

    if (hints.programId) {
      const program = await this.prisma.program.findFirst({
        where: {
          id: hints.programId,
          institutionId,
          deletedAt: null,
        },
        select: { id: true, departmentId: true },
      });

      if (!program) {
        throw new ForbiddenException('Target program is outside your institution or unavailable');
      }

      if (hints.departmentId && program.departmentId !== hints.departmentId) {
        throw new ForbiddenException('Inconsistent academic hierarchy identifiers supplied');
      }

      return [
        {
          departmentId: program.departmentId,
          academicYearId: hints.academicYearId,
        },
      ];
    }

    if (hints.departmentId) {
      const department = await this.prisma.department.findFirst({
        where: {
          id: hints.departmentId,
          institutionId,
          deletedAt: null,
        },
        select: { id: true },
      });

      if (!department) {
        throw new ForbiddenException('Target department is outside your institution or unavailable');
      }

      return [
        {
          departmentId: department.id,
          academicYearId: hints.academicYearId,
        },
      ];
    }

    if (hints.academicYearId) {
      const academicYear = await this.prisma.academicYear.findFirst({
        where: {
          id: hints.academicYearId,
          institutionId,
          deletedAt: null,
        },
        select: { id: true },
      });

      if (!academicYear) {
        throw new ForbiddenException(
          'Target academic year is outside your institution or unavailable',
        );
      }

      return [{ academicYearId: academicYear.id }];
    }

    return [];
  }
}
