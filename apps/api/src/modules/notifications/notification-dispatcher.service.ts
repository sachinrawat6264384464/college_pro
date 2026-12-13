import { Injectable, Logger } from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import {
  EnrollmentStatus,
  NotificationChannel,
  NotificationDeliveryStatus,
  NotificationPriority,
  NotificationType,
  SemesterStatus,
  StudentStatus,
} from '@cms/shared';
import { randomUUID } from 'node:crypto';
import { PrismaService } from '../../core/prisma/prisma.service';
import { NotificationOutboxService } from './notification-outbox.service';
import {
  buildNotificationActionPath,
  DEFAULT_NOTIFICATION_PREFERENCES,
  isMandatoryInAppNotification,
  shouldSendEmailForEvent,
} from './notification-policy.util';

export interface DispatchNotificationInput {
  institutionId: string;
  type: NotificationType | string;
  priority?: NotificationPriority;
  title: string;
  message: string;
  entityType?: string;
  entityId?: string;
  idempotencyKey?: string;
  expiresAt?: Date | null;
  statusLabel?: string;
  actionPath?: string;
  recipientUserIds: string[];
}

export interface DispatchNotificationResult {
  notificationId: string | null;
  recipientCount: number;
  emailQueuedCount: number;
  deduplicated: boolean;
}

@Injectable()
export class NotificationDispatcherService {
  private readonly logger = new Logger(NotificationDispatcherService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly outboxService: NotificationOutboxService,
  ) {}

  /**
   * Transactionally persists a Notification, deduplicated recipients, IN_APP delivery log,
   * and retry-safe EMAIL outbox rows inside the caller's Prisma transaction.
   * Uses createMany + skipDuplicates on (institutionId, idempotencyKey) so duplicate retries
   * never abort a PostgreSQL transaction or emit duplicate emails.
   */
  async dispatchInTransaction(
    tx: Prisma.TransactionClient,
    input: DispatchNotificationInput,
  ): Promise<DispatchNotificationResult> {
    const uniqueRecipientIds = Array.from(new Set(input.recipientUserIds.filter(Boolean)));
    if (uniqueRecipientIds.length === 0) {
      return { notificationId: null, recipientCount: 0, emailQueuedCount: 0, deduplicated: false };
    }

    const priority = input.priority ?? NotificationPriority.NORMAL;
    const candidateId = randomUUID();

    if (input.idempotencyKey) {
      const created = await tx.notification.createMany({
        data: [
          {
            id: candidateId,
            institutionId: input.institutionId,
            type: input.type,
            priority,
            title: input.title.slice(0, 200),
            message: input.message,
            entityType: input.entityType ?? null,
            entityId: input.entityId ?? null,
            idempotencyKey: input.idempotencyKey.slice(0, 180),
            expiresAt: input.expiresAt ?? null,
          },
        ],
        skipDuplicates: true,
      });

      if (created.count === 0) {
        return {
          notificationId: null,
          recipientCount: 0,
          emailQueuedCount: 0,
          deduplicated: true,
        };
      }
    } else {
      await tx.notification.create({
        data: {
          id: candidateId,
          institutionId: input.institutionId,
          type: input.type,
          priority,
          title: input.title.slice(0, 200),
          message: input.message,
          entityType: input.entityType ?? null,
          entityId: input.entityId ?? null,
          expiresAt: input.expiresAt ?? null,
        },
      });
    }

    const notificationId = candidateId;

    const users = await tx.user.findMany({
      where: {
        id: { in: uniqueRecipientIds },
        institutionId: input.institutionId,
        isActive: true,
        deletedAt: null,
      },
      select: {
        id: true,
        email: true,
        fullName: true,
        notificationPreference: {
          select: {
            inAppEnabled: true,
            emailEnabled: true,
            announcementEmailEnabled: true,
            deadlineRemindersEnabled: true,
          },
        },
      },
    });

    const mandatoryInApp = isMandatoryInAppNotification(input.type);
    const inAppRecipientIds: string[] = [];
    const emailOutboxRows: Prisma.NotificationLogCreateManyInput[] = [];
    const actionPath =
      input.actionPath ?? buildNotificationActionPath(input.type, input.entityId);
    const now = new Date();

    for (const user of users) {
      const prefs = user.notificationPreference ?? DEFAULT_NOTIFICATION_PREFERENCES;

      if (mandatoryInApp || prefs.inAppEnabled) {
        inAppRecipientIds.push(user.id);
      }

      if (user.email && shouldSendEmailForEvent(input.type, priority, prefs)) {
        emailOutboxRows.push({
          notificationId,
          userId: user.id,
          channel: NotificationChannel.EMAIL,
          recipientEmail: user.email,
          status: NotificationDeliveryStatus.PENDING,
          attemptCount: 0,
          nextRetryAt: now,
          idempotencyKey: `${notificationId}:EMAIL:${user.id}`.slice(0, 220),
          payloadJson: {
            recipientName: user.fullName,
            title: input.title.slice(0, 200),
            message: input.message,
            actionPath,
            statusLabel: input.statusLabel,
          },
        });
      }
    }

    if (inAppRecipientIds.length > 0) {
      await tx.notificationRecipient.createMany({
        data: inAppRecipientIds.map((userId) => ({
          notificationId,
          userId,
        })),
        skipDuplicates: true,
      });

      await tx.notificationLog.create({
        data: {
          notificationId,
          channel: NotificationChannel.IN_APP,
          status: NotificationDeliveryStatus.SENT,
          sentAt: now,
          attemptCount: 1,
        },
      });
    }

    if (emailOutboxRows.length > 0) {
      await tx.notificationLog.createMany({
        data: emailOutboxRows,
        skipDuplicates: true,
      });
    }

    return {
      notificationId,
      recipientCount: inAppRecipientIds.length,
      emailQueuedCount: emailOutboxRows.length,
      deduplicated: false,
    };
  }

