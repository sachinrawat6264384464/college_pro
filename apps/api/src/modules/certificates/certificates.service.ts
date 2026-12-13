import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
  Optional,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Prisma } from '@prisma/client';
import { CertificateVerificationStatus, SubmissionStatus } from '@cms/shared';
import { randomUUID } from 'node:crypto';
import type { AuthenticatedUser } from '../../core/auth/auth-context.interface';
import { PrismaService } from '../../core/prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import { evaluateSemesterSubmissionWindow } from '../achievements/submission-deadline.util';
import type { RequestClientMeta } from '../auth/auth.types';
import type { ResolvedAccessScope } from '../authorization/authorization.types';
import { NotificationDispatcherService } from '../notifications/notification-dispatcher.service';
import { CertificateStorageService } from './certificate-storage.service';
import {
  type UploadedCertificateFile,
  validateAndInspectCertificateFile,
} from './certificate-validation.util';
import { ArchiveCertificateDto, CertificateAccessMode } from './dto/certificates.dto';

const DEFAULT_MAX_FILE_BYTES = 5 * 1024 * 1024;
const MAX_ACTIVE_CERTIFICATES_PER_SUBMISSION = 5;
const DEFAULT_SIGNED_URL_TTL_SECONDS = 120;

const SAFE_CERTIFICATE_SELECT = {
  id: true,
  institutionId: true,
  submissionId: true,
  uploadedBy: true,
  storageProvider: true,
  resourceType: true,
  deliveryType: true,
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
  updatedAt: true,
} satisfies Prisma.CertificateSelect;

function extensionFromMimeType(mimeType: string): 'pdf' | 'jpg' | 'png' {
  if (mimeType === 'application/pdf') {
    return 'pdf';
  }
  if (mimeType === 'image/png') {
    return 'png';
  }
  return 'jpg';
}

function resourceTypeFromStorageRow(
  resourceType: string,
  mimeType: string,
): 'raw' | 'image' {
  if (resourceType === 'raw' || mimeType === 'application/pdf') {
    return 'raw';
  }
  return 'image';
}

@Injectable()
export class CertificatesService {
  private readonly logger = new Logger(CertificatesService.name);
  private readonly maxFileBytes: number;
  private readonly uploadFolder: string;
  private readonly signedUrlTtlSeconds: number;

  constructor(
    private readonly prisma: PrismaService,
    private readonly auditService: AuditService,
    private readonly storage: CertificateStorageService,
    private readonly configService: ConfigService,
    @Optional() private readonly notificationDispatcher?: NotificationDispatcherService,
  ) {
    this.maxFileBytes =
      this.configService.get<number>('CERTIFICATE_MAX_FILE_BYTES') ?? DEFAULT_MAX_FILE_BYTES;
    this.uploadFolder =
      this.configService.get<string>('CLOUDINARY_UPLOAD_FOLDER')?.trim() || 'cms/certificates';
    this.signedUrlTtlSeconds =
      this.configService.get<number>('CLOUDINARY_SIGNED_URL_TTL_SECONDS') ??
      DEFAULT_SIGNED_URL_TTL_SECONDS;
  }

