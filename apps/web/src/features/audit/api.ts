import type { PaginationMeta } from '@cms/shared';
import { apiFetch } from '@/lib/api-client';

function toQueryString(params: Record<string, string | number | undefined>): string {
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined && value !== '') {
      search.set(key, String(value));
    }
  }
  const str = search.toString();
  return str ? `?${str}` : '';
}

function buildMeta(count: number): PaginationMeta {
  return { page: 1, limit: count || 20, total: count, totalPages: 1 };
}

export interface AuditLogRecord {
  id: string;
  institutionId: string;
  actorId: string | null;
  action: string;
  entityType: string;
  entityId: string | null;
  beforeState: unknown;
  afterState: unknown;
  ipAddress: string | null;
  userAgent: string | null;
  requestId: string | null;
  createdAt: string;
  actor: { id: string; fullName: string; email: string } | null;
}

export interface SecurityEventRecord {
  id: string;
  institutionId: string;
  userId: string | null;
  eventType: string;
  severity: string;
  detailsJson: unknown;
  ipAddress: string | null;
  createdAt: string;
}

export const auditApi = {
  async listAuditLogs(params: {
    page?: number;
    limit?: number;
    sortOrder?: 'asc' | 'desc';
    action?: string;
    entityType?: string;
    fromDate?: string;
    toDate?: string;
  } = {}) {
    const res = await apiFetch<AuditLogRecord[]>(`/audit-logs${toQueryString(params)}`);
    return { items: res.data, meta: res.meta ?? buildMeta(res.data.length) };
  },

  async listSecurityEvents(params: {
    page?: number;
    limit?: number;
    sortOrder?: 'asc' | 'desc';
    eventType?: string;
    severity?: string;
    fromDate?: string;
    toDate?: string;
  } = {}) {
    const res = await apiFetch<SecurityEventRecord[]>(`/security-events${toQueryString(params)}`);
    return { items: res.data, meta: res.meta ?? buildMeta(res.data.length) };
  },
};