  /**
   * Resolves all active coordinators assigned to the enrollment's scope and dispatches
   * submission / resubmission notifications inside the caller's transaction.
   */
  async notifyCoordinatorsForSubmissionTx(
    tx: Prisma.TransactionClient,
    params: {
      institutionId: string;
      submissionId: string;
      enrollmentId: string;
      studentUserId: string;
      studentName: string;
      eventName: string;
      submissionVersion: number;
      isResubmission: boolean;
      isLate: boolean;
    },
  ): Promise<DispatchNotificationResult> {
    const coordinatorUserIds = await this.resolveAssignedCoordinatorUserIds(
      tx,
      params.institutionId,
      params.enrollmentId,
      params.studentUserId,
    );

    const type = params.isResubmission
      ? NotificationType.ACHIEVEMENT_RESUBMITTED
      : NotificationType.ACHIEVEMENT_SUBMITTED;

    const lateNote = params.isLate ? ' (Late Submission)' : '';
    const title = params.isResubmission
      ? `Achievement Resubmitted (v${params.submissionVersion})`
      : 'New Achievement Submission';
    const message = params.isResubmission
      ? `${params.studentName} resubmitted "${params.eventName}" (version ${params.submissionVersion})${lateNote} for review.`
      : `${params.studentName} submitted "${params.eventName}"${lateNote} for review.`;

    return this.dispatchInTransaction(tx, {
      institutionId: params.institutionId,
      type,
      priority: params.isLate ? NotificationPriority.HIGH : NotificationPriority.NORMAL,
      title,
      message,
      entityType: 'AchievementSubmission',
      entityId: params.submissionId,
      idempotencyKey: `${type}:${params.submissionId}:v${params.submissionVersion}`,
      statusLabel: 'SUBMITTED',
      recipientUserIds: coordinatorUserIds,
    });
  }