  async uploadForSubmission(
    actor: AuthenticatedUser,
    submissionId: string,
    file: UploadedCertificateFile | undefined,
    meta: RequestClientMeta,
  ) {
    const inspected = validateAndInspectCertificateFile(file, this.maxFileBytes);
    const submission = await this.loadOwnedEditableSubmission(actor, submissionId);
    evaluateSemesterSubmissionWindow(submission.semester);

    const activeCount = await this.prisma.certificate.count({
      where: {
        submissionId: submission.id,
        institutionId: actor.institutionId,
        deletedAt: null,
        archivedAt: null,
      },
    });
    if (activeCount >= MAX_ACTIVE_CERTIFICATES_PER_SUBMISSION) {
      throw new BadRequestException(
        `A submission cannot exceed ${MAX_ACTIVE_CERTIFICATES_PER_SUBMISSION} active certificates`,
      );
    }

    const duplicateCount = await this.countInstitutionalDuplicates(
      actor.institutionId,
      inspected.sha256Hash,
    );
    const duplicateWarning = duplicateCount > 0;
    const verificationStatus = duplicateWarning
      ? CertificateVerificationStatus.FLAGGED_DUPLICATE
      : CertificateVerificationStatus.PENDING;

    const uploaded = await this.storage.upload({
      buffer: inspected.buffer,
      folder: `${this.uploadFolder}/${actor.institutionId}/${submission.studentId}`,
      publicId: randomUUID(),
      resourceType: inspected.resourceType,
      extension: inspected.extension,
    });

    try {
      const created = await this.prisma.$transaction(async (tx) => {
        const certificate = await tx.certificate.create({
          data: {
            institutionId: actor.institutionId,
            submissionId: submission.id,
            uploadedBy: actor.userId,
            storageProvider: 'CLOUDINARY',
            storagePublicId: uploaded.publicId,
            resourceType: uploaded.resourceType,
            deliveryType: uploaded.deliveryType,
            originalFilename: inspected.originalFilename,
            mimeType: inspected.mimeType,
            byteSize: inspected.byteSize,
            sha256Hash: inspected.sha256Hash,
            verificationStatus,
            duplicateWarning,
          },
          select: SAFE_CERTIFICATE_SELECT,
        });

        await this.auditService.record(
          {
            institutionId: actor.institutionId,
            actorId: actor.userId,
            action: 'CERTIFICATE_UPLOADED',
            entityType: 'Certificate',
            entityId: certificate.id,
            afterState: {
              submissionId: submission.id,
              originalFilename: certificate.originalFilename,
              mimeType: certificate.mimeType,
              byteSize: certificate.byteSize,
              sha256Hash: certificate.sha256Hash,
              duplicateWarning: certificate.duplicateWarning,
              verificationStatus: certificate.verificationStatus,
              duplicateMatchCount: duplicateCount,
            },
            ...meta,
          },
          tx,
        );

        let notificationId: string | null = null;
        if (
          this.notificationDispatcher &&
          (duplicateWarning ||
            submission.status === SubmissionStatus.CHANGES_REQUESTED ||
            submission.submissionVersion > 1)
        ) {
          const dispatch = await this.notificationDispatcher.notifyReviewersForCertificateEventTx(
            tx,
            {
              institutionId: actor.institutionId,
              submissionId: submission.id,
              enrollmentId: submission.enrollmentId,
              certificateId: certificate.id,
              studentUserId: actor.userId,
              studentName: submission.studentName ?? actor.email,
              eventName: submission.eventName,
              originalFilename: certificate.originalFilename,
              duplicateWarning,
              isReplacement: false,
            },
          );
          notificationId = dispatch.notificationId;
        }

        return { certificate, notificationId };
      });

      await this.notificationDispatcher?.flushAfterCommit(created.notificationId);

      return {
        ...created.certificate,
        duplicateMatchCount: duplicateCount,
      };
    } catch (error) {
      await this.cleanupOrphanUpload(
        actor,
        uploaded.publicId,
        uploaded.resourceType,
        uploaded.deliveryType,
        submission.id,
        meta,
      );
      throw error;
    }
  }

