import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
  Optional,
} from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import { EnrollmentStatus, SubmissionStatus } from '@cms/shared';
import type { AuthenticatedUser } from '../../core/auth/auth-context.interface';
import {
  buildPaginationMeta,
  getPaginationParams,
} from '../../core/dto/pagination-query.dto';
import { PrismaService } from '../../core/prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import type { RequestClientMeta } from '../auth/auth.types';
import type { ResolvedAccessScope } from '../authorization/authorization.types';
import { ScopeResolverService } from '../authorization/scope-resolver.service';
import { NotificationDispatcherService } from '../notifications/notification-dispatcher.service';
import {
  AchievementCatalogQueryDto,
  CategoryQueryDto,
  CreateAchievementCatalogDto,
  CreateAchievementCategoryDto,
  CreateSubmissionDto,
  SubmissionQueryDto,
  UpdateAchievementCategoryDto,
  UpdateSubmissionDto,
} from './dto/achievements.dto';
import { evaluateSemesterSubmissionWindow } from './submission-deadline.util';

const SUBMISSION_LIST_INCLUDE = {
  student: {
    select: {
      id: true,
      enrollmentNumber: true,
      user: { select: { id: true, fullName: true, email: true } },
    },
  },
  category: {
    select: { id: true, code: true, name: true, requiresCertificate: true, maxPoints: true },
  },
  semester: {
    select: {
      id: true,
      number: true,
      name: true,
      status: true,
      submissionDeadline: true,
      allowLateSubmissions: true,
      lateSubmissionUntil: true,
    },
  },
  enrollment: {
    select: {
      id: true,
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
    },
  },
  _count: {
    select: { certificates: true, reviews: true },
  },
} satisfies Prisma.AchievementSubmissionInclude;

const SUBMISSION_DETAIL_INCLUDE = {
  ...SUBMISSION_LIST_INCLUDE,
  achievement: {
    select: { id: true, title: true, organizerName: true, level: true, eventDate: true },
  },
  certificates: {
    where: { deletedAt: null },
    orderBy: { createdAt: 'desc' },
    select: {
      id: true,
      originalFilename: true,
      mimeType: true,
      byteSize: true,
      sha256Hash: true,
      verificationStatus: true,
      duplicateWarning: true,
      verifiedAt: true,
      createdAt: true,
    },
  },
  reviews: {
    orderBy: { reviewedAt: 'desc' },
    select: {
      id: true,
      previousStatus: true,
      newStatus: true,
      remarks: true,
      isAdminOverride: true,
      overrideReason: true,
      reviewedAt: true,
      reviewer: { select: { id: true, fullName: true, email: true } },
    },
  },
  statusHistory: {
    orderBy: { createdAt: 'desc' },
    select: {
      id: true,
      previousStatus: true,
      newStatus: true,
      reason: true,
      createdAt: true,
      changedByUser: { select: { id: true, fullName: true, email: true } },
    },
  },
} satisfies Prisma.AchievementSubmissionInclude;

