import { type PaginationMeta, ReportType } from '@cms/shared';
import { apiFetch, apiFetchBlob, type BlobDownloadResult } from '@/lib/api-client';
import type {
  AnyReportRow,
  ExportLogItem,
  ExportReportPayload,
  ReportDatasetResult,
  ReportFilterParams,
} from './types';

const REPORT_ENDPOINT_MAP: Record<ReportType, string> = {
  [ReportType.DEPARTMENTS]: '/reports/departments',
  [ReportType.STUDENTS]: '/reports/students',
  [ReportType.SEMESTERS]: '/reports/semesters',
  [ReportType.SECTIONS]: '/reports/sections',
  [ReportType.CATEGORIES]: '/reports/categories',
  [ReportType.PENDING_SUBMISSIONS]: '/reports/pending-submissions',
  [ReportType.APPROVALS]: '/reports/approvals',
  [ReportType.COORDINATOR_ACTIVITY]: '/reports/coordinators',
};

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

function buildFallbackMeta(count: number): PaginationMeta {
  return { page: 1, limit: count || 20, total: count, totalPages: count > 0 ? 1 : 0 };
}

export async function fetchReportData(
  reportType: ReportType,
  params: ReportFilterParams = {},
): Promise<ReportDatasetResult<AnyReportRow>> {
  const endpoint = REPORT_ENDPOINT_MAP[reportType];
  const qs = toQueryString({
    page: params.page,
    limit: params.limit,
    search: params.search,
    sortOrder: params.sortOrder,
    departmentId: params.departmentId,
    branchId: params.branchId,
    academicYearId: params.academicYearId,
    sectionId: params.sectionId,
    semesterId: params.semesterId,
    categoryId: params.categoryId,
    status: params.status,
    from: params.from,
    to: params.to,
  });

  const res = await apiFetch<{
    items: AnyReportRow[];
    summary: Record<string, number>;
  }>(`${endpoint}${qs}`);

  return {
    items: res.data.items,
    summary: res.data.summary ?? {},
    meta: res.meta ?? buildFallbackMeta(res.data.items.length),
  };
}

export async function fetchExportHistory(
  params: { page?: number; limit?: number; reportType?: ReportType } = {},
): Promise<{ items: ExportLogItem[]; meta: PaginationMeta }> {
  const qs = toQueryString({
    page: params.page,
    limit: params.limit,
    reportType: params.reportType,
  });
  const res = await apiFetch<ExportLogItem[]>(`/reports/history${qs}`);
  return {
    items: res.data,
    meta: res.meta ?? buildFallbackMeta(res.data.length),
  };
}

export async function exportReportFile(
  payload: ExportReportPayload,
): Promise<BlobDownloadResult> {
  return apiFetchBlob('/reports/export', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}
