import type {
  AnnouncementStatus,
  EnrollmentStatus,
  NotificationPriority,
  PaginationMeta,
  RoleCode,
  SemesterStatus,
  StudentStatus,
  SubmissionStatus,
} from '@cms/shared';
import { apiFetch } from '@/lib/api-client';

export interface DepartmentListItem {
  id: string;
  code: string;
  name: string;
  isActive: boolean;
  campus: { id: string; code: string; name: string };
  hod: { id: string; fullName: string; email: string } | null;
}

export interface DepartmentStatisticsData {
  department: { id: string; code: string; name: string };
  metrics: {
    programsCount: number;
    branchesCount: number;
    activeCoordinatorsCount: number;
    facultyCount: number;
    activeEnrollmentsCount: number;
  };
}

export interface CoordinatorWorkloadItem {
  coordinator: { id: string; fullName: string; email: string };
  activeAssignmentsCount: number;
  departments: string[];
  reviewsCompletedCount: number;
}

export interface CoordinatorAssignmentItem {
  id: string;
  isActive: boolean;
  department: { id: string; code: string; name: string };
  branch: { id: string; code: string; name: string } | null;
  academicYear: { id: string; label: string } | null;
  section: { id: string; name: string } | null;
  coordinator: { id: string; fullName: string; email: string };
}

export interface CoordinatorAssignedStudentItem {
  id: string;
  status: EnrollmentStatus;
  branch: { id: string; code: string; name: string };
  academicYear: { id: string; label: string };
  section: { id: string; name: string };
  semester: { id: string; number: number; name: string } | null;
  student: {
    id: string;
    enrollmentNumber: string;
    rollNumber: string | null;
    status: StudentStatus;
    user: {
      id: string;
      fullName: string;
      email: string;
      phone: string | null;
    };
  };
}

export interface SemesterListItem {
  id: string;
  number: number;
  name: string;
  status: SemesterStatus;
  startDate: string;
  endDate: string;
  submissionDeadline: string | null;
  allowLateSubmissions: boolean;
  lateSubmissionUntil: string | null;
  closedAt: string | null;
  academicYear: { id: string; label: string };
}

export interface StudentSummaryItem {
  id: string;
  enrollmentNumber: string;
  status: StudentStatus;
  user: {
    id: string;
    fullName: string;
    email: string;
    phone: string | null;
    isActive: boolean;
  };
  enrollments: Array<{
    id: string;
    status: EnrollmentStatus;
    branch: {
      id: string;
      code: string;
      name: string;
      program: {
        id: string;
        code: string;
        name: string;
        department: { id: string; code: string; name: string };
      };
    };
    academicYear: { id: string; label: string };
    section: { id: string; name: string };
    semester: { id: string; number: number; name: string } | null;
  }>;
}

export interface SubmissionSummaryItem {
  id: string;
  eventName: string;
  organizerName: string;
  status: SubmissionStatus;
  isLate: boolean;
  submissionVersion: number;
  achievementDate: string;
  submittedAt: string | null;
  category: { id: string; code: string; name: string };
  semester: { id: string; number: number; name: string; status: SemesterStatus };
  student?: {
    id: string;
    enrollmentNumber: string;
    user: { id: string; fullName: string; email: string };
  };
}

export interface AnnouncementListItem {
  id: string;
  title: string;
  category: string;
  priority: NotificationPriority;
  status: AnnouncementStatus;
  publishedAt: string | null;
  isRead: boolean;
  department: { id: string; code: string; name: string } | null;
}

export interface AuditLogItem {
  id: string;
  action: string;
  entityType: string;
  entityId: string | null;
  createdAt: string;
  actor: { id: string; fullName: string; email: string } | null;
}

export interface SecurityEventItem {
  id: string;
  eventType: string;
  severity: string;
  ipAddress: string | null;
  createdAt: string;
}

export interface ListWithMeta<T> {
  items: T[];
  meta: PaginationMeta;
}

function defaultMeta(count: number): PaginationMeta {
  return { page: 1, limit: count || 10, total: count, totalPages: 1 };
}