  async replaceCertificate(
    actor: AuthenticatedUser,
    certificateId: string,
    file: UploadedCertificateFile | undefined,
    meta: RequestClientMeta,
  ) {
    const inspected = validateAndInspectCertificateFile(file, this.maxFileBytes);
    const existing = await this.loadOwnedEditableCertificate(actor, certificateId);

    if (existing.archivedAt !== null) {
      throw new BadRequestException('Archived certificates cannot be replaced');
    }
    evaluateSemesterSubmissionWindow(existing.submission.semester);

    const duplicateCount = await this.countInstitutionalDuplicates(
      actor.institutionId,
      inspected.sha256Hash,
      existing.id,
    );
    const duplicateWarning = duplicateCount > 0;
    const verificationStatus = duplicateWarning
      ? CertificateVerificationStatus.FLAGGED_DUPLICATE
      : CertificateVerificationStatus.PENDING;

    const uploaded = await this.storage.upload({
      buffer: inspected.buffer,
      folder: `${this.uploadFolder}/${actor.institutionId}/${existing.submission.studentId}`,
      publicId: randomUUID(),
      resourceType: inspected.resourceType,
      extension: inspected.extension,
    });

    let replacement;
    try {
      replacement = await this.prisma.$transaction(async (tx) => {
        const now = new Date();
        await tx.certificate.update({
          where: { id: existing.id },
          data: {
            archivedAt: now,
            verificationStatus: CertificateVerificationStatus.ARCHIVED,
          },
        });

        const created = await tx.certificate.create({
          data: {
            institutionId: actor.institutionId,
            submissionId: existing.submissionId,
            uploadedBy: actor.userId,
            storageProvider: 'CLOUDINARY',
            storagePublicId: uploaded.publicId,
            resourceType: uploaded.resourceType,
            deliveryType: uploaded.deliveryType,
            originalFilename: inspected.originalFilename,
            mimeType: inspected.mimeType,
            byteSize: inspected.byteSize,
            sha256Hash: inspected.sha256Hash,
            verificationStatus,
            duplicateWarning,
          },
          select: SAFE_CERTIFICATE_SELECT,
        });

        await this.auditService.record(
          {
            institutionId: actor.institutionId,
            actorId: actor.userId,
            action: 'CERTIFICATE_REPLACED',
            entityType: 'Certificate',
            entityId: created.id,
            beforeState: {
              replacedCertificateId: existing.id,
              originalFilename: existing.originalFilename,
              sha256Hash: existing.sha256Hash,
              verificationStatus: existing.verificationStatus,
            },
            afterState: {
              submissionId: existing.submissionId,
              originalFilename: created.originalFilename,
              mimeType: created.mimeType,
              byteSize: created.byteSize,
              sha256Hash: created.sha256Hash,
              duplicateWarning: created.duplicateWarning,
              verificationStatus: created.verificationStatus,
              duplicateMatchCount: duplicateCount,
            },
            ...meta,
          },
          tx,
        );

        let notificationId: string | null = null;
        if (
          this.notificationDispatcher &&
          (duplicateWarning ||
            existing.submission.status === SubmissionStatus.CHANGES_REQUESTED ||
            existing.submission.submissionVersion > 1)
        ) {
          const dispatch = await this.notificationDispatcher.notifyReviewersForCertificateEventTx(
            tx,
            {
              institutionId: actor.institutionId,
              submissionId: existing.submissionId,
              enrollmentId: existing.submission.enrollmentId,
              certificateId: created.id,
              studentUserId: actor.userId,
              studentName: existing.studentName ?? actor.email,
              eventName: existing.submission.eventName,
              originalFilename: created.originalFilename,
              duplicateWarning,
              isReplacement: true,
            },
          );
          notificationId = dispatch.notificationId;
        }

        return { created, notificationId };
      });
    } catch (error) {
      await this.cleanupOrphanUpload(
        actor,
        uploaded.publicId,
        uploaded.resourceType,
        uploaded.deliveryType,
        existing.submissionId,
        meta,
      );
      throw error;
    }

    await this.notificationDispatcher?.flushAfterCommit(replacement.notificationId);

    // Only pure unsubmitted DRAFT assets are safe to purge from object storage; submitted history keeps archived assets
    if (
      existing.submission.status === SubmissionStatus.DRAFT &&
      existing.submission.submissionVersion === 1
    ) {
      await this.bestEffortDeleteDraftAsset(
        actor,
        existing.storagePublicId,
        resourceTypeFromStorageRow(existing.resourceType, existing.mimeType),
        meta,
      );
    }

    return {
      ...replacement.created,
      replacedCertificateId: existing.id,
      duplicateMatchCount: duplicateCount,
    };
  }

  async listBySubmission(institutionId: string, submissionId: string) {
    const submission = await this.prisma.achievementSubmission.findFirst({
      where: { id: submissionId, institutionId, deletedAt: null },
      select: { id: true },
    });
    if (!submission) {
      throw new NotFoundException('Achievement submission not found');
    }

    return this.prisma.certificate.findMany({
      where: { submissionId: submission.id, institutionId, deletedAt: null },
      orderBy: { createdAt: 'desc' },
      select: SAFE_CERTIFICATE_SELECT,
    });
  }

  async getById(institutionId: string, certificateId: string) {
    const certificate = await this.prisma.certificate.findFirst({
      where: { id: certificateId, institutionId, deletedAt: null },
      select: {
        ...SAFE_CERTIFICATE_SELECT,
        submission: {
          select: {
            id: true,
            eventName: true,
            organizerName: true,
            status: true,
            submissionVersion: true,
            student: {
              select: {
                id: true,
                enrollmentNumber: true,
                user: { select: { id: true, fullName: true } },
              },
            },
          },
        },
      },
    });

    if (!certificate || !certificate.submission) {
      throw new NotFoundException('Certificate not found');
    }

    return certificate;
  }

