import { NotFoundException } from '@nestjs/common';
import type { PrismaService } from '../../core/prisma/prisma.service';
import { AuditService } from './audit.service';
import type { AuditDbClient } from './audit.types';
import { SortDirection } from './dto/audit-log-query.dto';

describe('AuditService', () => {
  const mockAuditLogModel = {
    create: jest.fn(),
    findMany: jest.fn(),
    count: jest.fn(),
    findFirst: jest.fn(),
  };

  const mockSecurityEventModel = {
    create: jest.fn(),
    findMany: jest.fn(),
    count: jest.fn(),
  };

  const mockPrisma = {
    auditLog: mockAuditLogModel,
    securityEvent: mockSecurityEventModel,
  } as unknown as PrismaService;

  let service: AuditService;

  beforeEach(() => {
    jest.clearAllMocks();
    service = new AuditService(mockPrisma);
  });

  it('records audit log with redacted sensitive fields using default Prisma client', async () => {
    mockAuditLogModel.create.mockResolvedValue({ id: 'log-1' });

    await service.record({
      institutionId: 'inst-1',
      actorId: 'user-1',
      action: 'USER_CREATED',
      entityType: 'User',
      entityId: 'user-2',
      afterState: { email: 'a@college.edu', passwordHash: 'secret' },
      ipAddress: '127.0.0.1',
      requestId: 'req-123',
    });

    expect(mockAuditLogModel.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        institutionId: 'inst-1',
        actorId: 'user-1',
        action: 'USER_CREATED',
        entityType: 'User',
        entityId: 'user-2',
        afterState: { email: 'a@college.edu', passwordHash: '[REDACTED]' },
        ipAddress: '127.0.0.1',
        requestId: 'req-123',
      }),
    });
  });

  it('uses provided transaction client when recording inside a transaction', async () => {
    const txAuditCreate = jest.fn().mockResolvedValue({ id: 'tx-log-1' });
    const mockTx = {
      auditLog: { create: txAuditCreate },
    } as unknown as AuditDbClient;

    await service.record(
      {
        institutionId: 'inst-1',
        actorId: 'coord-1',
        action: 'SUBMISSION_APPROVED',
        entityType: 'AchievementSubmission',
        entityId: 'sub-1',
        beforeState: { status: 'UNDER_REVIEW' },
        afterState: { status: 'APPROVED' },
      },
      mockTx,
    );

    expect(txAuditCreate).toHaveBeenCalledTimes(1);
    expect(mockAuditLogModel.create).not.toHaveBeenCalled();
  });

  it('records security events via Prisma client', async () => {
    mockSecurityEventModel.create.mockResolvedValue({ id: 'sec-1' });

    await service.recordSecurityEvent({
      institutionId: 'inst-1',
      userId: 'user-1',
      eventType: 'REFRESH_TOKEN_REUSE',
      severity: 'HIGH',
      details: { refreshToken: 'raw-token-value', attempt: 2 },
      ipAddress: '10.0.0.5',
    });

    expect(mockSecurityEventModel.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        institutionId: 'inst-1',
        userId: 'user-1',
        eventType: 'REFRESH_TOKEN_REUSE',
        severity: 'HIGH',
        detailsJson: { refreshToken: '[REDACTED]', attempt: 2 },
      }),
    });
  });

  it('filters audit logs strictly by institutionId and returns pagination meta', async () => {
    mockAuditLogModel.findMany.mockResolvedValue([{ id: 'log-1' }]);
    mockAuditLogModel.count.mockResolvedValue(25);

    const result = await service.findAuditLogs('inst-1', {
      page: 2,
      limit: 10,
      sortOrder: SortDirection.DESC,
      action: 'SUBMISSION_APPROVED',
    });

    expect(mockAuditLogModel.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { institutionId: 'inst-1', action: 'SUBMISSION_APPROVED' },
        skip: 10,
        take: 10,
        orderBy: { createdAt: 'desc' },
      }),
    );
    expect(result.meta).toEqual({
      page: 2,
      limit: 10,
      total: 25,
      totalPages: 3,
    });
  });

  it('throws NotFoundException when audit log does not belong to caller institution', async () => {
    mockAuditLogModel.findFirst.mockResolvedValue(null);

    await expect(service.findAuditLogById('inst-1', 'log-other-inst')).rejects.toThrow(
      NotFoundException,
    );
    expect(mockAuditLogModel.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: 'log-other-inst', institutionId: 'inst-1' },
      }),
    );
  });
});