  async notifyStudentForReviewEventTx(
    tx: Prisma.TransactionClient,
    params: {
      institutionId: string;
      submissionId: string;
      studentUserId: string;
      eventName: string;
      submissionVersion: number;
      type:
        | NotificationType.ACHIEVEMENT_UNDER_REVIEW
        | NotificationType.ACHIEVEMENT_APPROVED
        | NotificationType.ACHIEVEMENT_REJECTED
        | NotificationType.ACHIEVEMENT_CHANGES_REQUESTED;
      remarks?: string | null;
      reviewSuffix?: string;
    },
  ): Promise<DispatchNotificationResult> {
    let title = 'Submission Status Updated';
    let message = `Your submission "${params.eventName}" status was updated.`;
    let priority = NotificationPriority.NORMAL;
    let statusLabel: string | undefined;

    if (params.type === NotificationType.ACHIEVEMENT_UNDER_REVIEW) {
      title = 'Submission Under Review';
      message = `Your achievement submission "${params.eventName}" is now under coordinator review.`;
      priority = NotificationPriority.LOW;
      statusLabel = 'UNDER_REVIEW';
    } else if (params.type === NotificationType.ACHIEVEMENT_APPROVED) {
      title = 'Achievement Approved';
      message = params.remarks
        ? `Your achievement "${params.eventName}" has been approved. Remarks: ${params.remarks}`
        : `Your achievement "${params.eventName}" has been approved.`;
      priority = NotificationPriority.HIGH;
      statusLabel = 'APPROVED';
    } else if (params.type === NotificationType.ACHIEVEMENT_REJECTED) {
      title = 'Achievement Rejected';
      message = `Your achievement "${params.eventName}" was rejected. Reason: ${params.remarks ?? 'See portal for details.'}`;
      priority = NotificationPriority.HIGH;
      statusLabel = 'REJECTED';
    } else if (params.type === NotificationType.ACHIEVEMENT_CHANGES_REQUESTED) {
      title = 'Correction Requested';
      message = `Changes were requested for "${params.eventName}". Remarks: ${params.remarks ?? 'Please update and resubmit.'}`;
      priority = NotificationPriority.HIGH;
      statusLabel = 'CHANGES_REQUESTED';
    }

    const idempotencyKey = params.reviewSuffix
      ? `${params.type}:${params.submissionId}:v${params.submissionVersion}:${params.reviewSuffix}`
      : `${params.type}:${params.submissionId}:v${params.submissionVersion}`;

    return this.dispatchInTransaction(tx, {
      institutionId: params.institutionId,
      type: params.type,
      priority,
      title,
      message,
      entityType: 'AchievementSubmission',
      entityId: params.submissionId,
      idempotencyKey,
      statusLabel,
      recipientUserIds: [params.studentUserId],
    });
  }

  async notifyReviewersForCertificateEventTx(
    tx: Prisma.TransactionClient,
    params: {
      institutionId: string;
      submissionId: string;
      enrollmentId: string;
      certificateId: string;
      studentUserId: string;
      studentName: string;
      eventName: string;
      originalFilename: string;
      duplicateWarning: boolean;
      isReplacement: boolean;
    },
  ): Promise<DispatchNotificationResult> {
    const coordinatorUserIds = await this.resolveAssignedCoordinatorUserIds(
      tx,
      params.institutionId,
      params.enrollmentId,
      params.studentUserId,
    );

    const type = params.isReplacement
      ? NotificationType.CERTIFICATE_REPLACED
      : NotificationType.CERTIFICATE_UPLOADED;
    const duplicateNote = params.duplicateWarning ? ' [Duplicate SHA-256 Warning]' : '';

    return this.dispatchInTransaction(tx, {
      institutionId: params.institutionId,
      type,
      priority: params.duplicateWarning ? NotificationPriority.HIGH : NotificationPriority.LOW,
      title: params.isReplacement
        ? `Certificate Replaced${duplicateNote}`
        : `Certificate Uploaded${duplicateNote}`,
      message: `${params.studentName} ${params.isReplacement ? 'replaced' : 'uploaded'} "${params.originalFilename}" for "${params.eventName}"${duplicateNote}.`,
      entityType: 'AchievementSubmission',
      entityId: params.submissionId,
      idempotencyKey: `${type}:${params.certificateId}`,
      recipientUserIds: coordinatorUserIds,
    });
  }

  async flushAfterCommit(notificationId: string | null): Promise<void> {
    if (!notificationId) {
      return;
    }
    await this.outboxService.flushNotification(notificationId);
  }

