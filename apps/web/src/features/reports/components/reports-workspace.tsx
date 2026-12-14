'use client';

import { useMemo, useState } from 'react';
import {
  Activity,
  Award,
  BarChart3,
  Building2,
  CalendarRange,
  Clock3,
  Download,
  FileSpreadsheet,
  FileText,
  GraduationCap,
  History,
  Layers,
  ShieldCheck,
  Users,
} from 'lucide-react';
import {
  ReportFormat,
  ReportType,
  RoleCode,
  SubmissionStatus,
} from '@cms/shared';
import { PageHeader } from '@/components/common/page-header';
import { StatCard } from '@/components/common/stat-card';
import { DataTable, type DataTableColumn } from '@/components/data-table/data-table';
import { FilterBar } from '@/components/data-table/filter-bar';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { useCategoriesQuery } from '@/features/achievements/hooks';
import {
  useAcademicYearsQuery,
  useBranchesQuery,
  useDepartmentsQuery,
  useSectionsQuery,
  useSemestersQuery,
} from '@/features/core/hooks';
import {
  useExportHistoryQuery,
  useExportReportMutation,
  useReportQuery,
} from '@/features/reports/hooks';
import type {
  AnyReportRow,
  ApprovalReportRow,
  CategoryReportRow,
  CoordinatorActivityReportRow,
  DepartmentReportRow,
  ExportLogItem,
  PendingSubmissionReportRow,
  ReportFilterParams,
  SectionReportRow,
  SemesterReportRow,
  StudentReportRow,
} from '@/features/reports/types';
import { getFriendlyErrorMessage } from '@/lib/api-error';
import { hasAnyRole, useAuthStore } from '@/stores/auth-store';
import { toast } from '@/stores/toast-store';

const EXPORT_ALLOWED_ROLES: readonly RoleCode[] = [
  RoleCode.SUPER_ADMIN,
  RoleCode.COLLEGE_ADMIN,
  RoleCode.HOD,
  RoleCode.DEPARTMENT_COORDINATOR,
];

interface ReportDefinitionMeta {
  type: ReportType;
  label: string;
  shortLabel: string;
  description: string;
}

const REPORT_DEFINITIONS: ReportDefinitionMeta[] = [
  {
    type: ReportType.DEPARTMENTS,
    label: 'Department Summary',
    shortLabel: 'Departments',
    description: 'Institution departments, student counts, coordinators, and submission outcomes.',
  },
  {
    type: ReportType.STUDENTS,
    label: 'Student Achievements',
    shortLabel: 'Students',
    description: 'Active student achievement totals, approval counts, and earned points.',
  },
  {
    type: ReportType.SEMESTERS,
    label: 'Semester Participation',
    shortLabel: 'Semesters',
    description: 'On-time versus late achievement submissions across academic semesters.',
  },
  {
    type: ReportType.SECTIONS,
    label: 'Section Participation',
    shortLabel: 'Sections',
    description: 'Section-level student participation and approval outcomes.',
  },
  {
    type: ReportType.CATEGORIES,
    label: 'Achievement Categories',
    shortLabel: 'Categories',
    description: 'Submissions, approvals, and category points broken down by achievement type.',
  },
  {
    type: ReportType.PENDING_SUBMISSIONS,
    label: 'Pending Queue',
    shortLabel: 'Pending Queue',
    description: 'Awaiting SUBMITTED and UNDER_REVIEW records ordered by queue age.',
  },
  {
    type: ReportType.APPROVALS,
    label: 'Approval Decisions',
    shortLabel: 'Approvals',
    description: 'Historical review decisions including Admin overrides and reviewer remarks.',
  },
  {
    type: ReportType.COORDINATOR_ACTIVITY,
    label: 'Coordinator Activity',
    shortLabel: 'Coordinators',
    description: 'Assigned student load, pending review queues, and decision breakdown.',
  },
];

const SUMMARY_LABELS: Record<string, string> = {
  totalDepartments: 'Departments',
  totalStudents: 'Active Students',
  totalSubmissions: 'Total Submissions',
  pendingSubmissions: 'Pending Review',
  approvedSubmissions: 'Approved',
  totalApprovedPoints: 'Approved Points',
  approvedCount: 'Approved Count',
  lateCount: 'Late Submissions',
  pendingCount: 'Pending Records',
  totalSemesters: 'Semesters',
  totalSections: 'Sections',
  participatingStudents: 'Participating Students',
  totalCategories: 'Categories',
  totalReviews: 'Total Decisions',
  overrideCount: 'Admin Overrides',
  rejectedCount: 'Rejected',
  totalCoordinators: 'Coordinators',
  totalReviewsCompleted: 'Reviews Completed',
};

