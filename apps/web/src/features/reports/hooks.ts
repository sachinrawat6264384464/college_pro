'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { ReportType } from '@cms/shared';
import { exportReportFile, fetchExportHistory, fetchReportData } from './api';
import type { ExportReportPayload, ReportFilterParams } from './types';

export function useReportQuery(
  reportType: ReportType,
  filters: ReportFilterParams,
  enabled = true,
) {
  return useQuery({
    queryKey: ['reports', reportType, filters],
    queryFn: () => fetchReportData(reportType, filters),
    enabled,
  });
}

export function useExportHistoryQuery(
  params: { page?: number; limit?: number; reportType?: ReportType } = {},
  enabled = true,
) {
  return useQuery({
    queryKey: ['reports', 'history', params],
    queryFn: () => fetchExportHistory(params),
    enabled,
  });
}

export function useExportReportMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (payload: ExportReportPayload) => exportReportFile(payload),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['reports', 'history'] });
    },
  });
}