  async dispatchUpcomingDeadlineReminders(
    institutionId: string,
    withinHours: number = 72,
    now: Date = new Date(),
  ): Promise<{ semestersProcessed: number; notificationsCreated: number; recipientsNotified: number }> {
    const horizon = new Date(now.getTime() + withinHours * 3600_000);
    const dateBucket = now.toISOString().slice(0, 10);

    const semesters = await this.prisma.semester.findMany({
      where: {
        institutionId,
        deletedAt: null,
        closedAt: null,
        status: SemesterStatus.ACTIVE,
        submissionDeadline: {
          gte: now,
          lte: horizon,
        },
      },
      select: {
        id: true,
        name: true,
        number: true,
        submissionDeadline: true,
      },
    });

    let notificationsCreated = 0;
    let recipientsNotified = 0;
    const createdIds: string[] = [];

    for (const semester of semesters) {
      const enrollments = await this.prisma.studentEnrollment.findMany({
        where: {
          semesterId: semester.id,
          deletedAt: null,
          status: EnrollmentStatus.ACTIVE,
          student: {
            institutionId,
            deletedAt: null,
            status: StudentStatus.ACTIVE,
            user: { isActive: true, deletedAt: null },
          },
        },
        select: {
          student: { select: { userId: true } },
        },
      });

      const studentUserIds = enrollments.map((e) => e.student.userId);
      if (studentUserIds.length === 0) {
        continue;
      }

      const result = await this.prisma.$transaction((tx) =>
        this.dispatchInTransaction(tx, {
          institutionId,
          type: NotificationType.DEADLINE_REMINDER,
          priority: NotificationPriority.HIGH,
          title: `Upcoming Submission Deadline: ${semester.name}`,
          message: `Reminder: Achievement submissions for ${semester.name} close on ${semester.submissionDeadline?.toISOString()}.`,
          entityType: 'Semester',
          entityId: semester.id,
          idempotencyKey: `${NotificationType.DEADLINE_REMINDER}:${semester.id}:${dateBucket}`,
          expiresAt: semester.submissionDeadline,
          statusLabel: 'DEADLINE_REMINDER',
          recipientUserIds: studentUserIds,
        }),
      );

      if (result.notificationId && !result.deduplicated) {
        notificationsCreated += 1;
        recipientsNotified += result.recipientCount;
        createdIds.push(result.notificationId);
      }
    }

    for (const notificationId of createdIds) {
      await this.flushAfterCommit(notificationId);
    }

    return {
      semestersProcessed: semesters.length,
      notificationsCreated,
      recipientsNotified,
    };
  }

  async dispatchDeadlineRemindersForAllInstitutions(
    withinHours: number = 72,
    now: Date = new Date(),
  ): Promise<{
    institutionsChecked: number;
    semestersProcessed: number;
    notificationsCreated: number;
    recipientsNotified: number;
  }> {
    const institutions = await this.prisma.institution.findMany({
      where: { isActive: true, deletedAt: null },
      select: { id: true },
    });

    let semestersProcessed = 0;
    let notificationsCreated = 0;
    let recipientsNotified = 0;

    for (const inst of institutions) {
      try {
        const res = await this.dispatchUpcomingDeadlineReminders(inst.id, withinHours, now);
        semestersProcessed += res.semestersProcessed;
        notificationsCreated += res.notificationsCreated;
        recipientsNotified += res.recipientsNotified;
      } catch (error) {
        const msg = error instanceof Error ? error.message : 'Unknown error';
        this.logger.error(
          `Deadline reminder dispatch failed for institutionId=${inst.id}: ${msg}`,
        );
      }
    }

    return {
      institutionsChecked: institutions.length,
      semestersProcessed,
      notificationsCreated,
      recipientsNotified,
    };
  }

  async resolveAssignedCoordinatorUserIds(
    tx: Prisma.TransactionClient,
    institutionId: string,
    enrollmentId: string,
    excludeUserId?: string,
  ): Promise<string[]> {
    const enrollment = await tx.studentEnrollment.findFirst({
      where: { id: enrollmentId, deletedAt: null },
      select: {
        branchId: true,
        academicYearId: true,
        sectionId: true,
        branch: {
          select: {
            program: { select: { departmentId: true } },
          },
        },
      },
    });

    if (!enrollment) {
      return [];
    }

    const now = new Date();
    const assignments = await tx.coordinatorAssignment.findMany({
      where: {
        institutionId,
        departmentId: enrollment.branch.program.departmentId,
        isActive: true,
        deletedAt: null,
        effectiveFrom: { lte: now },
        AND: [
          { OR: [{ effectiveTo: null }, { effectiveTo: { gte: now } }] },
          { OR: [{ branchId: null }, { branchId: enrollment.branchId }] },
          { OR: [{ academicYearId: null }, { academicYearId: enrollment.academicYearId }] },
          { OR: [{ sectionId: null }, { sectionId: enrollment.sectionId }] },
        ],
      },
      select: { coordinatorUserId: true },
    });

    return Array.from(
      new Set(
        assignments
          .map((a) => a.coordinatorUserId)
          .filter((id) => !excludeUserId || id !== excludeUserId),
      ),
    );
  }
}