  async createSignedAccessUrl(
    actor: AuthenticatedUser,
    certificateId: string,
    mode: CertificateAccessMode,
    meta: RequestClientMeta,
  ) {
    const certificate = await this.prisma.certificate.findFirst({
      where: { id: certificateId, institutionId: actor.institutionId, deletedAt: null },
      select: {
        id: true,
        submissionId: true,
        storagePublicId: true,
        resourceType: true,
        deliveryType: true,
        originalFilename: true,
        mimeType: true,
        byteSize: true,
        verificationStatus: true,
        duplicateWarning: true,
      },
    });

    if (!certificate) {
      throw new NotFoundException('Certificate not found');
    }

    const expiresAtUnix = Math.floor(Date.now() / 1000) + this.signedUrlTtlSeconds;
    const url = this.storage.createSignedAccessUrl({
      publicId: certificate.storagePublicId,
      resourceType: resourceTypeFromStorageRow(certificate.resourceType, certificate.mimeType),
      deliveryType: 'authenticated',
      extension: extensionFromMimeType(certificate.mimeType),
      expiresAtUnix,
      attachment: mode === CertificateAccessMode.DOWNLOAD,
    });

    await this.auditService.record({
      institutionId: actor.institutionId,
      actorId: actor.userId,
      action: 'CERTIFICATE_ACCESSED',
      entityType: 'Certificate',
      entityId: certificate.id,
      afterState: {
        submissionId: certificate.submissionId,
        mode,
        mimeType: certificate.mimeType,
        expiresAt: new Date(expiresAtUnix * 1000).toISOString(),
      },
      ...meta,
    });

    return {
      certificateId: certificate.id,
      submissionId: certificate.submissionId,
      originalFilename: certificate.originalFilename,
      mimeType: certificate.mimeType,
      byteSize: certificate.byteSize,
      verificationStatus: certificate.verificationStatus,
      duplicateWarning: certificate.duplicateWarning,
      mode,
      expiresInSeconds: this.signedUrlTtlSeconds,
      expiresAt: new Date(expiresAtUnix * 1000).toISOString(),
      url,
    };
  }

  async getDuplicateMatches(scope: ResolvedAccessScope, certificateId: string) {
    const certificate = await this.prisma.certificate.findFirst({
      where: { id: certificateId, institutionId: scope.institutionId, deletedAt: null },
      select: {
        id: true,
        submissionId: true,
        sha256Hash: true,
        duplicateWarning: true,
        verificationStatus: true,
      },
    });
    if (!certificate) {
      throw new NotFoundException('Certificate not found');
    }

    const matches = await this.prisma.certificate.findMany({
      where: {
        institutionId: scope.institutionId,
        sha256Hash: certificate.sha256Hash,
        deletedAt: null,
        archivedAt: null,
        id: { not: certificate.id },
      },
      orderBy: { createdAt: 'asc' },
      select: {
        id: true,
        submissionId: true,
        originalFilename: true,
        verificationStatus: true,
        createdAt: true,
        submission: {
          select: {
            id: true,
            eventName: true,
            organizerName: true,
            status: true,
            submittedAt: true,
            student: {
              select: {
                id: true,
                enrollmentNumber: true,
                user: { select: { fullName: true } },
              },
            },
            enrollment: {
              select: {
                branchId: true,
                academicYearId: true,
                sectionId: true,
                branch: {
                  select: {
                    code: true,
                    program: {
                      select: {
                        departmentId: true,
                        department: { select: { code: true, name: true } },
                      },
                    },
                  },
                },
                section: { select: { name: true } },
              },
            },
          },
        },
      },
    });

    return {
      certificateId: certificate.id,
      sha256Hash: certificate.sha256Hash,
      duplicateWarning: certificate.duplicateWarning || matches.length > 0,
      matchCount: matches.length,
      matches: matches.map((match) => {
        const deptId = match.submission.enrollment.branch.program.departmentId;
        const canViewStudentIdentity =
          scope.isGlobalRead ||
          scope.isGlobalWrite ||
          scope.hodDepartmentIds.includes(deptId) ||
          scope.coordinatorAssignments.some(
            (rule) =>
              rule.departmentId === deptId &&
              (rule.branchId === null || rule.branchId === match.submission.enrollment.branchId) &&
              (rule.academicYearId === null ||
                rule.academicYearId === match.submission.enrollment.academicYearId) &&
              (rule.sectionId === null || rule.sectionId === match.submission.enrollment.sectionId),
          );

        return {
          certificateId: match.id,
          submissionId: match.submissionId,
          eventName: match.submission.eventName,
          organizerName: match.submission.organizerName,
          submissionStatus: match.submission.status,
          submittedAt: match.submission.submittedAt,
          uploadedAt: match.createdAt,
          department: match.submission.enrollment.branch.program.department,
          branchCode: match.submission.enrollment.branch.code,
          sectionName: match.submission.enrollment.section.name,
          student: canViewStudentIdentity
            ? {
                enrollmentNumber: match.submission.student.enrollmentNumber,
                fullName: match.submission.student.user.fullName,
              }
            : null,
        };
      }),
    };
  }

