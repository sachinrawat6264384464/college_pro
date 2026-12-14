import type {
  PaginationMeta,
  ReportFormat,
  ReportType,
  SemesterStatus,
  SubmissionStatus,
} from '@cms/shared';

export interface ReportFilterParams {
  page?: number;
  limit?: number;
  search?: string;
  sortOrder?: 'asc' | 'desc';
  departmentId?: string;
  branchId?: string;
  academicYearId?: string;
  sectionId?: string;
  semesterId?: string;
  categoryId?: string;
  status?: SubmissionStatus;
  from?: string;
  to?: string;
}

export interface ExportReportPayload {
  reportType: ReportType;
  format: ReportFormat;
  departmentId?: string;
  branchId?: string;
  academicYearId?: string;
  sectionId?: string;
  semesterId?: string;
  categoryId?: string;
  status?: SubmissionStatus;
  from?: string;
  to?: string;
  search?: string;
}

export interface DepartmentReportRow {
  departmentId: string;
  departmentCode: string;
  departmentName: string;
  totalStudents: number;
  totalCoordinators: number;
  totalSubmissions: number;
  pendingSubmissions: number;
  approvedSubmissions: number;
  rejectedSubmissions: number;
  changesRequestedSubmissions: number;
  lateSubmissions: number;
}

export interface StudentReportRow {
  studentId: string;
  enrollmentNumber: string;
  studentName: string;
  email: string;
  departmentCode: string;
  branchCode: string;
  sectionName: string;
  academicYear: string;
  totalSubmissions: number;
  approvedCount: number;
  pendingCount: number;
  rejectedCount: number;
  totalApprovedPoints: number;
}

export interface SemesterReportRow {
  semesterId: string;
  semesterNumber: number;
  semesterName: string;
  academicYear: string;
  status: SemesterStatus;
  submissionDeadline: string;
  totalSubmissions: number;
  onTimeCount: number;
  lateCount: number;
  approvedCount: number;
  pendingCount: number;
  rejectedCount: number;
}

export interface SectionReportRow {
  sectionId: string;
  departmentCode: string;
  branchCode: string;
  academicYear: string;
  sectionName: string;
  activeStudents: number;
  participatingStudents: number;
  totalSubmissions: number;
  approvedCount: number;
  pendingCount: number;
  rejectedCount: number;
}

export interface CategoryReportRow {
  categoryId: string;
  categoryCode: string;
  categoryName: string;
  maxPoints: number;
  totalSubmissions: number;
  approvedCount: number;
  pendingCount: number;
  rejectedCount: number;
  changesRequestedCount: number;
  totalApprovedPoints: number;
}

export interface PendingSubmissionReportRow {
  submissionId: string;
  enrollmentNumber: string;
  studentName: string;
  departmentCode: string;
  branchCode: string;
  sectionName: string;
  eventName: string;
  categoryName: string;
  status: SubmissionStatus;
  submittedAt: string;
  ageDays: number;
  isLate: boolean;
}

export interface ApprovalReportRow {
  reviewId: string;
  submissionId: string;
  reviewedAt: string;
  previousStatus: SubmissionStatus;
  decision: SubmissionStatus;
  reviewerName: string;
  reviewerEmail: string;
  isAdminOverride: boolean;
  overrideReason: string;
  enrollmentNumber: string;
  studentName: string;
  departmentCode: string;
  branchCode: string;
  sectionName: string;
  eventName: string;
  categoryName: string;
  remarks: string;
}

export interface CoordinatorActivityReportRow {
  coordinatorUserId: string;
  coordinatorName: string;
  coordinatorEmail: string;
  departmentCode: string;
  scopeSummary: string;
  assignedStudents: number;
  pendingQueueCount: number;
  totalReviewsCompleted: number;
  approvedCount: number;
  rejectedCount: number;
  changesRequestedCount: number;
}

export type AnyReportRow =
  | DepartmentReportRow
  | StudentReportRow
  | SemesterReportRow
  | SectionReportRow
  | CategoryReportRow
  | PendingSubmissionReportRow
  | ApprovalReportRow
  | CoordinatorActivityReportRow;

export interface ReportDatasetResult<Row = AnyReportRow> {
  items: Row[];
  summary: Record<string, number>;
  meta: PaginationMeta;
}

export interface ExportLogItem {
  id: string;
  reportType: string;
  format: ReportFormat;
  rowCount: number;
  filtersJson?: Record<string, unknown> | null;
  createdAt: string;
  exportedByUser: {
    id: string;
    fullName: string;
    email: string;
  };
}
