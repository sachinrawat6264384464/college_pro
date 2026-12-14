import {
  BadGatewayException,
  BadRequestException,
  ForbiddenException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { CertificateVerificationStatus, RoleCode, SemesterStatus, SubmissionStatus } from '@cms/shared';
import { createHash } from 'node:crypto';
import type { AuthenticatedUser } from '../../core/auth/auth-context.interface';
import { PrismaService } from '../../core/prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import {
  CertificateStorageService,
  CloudinaryCertificateStorageService,
} from './certificate-storage.service';
import { CertificatesService } from './certificates.service';
import { CertificateAccessMode } from './dto/certificates.dto';

const PDF_BYTES = Buffer.from('%PDF-1.7\n1 0 obj\n<< /Type /Catalog >>\nendobj\n');

describe('CertificatesService', () => {
  const actor: AuthenticatedUser = {
    userId: 'user-stu-1',
    institutionId: 'inst-1',
    email: 'student@college.edu',
    sessionId: 'sess-1',
    roles: [RoleCode.STUDENT],
  };

  let prisma: {
    studentProfile: { findFirst: jest.Mock };
    achievementSubmission: { findFirst: jest.Mock };
    certificate: {
      count: jest.Mock;
      create: jest.Mock;
      findFirst: jest.Mock;
      findMany: jest.Mock;
      update: jest.Mock;
    };
    $transaction: jest.Mock;
  };
  let auditService: { record: jest.Mock; recordSecurityEvent: jest.Mock };
  let storage: jest.Mocked<CertificateStorageService>;
  let configService: ConfigService;
  let service: CertificatesService;

  beforeEach(() => {
    prisma = {
      studentProfile: { findFirst: jest.fn() },
      achievementSubmission: { findFirst: jest.fn() },
      certificate: {
        count: jest.fn(),
        create: jest.fn(),
        findFirst: jest.fn(),
        findMany: jest.fn(),
        update: jest.fn(),
      },
      $transaction: jest.fn((cb: (tx: unknown) => Promise<unknown>) => cb(prisma)),
    };

    auditService = {
      record: jest.fn().mockResolvedValue(undefined),
      recordSecurityEvent: jest.fn().mockResolvedValue(undefined),
    };

    storage = {
      isConfigured: jest.fn().mockReturnValue(true),
      upload: jest.fn().mockResolvedValue({
        publicId: 'cms/certificates/inst-1/stu-1/mock-id.pdf',
        resourceType: 'raw',
        deliveryType: 'authenticated',
        bytes: PDF_BYTES.length,
      }),
      delete: jest.fn().mockResolvedValue(undefined),
      createSignedAccessUrl: jest
        .fn()
        .mockReturnValue('https://api.cloudinary.com/v1_1/demo/raw/download?signature=abc'),
    } as unknown as jest.Mocked<CertificateStorageService>;

    configService = new ConfigService({
      CERTIFICATE_MAX_FILE_BYTES: 5 * 1024 * 1024,
      CLOUDINARY_UPLOAD_FOLDER: 'cms/certificates',
      CLOUDINARY_SIGNED_URL_TTL_SECONDS: 120,
    });

    service = new CertificatesService(
      prisma as unknown as PrismaService,
      auditService as unknown as AuditService,
      storage,
      configService,
    );
  });

  const editableSubmission = {
    id: 'sub-1',
    institutionId: 'inst-1',
    studentId: 'stu-prof-1',
    status: SubmissionStatus.DRAFT,
    submissionVersion: 1,
    deletedAt: null,
    semester: {
      status: SemesterStatus.ACTIVE,
      closedAt: null,
      submissionDeadline: new Date(Date.now() + 86_400_000),
      allowLateSubmissions: false,
      lateSubmissionUntil: null,
    },
  };

  it('uploads a valid PDF, flags duplicate SHA-256 as warning (without blocking), and logs audit', async () => {
    const sha = createHash('sha256').update(PDF_BYTES).digest('hex');
    prisma.studentProfile.findFirst.mockResolvedValue({ id: 'stu-prof-1' });
    prisma.achievementSubmission.findFirst.mockResolvedValue(editableSubmission);
    prisma.certificate.count
      .mockResolvedValueOnce(0) // activeCount
      .mockResolvedValueOnce(2); // duplicateCount = 2 existing matches

    prisma.certificate.create.mockResolvedValue({
      id: 'cert-1',
      institutionId: 'inst-1',
      submissionId: 'sub-1',
      uploadedBy: actor.userId,
      storageProvider: 'CLOUDINARY',
      resourceType: 'raw',
      deliveryType: 'authenticated',
      originalFilename: 'certificate.pdf',
      mimeType: 'application/pdf',
      byteSize: PDF_BYTES.length,
      sha256Hash: sha,
      verificationStatus: CertificateVerificationStatus.FLAGGED_DUPLICATE,
      duplicateWarning: true,
      verifiedBy: null,
      verifiedAt: null,
      archivedAt: null,
      createdAt: new Date(),
      updatedAt: new Date(),
    });

    const result = await service.uploadForSubmission(
      actor,
      'sub-1',
      { originalname: 'certificate.pdf', mimetype: 'application/pdf', buffer: PDF_BYTES },
      { ipAddress: '127.0.0.1', userAgent: 'jest' },
    );

    expect(result.duplicateWarning).toBe(true);
    expect(result.verificationStatus).toBe(CertificateVerificationStatus.FLAGGED_DUPLICATE);
    expect(result.duplicateMatchCount).toBe(2);
    expect(storage.upload).toHaveBeenCalledTimes(1);
    expect(auditService.record).toHaveBeenCalledWith(
      expect.objectContaining({
        action: 'CERTIFICATE_UPLOADED',
        entityType: 'Certificate',
        entityId: 'cert-1',
      }),
      prisma,
    );
  });

  it('cleans up orphaned Cloudinary asset when DB transaction fails after upload', async () => {
    prisma.studentProfile.findFirst.mockResolvedValue({ id: 'stu-prof-1' });
    prisma.achievementSubmission.findFirst.mockResolvedValue(editableSubmission);
    prisma.certificate.count.mockResolvedValue(0);
    prisma.certificate.create.mockRejectedValue(new Error('DB constraint error'));

    await expect(
      service.uploadForSubmission(
        actor,
        'sub-1',
        { originalname: 'certificate.pdf', mimetype: 'application/pdf', buffer: PDF_BYTES },
        {},
      ),
    ).rejects.toThrow('DB constraint error');

    expect(storage.delete).toHaveBeenCalledWith({
      publicId: 'cms/certificates/inst-1/stu-1/mock-id.pdf',
      resourceType: 'raw',
      deliveryType: 'authenticated',
    });
  });

  it('records security event when orphaned Cloudinary cleanup also fails', async () => {
    prisma.studentProfile.findFirst.mockResolvedValue({ id: 'stu-prof-1' });
    prisma.achievementSubmission.findFirst.mockResolvedValue(editableSubmission);
    prisma.certificate.count.mockResolvedValue(0);
    prisma.certificate.create.mockRejectedValue(new Error('DB write failed'));
    storage.delete.mockRejectedValue(new BadGatewayException('Cloudinary timeout'));

    await expect(
      service.uploadForSubmission(
        actor,
        'sub-1',
        { originalname: 'certificate.pdf', mimetype: 'application/pdf', buffer: PDF_BYTES },
        { ipAddress: '10.0.0.5' },
      ),
    ).rejects.toThrow('DB write failed');

    expect(auditService.recordSecurityEvent).toHaveBeenCalledWith(
      expect.objectContaining({
        eventType: 'CERTIFICATE_ORPHAN_CLEANUP_FAILED',
        severity: 'HIGH',
      }),
    );
  });

  it('propagates Cloudinary upload failure without writing DB records', async () => {
    prisma.studentProfile.findFirst.mockResolvedValue({ id: 'stu-prof-1' });
    prisma.achievementSubmission.findFirst.mockResolvedValue(editableSubmission);
    prisma.certificate.count.mockResolvedValue(0);
    storage.upload.mockRejectedValue(new BadGatewayException('Upload failed'));

    await expect(
      service.uploadForSubmission(
        actor,
        'sub-1',
        { originalname: 'certificate.pdf', mimetype: 'application/pdf', buffer: PDF_BYTES },
        {},
      ),
    ).rejects.toThrow(BadGatewayException);

    expect(prisma.certificate.create).not.toHaveBeenCalled();
  });

  it('rejects foreign student upload and rejects upload on SUBMITTED submissions', async () => {
    prisma.studentProfile.findFirst.mockResolvedValue({ id: 'stu-prof-1' });
    prisma.achievementSubmission.findFirst.mockResolvedValue({
      ...editableSubmission,
      studentId: 'other-student',
    });

    await expect(
      service.uploadForSubmission(
        actor,
        'sub-1',
        { originalname: 'cert.pdf', mimetype: 'application/pdf', buffer: PDF_BYTES },
        {},
      ),
    ).rejects.toThrow(ForbiddenException);

    prisma.achievementSubmission.findFirst.mockResolvedValue({
      ...editableSubmission,
      status: SubmissionStatus.SUBMITTED,
    });

    await expect(
      service.uploadForSubmission(
        actor,
        'sub-1',
        { originalname: 'cert.pdf', mimetype: 'application/pdf', buffer: PDF_BYTES },
        {},
      ),
    ).rejects.toThrow(BadRequestException);
  });

  it('generates short-lived signed access URLs and records CERTIFICATE_ACCESSED audit', async () => {
    prisma.certificate.findFirst.mockResolvedValue({
      id: 'cert-1',
      submissionId: 'sub-1',
      storagePublicId: 'cms/certificates/inst-1/stu-1/file.pdf',
      resourceType: 'raw',
      deliveryType: 'authenticated',
      originalFilename: 'cert.pdf',
      mimeType: 'application/pdf',
      byteSize: PDF_BYTES.length,
      verificationStatus: CertificateVerificationStatus.PENDING,
      duplicateWarning: false,
    });

    const signed = await service.createSignedAccessUrl(
      actor,
      'cert-1',
      CertificateAccessMode.DOWNLOAD,
      {},
    );

    expect(signed.url).toContain('signature=abc');
    expect(signed.mode).toBe(CertificateAccessMode.DOWNLOAD);
    expect(storage.createSignedAccessUrl).toHaveBeenCalledWith(
      expect.objectContaining({
        deliveryType: 'authenticated',
        attachment: true,
        extension: 'pdf',
      }),
    );
    expect(auditService.record).toHaveBeenCalledWith(
      expect.objectContaining({
        action: 'CERTIFICATE_ACCESSED',
        entityId: 'cert-1',
      }),
    );
  });

  it('preserves Cloudinary asset when replacing on CHANGES_REQUESTED (submitted v2)', async () => {
    prisma.studentProfile.findFirst.mockResolvedValue({ id: 'stu-prof-1' });
    prisma.certificate.findFirst.mockResolvedValue({
      id: 'cert-old',
      institutionId: 'inst-1',
      submissionId: 'sub-1',
      storagePublicId: 'cms/certificates/inst-1/stu-1/old.pdf',
      resourceType: 'raw',
      originalFilename: 'old.pdf',
      mimeType: 'application/pdf',
      sha256Hash: 'a'.repeat(64),
      verificationStatus: CertificateVerificationStatus.PENDING,
      archivedAt: null,
      submission: {
        ...editableSubmission,
        status: SubmissionStatus.CHANGES_REQUESTED,
        submissionVersion: 2,
      },
    });
    prisma.certificate.count.mockResolvedValue(0);
    prisma.certificate.update.mockResolvedValue({ id: 'cert-old' });
    prisma.certificate.create.mockResolvedValue({
      id: 'cert-new',
      institutionId: 'inst-1',
      submissionId: 'sub-1',
      originalFilename: 'new.pdf',
      mimeType: 'application/pdf',
      byteSize: PDF_BYTES.length,
      sha256Hash: createHash('sha256').update(PDF_BYTES).digest('hex'),
      verificationStatus: CertificateVerificationStatus.PENDING,
      duplicateWarning: false,
    });

    const res = await service.replaceCertificate(
      actor,
      'cert-old',
      { originalname: 'new.pdf', mimetype: 'application/pdf', buffer: PDF_BYTES },
      {},
    );

    expect(res.replacedCertificateId).toBe('cert-old');
    expect(prisma.certificate.update).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: 'cert-old' },
        data: expect.objectContaining({
          verificationStatus: CertificateVerificationStatus.ARCHIVED,
        }),
      }),
    );
    expect(storage.delete).not.toHaveBeenCalled();
  });

  it('CloudinaryCertificateStorageService returns 503 safely when unconfigured and signs URLs when configured', async () => {
    const unconfigured = new CloudinaryCertificateStorageService(
      new ConfigService({
        CLOUDINARY_CLOUD_NAME: '',
        CLOUDINARY_API_KEY: '',
        CLOUDINARY_API_SECRET: '',
      }),
    );
    expect(unconfigured.isConfigured()).toBe(false);
    await expect(
      unconfigured.upload({
        buffer: PDF_BYTES,
        folder: 'cms/certificates',
        publicId: 'id',
        resourceType: 'raw',
        extension: 'pdf',
      }),
    ).rejects.toThrow(ServiceUnavailableException);

    const configured = new CloudinaryCertificateStorageService(
      new ConfigService({
        CLOUDINARY_CLOUD_NAME: 'demo-cloud',
        CLOUDINARY_API_KEY: '1234567890',
        CLOUDINARY_API_SECRET: 'super-secret-value',
      }),
    );
    expect(configured.isConfigured()).toBe(true);
    const signedUrl = configured.createSignedAccessUrl({
      publicId: 'cms/certificates/test/file.pdf',
      resourceType: 'raw',
      deliveryType: 'authenticated',
      extension: 'pdf',
      expiresAtUnix: Math.floor(Date.now() / 1000) + 120,
      attachment: true,
    });
    expect(signedUrl).toContain('https://api.cloudinary.com/v1_1/demo-cloud/raw/download');
    expect(signedUrl).toContain('signature=');
  });
});
