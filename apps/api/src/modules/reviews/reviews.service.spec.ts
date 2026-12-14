import { BadRequestException, ConflictException, ForbiddenException } from '@nestjs/common';
import { CertificateVerificationStatus, RoleCode, SubmissionStatus } from '@cms/shared';
import type { AuthenticatedUser } from '../../core/auth/auth-context.interface';
import { PrismaService } from '../../core/prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import type { ResolvedAccessScope } from '../authorization/authorization.types';
import { ScopeResolverService } from '../authorization/scope-resolver.service';
import { OverrideDecisionStatus } from './dto/reviews.dto';
import { ReviewsService } from './reviews.service';

describe('ReviewsService', () => {
  const coordinatorActor: AuthenticatedUser = {
    userId: 'coord-user-1',
    institutionId: 'inst-1',
    email: 'coord@college.edu',
    sessionId: 'sess-coord',
    roles: [RoleCode.DEPARTMENT_COORDINATOR],
  };

  const adminActor: AuthenticatedUser = {
    userId: 'coord-admin-1',
    institutionId: 'inst-1',
    email: 'coordinator@college.edu',
    sessionId: 'sess-admin',
    roles: [RoleCode.DEPARTMENT_COORDINATOR],
  };

  let prisma: {
    achievementSubmission: {
      findFirst: jest.Mock;
      findMany: jest.Mock;
      count: jest.Mock;
      updateMany: jest.Mock;
    };
    achievementReview: { create: jest.Mock };
    achievementStatusHistory: { create: jest.Mock };
    certificate: { updateMany: jest.Mock };
    $transaction: jest.Mock;
  };
  let auditService: { record: jest.Mock };
  let scopeResolver: { buildEnrollmentWhereFilter: jest.Mock };
  let service: ReviewsService;

  beforeEach(() => {
    prisma = {
      achievementSubmission: {
        findFirst: jest.fn(),
        findMany: jest.fn(),
        count: jest.fn(),
        updateMany: jest.fn(),
      },
      achievementReview: { create: jest.fn().mockResolvedValue({ id: 'rev-1' }) },
      achievementStatusHistory: { create: jest.fn().mockResolvedValue({ id: 'hist-1' }) },
      certificate: { updateMany: jest.fn().mockResolvedValue({ count: 1 }) },
      $transaction: jest.fn((cb: (tx: unknown) => Promise<unknown>) => cb(prisma)),
    };
    auditService = { record: jest.fn().mockResolvedValue(undefined) };
    scopeResolver = { buildEnrollmentWhereFilter: jest.fn().mockReturnValue({ deletedAt: null }) };

    service = new ReviewsService(
      prisma as unknown as PrismaService,
      auditService as unknown as AuditService,
      scopeResolver as unknown as ScopeResolverService,
    );
  });

  const baseSubmission = {
    id: 'sub-1',
    institutionId: 'inst-1',
    status: SubmissionStatus.SUBMITTED,
    submissionVersion: 1,
    deletedAt: null,
    student: { id: 'stu-prof-1', userId: 'stu-user-1' },
    certificates: [{ id: 'cert-1', duplicateWarning: true }],
  };

  it('prevents students/coordinators from reviewing their own submission', async () => {
    prisma.achievementSubmission.findFirst.mockResolvedValue({
      ...baseSubmission,
      student: { id: 'stu-prof-1', userId: coordinatorActor.userId },
    });

    await expect(
      service.decideByCoordinator(
        coordinatorActor,
        'sub-1',
        SubmissionStatus.APPROVED,
        'Trying self-approve',
        {},
      ),
    ).rejects.toThrow(ForbiddenException);
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });

  it('blocks concurrent conflicting review when compare-and-set updateMany claims 0 rows', async () => {
    prisma.achievementSubmission.findFirst.mockResolvedValue(baseSubmission);
    prisma.achievementSubmission.updateMany.mockResolvedValue({ count: 0 });

    await expect(
      service.decideByCoordinator(
        coordinatorActor,
        'sub-1',
        SubmissionStatus.APPROVED,
        'Looks valid',
        {},
      ),
    ).rejects.toThrow(ConflictException);

    expect(prisma.achievementReview.create).not.toHaveBeenCalled();
    expect(prisma.achievementStatusHistory.create).not.toHaveBeenCalled();
    expect(auditService.record).not.toHaveBeenCalled();
  });

  it('approves submission transactionally, verifies certificates, and writes Review + History + Audit', async () => {
    prisma.achievementSubmission.findFirst
      .mockResolvedValueOnce(baseSubmission)
      .mockResolvedValueOnce({
        ...baseSubmission,
        status: SubmissionStatus.APPROVED,
        certificates: [{ id: 'cert-1', archivedAt: null, duplicateWarning: true }],
        reviews: [],
        statusHistory: [],
      });
    prisma.achievementSubmission.updateMany.mockResolvedValue({ count: 1 });

    const result = await service.decideByCoordinator(
      coordinatorActor,
      'sub-1',
      SubmissionStatus.APPROVED,
      'Verified original team certificate',
      { ipAddress: '127.0.0.1' },
    );

    expect(result.status).toBe(SubmissionStatus.APPROVED);
    expect(result.duplicateSummary.hasDuplicateWarning).toBe(true);
    expect(prisma.achievementReview.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          previousStatus: SubmissionStatus.SUBMITTED,
          newStatus: SubmissionStatus.APPROVED,
          isAdminOverride: false,
        }),
      }),
    );
    expect(prisma.certificate.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          verificationStatus: CertificateVerificationStatus.VERIFIED,
          verifiedBy: coordinatorActor.userId,
        }),
      }),
    );
    expect(auditService.record).toHaveBeenCalledWith(
      expect.objectContaining({ action: 'SUBMISSION_APPROVED' }),
      prisma,
    );
  });

  it('executes Admin override with mandatory overrideReason and resets certs on CHANGES_REQUESTED', async () => {
    prisma.achievementSubmission.findFirst
      .mockResolvedValueOnce({
        ...baseSubmission,
        status: SubmissionStatus.APPROVED,
      })
      .mockResolvedValueOnce({
        ...baseSubmission,
        status: SubmissionStatus.CHANGES_REQUESTED,
        certificates: [{ id: 'cert-1', archivedAt: null, duplicateWarning: true }],
        reviews: [],
        statusHistory: [],
      });
    prisma.achievementSubmission.updateMany.mockResolvedValue({ count: 1 });

    const res = await service.overrideByAdmin(
      adminActor,
      'sub-1',
      {
        decision: OverrideDecisionStatus.CHANGES_REQUESTED,
        overrideReason: 'Certificate scan was blurry on zoom inspection',
        remarks: 'Please upload clearer certificate scan',
      },
      {},
    );

    expect(res.status).toBe(SubmissionStatus.CHANGES_REQUESTED);
    expect(prisma.achievementReview.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          isAdminOverride: true,
          overrideReason: 'Certificate scan was blurry on zoom inspection',
          newStatus: SubmissionStatus.CHANGES_REQUESTED,
        }),
      }),
    );
    expect(prisma.certificate.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({ duplicateWarning: true }),
        data: expect.objectContaining({
          verificationStatus: CertificateVerificationStatus.FLAGGED_DUPLICATE,
          verifiedBy: null,
        }),
      }),
    );
    expect(auditService.record).toHaveBeenCalledWith(
      expect.objectContaining({ action: 'SUBMISSION_ADMIN_OVERRIDDEN' }),
      prisma,
    );
  });

  it('rejects querying DRAFT in review queue and surfaces duplicate flags in queue items', async () => {
    const scope: ResolvedAccessScope = {
      userId: coordinatorActor.userId,
      institutionId: 'inst-1',
      roles: [RoleCode.DEPARTMENT_COORDINATOR],
      isGlobalRead: false,
      isGlobalWrite: false,
      hodDepartmentIds: [],
      coordinatorAssignments: [],
      facultyDepartmentIds: [],
      studentProfileId: null,
    };

    await expect(
      service.listQueue(scope, { page: 1, limit: 20, status: SubmissionStatus.DRAFT } as never),
    ).rejects.toThrow(BadRequestException);

    prisma.achievementSubmission.findMany.mockResolvedValue([
      {
        id: 'sub-dup',
        status: SubmissionStatus.SUBMITTED,
        certificates: [
          { id: 'c1', duplicateWarning: true },
          { id: 'c2', duplicateWarning: false },
        ],
      },
    ]);
    prisma.achievementSubmission.count.mockResolvedValue(1);

    const queue = await service.listQueue(scope, { page: 1, limit: 20 } as never);
    expect(queue.items[0]?.hasDuplicateWarning).toBe(true);
    expect(queue.items[0]?.duplicateCertificateCount).toBe(1);
  });
});
