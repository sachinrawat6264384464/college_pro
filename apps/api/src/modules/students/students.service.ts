import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
  Optional,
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
import { MailService } from '../mail/mail.service';
import {
  decryptIssuedPassword,
  encryptIssuedPassword,
  generateReadableTempPassword,
} from './credential-crypto.util';
import {
  CreateStudentDto,
  IssueStudentCredentialsDto,
  PromoteStudentEnrollmentDto,
  SendStudentCredentialsEmailDto,
  StudentCredentialsQueryDto,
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
    @Optional() private readonly mailService?: MailService,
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

    return {
      items: items.map((item) => this.sanitizeStudentRecord(item, false)),
      meta: buildPaginationMeta(page, limit, total),
    };
  }

  async findById(institutionId: string, studentId: string, includeCredentialSecrets = false) {
    const student = await this.prisma.studentProfile.findFirst({
      where: { id: studentId, institutionId, deletedAt: null },
      include: STUDENT_DETAIL_INCLUDE,
    });
    if (!student) {
      throw new NotFoundException('Student profile not found');
    }
    return this.sanitizeStudentRecord(student, includeCredentialSecrets);
  }

  async getSelfProfile(actor: AuthenticatedUser) {
    const student = await this.prisma.studentProfile.findFirst({
      where: { userId: actor.userId, institutionId: actor.institutionId, deletedAt: null },
      include: STUDENT_DETAIL_INCLUDE,
    });
    if (!student) {
      throw new NotFoundException('Student profile not found for current user');
    }
    return this.sanitizeStudentRecord(student, false);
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

    const plainPassword = dto.password?.trim() || generateReadableTempPassword();
    const passwordHash = await hashPassword(plainPassword);
    const issuedPasswordEnc = encryptIssuedPassword(plainPassword);
    const now = new Date();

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
              issuedPasswordEnc,
              credentialsIssuedAt: now,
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

    return this.findById(actor.institutionId, profileId, true);
  }

  async listCredentials(scope: ResolvedAccessScope, query: StudentCredentialsQueryDto) {
    const { skip, take, page, limit, sortOrder } = getPaginationParams(query);
    const search = query.search?.trim();

    const baseScopeWhere = this.buildScopedStudentWhere(scope, query.semesterId, search);
    const statusFilterWhere: Prisma.StudentProfileWhereInput =
      query.credentialStatus === 'PENDING'
        ? { issuedPasswordEnc: null, credentialsActivatedAt: null }
        : query.credentialStatus === 'GENERATED'
          ? { issuedPasswordEnc: { not: null }, credentialsSentAt: null, credentialsActivatedAt: null }
          : query.credentialStatus === 'EMAILED'
            ? {
                issuedPasswordEnc: { not: null },
                credentialsSentAt: { not: null },
                credentialsActivatedAt: null,
              }
            : query.credentialStatus === 'ACTIVATED'
              ? { credentialsActivatedAt: { not: null } }
              : {};

    const where: Prisma.StudentProfileWhereInput = {
      ...baseScopeWhere,
      ...statusFilterWhere,
    };

    const [
      items,
      total,
      totalInScope,
      pendingCount,
      readyToEmailCount,
      emailedCount,
      activatedCount,
    ] = await Promise.all([
      this.prisma.studentProfile.findMany({
        where,
        skip,
        take,
        orderBy: { enrollmentNumber: sortOrder },
        include: {
          user: STUDENT_DETAIL_INCLUDE.user,
          enrollments: {
            ...STUDENT_DETAIL_INCLUDE.enrollments,
            take: 1,
          },
        },
      }),
      this.prisma.studentProfile.count({ where }),
      this.prisma.studentProfile.count({ where: baseScopeWhere }),
      this.prisma.studentProfile.count({
        where: { ...baseScopeWhere, issuedPasswordEnc: null, credentialsActivatedAt: null },
      }),
      this.prisma.studentProfile.count({
        where: {
          ...baseScopeWhere,
          issuedPasswordEnc: { not: null },
          credentialsSentAt: null,
          credentialsActivatedAt: null,
        },
      }),
      this.prisma.studentProfile.count({
        where: {
          ...baseScopeWhere,
          issuedPasswordEnc: { not: null },
          credentialsSentAt: { not: null },
          credentialsActivatedAt: null,
        },
      }),
      this.prisma.studentProfile.count({
        where: { ...baseScopeWhere, credentialsActivatedAt: { not: null } },
      }),
    ]);

    return {
      items: items.map((item) => this.sanitizeStudentRecord(item, true)),
      meta: buildPaginationMeta(page, limit, total),
      summary: {
        totalInScope,
        pendingCount,
        readyToEmailCount,
        emailedCount,
        activatedCount,
      },
    };
  }

  async issueCredentials(
    actor: AuthenticatedUser,
    scope: ResolvedAccessScope,
    dto: IssueStudentCredentialsDto,
    meta: RequestClientMeta,
  ) {
    const requestedIds = dto.studentIds?.length ? Array.from(new Set(dto.studentIds)) : undefined;
    const baseScopeWhere = this.buildScopedStudentWhere(scope, dto.semesterId);

    const studentsInScope = await this.prisma.studentProfile.findMany({
      where: {
        ...baseScopeWhere,
        ...(requestedIds ? { id: { in: requestedIds } } : {}),
      },
      orderBy: { enrollmentNumber: 'asc' },
      include: {
        user: { select: { id: true, email: true, fullName: true } },
      },
    });

    if (requestedIds && studentsInScope.length !== requestedIds.length) {
      throw new ForbiddenException('One or more selected students are outside your assigned scope');
    }

    const forceRegenerate = Boolean(dto.regenerateAll) || Boolean(requestedIds?.length);
    const shouldOnlyMissing = forceRegenerate ? false : dto.onlyMissing !== false;

    const targetStudents = shouldOnlyMissing
      ? studentsInScope.filter((s) => !s.issuedPasswordEnc && !s.credentialsActivatedAt)
      : studentsInScope;

    if (targetStudents.length === 0) {
      return {
        totalInScope: studentsInScope.length,
        issuedCount: 0,
        skippedAlreadyIssuedCount: studentsInScope.length,
        items: [],
      };
    }

    const issuedAt = new Date();
    const prepared = await Promise.all(
      targetStudents.map(async (student) => {
        const plainPassword = generateReadableTempPassword();
        const passwordHash = await hashPassword(plainPassword);
        const issuedPasswordEnc = encryptIssuedPassword(plainPassword);
        return {
          student,
          plainPassword,
          passwordHash,
          issuedPasswordEnc,
        };
      }),
    );

    await this.prisma.$transaction(async (tx) => {
      for (const entry of prepared) {
        await Promise.all([
          tx.user.update({
            where: { id: entry.student.userId },
            data: { passwordHash: entry.passwordHash },
          }),
          tx.studentProfile.update({
            where: { id: entry.student.id },
            data: {
              issuedPasswordEnc: entry.issuedPasswordEnc,
              credentialsIssuedAt: issuedAt,
              credentialsActivatedAt: null,
            },
          }),
          tx.userSession.updateMany({
            where: { userId: entry.student.userId, revokedAt: null },
            data: { revokedAt: issuedAt },
          }),
        ]);
      }

      await this.auditService.record(
        {
          institutionId: actor.institutionId,
          actorId: actor.userId,
          action: 'STUDENT_CREDENTIALS_ISSUED_BULK',
          entityType: 'StudentProfile',
          entityId: prepared[0]!.student.id,
          afterState: {
            issuedCount: prepared.length,
            semesterId: dto.semesterId ?? null,
            regenerateAll: forceRegenerate,
            enrollmentNumbers: prepared.slice(0, 50).map((p) => p.student.enrollmentNumber),
          },
          ...meta,
        },
        tx,
      );
    });

    return {
      totalInScope: studentsInScope.length,
      issuedCount: prepared.length,
      skippedAlreadyIssuedCount: studentsInScope.length - prepared.length,
      items: prepared.map((entry) => ({
        studentId: entry.student.id,
        enrollmentNumber: entry.student.enrollmentNumber,
        loginUsername: entry.student.enrollmentNumber,
        fullName: entry.student.user.fullName,
        email: entry.student.user.email,
        issuedPassword: entry.plainPassword,
        credentialsIssuedAt: issuedAt,
      })),
    };
  }

  async sendCredentialEmails(
    actor: AuthenticatedUser,
    scope: ResolvedAccessScope,
    dto: SendStudentCredentialsEmailDto,
    meta: RequestClientMeta,
  ) {
    if (!this.mailService) {
      throw new BadRequestException('Email service is unavailable');
    }

    const requestedIds = dto.studentIds?.length ? Array.from(new Set(dto.studentIds)) : undefined;
    const baseScopeWhere = this.buildScopedStudentWhere(scope, dto.semesterId);

    const [institution, studentsInScope] = await Promise.all([
      this.prisma.institution.findUnique({
        where: { id: actor.institutionId },
        select: { name: true },
      }),
      this.prisma.studentProfile.findMany({
        where: {
          ...baseScopeWhere,
          ...(requestedIds ? { id: { in: requestedIds } } : {}),
        },
        orderBy: { enrollmentNumber: 'asc' },
        include: {
          user: { select: { id: true, email: true, fullName: true, isActive: true } },
          enrollments: {
            ...STUDENT_DETAIL_INCLUDE.enrollments,
            take: 1,
          },
        },
      }),
    ]);

    if (requestedIds && studentsInScope.length !== requestedIds.length) {
      throw new ForbiddenException('One or more selected students are outside your assigned scope');
    }

    const institutionName = institution?.name ?? 'CampusCore College';
    let skippedNoCredentialsCount = 0;

    const sendCandidates = studentsInScope.filter((student) => {
      if (!student.user.isActive) return false;
      const plain = decryptIssuedPassword(student.issuedPasswordEnc);
      if (!plain) {
        skippedNoCredentialsCount += 1;
        return false;
      }
      if (dto.onlyUnsent && student.credentialsSentAt) {
        return false;
      }
      return true;
    });

    const sentIds: string[] = [];
    const failures: Array<{ enrollmentNumber: string; email: string; reason: string }> = [];
    const batchSize = 5;

    for (let i = 0; i < sendCandidates.length; i += batchSize) {
      const batch = sendCandidates.slice(i, i + batchSize);
      const results = await Promise.all(
        batch.map(async (student) => {
          const temporaryPassword = decryptIssuedPassword(student.issuedPasswordEnc);
          if (!temporaryPassword) {
            return { ok: false as const, student, reason: 'No active issued password' };
          }
          const activeEnr = student.enrollments[0];
          const res = await this.mailService!.sendStudentOnboardingCredentialsEmail({
            to: student.user.email,
            studentName: student.user.fullName,
            institutionName,
            enrollmentNumber: student.enrollmentNumber,
            temporaryPassword,
            departmentName: activeEnr?.branch.program.department.name,
            branchName: activeEnr?.branch.code,
            academicYearLabel: activeEnr?.academicYear.label,
            sectionName: activeEnr?.section.name,
            semesterLabel: activeEnr?.semester
              ? `Sem ${activeEnr.semester.number} (${activeEnr.semester.name})`
              : undefined,
          });
          if (!res.delivered) {
            return {
              ok: false as const,
              student,
              reason: res.errorMessage || 'Email transport failed',
            };
          }
          return { ok: true as const, student };
        }),
      );

      for (const item of results) {
        if (item.ok) {
          sentIds.push(item.student.id);
        } else {
          failures.push({
            enrollmentNumber: item.student.enrollmentNumber,
            email: item.student.user.email,
            reason: item.reason,
          });
        }
      }
    }

    const sentAt = new Date();
    if (sentIds.length > 0) {
      await this.prisma.$transaction(async (tx) => {
        await tx.studentProfile.updateMany({
          where: { id: { in: sentIds }, institutionId: actor.institutionId },
          data: { credentialsSentAt: sentAt },
        });
        await this.auditService.record(
          {
            institutionId: actor.institutionId,
            actorId: actor.userId,
            action: 'STUDENT_CREDENTIALS_EMAILED',
            entityType: 'StudentProfile',
            entityId: sentIds[0]!,
            afterState: {
              sentCount: sentIds.length,
              failedCount: failures.length,
              semesterId: dto.semesterId ?? null,
            },
            ...meta,
          },
          tx,
        );
      });
    }

    return {
      totalTargeted: sendCandidates.length,
      sentCount: sentIds.length,
      skippedNoCredentialsCount,
      failedCount: failures.length,
      failures,
    };
  }

  private buildScopedStudentWhere(
    scope: ResolvedAccessScope,
    semesterId?: string,
    search?: string,
  ): Prisma.StudentProfileWhereInput {
    const enrollmentScope = this.scopeResolver.buildEnrollmentWhereFilter(scope);
    const hasFilter = Boolean(!scope.isGlobalRead || semesterId);
    return {
      institutionId: scope.institutionId,
      deletedAt: null,
      status: StudentStatus.ACTIVE,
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
      ...(hasFilter
        ? {
            enrollments: {
              some: {
                AND: [enrollmentScope, ...(semesterId ? [{ semesterId }] : [])],
              },
            },
          }
        : {}),
    };
  }

  private sanitizeStudentRecord<
    T extends {
      enrollmentNumber: string;
      issuedPasswordEnc?: string | null;
      credentialsIssuedAt?: Date | null;
      credentialsSentAt?: Date | null;
      credentialsActivatedAt?: Date | null;
    },
  >(student: T, includeCredentialSecrets: boolean) {
    const { issuedPasswordEnc, ...rest } = student;
    const issuedPassword = includeCredentialSecrets
      ? decryptIssuedPassword(issuedPasswordEnc)
      : undefined;
    const credentialStatus: 'PENDING' | 'GENERATED' | 'EMAILED' | 'ACTIVATED' =
      student.credentialsActivatedAt
        ? 'ACTIVATED'
        : issuedPasswordEnc
          ? student.credentialsSentAt
            ? 'EMAILED'
            : 'GENERATED'
          : 'PENDING';

    return {
      ...rest,
      loginUsername: student.enrollmentNumber,
      hasIssuedPassword: Boolean(issuedPasswordEnc),
      credentialStatus,
      ...(includeCredentialSecrets ? { issuedPassword } : {}),
    };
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

      return this.sanitizeStudentRecord(updated, false);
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

      return this.sanitizeStudentRecord(updated, false);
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