export const dashboardApi = {
  async listDepartments(limit = 50): Promise<ListWithMeta<DepartmentListItem>> {
    const res = await apiFetch<DepartmentListItem[]>(`/departments?limit=${limit}`);
    return { items: res.data, meta: res.meta ?? defaultMeta(res.data.length) };
  },

  async getDepartmentStatistics(departmentId: string): Promise<DepartmentStatisticsData> {
    const res = await apiFetch<DepartmentStatisticsData>(
      `/departments/${departmentId}/statistics`,
    );
    return res.data;
  },

  async getUsersCount(): Promise<number> {
    const res = await apiFetch<unknown[]>('/users?limit=1');
    return res.meta?.total ?? res.data.length;
  },

  async listStudents(limit = 5): Promise<ListWithMeta<StudentSummaryItem>> {
    const res = await apiFetch<StudentSummaryItem[]>(`/students?limit=${limit}`);
    return { items: res.data, meta: res.meta ?? defaultMeta(res.data.length) };
  },

  async getMyStudentProfile(): Promise<StudentSummaryItem> {
    const res = await apiFetch<StudentSummaryItem>('/students/me');
    return res.data;
  },

  async getCoordinatorWorkload(departmentId?: string): Promise<CoordinatorWorkloadItem[]> {
    const query = departmentId ? `?departmentId=${encodeURIComponent(departmentId)}` : '';
    const res = await apiFetch<CoordinatorWorkloadItem[]>(`/coordinators/workload${query}`);
    return res.data;
  },

  async listCoordinatorAssignments(limit = 20): Promise<ListWithMeta<CoordinatorAssignmentItem>> {
    const res = await apiFetch<CoordinatorAssignmentItem[]>(
      `/coordinators/assignments?limit=${limit}&isActive=true`,
    );
    return { items: res.data, meta: res.meta ?? defaultMeta(res.data.length) };
  },

  async getCoordinatorMyStudents(
    limit = 5,
    semesterId?: string,
  ): Promise<ListWithMeta<CoordinatorAssignedStudentItem>> {
    const search = new URLSearchParams({ limit: String(limit) });
    if (semesterId) {
      search.set('semesterId', semesterId);
    }
    const res = await apiFetch<CoordinatorAssignedStudentItem[]>(
      `/coordinators/my-students?${search.toString()}`,
    );
    return { items: res.data, meta: res.meta ?? defaultMeta(res.data.length) };
  },

  async listSemesters(status?: SemesterStatus, limit = 5): Promise<ListWithMeta<SemesterListItem>> {
    const params = new URLSearchParams({ limit: String(limit) });
    if (status) {
      params.set('status', status);
    }
    const res = await apiFetch<SemesterListItem[]>(`/semesters?${params.toString()}`);
    return { items: res.data, meta: res.meta ?? defaultMeta(res.data.length) };
  },

  async listSubmissions(params?: {
    status?: SubmissionStatus;
    limit?: number;
  }): Promise<ListWithMeta<SubmissionSummaryItem>> {
    const search = new URLSearchParams({ limit: String(params?.limit ?? 5) });
    if (params?.status) {
      search.set('status', params.status);
    }
    const res = await apiFetch<SubmissionSummaryItem[]>(`/submissions?${search.toString()}`);
    return { items: res.data, meta: res.meta ?? defaultMeta(res.data.length) };
  },

  async listMySubmissions(params?: {
    status?: SubmissionStatus;
    limit?: number;
  }): Promise<ListWithMeta<SubmissionSummaryItem>> {
    const search = new URLSearchParams({ limit: String(params?.limit ?? 5) });
    if (params?.status) {
      search.set('status', params.status);
    }
    const res = await apiFetch<SubmissionSummaryItem[]>(`/submissions/my?${search.toString()}`);
    return { items: res.data, meta: res.meta ?? defaultMeta(res.data.length) };
  },

  async getReviewQueue(limit = 5): Promise<ListWithMeta<SubmissionSummaryItem>> {
    const res = await apiFetch<SubmissionSummaryItem[]>(`/reviews/queue?limit=${limit}`);
    return { items: res.data, meta: res.meta ?? defaultMeta(res.data.length) };
  },

  async listAnnouncements(limit = 5): Promise<ListWithMeta<AnnouncementListItem>> {
    const res = await apiFetch<AnnouncementListItem[]>(`/announcements?limit=${limit}`);
    return { items: res.data, meta: res.meta ?? defaultMeta(res.data.length) };
  },

  async getUnreadNotificationCount(): Promise<number> {
    const res = await apiFetch<{ unreadCount: number }>('/notifications/unread-count');
    return res.data.unreadCount;
  },

  async listAuditLogs(limit = 5): Promise<ListWithMeta<AuditLogItem>> {
    const res = await apiFetch<AuditLogItem[]>(`/audit-logs?limit=${limit}`);
    return { items: res.data, meta: res.meta ?? defaultMeta(res.data.length) };
  },

  async listSecurityEvents(limit = 5): Promise<ListWithMeta<SecurityEventItem>> {
    const res = await apiFetch<SecurityEventItem[]>(`/security-events?limit=${limit}`);
    return { items: res.data, meta: res.meta ?? defaultMeta(res.data.length) };
  },
};

export interface SubmissionStatusBreakdown {
  draft: number;
  submitted: number;
  underReview: number;
  approved: number;
  rejected: number;
  changesRequested: number;
}

export async function fetchSubmissionBreakdown(
  mineOnly: boolean,
  includeDraft: boolean,
): Promise<SubmissionStatusBreakdown> {
  const fetcher = mineOnly ? dashboardApi.listMySubmissions : dashboardApi.listSubmissions;
  const [draftRes, submittedRes, underReviewRes, approvedRes, rejectedRes, changesRes] =
    await Promise.all([
      includeDraft ? fetcher({ status: 'DRAFT' as SubmissionStatus, limit: 1 }) : Promise.resolve(null),
      fetcher({ status: 'SUBMITTED' as SubmissionStatus, limit: 1 }),
      fetcher({ status: 'UNDER_REVIEW' as SubmissionStatus, limit: 1 }),
      fetcher({ status: 'APPROVED' as SubmissionStatus, limit: 1 }),
      fetcher({ status: 'REJECTED' as SubmissionStatus, limit: 1 }),
      fetcher({ status: 'CHANGES_REQUESTED' as SubmissionStatus, limit: 1 }),
    ]);

  return {
    draft: draftRes?.meta.total ?? 0,
    submitted: submittedRes.meta.total,
    underReview: underReviewRes.meta.total,
    approved: approvedRes.meta.total,
    rejected: rejectedRes.meta.total,
    changesRequested: changesRes.meta.total,
  };
}

export function resolvePrimaryDashboardRole(roles: readonly RoleCode[]): RoleCode | null {
  const priority: readonly RoleCode[] = [
    'ADMIN' as RoleCode,
    'DEPARTMENT_COORDINATOR' as RoleCode,
    'STUDENT' as RoleCode,
  ];
  return priority.find((role) => roles.includes(role)) ?? roles[0] ?? null;
}
