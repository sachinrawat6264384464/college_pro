import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import { EnrollmentStatus, RoleCode, StudentStatus } from '@cms/shared';
import type { AuthenticatedUser } from '../../core/auth/auth-context.interface';
import {
  buildPaginationMeta,
  getPaginationParams,
} from '../../core/dto/pagination-query.dto';
import { PrismaService } from '../../core/prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import type { RequestClientMeta } from '../auth/auth.types';
import { hashPassword } from '../auth/utils/auth-crypto.util';
import type { ResolvedAccessScope } from '../authorization/authorization.types';
import { ScopeResolverService } from '../authorization/scope-resolver.service';
import {
  CreateStudentDto,
  PromoteStudentEnrollmentDto,
  StudentQueryDto,
  UpdateStudentAdminDto,
  UpdateStudentSelfContactDto,
  UpdateStudentStatusDto,
} from './dto/students.dto';

const STUDENT_DETAIL_INCLUDE = {
  user: {
    select: {
      id: true,
      email: true,
      fullName: true,
      phone: true,
      avatarUrl: true,
      isActive: true,
      lastLoginAt: true,
    },
  },
  enrollments: {
    where: { deletedAt: null },
    orderBy: { enrolledAt: 'desc' },
    include: {
      branch: {
        select: {
          id: true,
          code: true,
          name: true,
          program: {
            select: {
              id: true,
              code: true,
              name: true,
              department: { select: { id: true, code: true, name: true } },
            },
          },
        },
      },
      academicYear: { select: { id: true, label: true } },
      section: { select: { id: true, name: true } },
      semester: { select: { id: true, number: true, name: true } },
    },
  },
  statusHistory: {
    orderBy: { createdAt: 'desc' },
    take: 20,
    select: {
      id: true,
      previousStatus: true,
      newStatus: true,
      reason: true,
      changedBy: true,
      createdAt: true,
    },
  },
} satisfies Prisma.StudentProfileInclude;

