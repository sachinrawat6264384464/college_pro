import type { Prisma } from '@prisma/client';

export type SecuritySeverity = 'LOW' | 'MEDIUM' | 'HIGH' | 'CRITICAL';

export interface RecordAuditInput {
  institutionId: string;
  actorId?: string | null;
  action: string;
  entityType: string;
  entityId?: string | null;
  beforeState?: unknown;
  afterState?: unknown;
  ipAddress?: string | null;
  userAgent?: string | null;
  requestId?: string | null;
}

export interface RecordSecurityEventInput {
  institutionId: string;
  userId?: string | null;
  eventType: string;
  severity: SecuritySeverity;
  details?: unknown;
  ipAddress?: string | null;
}

export type AuditDbClient = Prisma.TransactionClient;
