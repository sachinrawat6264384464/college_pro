import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
  Optional,
} from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import {
  CertificateVerificationStatus,
  NotificationType,
  SubmissionStatus,
} from '@cms/shared';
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
  type CoordinatorDecisionTarget,
  validateAdminOverrideTransition,
  validateCoordinatorDecisionTransition,
  validateStartReviewTransition,
} from './approval-workflow.util';
import {
  AdminOverrideSubmissionDto,
  OverrideDecisionStatus,
  ReviewQueueQueryDto,
  ReviewQueueSortField,
} from './dto/reviews.dto';

const REVIEW_CERTIFICATE_SELECT = {
  id: true,
  originalFilename: true,
  mimeType: true,
  byteSize: true,
  sha256Hash: true,
  verificationStatus: true,
  duplicateWarning: true,
  verifiedBy: true,
  verifiedAt: true,
  archivedAt: true,
  createdAt: true,
} satisfies Prisma.CertificateSelect;

const REVIEW_QUEUE_INCLUDE = {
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
    select: { id: true, number: true, name: true, status: true, submissionDeadline: true },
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
  certificates: {
    where: { deletedAt: null, archivedAt: null },
    orderBy: { createdAt: 'desc' },
    select: REVIEW_CERTIFICATE_SELECT,
  },
  _count: {
    select: { reviews: true, certificates: true },
  },
} satisfies Prisma.AchievementSubmissionInclude;