  async deleteDraftCertificate(
    actor: AuthenticatedUser,
    certificateId: string,
    meta: RequestClientMeta,
  ) {
    const existing = await this.loadOwnedEditableCertificate(actor, certificateId);

    await this.prisma.$transaction(async (tx) => {
      const now = new Date();
      await tx.certificate.update({
        where: { id: existing.id },
        data: {
          deletedAt: now,
          archivedAt: existing.archivedAt ?? now,
          verificationStatus: CertificateVerificationStatus.ARCHIVED,
        },
      });

      await this.auditService.record(
        {
          institutionId: actor.institutionId,
          actorId: actor.userId,
          action: 'CERTIFICATE_DELETED',
          entityType: 'Certificate',
          entityId: existing.id,
          beforeState: {
            submissionId: existing.submissionId,
            originalFilename: existing.originalFilename,
            sha256Hash: existing.sha256Hash,
            verificationStatus: existing.verificationStatus,
          },
          ...meta,
        },
        tx,
      );
    });

    if (
      existing.submission.status === SubmissionStatus.DRAFT &&
      existing.submission.submissionVersion === 1
    ) {
      await this.bestEffortDeleteDraftAsset(
        actor,
        existing.storagePublicId,
        resourceTypeFromStorageRow(existing.resourceType, existing.mimeType),
        meta,
      );
    }

    return { message: 'Certificate deleted successfully' };
  }

  async archiveCertificate(
    actor: AuthenticatedUser,
    certificateId: string,
    dto: ArchiveCertificateDto,
    meta: RequestClientMeta,
  ) {
    const existing = await this.prisma.certificate.findFirst({
      where: { id: certificateId, institutionId: actor.institutionId, deletedAt: null },
    });
    if (!existing) {
      throw new NotFoundException('Certificate not found');
    }

    return this.prisma.$transaction(async (tx) => {
      const now = existing.archivedAt ?? new Date();
      const updated = await tx.certificate.update({
        where: { id: existing.id },
        data: {
          archivedAt: now,
          verificationStatus: CertificateVerificationStatus.ARCHIVED,
        },
        select: SAFE_CERTIFICATE_SELECT,
      });

      await this.auditService.record(
        {
          institutionId: actor.institutionId,
          actorId: actor.userId,
          action: 'CERTIFICATE_ARCHIVED',
          entityType: 'Certificate',
          entityId: existing.id,
          beforeState: {
            verificationStatus: existing.verificationStatus,
            archivedAt: existing.archivedAt,
          },
          afterState: {
            verificationStatus: updated.verificationStatus,
            archivedAt: updated.archivedAt,
            reason: dto.reason?.trim() || null,
          },
          ...meta,
        },
        tx,
      );

      return updated;
    });
  }

  private async countInstitutionalDuplicates(
    institutionId: string,
    sha256Hash: string,
    excludeCertificateId?: string,
  ): Promise<number> {
    return this.prisma.certificate.count({
      where: {
        institutionId,
        sha256Hash,
        deletedAt: null,
        archivedAt: null,
        ...(excludeCertificateId ? { id: { not: excludeCertificateId } } : {}),
      },
    });
  }