@Injectable()
export class StudentsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly auditService: AuditService,
    private readonly scopeResolver: ScopeResolverService,
  ) {}

  async list(scope: ResolvedAccessScope, query: StudentQueryDto) {
    const { skip, take, page, limit, sortOrder } = getPaginationParams(query);
    const search = query.search?.trim();

    const enrollmentScope = this.scopeResolver.buildEnrollmentWhereFilter(scope);
    const enrollmentQueryFilters: Prisma.StudentEnrollmentWhereInput = {
      deletedAt: null,
      ...(query.branchId ? { branchId: query.branchId } : {}),
      ...(query.academicYearId ? { academicYearId: query.academicYearId } : {}),
      ...(query.sectionId ? { sectionId: query.sectionId } : {}),
      ...(query.semesterId ? { semesterId: query.semesterId } : {}),
      ...(query.departmentId
        ? { branch: { program: { departmentId: query.departmentId } } }
        : {}),
    };

    const hasEnrollmentFilter = Boolean(
      !scope.isGlobalRead ||
        query.departmentId ||
        query.branchId ||
        query.academicYearId ||
        query.sectionId ||
        query.semesterId,
    );

    const where: Prisma.StudentProfileWhereInput = {
      institutionId: scope.institutionId,
      deletedAt: null,
      ...(query.status ? { status: query.status } : {}),
      ...(search
        ? {
            OR: [
              { enrollmentNumber: { contains: search, mode: 'insensitive' } },
              { rollNumber: { contains: search, mode: 'insensitive' } },
              { user: { fullName: { contains: search, mode: 'insensitive' } } },
              { user: { email: { contains: search, mode: 'insensitive' } } },
            ],
          }
        : {}),
      ...(hasEnrollmentFilter
        ? {
            enrollments: {
              some: {
                AND: [enrollmentScope, enrollmentQueryFilters],
              },
            },
          }
        : {}),
    };

    const [items, total] = await Promise.all([
      this.prisma.studentProfile.findMany({
        where,
        skip,
        take,
        orderBy: { [query.sortBy]: sortOrder },
        include: {
          user: STUDENT_DETAIL_INCLUDE.user,
          enrollments: {
            ...STUDENT_DETAIL_INCLUDE.enrollments,
            take: 1,
          },
        },
      }),
      this.prisma.studentProfile.count({ where }),
    ]);

    return { items, meta: buildPaginationMeta(page, limit, total) };
  }

  async findById(institutionId: string, studentId: string) {
    const student = await this.prisma.studentProfile.findFirst({
      where: { id: studentId, institutionId, deletedAt: null },
      include: STUDENT_DETAIL_INCLUDE,
    });
    if (!student) {
      throw new NotFoundException('Student profile not found');
    }
    return student;
  }

  async getSelfProfile(actor: AuthenticatedUser) {
    const student = await this.prisma.studentProfile.findFirst({
      where: { userId: actor.userId, institutionId: actor.institutionId, deletedAt: null },
      include: STUDENT_DETAIL_INCLUDE,
    });
    if (!student) {
      throw new NotFoundException('Student profile not found for current user');
    }
    return student;
  }

  async updateSelfContact(
    actor: AuthenticatedUser,
    dto: UpdateStudentSelfContactDto,
    meta: RequestClientMeta,
  ) {
    const existing = await this.prisma.studentProfile.findFirst({
      where: { userId: actor.userId, institutionId: actor.institutionId, deletedAt: null },
      include: {
        user: { select: { id: true, phone: true, avatarUrl: true } },
      },
    });
    if (!existing) {
      throw new NotFoundException('Student profile not found');
    }

    return this.prisma.$transaction(async (tx) => {
      const updatedUser = await tx.user.update({
        where: { id: actor.userId },
        data: {
          ...(dto.phone !== undefined ? { phone: dto.phone.trim() || null } : {}),
          ...(dto.avatarUrl !== undefined ? { avatarUrl: dto.avatarUrl.trim() || null } : {}),
        },
        select: {
          id: true,
          email: true,
          fullName: true,
          phone: true,
          avatarUrl: true,
        },
      });

      await this.auditService.record(
        {
          institutionId: actor.institutionId,
          actorId: actor.userId,
          action: 'STUDENT_SELF_CONTACT_UPDATED',
          entityType: 'StudentProfile',
          entityId: existing.id,
          beforeState: { phone: existing.user.phone, avatarUrl: existing.user.avatarUrl },
          afterState: { phone: updatedUser.phone, avatarUrl: updatedUser.avatarUrl },
          ...meta,
        },
        tx,
      );

      return updatedUser;
    });
  }

  async create(
    actor: AuthenticatedUser,
    dto: CreateStudentDto,
    meta: RequestClientMeta,
    scope?: ResolvedAccessScope,
  ) {
    const normalizedEmail = dto.email.trim().toLowerCase();
    const enrollmentNumber = dto.enrollmentNumber.trim().toUpperCase();

    const [existingEmail, existingEnrollment, studentRole] = await Promise.all([
      this.prisma.user.findFirst({
        where: { institutionId: actor.institutionId, email: normalizedEmail },
        select: { id: true },
      }),
      this.prisma.studentProfile.findFirst({
        where: { institutionId: actor.institutionId, enrollmentNumber },
        select: { id: true },
      }),
      this.prisma.role.findUnique({
        where: { code: RoleCode.STUDENT },
        select: { id: true },
      }),
    ]);

    if (existingEmail) {
      throw new ConflictException(`Email "${normalizedEmail}" already exists in institution`);
    }
    if (existingEnrollment) {
      throw new ConflictException(`Enrollment number "${enrollmentNumber}" already exists`);
    }
    if (!studentRole) {
      throw new BadRequestException('System STUDENT role is not seeded');
    }

    await this.assertValidEnrollmentHierarchy(actor.institutionId, {
      branchId: dto.branchId,
      academicYearId: dto.academicYearId,
      sectionId: dto.sectionId,
      semesterId: dto.semesterId,
    });

    if (scope && !scope.isGlobalWrite) {
      await this.scopeResolver.verifyTargetAccess(
        scope,
        {
          branchId: dto.branchId,
          academicYearId: dto.academicYearId,
          sectionId: dto.sectionId,
        },
        { allowCoordinatorWrite: true },
        'WRITE',
      );
    }

    const passwordHash = await hashPassword(dto.password);

    const profileId = await this.prisma.$transaction(async (tx) => {
      const createdUser = await tx.user.create({
        data: {
          institutionId: actor.institutionId,
          email: normalizedEmail,
          passwordHash,
          fullName: dto.fullName.trim(),
          phone: dto.phone?.trim() ?? null,
          isActive: true,
          userRoles: {
            create: {
              roleId: studentRole.id,
              assignedBy: actor.userId,
            },
          },
          studentProfile: {
            create: {
              institutionId: actor.institutionId,
              enrollmentNumber,
              rollNumber: dto.rollNumber?.trim() ?? null,
              admissionYear: dto.admissionYear,
              dateOfBirth: dto.dateOfBirth ? new Date(dto.dateOfBirth) : null,
              gender: dto.gender?.trim() ?? null,
              guardianName: dto.guardianName?.trim() ?? null,
              guardianPhone: dto.guardianPhone?.trim() ?? null,
              address: dto.address?.trim() ?? null,
              status: StudentStatus.ACTIVE,
              enrollments: {
                create: {
                  branchId: dto.branchId,
                  academicYearId: dto.academicYearId,
                  sectionId: dto.sectionId,
                  semesterId: dto.semesterId,
                  status: EnrollmentStatus.ACTIVE,
                },
              },
              statusHistory: {
                create: {
                  previousStatus: null,
                  newStatus: StudentStatus.ACTIVE,
                  reason: 'Initial student onboarding',
                  changedBy: actor.userId,
                },
              },
            },
          },
        },
        select: {
          studentProfile: {
            select: { id: true },
          },
        },
      });

      const createdProfileId = createdUser.studentProfile!.id;

      await this.auditService.record(
        {
          institutionId: actor.institutionId,
          actorId: actor.userId,
          action: 'STUDENT_CREATED',
          entityType: 'StudentProfile',
          entityId: createdProfileId,
          afterState: {
            enrollmentNumber,
            email: normalizedEmail,
            branchId: dto.branchId,
            academicYearId: dto.academicYearId,
            sectionId: dto.sectionId,
            semesterId: dto.semesterId,
          },
          ...meta,
        },
        tx,
      );

      return createdProfileId;
    });

    return this.findById(actor.institutionId, profileId);
  }

  async updateAdmin(
    actor: AuthenticatedUser,
    studentId: string,
    dto: UpdateStudentAdminDto,
    meta: RequestClientMeta,
  ) {
    const existing = await this.prisma.studentProfile.findFirst({
      where: { id: studentId, institutionId: actor.institutionId, deletedAt: null },
      include: { user: { select: { id: true, fullName: true, phone: true } } },
    });
    if (!existing) {
      throw new NotFoundException('Student profile not found');
    }

    return this.prisma.$transaction(async (tx) => {
      if (dto.fullName !== undefined || dto.phone !== undefined) {
        await tx.user.update({
          where: { id: existing.userId },
          data: {
            ...(dto.fullName !== undefined ? { fullName: dto.fullName.trim() } : {}),
            ...(dto.phone !== undefined ? { phone: dto.phone.trim() || null } : {}),
          },
        });
      }

      const updated = await tx.studentProfile.update({
        where: { id: existing.id },
        data: {
          ...(dto.rollNumber !== undefined ? { rollNumber: dto.rollNumber.trim() || null } : {}),
          ...(dto.dateOfBirth !== undefined ? { dateOfBirth: new Date(dto.dateOfBirth) } : {}),
          ...(dto.gender !== undefined ? { gender: dto.gender.trim() || null } : {}),
          ...(dto.guardianName !== undefined
            ? { guardianName: dto.guardianName.trim() || null }
            : {}),
          ...(dto.guardianPhone !== undefined
            ? { guardianPhone: dto.guardianPhone.trim() || null }
            : {}),
          ...(dto.address !== undefined ? { address: dto.address.trim() || null } : {}),
        },
        include: STUDENT_DETAIL_INCLUDE,
      });

      await this.auditService.record(
        {
          institutionId: actor.institutionId,
          actorId: actor.userId,
          action: 'STUDENT_UPDATED',
          entityType: 'StudentProfile',
          entityId: existing.id,
          beforeState: {
            fullName: existing.user.fullName,
            phone: existing.user.phone,
            rollNumber: existing.rollNumber,
          },
          afterState: {
            fullName: updated.user.fullName,
            phone: updated.user.phone,
            rollNumber: updated.rollNumber,
          },
          ...meta,
        },
        tx,
      );

      return updated;
    });
  }

  async promoteEnrollment(
    actor: AuthenticatedUser,
    studentId: string,
    dto: PromoteStudentEnrollmentDto,
    meta: RequestClientMeta,
    scope?: ResolvedAccessScope,
  ) {
    const existing = await this.prisma.studentProfile.findFirst({
      where: { id: studentId, institutionId: actor.institutionId, deletedAt: null },
      select: { id: true, enrollmentNumber: true },
    });
    if (!existing) {
      throw new NotFoundException('Student profile not found');
    }

    await this.assertValidEnrollmentHierarchy(actor.institutionId, dto);

    if (scope && !scope.isGlobalWrite) {
      await this.scopeResolver.verifyTargetAccess(
        scope,
        {
          branchId: dto.branchId,
          academicYearId: dto.academicYearId,
          sectionId: dto.sectionId,
        },
        { allowCoordinatorWrite: true },
        'WRITE',
      );
    }

    const existingSemesterEnrollment = await this.prisma.studentEnrollment.findFirst({
      where: { studentId: existing.id, semesterId: dto.semesterId, deletedAt: null },
      select: { id: true },
    });
    if (existingSemesterEnrollment) {
      throw new ConflictException('Student already has an enrollment in the target semester');
    }

    const now = new Date();
    return this.prisma.$transaction(async (tx) => {
      await tx.studentEnrollment.updateMany({
        where: { studentId: existing.id, status: EnrollmentStatus.ACTIVE, deletedAt: null },
        data: {
          status: dto.previousEnrollmentOutcome,
          completedAt: now,
        },
      });

      const created = await tx.studentEnrollment.create({
        data: {
          studentId: existing.id,
          branchId: dto.branchId,
          academicYearId: dto.academicYearId,
          sectionId: dto.sectionId,
          semesterId: dto.semesterId,
          status: EnrollmentStatus.ACTIVE,
        },
        include: STUDENT_DETAIL_INCLUDE.enrollments.include,
      });

      await this.auditService.record(
        {
          institutionId: actor.institutionId,
          actorId: actor.userId,
          action: 'STUDENT_ENROLLMENT_CREATED',
          entityType: 'StudentEnrollment',
          entityId: created.id,
          afterState: {
            studentId: existing.id,
            branchId: dto.branchId,
            academicYearId: dto.academicYearId,
            sectionId: dto.sectionId,
            semesterId: dto.semesterId,
            previousOutcome: dto.previousEnrollmentOutcome,
          },
          ...meta,
        },
        tx,
      );

      return created;
    });
  }

  async updateStatus(
    actor: AuthenticatedUser,
    studentId: string,
    dto: UpdateStudentStatusDto,
    meta: RequestClientMeta,
  ) {
    const existing = await this.prisma.studentProfile.findFirst({
      where: { id: studentId, institutionId: actor.institutionId, deletedAt: null },
      select: { id: true, userId: true, status: true },
    });
    if (!existing) {
      throw new NotFoundException('Student profile not found');
    }

    const deactivateUser =
      dto.status === StudentStatus.SUSPENDED ||
      dto.status === StudentStatus.DROPPED ||
      dto.status === StudentStatus.ARCHIVED;

    const now = new Date();
    return this.prisma.$transaction(async (tx) => {
      const updated = await tx.studentProfile.update({
        where: { id: existing.id },
        data: {
          status: dto.status,
          ...(dto.status === StudentStatus.GRADUATED ? { graduatedAt: now } : {}),
        },
        include: STUDENT_DETAIL_INCLUDE,
      });

      await tx.studentStatusHistory.create({
        data: {
          studentId: existing.id,
          previousStatus: existing.status,
          newStatus: dto.status,
          reason: dto.reason?.trim() ?? null,
          changedBy: actor.userId,
        },
      });

      if (deactivateUser) {
        await tx.user.update({
          where: { id: existing.userId },
          data: { isActive: false },
        });
        await tx.userSession.updateMany({
          where: { userId: existing.userId, revokedAt: null },
          data: { revokedAt: now },
        });
      } else if (dto.status === StudentStatus.ACTIVE) {
        await tx.user.update({
          where: { id: existing.userId },
          data: { isActive: true },
        });
      }

      await this.auditService.record(
        {
          institutionId: actor.institutionId,
          actorId: actor.userId,
          action: 'STUDENT_STATUS_CHANGED',
          entityType: 'StudentProfile',
          entityId: existing.id,
          beforeState: { status: existing.status },
          afterState: { status: dto.status, reason: dto.reason ?? null },
          ...meta,
        },
        tx,
      );

      return updated;
    });
  }

  async archiveStudent(actor: AuthenticatedUser, studentId: string, meta: RequestClientMeta) {
    const existing = await this.prisma.studentProfile.findFirst({
      where: { id: studentId, institutionId: actor.institutionId, deletedAt: null },
      select: { id: true, userId: true, status: true, enrollmentNumber: true },
    });
    if (!existing) {
      throw new NotFoundException('Student profile not found');
    }

    const now = new Date();
    await this.prisma.$transaction(async (tx) => {
      await tx.studentProfile.update({
        where: { id: existing.id },
        data: { deletedAt: now, status: StudentStatus.ARCHIVED },
      });
      await tx.studentStatusHistory.create({
        data: {
          studentId: existing.id,
          previousStatus: existing.status,
          newStatus: StudentStatus.ARCHIVED,
          reason: 'Archived by administrator',
          changedBy: actor.userId,
        },
      });
      await tx.user.update({
        where: { id: existing.userId },
        data: { deletedAt: now, isActive: false },
      });
      await tx.userSession.updateMany({
        where: { userId: existing.userId, revokedAt: null },
        data: { revokedAt: now },
      });
      await this.auditService.record(
        {
          institutionId: actor.institutionId,
          actorId: actor.userId,
          action: 'STUDENT_ARCHIVED',
          entityType: 'StudentProfile',
          entityId: existing.id,
          beforeState: { status: existing.status, enrollmentNumber: existing.enrollmentNumber },
          afterState: { status: StudentStatus.ARCHIVED, deletedAt: now },
          ...meta,
        },
        tx,
      );
    });

    return { message: 'Student archived successfully' };
  }

  private async assertValidEnrollmentHierarchy(
    institutionId: string,
    ids: {
      branchId: string;
      academicYearId: string;
      sectionId: string;
      semesterId: string;
    },
  ): Promise<void> {
    const [branch, academicYear, section, semester] = await Promise.all([
      this.prisma.branch.findFirst({
        where: { id: ids.branchId, institutionId, deletedAt: null },
        select: { id: true },
      }),
      this.prisma.academicYear.findFirst({
        where: { id: ids.academicYearId, institutionId, deletedAt: null },
        select: { id: true },
      }),
      this.prisma.section.findFirst({
        where: {
          id: ids.sectionId,
          institutionId,
          branchId: ids.branchId,
          academicYearId: ids.academicYearId,
          deletedAt: null,
        },
        select: { id: true },
      }),
      this.prisma.semester.findFirst({
        where: {
          id: ids.semesterId,
          institutionId,
          academicYearId: ids.academicYearId,
          deletedAt: null,
        },
        select: { id: true },
      }),
    ]);

    if (!branch) {
      throw new NotFoundException('Branch not found');
    }
    if (!academicYear) {
      throw new NotFoundException('Academic year not found');
    }
    if (!section) {
      throw new BadRequestException('Section does not belong to the selected branch and academic year');
    }
    if (!semester) {
      throw new BadRequestException('Semester does not belong to the selected academic year');
    }
  }
}