function getStatusBadgeVariant(
  status: string,
): 'success' | 'destructive' | 'warning' | 'info' | 'secondary' {
  switch (status) {
    case SubmissionStatus.APPROVED:
    case 'ACTIVE':
      return 'success';
    case SubmissionStatus.REJECTED:
    case 'CLOSED':
      return 'destructive';
    case SubmissionStatus.CHANGES_REQUESTED:
      return 'warning';
    case SubmissionStatus.UNDER_REVIEW:
      return 'info';
    default:
      return 'secondary';
  }
}

function formatSummaryLabel(key: string): string {
  if (SUMMARY_LABELS[key]) {
    return SUMMARY_LABELS[key];
  }
  return key
    .replace(/([A-Z])/g, ' $1')
    .replace(/^./, (char) => char.toUpperCase())
    .trim();
}

function triggerBlobDownload(blob: Blob, filename: string): void {
  const url = window.URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.setTimeout(() => {
    window.URL.revokeObjectURL(url);
  }, 1000);
}

function getRowKey(reportType: ReportType, row: AnyReportRow): string {
  switch (reportType) {
    case ReportType.DEPARTMENTS:
      return (row as DepartmentReportRow).departmentId;
    case ReportType.STUDENTS:
      return (row as StudentReportRow).studentId;
    case ReportType.SEMESTERS:
      return (row as SemesterReportRow).semesterId;
    case ReportType.SECTIONS:
      return (row as SectionReportRow).sectionId;
    case ReportType.CATEGORIES:
      return (row as CategoryReportRow).categoryId;
    case ReportType.PENDING_SUBMISSIONS:
      return (row as PendingSubmissionReportRow).submissionId;
    case ReportType.APPROVALS:
      return (row as ApprovalReportRow).reviewId;
    case ReportType.COORDINATOR_ACTIVITY:
      return (row as CoordinatorActivityReportRow).coordinatorUserId;
  }
}