  private async loadOwnedEditableSubmission(actor: AuthenticatedUser, submissionId: string) {
    const studentProfile = await this.prisma.studentProfile.findFirst({
      where: { userId: actor.userId, institutionId: actor.institutionId, deletedAt: null },
      select: { id: true, user: { select: { fullName: true } } },
    });
    if (!studentProfile) {
      throw new ForbiddenException('Only students can manage certificates for their submissions');
    }

    const submission = await this.prisma.achievementSubmission.findFirst({
      where: { id: submissionId, institutionId: actor.institutionId, deletedAt: null },
      include: { semester: true },
    });
    if (!submission) {
      throw new NotFoundException('Achievement submission not found');
    }
    if (submission.studentId !== studentProfile.id) {
      throw new ForbiddenException('Access denied: you do not own this submission');
    }
    if (
      submission.status !== SubmissionStatus.DRAFT &&
      submission.status !== SubmissionStatus.CHANGES_REQUESTED
    ) {
      throw new BadRequestException(
        `Certificates cannot be modified while submission is in status "${submission.status}"`,
      );
    }

    return {
      ...submission,
      studentName: studentProfile.user?.fullName ?? null,
    };
  }

  private async loadOwnedEditableCertificate(actor: AuthenticatedUser, certificateId: string) {
    const studentProfile = await this.prisma.studentProfile.findFirst({
      where: { userId: actor.userId, institutionId: actor.institutionId, deletedAt: null },
      select: { id: true, user: { select: { fullName: true } } },
    });
    if (!studentProfile) {
      throw new ForbiddenException('Only students can modify their uploaded certificates');
    }

    const certificate = await this.prisma.certificate.findFirst({
      where: { id: certificateId, institutionId: actor.institutionId, deletedAt: null },
      include: {
        submission: {
          include: { semester: true },
        },
      },
    });
    if (!certificate || certificate.submission.deletedAt !== null) {
      throw new NotFoundException('Certificate not found');
    }
    if (certificate.submission.studentId !== studentProfile.id) {
      throw new ForbiddenException('Access denied: you do not own this certificate');
    }
    if (
      certificate.submission.status !== SubmissionStatus.DRAFT &&
      certificate.submission.status !== SubmissionStatus.CHANGES_REQUESTED
    ) {
      throw new BadRequestException(
        `Certificates cannot be modified while submission is in status "${certificate.submission.status}"`,
      );
    }

    return {
      ...certificate,
      studentName: studentProfile.user?.fullName ?? null,
    };
  }

  private async cleanupOrphanUpload(
    actor: AuthenticatedUser,
    publicId: string,
    resourceType: 'raw' | 'image',
    deliveryType: 'authenticated',
    submissionId: string,
    meta: RequestClientMeta,
  ): Promise<void> {
    try {
      await this.storage.delete({ publicId, resourceType, deliveryType });
    } catch (cleanupError) {
      const message = cleanupError instanceof Error ? cleanupError.message : 'Unknown error';
      this.logger.error(`Orphaned upload cleanup failed for publicId=${publicId}: ${message}`);
      await this.auditService
        .recordSecurityEvent({
          institutionId: actor.institutionId,
          userId: actor.userId,
          eventType: 'CERTIFICATE_ORPHAN_CLEANUP_FAILED',
          severity: 'HIGH',
          details: { submissionId, publicId, resourceType, message },
          ipAddress: meta.ipAddress ?? null,
        })
        .catch(() => undefined);
    }
  }

  private async bestEffortDeleteDraftAsset(
    actor: AuthenticatedUser,
    publicId: string,
    resourceType: 'raw' | 'image',
    meta: RequestClientMeta,
  ): Promise<void> {
    try {
      await this.storage.delete({
        publicId,
        resourceType,
        deliveryType: 'authenticated',
      });
    } catch (cleanupError) {
      const message = cleanupError instanceof Error ? cleanupError.message : 'Unknown error';
      this.logger.warn(`Draft Cloudinary cleanup warning for publicId=${publicId}: ${message}`);
      await this.auditService
        .recordSecurityEvent({
          institutionId: actor.institutionId,
          userId: actor.userId,
          eventType: 'CERTIFICATE_DRAFT_ASSET_DELETE_FAILED',
          severity: 'LOW',
          details: { publicId, resourceType, message },
          ipAddress: meta.ipAddress ?? null,
        })
        .catch(() => undefined);
    }
  }
}
