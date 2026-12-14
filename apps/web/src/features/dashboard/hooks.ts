'use client';

import { SemesterStatus } from '@cms/shared';
import { useQuery } from '@tanstack/react-query';
import { dashboardApi, fetchSubmissionBreakdown } from '@/features/dashboard/api';
import { useAuthStore } from '@/stores/auth-store';

export const DASHBOARD_QUERY_KEYS = {
  unreadCount: ['notifications', 'unread-count'] as const,
  adminOverview: ['dashboard', 'admin'] as const,
  departmentStats: (departmentId: string) => ['dashboard', 'department-stats', departmentId] as const,
  hodOverview: (userId: string) => ['dashboard', 'hod', userId] as const,
  coordinatorOverview: (userId: string, semesterId?: string) =>
    ['dashboard', 'coordinator', userId, semesterId ?? 'all'] as const,
  facultyOverview: (userId: string) => ['dashboard', 'faculty', userId] as const,
  studentOverview: (userId: string) => ['dashboard', 'student', userId] as const,
  auditorOverview: (userId: string) => ['dashboard', 'auditor', userId] as const,
};

export function useUnreadNotificationCountQuery() {
  const status = useAuthStore((state) => state.status);
  return useQuery({
    queryKey: DASHBOARD_QUERY_KEYS.unreadCount,
    queryFn: () => dashboardApi.getUnreadNotificationCount(),
    enabled: status === 'authenticated',
    staleTime: 30_000,
  });
}

export function useDepartmentStatisticsQuery(departmentId: string | undefined) {
  return useQuery({
    queryKey: DASHBOARD_QUERY_KEYS.departmentStats(departmentId ?? 'none'),
    queryFn: () => dashboardApi.getDepartmentStatistics(departmentId as string),
    enabled: Boolean(departmentId),
  });
}

export function useAdminDashboardQuery(enabled = true) {
  return useQuery({
    queryKey: DASHBOARD_QUERY_KEYS.adminOverview,
    enabled,
    queryFn: async () => {
      const [
        usersTotal,
        departments,
        students,
        workload,
        breakdown,
        pendingQueue,
        activeSemesters,
        recentAuditLogs,
        announcements,
      ] = await Promise.all([
        dashboardApi.getUsersCount(),
        dashboardApi.listDepartments(50),
        dashboardApi.listStudents(1),
        dashboardApi.getCoordinatorWorkload(),
        fetchSubmissionBreakdown(false, false),
        dashboardApi.getReviewQueue(5),
        dashboardApi.listSemesters(SemesterStatus.ACTIVE, 5),
        dashboardApi.listAuditLogs(5),
        dashboardApi.listAnnouncements(5),
      ]);

      return {
        usersTotal,
        departments,
        studentsTotal: students.meta.total,
        workload,
        breakdown,
        pendingQueue,
        activeSemesters,
        recentAuditLogs,
        announcements,
      };
    },
  });
}

export function useHodDashboardQuery(userId: string, enabled = true) {
  return useQuery({
    queryKey: DASHBOARD_QUERY_KEYS.hodOverview(userId),
    enabled,
    queryFn: async () => {
      const [departments, students, workload, breakdown, pendingQueue, announcements] =
        await Promise.all([
          dashboardApi.listDepartments(50),
          dashboardApi.listStudents(5),
          dashboardApi.getCoordinatorWorkload(),
          fetchSubmissionBreakdown(false, false),
          dashboardApi.getReviewQueue(5),
          dashboardApi.listAnnouncements(5),
        ]);

      const assignedDepartment =
        departments.items.find((dept) => dept.hod?.id === userId) ?? departments.items[0] ?? null;

      const departmentStats = assignedDepartment
        ? await dashboardApi.getDepartmentStatistics(assignedDepartment.id)
        : null;

      return {
        assignedDepartment,
        departmentStats,
        students,
        workload,
        breakdown,
        pendingQueue,
        announcements,
      };
    },
  });
}

export function useCoordinatorDashboardQuery(
  userId: string,
  enabled = true,
  semesterId?: string,
) {
  return useQuery({
    queryKey: DASHBOARD_QUERY_KEYS.coordinatorOverview(userId, semesterId),
    enabled,
    queryFn: async () => {
      const [assignments, myStudents, queue, breakdown, activeSemesters, announcements] =
        await Promise.all([
          dashboardApi.listCoordinatorAssignments(20),
          dashboardApi.getCoordinatorMyStudents(8, semesterId),
          dashboardApi.getReviewQueue(6),
          fetchSubmissionBreakdown(false, false),
          dashboardApi.listSemesters(SemesterStatus.ACTIVE, 20),
          dashboardApi.listAnnouncements(5),
        ]);

      return {
        assignments,
        myStudents,
        queue,
        breakdown,
        activeSemesters,
        announcements,
      };
    },
  });
}

export function useFacultyDashboardQuery(userId: string, enabled = true) {
  return useQuery({
    queryKey: DASHBOARD_QUERY_KEYS.facultyOverview(userId),
    enabled,
    queryFn: async () => {
      const [students, submissions, activeSemesters, announcements] = await Promise.all([
        dashboardApi.listStudents(6),
        dashboardApi.listSubmissions({ limit: 6 }),
        dashboardApi.listSemesters(SemesterStatus.ACTIVE, 5),
        dashboardApi.listAnnouncements(5),
      ]);

      return {
        students,
        submissions,
        activeSemesters,
        announcements,
      };
    },
  });
}

export function useStudentDashboardQuery(userId: string, enabled = true) {
  return useQuery({
    queryKey: DASHBOARD_QUERY_KEYS.studentOverview(userId),
    enabled,
    queryFn: async () => {
      const [studentProfile, mySubmissions, breakdown, activeSemesters, announcements] =
        await Promise.all([
          dashboardApi.getMyStudentProfile(),
          dashboardApi.listMySubmissions({ limit: 5 }),
          fetchSubmissionBreakdown(true, true),
          dashboardApi.listSemesters(SemesterStatus.ACTIVE, 5),
          dashboardApi.listAnnouncements(5),
        ]);

      return {
        studentProfile,
        mySubmissions,
        breakdown,
        activeSemesters,
        announcements,
      };
    },
  });
}

export function useAuditorDashboardQuery(userId: string, enabled = true) {
  return useQuery({
    queryKey: DASHBOARD_QUERY_KEYS.auditorOverview(userId),
    enabled,
    queryFn: async () => {
      const [
        usersTotal,
        departments,
        students,
        workload,
        breakdown,
        auditLogs,
        securityEvents,
      ] = await Promise.all([
        dashboardApi.getUsersCount(),
        dashboardApi.listDepartments(50),
        dashboardApi.listStudents(1),
        dashboardApi.getCoordinatorWorkload(),
        fetchSubmissionBreakdown(false, false),
        dashboardApi.listAuditLogs(6),
        dashboardApi.listSecurityEvents(6),
      ]);

      return {
        usersTotal,
        departmentsTotal: departments.meta.total,
        studentsTotal: students.meta.total,
        workload,
        breakdown,
        auditLogs,
        securityEvents,
      };
    },
  });
}
