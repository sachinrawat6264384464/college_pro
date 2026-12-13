'use client';

import { useQuery } from '@tanstack/react-query';
import { auditApi } from '@/features/audit/api';

export function useAuditLogsQuery(
  params: {
    page?: number;
    limit?: number;
    sortOrder?: 'asc' | 'desc';
    action?: string;
    entityType?: string;
    fromDate?: string;
    toDate?: string;
  } = {},
) {
  return useQuery({
    queryKey: ['audit', 'logs', params],
    queryFn: () => auditApi.listAuditLogs(params),
  });
}

export function useSecurityEventsQuery(
  params: {
    page?: number;
    limit?: number;
    sortOrder?: 'asc' | 'desc';
    eventType?: string;
    severity?: string;
    fromDate?: string;
    toDate?: string;
  } = {},
) {
  return useQuery({
    queryKey: ['audit', 'security-events', params],
    queryFn: () => auditApi.listSecurityEvents(params),
  });
}