const REVIEW_DETAIL_INCLUDE = {
  ...REVIEW_QUEUE_INCLUDE,
  achievement: {
    select: { id: true, title: true, organizerName: true, level: true, eventDate: true },
  },
  certificates: {
    where: { deletedAt: null },
    orderBy: { createdAt: 'desc' },
    select: REVIEW_CERTIFICATE_SELECT,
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
export class ReviewsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly auditService: AuditService,
    private readonly scopeResolver: ScopeResolverService,
    @Optional() private readonly notificationDispatcher?: NotificationDispatcherService,
  ) {}

  async listQueue(scope: ResolvedAccessScope, query: ReviewQueueQueryDto) {
    if (query.status === SubmissionStatus.DRAFT) {
      throw new BadRequestException('DRAFT submissions are not part of the review queue');
    }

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

    const statusFilter: Prisma.AchievementSubmissionWhereInput['status'] = query.status
      ? query.status
      : query.includeDecided
        ? {
            in: [
              SubmissionStatus.SUBMITTED,
              SubmissionStatus.UNDER_REVIEW,
              SubmissionStatus.APPROVED,
              SubmissionStatus.REJECTED,
              SubmissionStatus.CHANGES_REQUESTED,
            ],
          }
        : {
            in: [SubmissionStatus.SUBMITTED, SubmissionStatus.UNDER_REVIEW],
          };

    const duplicateFilter: Prisma.AchievementSubmissionWhereInput =
      query.hasDuplicateWarning === true
        ? {
            certificates: {
              some: { deletedAt: null, archivedAt: null, duplicateWarning: true },
            },
          }
        : query.hasDuplicateWarning === false
          ? {
              certificates: {
                none: { deletedAt: null, archivedAt: null, duplicateWarning: true },
              },
            }
          : {};

    const where: Prisma.AchievementSubmissionWhereInput = {
      institutionId: scope.institutionId,
      deletedAt: null,
      status: statusFilter,
      ...(query.categoryId ? { categoryId: query.categoryId } : {}),
      ...(query.semesterId ? { semesterId: query.semesterId } : {}),
      ...(query.isLate !== undefined ? { isLate: query.isLate } : {}),
      ...duplicateFilter,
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

    const sortBy = query.sortBy ?? ReviewQueueSortField.SUBMITTED_AT;
    const [items, total] = await Promise.all([
      this.prisma.achievementSubmission.findMany({
        where,
        skip,
        take,
        orderBy: { [sortBy]: sortOrder },
        include: REVIEW_QUEUE_INCLUDE,
      }),
      this.prisma.achievementSubmission.count({ where }),
    ]);

    const enriched = items.map((item) => {
      const duplicateCerts = item.certificates.filter((cert) => cert.duplicateWarning);
      return {
        ...item,
        hasDuplicateWarning: duplicateCerts.length > 0,
        duplicateCertificateCount: duplicateCerts.length,
      };
    });

    return { items: enriched, meta: buildPaginationMeta(page, limit, total) };
  }

  async getReviewDetail(institutionId: string, submissionId: string) {
    const submission = await this.prisma.achievementSubmission.findFirst({
      where: { id: submissionId, institutionId, deletedAt: null },
      include: REVIEW_DETAIL_INCLUDE,
    });

    if (!submission) {
      throw new NotFoundException('Achievement submission not found');
    }

    const activeCerts = submission.certificates.filter((cert) => cert.archivedAt === null);
    const duplicateCerts = activeCerts.filter((cert) => cert.duplicateWarning);

    return {
      ...submission,
      duplicateSummary: {
        hasDuplicateWarning: duplicateCerts.length > 0,
        flaggedCertificateCount: duplicateCerts.length,
        flaggedCertificateIds: duplicateCerts.map((cert) => cert.id),
      },
    };
  }

  async getSubmissionReviews(institutionId: string, submissionId: string) {
    const submission = await this.prisma.achievementSubmission.findFirst({
      where: { id: submissionId, institutionId, deletedAt: null },
      select: {
        id: true,
        status: true,
        submissionVersion: true,
        isLate: true,
        submittedAt: true,
        lastReviewedAt: true,
        reviews: REVIEW_DETAIL_INCLUDE.reviews,
        statusHistory: REVIEW_DETAIL_INCLUDE.statusHistory,
      },
    });

    if (!submission) {
      throw new NotFoundException('Achievement submission not found');
    }

    return submission;
  }

  async startReview(
    actor: AuthenticatedUser,
    submissionId: string,
    meta: RequestClientMeta,
  ) {
    const existing = await this.loadSubmissionForWorkflow(actor, submissionId);
    this.assertNotSelfReview(actor, existing.student.userId);
    validateStartReviewTransition(existing.status);

    const now = new Date();
    const notificationId = await this.prisma.$transaction(async (tx) => {
      const claimed = await tx.achievementSubmission.updateMany({
        where: {
          id: existing.id,
          institutionId: actor.institutionId,
          status: SubmissionStatus.SUBMITTED,
          submissionVersion: existing.submissionVersion,
          deletedAt: null,
        },
        data: {
          status: SubmissionStatus.UNDER_REVIEW,
          lastReviewedAt: now,
        },
      });

      if (claimed.count !== 1) {
        throw new ConflictException(
          'Submission status changed concurrently; please refresh and try again',
        );
      }

      await tx.achievementStatusHistory.create({
        data: {
          submissionId: existing.id,
          previousStatus: existing.status,
          newStatus: SubmissionStatus.UNDER_REVIEW,
          changedBy: actor.userId,
          reason: 'Coordinator started submission review',
        },
      });

      await this.auditService.record(
        {
          institutionId: actor.institutionId,
          actorId: actor.userId,
          action: 'SUBMISSION_REVIEW_STARTED',
          entityType: 'AchievementSubmission',
          entityId: existing.id,
          beforeState: {
            status: existing.status,
            submissionVersion: existing.submissionVersion,
          },
          afterState: {
            status: SubmissionStatus.UNDER_REVIEW,
            submissionVersion: existing.submissionVersion,
          },
          ...meta,
        },
        tx,
      );

      if (!this.notificationDispatcher) {
        return null;
      }
      const dispatch = await this.notificationDispatcher.notifyStudentForReviewEventTx(tx, {
        institutionId: actor.institutionId,
        submissionId: existing.id,
        studentUserId: existing.student.userId,
        eventName: existing.eventName,
        submissionVersion: existing.submissionVersion,
        type: NotificationType.ACHIEVEMENT_UNDER_REVIEW,
      });
      return dispatch.notificationId;
    });

    await this.notificationDispatcher?.flushAfterCommit(notificationId);
    return this.getReviewDetail(actor.institutionId, existing.id);
  }

  async decideByCoordinator(
    actor: AuthenticatedUser,
    submissionId: string,
    targetStatus: CoordinatorDecisionTarget,
    remarks: string | undefined,
    meta: RequestClientMeta,
  ) {
    const existing = await this.loadSubmissionForWorkflow(actor, submissionId);
    this.assertNotSelfReview(actor, existing.student.userId);
    const cleanRemarks = validateCoordinatorDecisionTransition(
      existing.status,
      targetStatus,
      remarks,
    );

    const now = new Date();
    const notificationId = await this.prisma.$transaction(async (tx) => {
      const claimed = await tx.achievementSubmission.updateMany({
        where: {
          id: existing.id,
          institutionId: actor.institutionId,
          status: existing.status,
          submissionVersion: existing.submissionVersion,
          deletedAt: null,
        },
        data: {
          status: targetStatus,
          lastReviewedAt: now,
        },
      });

      if (claimed.count !== 1) {
        throw new ConflictException(
          'Submission status changed concurrently; duplicate or conflicting review blocked',
        );
      }

      const review = await tx.achievementReview.create({
        data: {
          submissionId: existing.id,
          reviewerId: actor.userId,
          previousStatus: existing.status,
          newStatus: targetStatus,
          remarks: cleanRemarks,
          isAdminOverride: false,
          overrideReason: null,
          reviewedAt: now,
        },
      });

      await tx.achievementStatusHistory.create({
        data: {
          submissionId: existing.id,
          previousStatus: existing.status,
          newStatus: targetStatus,
          changedBy: actor.userId,
          reason: cleanRemarks ?? `Coordinator set status to ${targetStatus}`,
        },
      });

      await this.syncCertificatesVerificationTx(
        tx,
        actor.institutionId,
        existing.id,
        targetStatus,
        actor.userId,
        now,
      );

      await this.auditService.record(
        {
          institutionId: actor.institutionId,
          actorId: actor.userId,
          action: this.decisionAuditAction(targetStatus),
          entityType: 'AchievementSubmission',
          entityId: existing.id,
          beforeState: {
            status: existing.status,
            submissionVersion: existing.submissionVersion,
          },
          afterState: {
            status: targetStatus,
            submissionVersion: existing.submissionVersion,
            remarks: cleanRemarks,
            duplicateWarningCount: existing.certificates.filter((c) => c.duplicateWarning).length,
          },
          ...meta,
        },
        tx,
      );

      if (!this.notificationDispatcher) {
        return null;
      }
      const dispatch = await this.notificationDispatcher.notifyStudentForReviewEventTx(tx, {
        institutionId: actor.institutionId,
        submissionId: existing.id,
        studentUserId: existing.student.userId,
        eventName: existing.eventName,
        submissionVersion: existing.submissionVersion,
        type: this.decisionNotificationType(targetStatus),
        remarks: cleanRemarks,
        reviewSuffix: review.id,
      });
      return dispatch.notificationId;
    });

    await this.notificationDispatcher?.flushAfterCommit(notificationId);
    return this.getReviewDetail(actor.institutionId, existing.id);
  }

  async overrideByAdmin(
    actor: AuthenticatedUser,
    submissionId: string,
    dto: AdminOverrideSubmissionDto,
    meta: RequestClientMeta,
  ) {
    const existing = await this.loadSubmissionForWorkflow(actor, submissionId);
    this.assertNotSelfReview(actor, existing.student.userId);

    const targetStatus = dto.decision as unknown as SubmissionStatus;
    const validated = validateAdminOverrideTransition(
      existing.status,
      dto.decision as unknown as
        | SubmissionStatus.APPROVED
        | SubmissionStatus.REJECTED
        | SubmissionStatus.CHANGES_REQUESTED,
      dto.overrideReason,
      dto.remarks,
    );

    const now = new Date();
    const notificationId = await this.prisma.$transaction(async (tx) => {
      const claimed = await tx.achievementSubmission.updateMany({
        where: {
          id: existing.id,
          institutionId: actor.institutionId,
          status: existing.status,
          submissionVersion: existing.submissionVersion,
          deletedAt: null,
        },
        data: {
          status: targetStatus,
          lastReviewedAt: now,
        },
      });

      if (claimed.count !== 1) {
        throw new ConflictException(
          'Submission status changed concurrently during override; please refresh and retry',
        );
      }

      const review = await tx.achievementReview.create({
        data: {
          submissionId: existing.id,
          reviewerId: actor.userId,
          previousStatus: existing.status,
          newStatus: targetStatus,
          remarks: validated.remarks,
          isAdminOverride: true,
          overrideReason: validated.overrideReason,
          reviewedAt: now,
        },
      });

      await tx.achievementStatusHistory.create({
        data: {
          submissionId: existing.id,
          previousStatus: existing.status,
          newStatus: targetStatus,
          changedBy: actor.userId,
          reason: `[Admin Override] ${validated.overrideReason}`,
        },
      });

      await this.syncCertificatesVerificationTx(
        tx,
        actor.institutionId,
        existing.id,
        dto.decision,
        actor.userId,
        now,
      );

      await this.auditService.record(
        {
          institutionId: actor.institutionId,
          actorId: actor.userId,
          action: 'SUBMISSION_ADMIN_OVERRIDDEN',
          entityType: 'AchievementSubmission',
          entityId: existing.id,
          beforeState: {
            status: existing.status,
            submissionVersion: existing.submissionVersion,
          },
          afterState: {
            status: targetStatus,
            submissionVersion: existing.submissionVersion,
            isAdminOverride: true,
            overrideReason: validated.overrideReason,
            remarks: validated.remarks,
            duplicateWarningCount: existing.certificates.filter((c) => c.duplicateWarning).length,
          },
          ...meta,
        },
        tx,
      );

      if (!this.notificationDispatcher) {
        return null;
      }
      const dispatch = await this.notificationDispatcher.notifyStudentForReviewEventTx(tx, {
        institutionId: actor.institutionId,
        submissionId: existing.id,
        studentUserId: existing.student.userId,
        eventName: existing.eventName,
        submissionVersion: existing.submissionVersion,
        type: this.decisionNotificationType(targetStatus as CoordinatorDecisionTarget),
        remarks: validated.remarks ?? `Admin override: ${validated.overrideReason}`,
        reviewSuffix: `override:${review.id}`,
      });
      return dispatch.notificationId;
    });

    await this.notificationDispatcher?.flushAfterCommit(notificationId);
    return this.getReviewDetail(actor.institutionId, existing.id);
  }

  private async loadSubmissionForWorkflow(actor: AuthenticatedUser, submissionId: string) {
    const submission = await this.prisma.achievementSubmission.findFirst({
      where: {
        id: submissionId,
        institutionId: actor.institutionId,
        deletedAt: null,
      },
      include: {
        student: { select: { id: true, userId: true } },
        certificates: {
          where: { deletedAt: null, archivedAt: null },
          select: { id: true, duplicateWarning: true },
        },
      },
    });

    if (!submission) {
      throw new NotFoundException('Achievement submission not found');
    }

    return submission;
  }

  private assertNotSelfReview(actor: AuthenticatedUser, ownerUserId: string): void {
    if (ownerUserId === actor.userId) {
      throw new ForbiddenException('Students cannot review or decide their own submissions');
    }
  }

  private decisionNotificationType(
    targetStatus: CoordinatorDecisionTarget,
  ):
    | NotificationType.ACHIEVEMENT_APPROVED
    | NotificationType.ACHIEVEMENT_REJECTED
    | NotificationType.ACHIEVEMENT_CHANGES_REQUESTED {
    if (targetStatus === SubmissionStatus.APPROVED) {
      return NotificationType.ACHIEVEMENT_APPROVED;
    }
    if (targetStatus === SubmissionStatus.REJECTED) {
      return NotificationType.ACHIEVEMENT_REJECTED;
    }
    return NotificationType.ACHIEVEMENT_CHANGES_REQUESTED;
  }

  private decisionAuditAction(targetStatus: CoordinatorDecisionTarget): string {
    if (targetStatus === SubmissionStatus.APPROVED) {
      return 'SUBMISSION_APPROVED';
    }
    if (targetStatus === SubmissionStatus.REJECTED) {
      return 'SUBMISSION_REJECTED';
    }
    return 'SUBMISSION_CHANGES_REQUESTED';
  }

  private async syncCertificatesVerificationTx(
    tx: Prisma.TransactionClient,
    institutionId: string,
    submissionId: string,
    decision: CoordinatorDecisionTarget | OverrideDecisionStatus,
    reviewerId: string,
    now: Date,
  ): Promise<void> {
    const activeFilter: Prisma.CertificateWhereInput = {
      institutionId,
      submissionId,
      deletedAt: null,
      archivedAt: null,
    };

    if (decision === SubmissionStatus.APPROVED || decision === OverrideDecisionStatus.APPROVED) {
      await tx.certificate.updateMany({
        where: activeFilter,
        data: {
          verificationStatus: CertificateVerificationStatus.VERIFIED,
          verifiedBy: reviewerId,
          verifiedAt: now,
        },
      });
      return;
    }

    if (decision === SubmissionStatus.REJECTED || decision === OverrideDecisionStatus.REJECTED) {
      await tx.certificate.updateMany({
        where: activeFilter,
        data: {
          verificationStatus: CertificateVerificationStatus.REJECTED,
          verifiedBy: reviewerId,
          verifiedAt: now,
        },
      });
      return;
    }

    // CHANGES_REQUESTED: restore pending / flagged-duplicate state while clearing prior verification
    await tx.certificate.updateMany({
      where: { ...activeFilter, duplicateWarning: false },
      data: {
        verificationStatus: CertificateVerificationStatus.PENDING,
        verifiedBy: null,
        verifiedAt: null,
      },
    });
    await tx.certificate.updateMany({
      where: { ...activeFilter, duplicateWarning: true },
      data: {
        verificationStatus: CertificateVerificationStatus.FLAGGED_DUPLICATE,
        verifiedBy: null,
        verifiedAt: null,
      },
    });
  }
}
