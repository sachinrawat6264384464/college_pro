import { Injectable, NotFoundException } from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import type { PaginationMeta } from '@cms/shared';
import { PrismaService } from '../../core/prisma/prisma.service';
import { sanitizeAuditPayload } from './audit-sanitizer';
import type { AuditDbClient, RecordAuditInput, RecordSecurityEventInput } from './audit.types';
import { AuditLogQueryDto, AuditPaginationDto, SecurityEventQueryDto } from './dto/audit-log-query.dto';

function buildDateRangeFilter(fromDate?: string, toDate?: string): Prisma.DateTimeFilter | undefined {
  if (!fromDate && !toDate) {
    return undefined;
  }
  return {
    ...(fromDate ? { gte: new Date(fromDate) } : {}),
    ...(toDate ? { lte: new Date(toDate) } : {}),
  };
}

function buildPaginationMeta(page: number, limit: number, total: number): PaginationMeta {
  return {
    page,
    limit,
    total,
    totalPages: total === 0 ? 0 : Math.ceil(total / limit),
  };
}

@Injectable()
export class AuditService {
  constructor(private readonly prisma: PrismaService) {}

  /**
   * Writes an immutable audit log entry. Pass `tx` when executing inside a Prisma transaction
   * so the domain mutation and audit entry commit atomically.
   */
  async record(input: RecordAuditInput, tx?: AuditDbClient) {
    const db = tx ?? this.prisma;
    return db.auditLog.create({
      data: {
        institutionId: input.institutionId,
        actorId: input.actorId ?? null,
        action: input.action,
        entityType: input.entityType,
        entityId: input.entityId ?? null,
        beforeState: sanitizeAuditPayload(input.beforeState),
        afterState: sanitizeAuditPayload(input.afterState),
        ipAddress: input.ipAddress ?? null,
        userAgent: input.userAgent ?? null,
        requestId: input.requestId ?? null,
      },
    });
  }

  /**
   * Records a security event (e.g., failed auth burst, token reuse, unauthorized scope probe).
   */
  async recordSecurityEvent(input: RecordSecurityEventInput, tx?: AuditDbClient) {
    const db = tx ?? this.prisma;
    return db.securityEvent.create({
      data: {
        institutionId: input.institutionId,
        userId: input.userId ?? null,
        eventType: input.eventType,
        severity: input.severity,
        detailsJson: sanitizeAuditPayload(input.details),
        ipAddress: input.ipAddress ?? null,
      },
    });
  }

  async findAuditLogs(institutionId: string, query: AuditLogQueryDto) {
    const { skip, take, page, limit, sortOrder } = this.getPaginationArgs(query);
    const createdAt = buildDateRangeFilter(query.fromDate, query.toDate);

    const where: Prisma.AuditLogWhereInput = {
      institutionId,
      ...(query.actorId ? { actorId: query.actorId } : {}),
      ...(query.action ? { action: query.action } : {}),
      ...(query.entityType ? { entityType: query.entityType } : {}),
      ...(query.entityId ? { entityId: query.entityId } : {}),
      ...(createdAt ? { createdAt } : {}),
    };

    const [items, total] = await Promise.all([
      this.prisma.auditLog.findMany({
        where,
        skip,
        take,
        orderBy: { createdAt: sortOrder },
        include: {
          actor: {
            select: {
              id: true,
              fullName: true,
              email: true,
            },
          },
        },
      }),
      this.prisma.auditLog.count({ where }),
    ]);

    return {
      items,
      meta: buildPaginationMeta(page, limit, total),
    };
  }

  async findAuditLogById(institutionId: string, id: string) {
    const entry = await this.prisma.auditLog.findFirst({
      where: {
        id,
        institutionId,
      },
      include: {
        actor: {
          select: {
            id: true,
            fullName: true,
            email: true,
          },
        },
      },
    });

    if (!entry) {
      throw new NotFoundException('Audit log entry not found');
    }

    return entry;
  }

  async findSecurityEvents(institutionId: string, query: SecurityEventQueryDto) {
    const { skip, take, page, limit, sortOrder } = this.getPaginationArgs(query);
    const createdAt = buildDateRangeFilter(query.fromDate, query.toDate);

    const where: Prisma.SecurityEventWhereInput = {
      institutionId,
      ...(query.userId ? { userId: query.userId } : {}),
      ...(query.eventType ? { eventType: query.eventType } : {}),
      ...(query.severity ? { severity: query.severity } : {}),
      ...(createdAt ? { createdAt } : {}),
    };

    const [items, total] = await Promise.all([
      this.prisma.securityEvent.findMany({
        where,
        skip,
        take,
        orderBy: { createdAt: sortOrder },
        include: {
          user: {
            select: {
              id: true,
              fullName: true,
              email: true,
            },
          },
        },
      }),
      this.prisma.securityEvent.count({ where }),
    ]);

    return {
      items,
      meta: buildPaginationMeta(page, limit, total),
    };
  }

  private getPaginationArgs(query: AuditPaginationDto) {
    const page = query.page ?? 1;
    const limit = query.limit ?? 20;
    return {
      page,
      limit,
      skip: (page - 1) * limit,
      take: limit,
      sortOrder: query.sortOrder ?? 'desc',
    };
  }
}