function buildColumnsForReport(reportType: ReportType): DataTableColumn<AnyReportRow>[] {
  switch (reportType) {
    case ReportType.DEPARTMENTS:
      return [
        {
          key: 'department',
          header: 'Department',
          render: (row) => {
            const item = row as DepartmentReportRow;
            return (
              <div>
                <p className="font-medium text-foreground">{item.departmentName}</p>
                <p className="text-xs text-muted-foreground">{item.departmentCode}</p>
              </div>
            );
          },
        },
        {
          key: 'totalStudents',
          header: 'Students',
          render: (row) => <span className="tabular-nums">{(row as DepartmentReportRow).totalStudents}</span>,
        },
        {
          key: 'totalCoordinators',
          header: 'Coordinators',
          render: (row) => <span className="tabular-nums">{(row as DepartmentReportRow).totalCoordinators}</span>,
        },
        {
          key: 'totalSubmissions',
          header: 'Submissions',
          render: (row) => <span className="tabular-nums font-medium">{(row as DepartmentReportRow).totalSubmissions}</span>,
        },
        {
          key: 'outcomes',
          header: 'Approved / Pending / Late',
          render: (row) => {
            const item = row as DepartmentReportRow;
            return (
              <div className="flex flex-wrap gap-1.5 text-xs">
                <Badge variant="success">{item.approvedSubmissions} approved</Badge>
                <Badge variant="info">{item.pendingSubmissions} pending</Badge>
                {item.lateSubmissions > 0 ? (
                  <Badge variant="warning">{item.lateSubmissions} late</Badge>
                ) : null}
              </div>
            );
          },
        },
      ];

    case ReportType.STUDENTS:
      return [
        {
          key: 'student',
          header: 'Student',
          render: (row) => {
            const item = row as StudentReportRow;
            return (
              <div>
                <p className="font-medium text-foreground">{item.studentName}</p>
                <p className="text-xs text-muted-foreground">
                  {item.enrollmentNumber} • {item.email}
                </p>
              </div>
            );
          },
        },
        {
          key: 'cohort',
          header: 'Cohort',
          render: (row) => {
            const item = row as StudentReportRow;
            return (
              <div className="text-xs">
                <p className="font-medium text-foreground">
                  {item.departmentCode} / {item.branchCode}
                </p>
                <p className="text-muted-foreground">
                  Section {item.sectionName} • {item.academicYear}
                </p>
              </div>
            );
          },
        },
        {
          key: 'totalSubmissions',
          header: 'Submissions',
          render: (row) => <span className="tabular-nums">{(row as StudentReportRow).totalSubmissions}</span>,
        },
        {
          key: 'statusCounts',
          header: 'Approved / Pending / Rejected',
          render: (row) => {
            const item = row as StudentReportRow;
            return (
              <span className="tabular-nums text-xs text-muted-foreground">
                {item.approvedCount} / {item.pendingCount} / {item.rejectedCount}
              </span>
            );
          },
        },
        {
          key: 'points',
          header: 'Points',
          render: (row) => (
            <Badge variant="info" className="tabular-nums">
              {(row as StudentReportRow).totalApprovedPoints} pts
            </Badge>
          ),
        },
      ];

    case ReportType.SEMESTERS:
      return [
        {
          key: 'semester',
          header: 'Semester',
          render: (row) => {
            const item = row as SemesterReportRow;
            return (
              <div>
                <p className="font-medium text-foreground">
                  #{item.semesterNumber} — {item.semesterName}
                </p>
                <p className="text-xs text-muted-foreground">{item.academicYear}</p>
              </div>
            );
          },
        },
        {
          key: 'status',
          header: 'Status',
          render: (row) => {
            const item = row as SemesterReportRow;
            return <Badge variant={getStatusBadgeVariant(item.status)}>{item.status}</Badge>;
          },
        },
        {
          key: 'deadline',
          header: 'Submission Deadline',
          render: (row) => (
            <span className="text-xs text-muted-foreground">
              {new Date((row as SemesterReportRow).submissionDeadline).toLocaleDateString()}
            </span>
          ),
        },
        {
          key: 'timeliness',
          header: 'On-Time / Late',
          render: (row) => {
            const item = row as SemesterReportRow;
            return (
              <span className="tabular-nums text-xs">
                {item.onTimeCount} on-time / {item.lateCount} late
              </span>
            );
          },
        },
        {
          key: 'totals',
          header: 'Approved / Total',
          render: (row) => {
            const item = row as SemesterReportRow;
            return (
              <span className="tabular-nums font-medium">
                {item.approvedCount} / {item.totalSubmissions}
              </span>
            );
          },
        },
      ];

    case ReportType.SECTIONS:
      return [
        {
          key: 'section',
          header: 'Section',
          render: (row) => {
            const item = row as SectionReportRow;
            return (
              <div>
                <p className="font-medium text-foreground">Section {item.sectionName}</p>
                <p className="text-xs text-muted-foreground">
                  {item.departmentCode} / {item.branchCode} • {item.academicYear}
                </p>
              </div>
            );
          },
        },
        {
          key: 'participation',
          header: 'Participating / Active',
          render: (row) => {
            const item = row as SectionReportRow;
            return (
              <span className="tabular-nums">
                {item.participatingStudents} / {item.activeStudents}
              </span>
            );
          },
        },
        {
          key: 'totalSubmissions',
          header: 'Submissions',
          render: (row) => <span className="tabular-nums">{(row as SectionReportRow).totalSubmissions}</span>,
        },
        {
          key: 'outcomes',
          header: 'Approved / Pending / Rejected',
          render: (row) => {
            const item = row as SectionReportRow;
            return (
              <span className="tabular-nums text-xs text-muted-foreground">
                {item.approvedCount} / {item.pendingCount} / {item.rejectedCount}
              </span>
            );
          },
        },
      ];

    case ReportType.CATEGORIES:
      return [
        {
          key: 'category',
          header: 'Category',
          render: (row) => {
            const item = row as CategoryReportRow;
            return (
              <div>
                <p className="font-medium text-foreground">{item.categoryName}</p>
                <p className="text-xs text-muted-foreground">
                  {item.categoryCode} • Max {item.maxPoints} pts
                </p>
              </div>
            );
          },
        },
        {
          key: 'totalSubmissions',
          header: 'Submissions',
          render: (row) => <span className="tabular-nums">{(row as CategoryReportRow).totalSubmissions}</span>,
        },
        {
          key: 'approvedCount',
          header: 'Approved',
          render: (row) => <Badge variant="success">{(row as CategoryReportRow).approvedCount}</Badge>,
        },
        {
          key: 'pendingCount',
          header: 'Pending',
          render: (row) => <Badge variant="info">{(row as CategoryReportRow).pendingCount}</Badge>,
        },
        {
          key: 'totalApprovedPoints',
          header: 'Points Awarded',
          render: (row) => (
            <span className="tabular-nums font-semibold">
              {(row as CategoryReportRow).totalApprovedPoints}
            </span>
          ),
        },
      ];

    case ReportType.PENDING_SUBMISSIONS:
      return [
        {
          key: 'student',
          header: 'Student',
          render: (row) => {
            const item = row as PendingSubmissionReportRow;
            return (
              <div>
                <p className="font-medium text-foreground">{item.studentName}</p>
                <p className="text-xs text-muted-foreground">
                  {item.enrollmentNumber} • {item.departmentCode}/{item.branchCode} ({item.sectionName})
                </p>
              </div>
            );
          },
        },
        {
          key: 'event',
          header: 'Event & Category',
          render: (row) => {
            const item = row as PendingSubmissionReportRow;
            return (
              <div>
                <p className="font-medium text-foreground">{item.eventName}</p>
                <p className="text-xs text-muted-foreground">{item.categoryName}</p>
              </div>
            );
          },
        },
        {
          key: 'status',
          header: 'Status',
          render: (row) => {
            const item = row as PendingSubmissionReportRow;
            return (
              <div className="flex flex-wrap gap-1.5">
                <Badge variant={getStatusBadgeVariant(item.status)}>{item.status}</Badge>
                {item.isLate ? <Badge variant="warning">LATE</Badge> : null}
              </div>
            );
          },
        },
        {
          key: 'age',
          header: 'Age',
          render: (row) => {
            const item = row as PendingSubmissionReportRow;
            return (
              <div className="text-xs">
                <p className="tabular-nums font-medium">{item.ageDays}d waiting</p>
                <p className="text-muted-foreground">
                  {new Date(item.submittedAt).toLocaleDateString()}
                </p>
              </div>
            );
          },
        },
      ];

    case ReportType.APPROVALS:
      return [
        {
          key: 'student',
          header: 'Submission',
          render: (row) => {
            const item = row as ApprovalReportRow;
            return (
              <div>
                <p className="font-medium text-foreground">{item.eventName}</p>
                <p className="text-xs text-muted-foreground">
                  {item.studentName} ({item.enrollmentNumber}) • {item.departmentCode}/{item.branchCode}
                </p>
              </div>
            );
          },
        },
        {
          key: 'decision',
          header: 'Decision',
          render: (row) => {
            const item = row as ApprovalReportRow;
            return (
              <div className="flex flex-wrap gap-1.5">
                <Badge variant={getStatusBadgeVariant(item.decision)}>{item.decision}</Badge>
                {item.isAdminOverride ? <Badge variant="warning">OVERRIDE</Badge> : null}
              </div>
            );
          },
        },
        {
          key: 'reviewer',
          header: 'Reviewer',
          render: (row) => {
            const item = row as ApprovalReportRow;
            return (
              <div className="text-xs">
                <p className="font-medium text-foreground">{item.reviewerName}</p>
                <p className="text-muted-foreground">{item.reviewerEmail}</p>
              </div>
            );
          },
        },
        {
          key: 'remarks',
          header: 'Remarks / Reason',
          render: (row) => {
            const item = row as ApprovalReportRow;
            return (
              <p className="max-w-xs truncate text-xs text-muted-foreground" title={item.overrideReason || item.remarks}>
                {item.overrideReason || item.remarks || '—'}
              </p>
            );
          },
        },
        {
          key: 'reviewedAt',
          header: 'Reviewed At',
          render: (row) => (
            <span className="text-xs text-muted-foreground">
              {new Date((row as ApprovalReportRow).reviewedAt).toLocaleString()}
            </span>
          ),
        },
      ];

    case ReportType.COORDINATOR_ACTIVITY:
      return [
        {
          key: 'coordinator',
          header: 'Coordinator',
          render: (row) => {
            const item = row as CoordinatorActivityReportRow;
            return (
              <div>
                <p className="font-medium text-foreground">{item.coordinatorName}</p>
                <p className="text-xs text-muted-foreground">{item.coordinatorEmail}</p>
              </div>
            );
          },
        },
        {
          key: 'scope',
          header: 'Assigned Scope',
          render: (row) => {
            const item = row as CoordinatorActivityReportRow;
            return (
              <div className="text-xs">
                <p className="font-medium text-foreground">{item.departmentCode}</p>
                <p className="max-w-xs truncate text-muted-foreground" title={item.scopeSummary}>
                  {item.scopeSummary || 'Department scope'}
                </p>
              </div>
            );
          },
        },
        {
          key: 'workload',
          header: 'Assigned / Queue',
          render: (row) => {
            const item = row as CoordinatorActivityReportRow;
            return (
              <span className="tabular-nums text-xs">
                {item.assignedStudents} students • {item.pendingQueueCount} pending
              </span>
            );
          },
        },
        {
          key: 'decisions',
          header: 'Reviewed (Appr / Rej / Chg)',
          render: (row) => {
            const item = row as CoordinatorActivityReportRow;
            return (
              <span className="tabular-nums text-xs font-medium">
                {item.totalReviewsCompleted} ({item.approvedCount} / {item.rejectedCount} /{' '}
                {item.changesRequestedCount})
              </span>
            );
          },
        },
      ];
  }
}