@Injectable()
export class AchievementsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly auditService: AuditService,
    private readonly scopeResolver: ScopeResolverService,
    @Optional() private readonly notificationDispatcher?: NotificationDispatcherService,
  ) {}

  // ============================================================================
  // CATEGORIES & ACHIEVEMENT CATALOG
  // ============================================================================

  async listCategories(institutionId: string, query: CategoryQueryDto) {
    const { skip, take, page, limit, sortOrder } = getPaginationParams(query);
    const search = query.search?.trim();

    const where: Prisma.AchievementCategoryWhereInput = {
      institutionId,
      deletedAt: null,
      ...(query.isActive !== undefined ? { isActive: query.isActive } : {}),
      ...(search
        ? {
            OR: [
              { code: { contains: search, mode: 'insensitive' } },
              { name: { contains: search, mode: 'insensitive' } },
            ],
          }
        : {}),
    };

    const [items, total] = await Promise.all([
      this.prisma.achievementCategory.findMany({
        where,
        skip,
        take,
        orderBy: { name: sortOrder },
      }),
      this.prisma.achievementCategory.count({ where }),
    ]);

    return { items, meta: buildPaginationMeta(page, limit, total) };
  }

  async createCategory(
    actor: AuthenticatedUser,
    dto: CreateAchievementCategoryDto,
    meta: RequestClientMeta,
  ) {
    const code = dto.code.trim().toUpperCase();
    const existing = await this.prisma.achievementCategory.findFirst({
      where: { institutionId: actor.institutionId, code },
      select: { id: true },
    });
    if (existing) {
      throw new ConflictException(`Achievement category "${code}" already exists`);
    }

    return this.prisma.$transaction(async (tx) => {
      const category = await tx.achievementCategory.create({
        data: {
          institutionId: actor.institutionId,
          code,
          name: dto.name.trim(),
          description: dto.description?.trim() ?? null,
          requiresCertificate: dto.requiresCertificate,
          maxPoints: dto.maxPoints ?? null,
          rulesJson: (dto.rulesJson ?? undefined) as Prisma.InputJsonValue | undefined,
          isActive: true,
        },
      });

      await this.auditService.record(
        {
          institutionId: actor.institutionId,
          actorId: actor.userId,
          action: 'ACHIEVEMENT_CATEGORY_CREATED',
          entityType: 'AchievementCategory',
          entityId: category.id,
          afterState: {
            code: category.code,
            name: category.name,
            requiresCertificate: category.requiresCertificate,
          },
          ...meta,
        },
        tx,
      );

      return category;
    });
  }

  async updateCategory(
    actor: AuthenticatedUser,
    categoryId: string,
    dto: UpdateAchievementCategoryDto,
    meta: RequestClientMeta,
  ) {
    const existing = await this.prisma.achievementCategory.findFirst({
      where: { id: categoryId, institutionId: actor.institutionId, deletedAt: null },
    });
    if (!existing) {
      throw new NotFoundException('Achievement category not found');
    }

    return this.prisma.$transaction(async (tx) => {
      const updated = await tx.achievementCategory.update({
        where: { id: existing.id },
        data: {
          ...(dto.name !== undefined ? { name: dto.name.trim() } : {}),
          ...(dto.description !== undefined ? { description: dto.description.trim() || null } : {}),
          ...(dto.requiresCertificate !== undefined
            ? { requiresCertificate: dto.requiresCertificate }
            : {}),
          ...(dto.maxPoints !== undefined ? { maxPoints: dto.maxPoints } : {}),
          ...(dto.rulesJson !== undefined
            ? { rulesJson: dto.rulesJson as Prisma.InputJsonValue }
            : {}),
          ...(dto.isActive !== undefined ? { isActive: dto.isActive } : {}),
        },
      });

      await this.auditService.record(
        {
          institutionId: actor.institutionId,
          actorId: actor.userId,
          action: 'ACHIEVEMENT_CATEGORY_UPDATED',
          entityType: 'AchievementCategory',
          entityId: existing.id,
          beforeState: {
            name: existing.name,
            requiresCertificate: existing.requiresCertificate,
            isActive: existing.isActive,
          },
          afterState: {
            name: updated.name,
            requiresCertificate: updated.requiresCertificate,
            isActive: updated.isActive,
          },
          ...meta,
        },
        tx,
      );

      return updated;
    });
  }

  async archiveCategory(
    actor: AuthenticatedUser,
    categoryId: string,
    meta: RequestClientMeta,
  ) {
    const existing = await this.prisma.achievementCategory.findFirst({
      where: { id: categoryId, institutionId: actor.institutionId, deletedAt: null },
    });
    if (!existing) {
      throw new NotFoundException('Achievement category not found');
    }

    const now = new Date();
    await this.prisma.$transaction(async (tx) => {
      await tx.achievementCategory.update({
        where: { id: existing.id },
        data: { deletedAt: now, isActive: false },
      });
      await this.auditService.record(
        {
          institutionId: actor.institutionId,
          actorId: actor.userId,
          action: 'ACHIEVEMENT_CATEGORY_ARCHIVED',
          entityType: 'AchievementCategory',
          entityId: existing.id,
          beforeState: { code: existing.code, isActive: existing.isActive },
          afterState: { deletedAt: now, isActive: false },
          ...meta,
        },
        tx,
      );
    });

    return { message: 'Achievement category archived' };
  }

  async listAchievements(institutionId: string, query: AchievementCatalogQueryDto) {
    const { skip, take, page, limit, sortOrder } = getPaginationParams(query);
    const search = query.search?.trim();

    const where: Prisma.AchievementWhereInput = {
      institutionId,
      deletedAt: null,
      ...(query.categoryId ? { categoryId: query.categoryId } : {}),
      ...(query.level ? { level: query.level } : {}),
      ...(search
        ? {
            OR: [
              { title: { contains: search, mode: 'insensitive' } },
              { organizerName: { contains: search, mode: 'insensitive' } },
            ],
          }
        : {}),
    };

    const [items, total] = await Promise.all([
      this.prisma.achievement.findMany({
        where,
        skip,
        take,
        orderBy: { eventDate: sortOrder },
        include: { category: { select: { id: true, code: true, name: true } } },
      }),
      this.prisma.achievement.count({ where }),
    ]);

    return { items, meta: buildPaginationMeta(page, limit, total) };
  }

  async createAchievement(
    actor: AuthenticatedUser,
    dto: CreateAchievementCatalogDto,
    meta: RequestClientMeta,
  ) {
    const category = await this.prisma.achievementCategory.findFirst({
      where: {
        id: dto.categoryId,
        institutionId: actor.institutionId,
        deletedAt: null,
        isActive: true,
      },
      select: { id: true },
    });
    if (!category) {
      throw new NotFoundException('Active achievement category not found');
    }

    return this.prisma.$transaction(async (tx) => {
      const item = await tx.achievement.create({
        data: {
          institutionId: actor.institutionId,
          categoryId: category.id,
          title: dto.title.trim(),
          organizerName: dto.organizerName.trim(),
          level: dto.level,
          eventDate: new Date(dto.eventDate),
          description: dto.description?.trim() ?? null,
        },
      });

      await this.auditService.record(
        {
          institutionId: actor.institutionId,
          actorId: actor.userId,
          action: 'ACHIEVEMENT_CATALOG_CREATED',
          entityType: 'Achievement',
          entityId: item.id,
          afterState: { title: item.title, categoryId: item.categoryId, level: item.level },
          ...meta,
        },
        tx,
      );

      return item;
    });
  }

  // ============================================================================
  // STUDENT ACHIEVEMENT SUBMISSIONS
  // ============================================================================

  async createSubmission(
    actor: AuthenticatedUser,
    dto: CreateSubmissionDto,
    meta: RequestClientMeta,
  ) {
    const studentProfile = await this.prisma.studentProfile.findFirst({
      where: { userId: actor.userId, institutionId: actor.institutionId, deletedAt: null },
      select: { id: true, user: { select: { fullName: true } } },
    });
    if (!studentProfile) {
      throw new ForbiddenException('Only enrolled students can create achievement submissions');
    }

    const [category, enrollment] = await Promise.all([
      this.prisma.achievementCategory.findFirst({
        where: {
          id: dto.categoryId,
          institutionId: actor.institutionId,
          deletedAt: null,
          isActive: true,
        },
      }),
      this.prisma.studentEnrollment.findFirst({
        where: {
          studentId: studentProfile.id,
          deletedAt: null,
          ...(dto.enrollmentId
            ? { id: dto.enrollmentId }
            : { status: EnrollmentStatus.ACTIVE }),
        },
        orderBy: { enrolledAt: 'desc' },
        include: { semester: true },
      }),
    ]);

    if (!category) {
      throw new NotFoundException('Active achievement category not found');
    }
    if (!enrollment) {
      throw new BadRequestException('No matching active student enrollment found');
    }

    if (dto.achievementId) {
      const catalogItem = await this.prisma.achievement.findFirst({
        where: { id: dto.achievementId, institutionId: actor.institutionId, deletedAt: null },
        select: { id: true },
      });
      if (!catalogItem) {
        throw new NotFoundException('Referenced achievement event not found');
      }
    }

    let targetStatus = SubmissionStatus.DRAFT;
    let isLate = false;
    let submittedAt: Date | null = null;

    if (dto.submitNow) {
      if (category.requiresCertificate) {
        throw new BadRequestException(
          'Categories requiring a certificate must be saved as a draft, uploaded with a certificate, and then submitted',
        );
      }
      const windowCheck = evaluateSemesterSubmissionWindow(enrollment.semester);
      isLate = windowCheck.isLate;
      targetStatus = SubmissionStatus.SUBMITTED;
      submittedAt = new Date();
    }

    const { createdId, notificationId } = await this.prisma.$transaction(async (tx) => {
      const submission = await tx.achievementSubmission.create({
        data: {
          institutionId: actor.institutionId,
          studentId: studentProfile.id,
          enrollmentId: enrollment.id,
          semesterId: enrollment.semesterId,
          categoryId: category.id,
          achievementId: dto.achievementId ?? null,
          eventName: dto.eventName.trim(),
          organizerName: dto.organizerName.trim(),
          level: dto.level,
          achievementDate: new Date(dto.achievementDate),
          positionOrAward: dto.positionOrAward?.trim() ?? null,
          description: dto.description?.trim() ?? null,
          status: targetStatus,
          isLate,
          submittedAt,
          statusHistory: {
            create:
              targetStatus === SubmissionStatus.SUBMITTED
                ? [
                    {
                      previousStatus: null,
                      newStatus: SubmissionStatus.DRAFT,
                      changedBy: actor.userId,
                      reason: 'Submission created',
                    },
                    {
                      previousStatus: SubmissionStatus.DRAFT,
                      newStatus: SubmissionStatus.SUBMITTED,
                      changedBy: actor.userId,
                      reason: isLate ? 'Submitted during late grace window' : 'Submitted on time',
                    },
                  ]
                : [
                    {
                      previousStatus: null,
                      newStatus: SubmissionStatus.DRAFT,
                      changedBy: actor.userId,
                      reason: 'Draft created',
                    },
                  ],
          },
        },
        select: { id: true, eventName: true, enrollmentId: true },
      });

      await this.auditService.record(
        {
          institutionId: actor.institutionId,
          actorId: actor.userId,
          action:
            targetStatus === SubmissionStatus.SUBMITTED
              ? 'ACHIEVEMENT_SUBMISSION_SUBMITTED'
              : 'ACHIEVEMENT_SUBMISSION_DRAFT_CREATED',
          entityType: 'AchievementSubmission',
          entityId: submission.id,
          afterState: {
            status: targetStatus,
            isLate,
            categoryId: category.id,
            semesterId: enrollment.semesterId,
          },
          ...meta,
        },
        tx,
      );

      let dispatchedNotificationId: string | null = null;
      if (targetStatus === SubmissionStatus.SUBMITTED && this.notificationDispatcher) {
        const dispatch = await this.notificationDispatcher.notifyCoordinatorsForSubmissionTx(tx, {
          institutionId: actor.institutionId,
          submissionId: submission.id,
          enrollmentId: submission.enrollmentId,
          studentUserId: actor.userId,
          studentName: studentProfile.user?.fullName ?? actor.email,
          eventName: submission.eventName,
          submissionVersion: 1,
          isResubmission: false,
          isLate,
        });
        dispatchedNotificationId = dispatch.notificationId;
      }

      return { createdId: submission.id, notificationId: dispatchedNotificationId };
    });

    await this.notificationDispatcher?.flushAfterCommit(notificationId);
    return this.getSubmissionById(actor.institutionId, createdId);
  }

  async updateSubmission(
    actor: AuthenticatedUser,
    submissionId: string,
    dto: UpdateSubmissionDto,
    meta: RequestClientMeta,
  ) {
    const existing = await this.loadOwnedEditableSubmission(actor, submissionId);

    if (
      existing.status !== SubmissionStatus.DRAFT &&
      existing.status !== SubmissionStatus.CHANGES_REQUESTED
    ) {
      throw new BadRequestException(
        `Submission cannot be edited while in status "${existing.status}"`,
      );
    }

    if (dto.categoryId) {
      const cat = await this.prisma.achievementCategory.findFirst({
        where: {
          id: dto.categoryId,
          institutionId: actor.institutionId,
          deletedAt: null,
          isActive: true,
        },
        select: { id: true },
      });
      if (!cat) {
        throw new NotFoundException('Active achievement category not found');
      }
    }

    if (dto.achievementId) {
      const catalogItem = await this.prisma.achievement.findFirst({
        where: { id: dto.achievementId, institutionId: actor.institutionId, deletedAt: null },
        select: { id: true },
      });
      if (!catalogItem) {
        throw new NotFoundException('Referenced achievement event not found');
      }
    }

    await this.prisma.$transaction(async (tx) => {
      const updated = await tx.achievementSubmission.update({
        where: { id: existing.id },
        data: {
          ...(dto.categoryId !== undefined ? { categoryId: dto.categoryId } : {}),
          ...(dto.achievementId !== undefined ? { achievementId: dto.achievementId } : {}),
          ...(dto.eventName !== undefined ? { eventName: dto.eventName.trim() } : {}),
          ...(dto.organizerName !== undefined ? { organizerName: dto.organizerName.trim() } : {}),
          ...(dto.level !== undefined ? { level: dto.level } : {}),
          ...(dto.achievementDate !== undefined
            ? { achievementDate: new Date(dto.achievementDate) }
            : {}),
          ...(dto.positionOrAward !== undefined
            ? { positionOrAward: dto.positionOrAward.trim() || null }
            : {}),
          ...(dto.description !== undefined
            ? { description: dto.description.trim() || null }
            : {}),
        },
      });

      await this.auditService.record(
        {
          institutionId: actor.institutionId,
          actorId: actor.userId,
          action: 'ACHIEVEMENT_SUBMISSION_UPDATED',
          entityType: 'AchievementSubmission',
          entityId: existing.id,
          beforeState: {
            eventName: existing.eventName,
            organizerName: existing.organizerName,
            level: existing.level,
            categoryId: existing.categoryId,
          },
          afterState: {
            eventName: updated.eventName,
            organizerName: updated.organizerName,
            level: updated.level,
            categoryId: updated.categoryId,
          },
          ...meta,
        },
        tx,
      );
    });

    return this.getSubmissionById(actor.institutionId, existing.id);
  }

  async submitSubmission(
    actor: AuthenticatedUser,
    submissionId: string,
    meta: RequestClientMeta,
  ) {
    const existing = await this.loadOwnedEditableSubmission(actor, submissionId);

    if (
      existing.status !== SubmissionStatus.DRAFT &&
      existing.status !== SubmissionStatus.CHANGES_REQUESTED
    ) {
      throw new BadRequestException(
        `Only DRAFT or CHANGES_REQUESTED submissions can be submitted (current: "${existing.status}")`,
      );
    }

    if (!existing.category.isActive || existing.category.deletedAt !== null) {
      throw new BadRequestException('Target achievement category is no longer active');
    }

    const windowCheck = evaluateSemesterSubmissionWindow(existing.semester);

    if (existing.category.requiresCertificate) {
      const certCount = await this.prisma.certificate.count({
        where: {
          submissionId: existing.id,
          deletedAt: null,
          archivedAt: null,
        },
      });
      if (certCount === 0) {
        throw new BadRequestException(
          'At least one certificate must be attached before submitting this category',
        );
      }
    }

    const isResubmission = existing.status === SubmissionStatus.CHANGES_REQUESTED;
    const nextVersion = isResubmission
      ? existing.submissionVersion + 1
      : existing.submissionVersion;
    const now = new Date();

    const notificationId = await this.prisma.$transaction(async (tx) => {
      await tx.achievementSubmission.update({
        where: { id: existing.id },
        data: {
          status: SubmissionStatus.SUBMITTED,
          isLate: windowCheck.isLate,
          submittedAt: now,
          submissionVersion: nextVersion,
        },
      });

      await tx.achievementStatusHistory.create({
        data: {
          submissionId: existing.id,
          previousStatus: existing.status,
          newStatus: SubmissionStatus.SUBMITTED,
          changedBy: actor.userId,
          reason: isResubmission
            ? `Resubmitted (v${nextVersion})${windowCheck.isLate ? ' [Late]' : ''}`
            : `Submitted${windowCheck.isLate ? ' [Late]' : ''}`,
        },
      });

      await this.auditService.record(
        {
          institutionId: actor.institutionId,
          actorId: actor.userId,
          action: isResubmission
            ? 'ACHIEVEMENT_SUBMISSION_RESUBMITTED'
            : 'ACHIEVEMENT_SUBMISSION_SUBMITTED',
          entityType: 'AchievementSubmission',
          entityId: existing.id,
          beforeState: {
            status: existing.status,
            submissionVersion: existing.submissionVersion,
          },
          afterState: {
            status: SubmissionStatus.SUBMITTED,
            submissionVersion: nextVersion,
            isLate: windowCheck.isLate,
          },
          ...meta,
        },
        tx,
      );

      if (!this.notificationDispatcher) {
        return null;
      }
      const dispatch = await this.notificationDispatcher.notifyCoordinatorsForSubmissionTx(tx, {
        institutionId: actor.institutionId,
        submissionId: existing.id,
        enrollmentId: existing.enrollmentId,
        studentUserId: actor.userId,
        studentName: existing.studentName ?? actor.email,
        eventName: existing.eventName,
        submissionVersion: nextVersion,
        isResubmission,
        isLate: windowCheck.isLate,
      });
      return dispatch.notificationId;
    });

    await this.notificationDispatcher?.flushAfterCommit(notificationId);
    return this.getSubmissionById(actor.institutionId, existing.id);
  }

  async deleteDraftSubmission(
    actor: AuthenticatedUser,
    submissionId: string,
    meta: RequestClientMeta,
  ) {
    const existing = await this.loadOwnedEditableSubmission(actor, submissionId);
    if (existing.status !== SubmissionStatus.DRAFT) {
      throw new BadRequestException('Only DRAFT submissions can be deleted');
    }

    const now = new Date();
    await this.prisma.$transaction(async (tx) => {
      await tx.achievementSubmission.update({
        where: { id: existing.id },
        data: { deletedAt: now },
      });

      await this.auditService.record(
        {
          institutionId: actor.institutionId,
          actorId: actor.userId,
          action: 'ACHIEVEMENT_SUBMISSION_DRAFT_DELETED',
          entityType: 'AchievementSubmission',
          entityId: existing.id,
          beforeState: { status: existing.status, eventName: existing.eventName },
          afterState: { deletedAt: now },
          ...meta,
        },
        tx,
      );
    });

    return { message: 'Draft submission deleted' };
  }

  async listSubmissions(scope: ResolvedAccessScope, query: SubmissionQueryDto) {
    const { skip, take, page, limit, sortOrder } = getPaginationParams(query);
    const search = query.search?.trim();

    const enrollmentScope = this.scopeResolver.buildEnrollmentWhereFilter(scope);
    const enrollmentQueryFilter: Prisma.StudentEnrollmentWhereInput = {
      deletedAt: null,
      ...(query.branchId ? { branchId: query.branchId } : {}),
      ...(query.academicYearId ? { academicYearId: query.academicYearId } : {}),
      ...(query.sectionId ? { sectionId: query.sectionId } : {}),
      ...(query.departmentId
        ? { branch: { program: { departmentId: query.departmentId } } }
        : {}),
    };

    const where: Prisma.AchievementSubmissionWhereInput = {
      institutionId: scope.institutionId,
      deletedAt: null,
      ...(query.status ? { status: query.status } : {}),
      ...(query.categoryId ? { categoryId: query.categoryId } : {}),
      ...(query.semesterId ? { semesterId: query.semesterId } : {}),
      ...(query.isLate !== undefined ? { isLate: query.isLate } : {}),
      enrollment: {
        AND: [enrollmentScope, enrollmentQueryFilter],
      },
      ...(search
        ? {
            OR: [
              { eventName: { contains: search, mode: 'insensitive' } },
              { organizerName: { contains: search, mode: 'insensitive' } },
              { student: { enrollmentNumber: { contains: search, mode: 'insensitive' } } },
              { student: { user: { fullName: { contains: search, mode: 'insensitive' } } } },
            ],
          }
        : {}),
    };

    const [items, total] = await Promise.all([
      this.prisma.achievementSubmission.findMany({
        where,
        skip,
        take,
        orderBy: { [query.sortBy]: sortOrder },
        include: SUBMISSION_LIST_INCLUDE,
      }),
      this.prisma.achievementSubmission.count({ where }),
    ]);

    return { items, meta: buildPaginationMeta(page, limit, total) };
  }

  async listMySubmissions(actor: AuthenticatedUser, query: SubmissionQueryDto) {
    const studentProfile = await this.prisma.studentProfile.findFirst({
      where: { userId: actor.userId, institutionId: actor.institutionId, deletedAt: null },
      select: { id: true },
    });
    if (!studentProfile) {
      throw new NotFoundException('Student profile not found');
    }

    const { skip, take, page, limit, sortOrder } = getPaginationParams(query);
    const search = query.search?.trim();

    const where: Prisma.AchievementSubmissionWhereInput = {
      institutionId: actor.institutionId,
      studentId: studentProfile.id,
      deletedAt: null,
      ...(query.status ? { status: query.status } : {}),
      ...(query.categoryId ? { categoryId: query.categoryId } : {}),
      ...(query.semesterId ? { semesterId: query.semesterId } : {}),
      ...(query.isLate !== undefined ? { isLate: query.isLate } : {}),
      ...(search
        ? {
            OR: [
              { eventName: { contains: search, mode: 'insensitive' } },
              { organizerName: { contains: search, mode: 'insensitive' } },
            ],
          }
        : {}),
    };

    const [items, total] = await Promise.all([
      this.prisma.achievementSubmission.findMany({
        where,
        skip,
        take,
        orderBy: { [query.sortBy]: sortOrder },
        include: SUBMISSION_LIST_INCLUDE,
      }),
      this.prisma.achievementSubmission.count({ where }),
    ]);

    return { items, meta: buildPaginationMeta(page, limit, total) };
  }

  async getSubmissionById(institutionId: string, submissionId: string) {
    const submission = await this.prisma.achievementSubmission.findFirst({
      where: { id: submissionId, institutionId, deletedAt: null },
      include: SUBMISSION_DETAIL_INCLUDE,
    });
    if (!submission) {
      throw new NotFoundException('Achievement submission not found');
    }
    return submission;
  }

  async getSubmissionHistory(institutionId: string, submissionId: string) {
    const submission = await this.prisma.achievementSubmission.findFirst({
      where: { id: submissionId, institutionId, deletedAt: null },
      select: {
        id: true,
        status: true,
        submissionVersion: true,
        isLate: true,
        submittedAt: true,
        lastReviewedAt: true,
        statusHistory: SUBMISSION_DETAIL_INCLUDE.statusHistory,
        reviews: SUBMISSION_DETAIL_INCLUDE.reviews,
      },
    });
    if (!submission) {
      throw new NotFoundException('Achievement submission not found');
    }
    return submission;
  }

  private async loadOwnedEditableSubmission(actor: AuthenticatedUser, submissionId: string) {
    const studentProfile = await this.prisma.studentProfile.findFirst({
      where: { userId: actor.userId, institutionId: actor.institutionId, deletedAt: null },
      select: { id: true, user: { select: { fullName: true } } },
    });
    if (!studentProfile) {
      throw new ForbiddenException('Only students can modify their achievement submissions');
    }

    const submission = await this.prisma.achievementSubmission.findFirst({
      where: { id: submissionId, institutionId: actor.institutionId, deletedAt: null },
      include: {
        category: true,
        semester: true,
      },
    });
    if (!submission) {
      throw new NotFoundException('Achievement submission not found');
    }
    if (submission.studentId !== studentProfile.id) {
      throw new ForbiddenException('Access denied: you do not own this submission');
    }

    return {
      ...submission,
      studentName: studentProfile.user?.fullName ?? null,
    };
  }
}