export function ReportsWorkspace() {
  const user = useAuthStore((state) => state.user);
  const canExport = hasAnyRole(user, EXPORT_ALLOWED_ROLES);
  const isAuditor = hasAnyRole(user, [RoleCode.AUDITOR]) && !canExport;

  const [viewMode, setViewMode] = useState<'datasets' | 'history'>('datasets');
  const [reportType, setReportType] = useState<ReportType>(ReportType.DEPARTMENTS);
  const [page, setPage] = useState(1);
  const [limit, setLimit] = useState(20);
  const [historyPage, setHistoryPage] = useState(1);
  const [historyLimit, setHistoryLimit] = useState(20);
  const [historyReportTypeFilter, setHistoryReportTypeFilter] = useState<string>('ALL');

  const [search, setSearch] = useState('');
  const [departmentId, setDepartmentId] = useState('ALL');
  const [branchId, setBranchId] = useState('ALL');
  const [academicYearId, setAcademicYearId] = useState('ALL');
  const [sectionId, setSectionId] = useState('ALL');
  const [semesterId, setSemesterId] = useState('ALL');
  const [categoryId, setCategoryId] = useState('ALL');
  const [status, setStatus] = useState<string>('ALL');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  const [activeExportFormat, setActiveExportFormat] = useState<ReportFormat | null>(null);

  const departmentsQuery = useDepartmentsQuery({ limit: 100 });
  const branchesQuery = useBranchesQuery({
    limit: 100,
    departmentId: departmentId !== 'ALL' ? departmentId : undefined,
  });
  const academicYearsQuery = useAcademicYearsQuery({ limit: 100 });
  const sectionsQuery = useSectionsQuery({
    limit: 100,
    branchId: branchId !== 'ALL' ? branchId : undefined,
    academicYearId: academicYearId !== 'ALL' ? academicYearId : undefined,
  });
  const semestersQuery = useSemestersQuery({
    limit: 100,
    academicYearId: academicYearId !== 'ALL' ? academicYearId : undefined,
  });
  const categoriesQuery = useCategoriesQuery({ limit: 100 });

  const filterParams = useMemo<ReportFilterParams>(() => {
    const params: ReportFilterParams = {
      page,
      limit,
      sortOrder: 'desc',
    };
    if (search.trim()) params.search = search.trim();
    if (departmentId !== 'ALL') params.departmentId = departmentId;
    if (branchId !== 'ALL') params.branchId = branchId;
    if (academicYearId !== 'ALL') params.academicYearId = academicYearId;
    if (sectionId !== 'ALL') params.sectionId = sectionId;
    if (semesterId !== 'ALL') params.semesterId = semesterId;
    if (categoryId !== 'ALL') params.categoryId = categoryId;
    if (status !== 'ALL') params.status = status as SubmissionStatus;
    if (fromDate) params.from = new Date(`${fromDate}T00:00:00.000Z`).toISOString();
    if (toDate) params.to = new Date(`${toDate}T23:59:59.999Z`).toISOString();
    return params;
  }, [
    page,
    limit,
    search,
    departmentId,
    branchId,
    academicYearId,
    sectionId,
    semesterId,
    categoryId,
    status,
    fromDate,
    toDate,
  ]);

  const reportQuery = useReportQuery(reportType, filterParams, viewMode === 'datasets');
  const exportHistoryQuery = useExportHistoryQuery(
    {
      page: historyPage,
      limit: historyLimit,
      reportType:
        historyReportTypeFilter !== 'ALL' ? (historyReportTypeFilter as ReportType) : undefined,
    },
    viewMode === 'history',
  );
  const exportMutation = useExportReportMutation();

  const currentReportMeta: ReportDefinitionMeta =
    REPORT_DEFINITIONS.find((definition) => definition.type === reportType) ?? {
      type: ReportType.DEPARTMENTS,
      label: 'Department Summary',
      shortLabel: 'Departments',
      description: 'Institution departments, student counts, coordinators, and submission outcomes.',
    };

  const hasActiveFilters = Boolean(
    search.trim() ||
      departmentId !== 'ALL' ||
      branchId !== 'ALL' ||
      academicYearId !== 'ALL' ||
      sectionId !== 'ALL' ||
      semesterId !== 'ALL' ||
      categoryId !== 'ALL' ||
      status !== 'ALL' ||
      fromDate ||
      toDate,
  );

  const resetFilters = () => {
    setSearch('');
    setDepartmentId('ALL');
    setBranchId('ALL');
    setAcademicYearId('ALL');
    setSectionId('ALL');
    setSemesterId('ALL');
    setCategoryId('ALL');
    setStatus('ALL');
    setFromDate('');
    setToDate('');
    setPage(1);
  };

  const handleExport = async (format: ReportFormat) => {
    if (!canExport) return;
    setActiveExportFormat(format);
    try {
      const result = await exportMutation.mutateAsync({
        reportType,
        format,
        departmentId: filterParams.departmentId,
        branchId: filterParams.branchId,
        academicYearId: filterParams.academicYearId,
        sectionId: filterParams.sectionId,
        semesterId: filterParams.semesterId,
        categoryId: filterParams.categoryId,
        status: filterParams.status,
        from: filterParams.from,
        to: filterParams.to,
        search: filterParams.search,
      });
      const filename =
        result.filename ?? `${reportType.toLowerCase()}-report.${format.toLowerCase()}`;
      triggerBlobDownload(result.blob, filename);
      toast.success(
        `${format} report exported`,
        `${filename} (${result.rowCount ?? 0} rows) downloaded.`,
      );
    } catch (error) {
      toast.error('Export failed', getFriendlyErrorMessage(error));
    } finally {
      setActiveExportFormat(null);
    }
  };

  const reportColumns = useMemo(() => buildColumnsForReport(reportType), [reportType]);

  const exportHistoryColumns = useMemo<DataTableColumn<ExportLogItem>[]>(
    () => [
      {
        key: 'reportType',
        header: 'Report',
        render: (item) => (
          <div>
            <p className="font-medium text-foreground">{item.reportType}</p>
            <p className="text-xs text-muted-foreground">Log ID: {item.id.slice(0, 8)}…</p>
          </div>
        ),
      },
      {
        key: 'format',
        header: 'Format',
        render: (item) => <Badge variant="info">{item.format}</Badge>,
      },
      {
        key: 'rowCount',
        header: 'Rows',
        render: (item) => <span className="tabular-nums font-medium">{item.rowCount}</span>,
      },
      {
        key: 'exportedBy',
        header: 'Exported By',
        render: (item) => (
          <div className="text-xs">
            <p className="font-medium text-foreground">{item.exportedByUser.fullName}</p>
            <p className="text-muted-foreground">{item.exportedByUser.email}</p>
          </div>
        ),
      },
      {
        key: 'createdAt',
        header: 'Generated At',
        render: (item) => (
          <span className="text-xs text-muted-foreground">
            {new Date(item.createdAt).toLocaleString()}
          </span>
        ),
      },
    ],
    [],
  );

  const summaryEntries = useMemo(() => {
    const summary = reportQuery.data?.summary ?? {};
    return Object.entries(summary).slice(0, 4);
  }, [reportQuery.data?.summary]);

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Analytics & Compliance"
        title="Reports & Exports"
        description={
          viewMode === 'datasets'
            ? currentReportMeta.description
            : 'Immutable export log tracking generated CSV, XLSX, and PDF downloads.'
        }
        actions={
          <div className="flex flex-wrap items-center gap-2">
            {isAuditor ? <Badge variant="outline">Read-Only Auditor</Badge> : null}
            {canExport && viewMode === 'datasets' ? (
              <>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={exportMutation.isPending}
                  onClick={() => void handleExport(ReportFormat.CSV)}
                >
                  <Download className="h-4 w-4" aria-hidden="true" />
                  {activeExportFormat === ReportFormat.CSV ? 'Exporting CSV...' : 'Export CSV'}
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={exportMutation.isPending}
                  onClick={() => void handleExport(ReportFormat.XLSX)}
                >
                  <FileSpreadsheet className="h-4 w-4" aria-hidden="true" />
                  {activeExportFormat === ReportFormat.XLSX ? 'Exporting XLSX...' : 'Export XLSX'}
                </Button>
                <Button
                  type="button"
                  size="sm"
                  disabled={exportMutation.isPending}
                  onClick={() => void handleExport(ReportFormat.PDF)}
                >
                  <FileText className="h-4 w-4" aria-hidden="true" />
                  {activeExportFormat === ReportFormat.PDF ? 'Exporting PDF...' : 'Export PDF'}
                </Button>
              </>
            ) : null}
          </div>
        }
      />

      <Tabs
        value={viewMode}
        onValueChange={(value) => setViewMode(value as 'datasets' | 'history')}
      >
        <TabsList>
          <TabsTrigger value="datasets">
            <BarChart3 className="mr-1.5 h-4 w-4" aria-hidden="true" />
            Report Datasets
          </TabsTrigger>
          <TabsTrigger value="history">
            <History className="mr-1.5 h-4 w-4" aria-hidden="true" />
            Export History
          </TabsTrigger>
        </TabsList>
      </Tabs>

      {viewMode === 'datasets' ? (
        <div className="space-y-6">
          <div
            className="flex flex-wrap gap-2 rounded-lg border bg-card p-2 shadow-sm"
            role="tablist"
            aria-label="Report dataset selector"
          >
            {REPORT_DEFINITIONS.map((item) => {
              const isSelected = reportType === item.type;
              return (
                <button
                  key={item.type}
                  type="button"
                  role="tab"
                  aria-selected={isSelected}
                  onClick={() => {
                    setReportType(item.type);
                    setPage(1);
                  }}
                  className={
                    isSelected
                      ? 'rounded-md bg-primary px-3 py-1.5 text-xs font-semibold text-primary-foreground shadow-sm transition-colors'
                      : 'rounded-md px-3 py-1.5 text-xs font-medium text-muted-foreground transition-colors hover:bg-secondary hover:text-foreground'
                  }
                >
                  {item.shortLabel}
                </button>
              );
            })}
          </div>

          {summaryEntries.length > 0 ? (
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
              {summaryEntries.map(([key, value], index) => {
                const icons = [Building2, GraduationCap, Award, Clock3, Layers, Users, Activity, ShieldCheck];
                const IconComponent = icons[index % icons.length] ?? CalendarRange;
                return (
                  <StatCard
                    key={key}
                    label={formatSummaryLabel(key)}
                    value={value}
                    icon={<IconComponent className="h-4 w-4" aria-hidden="true" />}
                  />
                );
              })}
            </div>
          ) : null}

          <FilterBar
            searchValue={search}
            onSearchChange={(value) => {
              setSearch(value);
              setPage(1);
            }}
            searchPlaceholder="Search student, department, event, or reviewer..."
            searchAriaLabel="Search report rows"
            hasActiveFilters={hasActiveFilters}
            onResetFilters={resetFilters}
          >
            <Select
              value={departmentId}
              onValueChange={(value) => {
                setDepartmentId(value);
                setBranchId('ALL');
                setSectionId('ALL');
                setPage(1);
              }}
            >
              <SelectTrigger className="w-[175px]" aria-label="Filter by department">
                <SelectValue placeholder="All Departments" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="ALL">All Departments</SelectItem>
                {(departmentsQuery.data?.items ?? []).map((dept) => (
                  <SelectItem key={dept.id} value={dept.id}>
                    {dept.code} — {dept.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>

            <Select
              value={branchId}
              onValueChange={(value) => {
                setBranchId(value);
                setSectionId('ALL');
                setPage(1);
              }}
            >
              <SelectTrigger className="w-[165px]" aria-label="Filter by branch">
                <SelectValue placeholder="All Branches" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="ALL">All Branches</SelectItem>
                {(branchesQuery.data?.items ?? []).map((branch) => (
                  <SelectItem key={branch.id} value={branch.id}>
                    {branch.code} — {branch.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>

            <Select
              value={academicYearId}
              onValueChange={(value) => {
                setAcademicYearId(value);
                setSectionId('ALL');
                setSemesterId('ALL');
                setPage(1);
              }}
            >
              <SelectTrigger className="w-[160px]" aria-label="Filter by academic year">
                <SelectValue placeholder="Academic Year" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="ALL">All Years</SelectItem>
                {(academicYearsQuery.data?.items ?? []).map((year) => (
                  <SelectItem key={year.id} value={year.id}>
                    {year.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>

            <Select
              value={sectionId}
              onValueChange={(value) => {
                setSectionId(value);
                setPage(1);
              }}
            >
              <SelectTrigger className="w-[140px]" aria-label="Filter by section">
                <SelectValue placeholder="All Sections" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="ALL">All Sections</SelectItem>
                {(sectionsQuery.data?.items ?? []).map((sec) => (
                  <SelectItem key={sec.id} value={sec.id}>
                    Section {sec.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>

            <Select
              value={semesterId}
              onValueChange={(value) => {
                setSemesterId(value);
                setPage(1);
              }}
            >
              <SelectTrigger className="w-[165px]" aria-label="Filter by semester">
                <SelectValue placeholder="All Semesters" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="ALL">All Semesters</SelectItem>
                {(semestersQuery.data?.items ?? []).map((sem) => (
                  <SelectItem key={sem.id} value={sem.id}>
                    #{sem.number} — {sem.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>

            <Select
              value={categoryId}
              onValueChange={(value) => {
                setCategoryId(value);
                setPage(1);
              }}
            >
              <SelectTrigger className="w-[165px]" aria-label="Filter by category">
                <SelectValue placeholder="All Categories" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="ALL">All Categories</SelectItem>
                {(categoriesQuery.data?.items ?? []).map((cat) => (
                  <SelectItem key={cat.id} value={cat.id}>
                    {cat.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>

            {reportType === ReportType.APPROVALS || reportType === ReportType.PENDING_SUBMISSIONS ? (
              <Select
                value={status}
                onValueChange={(value) => {
                  setStatus(value);
                  setPage(1);
                }}
              >
                <SelectTrigger className="w-[165px]" aria-label="Filter by status">
                  <SelectValue placeholder="All Statuses" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="ALL">All Statuses</SelectItem>
                  <SelectItem value={SubmissionStatus.SUBMITTED}>SUBMITTED</SelectItem>
                  <SelectItem value={SubmissionStatus.UNDER_REVIEW}>UNDER_REVIEW</SelectItem>
                  <SelectItem value={SubmissionStatus.APPROVED}>APPROVED</SelectItem>
                  <SelectItem value={SubmissionStatus.REJECTED}>REJECTED</SelectItem>
                  <SelectItem value={SubmissionStatus.CHANGES_REQUESTED}>
                    CHANGES_REQUESTED
                  </SelectItem>
                </SelectContent>
              </Select>
            ) : null}

            <div className="flex items-center gap-2">
              <Input
                type="date"
                aria-label="From date"
                value={fromDate}
                onChange={(event) => {
                  setFromDate(event.target.value);
                  setPage(1);
                }}
                className="w-[148px]"
              />
              <span className="text-xs text-muted-foreground">to</span>
              <Input
                type="date"
                aria-label="To date"
                value={toDate}
                onChange={(event) => {
                  setToDate(event.target.value);
                  setPage(1);
                }}
                className="w-[148px]"
              />
            </div>
          </FilterBar>

          <DataTable
            data={reportQuery.data?.items ?? []}
            columns={reportColumns}
            rowKey={(row) => getRowKey(reportType, row)}
            isLoading={reportQuery.isLoading}
            errorMessage={
              reportQuery.isError ? getFriendlyErrorMessage(reportQuery.error) : undefined
            }
            onRetry={() => void reportQuery.refetch()}
            pagination={reportQuery.data?.meta}
            onPageChange={setPage}
            onLimitChange={(nextLimit) => {
              setLimit(nextLimit);
              setPage(1);
            }}
            emptyTitle={`No ${currentReportMeta.shortLabel.toLowerCase()} records`}
            emptyDescription="No matching database records were found within your authorized scope."
          />
        </div>
      ) : (
        <div className="space-y-4">
          <FilterBar
            hasActiveFilters={historyReportTypeFilter !== 'ALL'}
            onResetFilters={() => {
              setHistoryReportTypeFilter('ALL');
              setHistoryPage(1);
            }}
          >
            <Select
              value={historyReportTypeFilter}
              onValueChange={(value) => {
                setHistoryReportTypeFilter(value);
                setHistoryPage(1);
              }}
            >
              <SelectTrigger className="w-[220px]" aria-label="Filter export history by report">
                <SelectValue placeholder="All Report Types" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="ALL">All Report Types</SelectItem>
                {REPORT_DEFINITIONS.map((item) => (
                  <SelectItem key={item.type} value={item.type}>
                    {item.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </FilterBar>

          <DataTable
            data={exportHistoryQuery.data?.items ?? []}
            columns={exportHistoryColumns}
            rowKey={(row) => row.id}
            isLoading={exportHistoryQuery.isLoading}
            errorMessage={
              exportHistoryQuery.isError
                ? getFriendlyErrorMessage(exportHistoryQuery.error)
                : undefined
            }
            onRetry={() => void exportHistoryQuery.refetch()}
            pagination={exportHistoryQuery.data?.meta}
            onPageChange={setHistoryPage}
            onLimitChange={(nextLimit) => {
              setHistoryLimit(nextLimit);
              setHistoryPage(1);
            }}
            emptyTitle="No report exports recorded yet"
            emptyDescription="Exports generated as CSV, XLSX, or PDF appear here with user attribution."
          />
        </div>
      )}
    </div>
  );
}
