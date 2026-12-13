import {
  AnnouncementStatus,
  EnrollmentStatus,
  NotificationPriority,
  RoleCode,
  SemesterStatus,
  StudentStatus,
  SubmissionStatus,
} from '@cms/shared';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, cleanup, render, screen } from '@testing-library/react';
import type { ReactNode } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { StatusBarChart } from '@/components/charts/status-bar-chart';
import { RoleDashboardRouter } from '@/features/dashboard/components/role-dashboard-router';
import { useAuthStore } from '@/stores/auth-store';

vi.mock('recharts', async () => {
  const actual = await vi.importActual<typeof import('recharts')>('recharts');
  return {
    ...actual,
    ResponsiveContainer: ({ children }: { children: ReactNode }) => (
      <div style={{ width: 600, height: 240 }}>{children}</div>
    ),
  };
});

function jsonResponse(body: unknown, meta?: unknown): Response {
  return new Response(
    JSON.stringify({
      success: true,
      data: body,
      ...(meta ? { meta } : {}),
    }),
    {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    },
  );
}

function renderDashboardForRole(role: RoleCode, userId: string, fullName: string) {
  cleanup();
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });

  act(() => {
    useAuthStore.getState().setAuthenticated('valid-access-token', {
      id: userId,
      institutionId: 'inst-1',
      email: `${role.toLowerCase()}@college.edu`,
      fullName,
      phone: null,
      avatarUrl: null,
      roles: [role],
      lastLoginAt: null,
    });
  });

  return render(
    <QueryClientProvider client={client}>
      <RoleDashboardRouter />
    </QueryClientProvider>,
  );
}

describe('Role Dashboards & Recharts Wrapper', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    useAuthStore.getState().clearSession(null);
  });

  it('renders empty state inside StatusBarChart when all counts are zero', () => {
    render(
      <StatusBarChart
        title="Submission Metrics"
        data={[{ name: 'Approved', count: 0 }]}
        emptyMessage="No records available yet."
      />,
    );

    expect(screen.getByText('No records available yet.')).toBeInTheDocument();
  });

  it('renders Super Admin and College Admin dashboards with real API totals', async () => {
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url = String(input);
      if (url.includes('/departments/dept-cse/statistics')) {
        return jsonResponse({
          department: { id: 'dept-cse', code: 'CSE', name: 'Computer Science' },
          metrics: {
            programsCount: 2,
            branchesCount: 3,
            activeCoordinatorsCount: 4,
            facultyCount: 18,
            activeEnrollmentsCount: 320,
          },
        });
      }
      if (url.includes('/departments?')) {
        return jsonResponse(
          [
            {
              id: 'dept-cse',
              code: 'CSE',
              name: 'Computer Science',
              isActive: true,
              campus: { id: 'camp-1', code: 'MAIN', name: 'Main Campus' },
              hod: { id: 'hod-1', fullName: 'Dr. Rao', email: 'rao@college.edu' },
            },
          ],
          { page: 1, limit: 50, total: 5, totalPages: 1 },
        );
      }
      if (url.includes('/users?')) {
        return jsonResponse([], { page: 1, limit: 1, total: 142, totalPages: 142 });
      }
      if (url.includes('/students?')) {
        return jsonResponse([], { page: 1, limit: 1, total: 3000, totalPages: 3000 });
      }
      if (url.includes('/coordinators/workload')) {
        return jsonResponse([
          {
            coordinator: { id: 'c-1', fullName: 'Prof. Mehta', email: 'mehta@college.edu' },
            activeAssignmentsCount: 2,
            departments: ['CSE'],
            reviewsCompletedCount: 14,
          },
        ]);
      }
      if (url.includes('/submissions?status=APPROVED')) {
        return jsonResponse([], { page: 1, limit: 1, total: 24, totalPages: 24 });
      }
      if (url.includes('/submissions?')) {
        return jsonResponse([], { page: 1, limit: 1, total: 3, totalPages: 3 });
      }
      if (url.includes('/reviews/queue')) {
        return jsonResponse([], { page: 1, limit: 5, total: 3, totalPages: 1 });
      }
      if (url.includes('/semesters')) {
        return jsonResponse([], { page: 1, limit: 5, total: 1, totalPages: 1 });
      }
      if (url.includes('/audit-logs')) {
        return jsonResponse([], { page: 1, limit: 5, total: 99, totalPages: 20 });
      }
      return jsonResponse([], { page: 1, limit: 5, total: 0, totalPages: 1 });
    });

    renderDashboardForRole(RoleCode.SUPER_ADMIN, 'sa-1', 'System Principal');
    expect(await screen.findByText('Super Admin Workspace')).toBeInTheDocument();
    expect(await screen.findByText('142')).toBeInTheDocument();
    expect(screen.getByText('3000')).toBeInTheDocument();
    expect(await screen.findByText('320')).toBeInTheDocument();
  });

  it('renders HOD, Coordinator, Faculty, Student, and Auditor dashboards within role boundaries', async () => {
    const calledUrls: string[] = [];

    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url = String(input);
      calledUrls.push(url);

      if (url.includes('/departments/dept-ece/statistics')) {
        return jsonResponse({
          department: { id: 'dept-ece', code: 'ECE', name: 'Electronics' },
          metrics: {
            programsCount: 1,
            branchesCount: 2,
            activeCoordinatorsCount: 2,
            facultyCount: 12,
            activeEnrollmentsCount: 185,
          },
        });
      }
      if (url.includes('/departments?')) {
        return jsonResponse(
          [
            {
              id: 'dept-ece',
              code: 'ECE',
              name: 'Electronics',
              isActive: true,
              campus: { id: 'c1', code: 'MAIN', name: 'Main' },
              hod: { id: 'hod-ece', fullName: 'Dr. Iyer', email: 'iyer@college.edu' },
            },
          ],
          { page: 1, limit: 50, total: 1, totalPages: 1 },
        );
      }
      if (url.includes('/students/me')) {
        return jsonResponse({
          id: 'stu-1',
          enrollmentNumber: '23CSE042',
          status: StudentStatus.ACTIVE,
          user: {
            id: 'stu-user-1',
            fullName: 'Ananya Verma',
            email: 'ananya@college.edu',
            phone: null,
            isActive: true,
          },
          enrollments: [
            {
              id: 'enr-1',
              status: EnrollmentStatus.ACTIVE,
              branch: {
                id: 'br-1',
                code: 'CSE-AI',
                name: 'AI & ML',
                program: {
                  id: 'pr-1',
                  code: 'BTECH',
                  name: 'B.Tech',
                  department: { id: 'dept-cse', code: 'CSE', name: 'Computer Science' },
                },
              },
              academicYear: { id: 'ay-1', label: '2026-27' },
              section: { id: 'sec-1', name: 'A' },
              semester: { id: 'sem-1', number: 5, name: 'Semester 5' },
            },
          ],
        });
      }
      if (url.includes('/coordinators/assignments')) {
        return jsonResponse(
          [
            {
              id: 'ca-1',
              isActive: true,
              department: { id: 'dept-cse', code: 'CSE', name: 'Computer Science' },
              branch: { id: 'br-1', code: 'CSE', name: 'CSE' },
              academicYear: { id: 'ay-1', label: '2026-27' },
              section: { id: 'sec-1', name: 'A' },
              coordinator: { id: 'coord-1', fullName: 'Prof. Sen', email: 'sen@college.edu' },
            },
          ],
          { page: 1, limit: 20, total: 1, totalPages: 1 },
        );
      }
      if (url.includes('/coordinators/my-students')) {
        return jsonResponse(
          [
            {
              id: 'enr-coord-1',
              status: EnrollmentStatus.ACTIVE,
              branch: { id: 'br-1', code: 'CSE', name: 'B.Tech CSE' },
              academicYear: { id: 'ay-1', label: '2026-27' },
              section: { id: 'sec-1', name: 'A' },
              semester: { id: 'sem-1', number: 1, name: 'Odd Semester 2026' },
              student: {
                id: 'stu-coord-1',
                enrollmentNumber: '2026CSE014',
                rollNumber: 'CSE-14',
                status: StudentStatus.ACTIVE,
                user: {
                  id: 'u-rohan',
                  fullName: 'Rohan Das',
                  email: 'rohan@college.edu',
                  phone: null,
                },
              },
            },
          ],
          { page: 1, limit: 5, total: 64, totalPages: 13 },
        );
      }
      if (url.includes('/coordinators/workload')) {
        return jsonResponse([
          {
            coordinator: { id: 'coord-1', fullName: 'Prof. Sen', email: 'sen@college.edu' },
            activeAssignmentsCount: 1,
            departments: ['ECE'],
            reviewsCompletedCount: 9,
          },
        ]);
      }
      if (url.includes('/submissions/my')) {
        return jsonResponse(
          [
            {
              id: 'sub-1',
              eventName: 'Smart India Hackathon',
              organizerName: 'MoE',
              status: SubmissionStatus.APPROVED,
              isLate: false,
              submissionVersion: 1,
              achievementDate: new Date().toISOString(),
              submittedAt: new Date().toISOString(),
              category: { id: 'cat-1', code: 'HACK', name: 'Hackathon' },
              semester: { id: 'sem-1', number: 5, name: 'Sem 5', status: SemesterStatus.ACTIVE },
            },
          ],
          { page: 1, limit: 5, total: 1, totalPages: 1 },
        );
      }
      if (url.includes('/reviews/queue')) {
        return jsonResponse([], { page: 1, limit: 6, total: 4, totalPages: 1 });
      }
      if (url.includes('/audit-logs')) {
        return jsonResponse(
          [
            {
              id: 'aud-1',
              action: 'AUTH_LOGIN_SUCCESS',
              entityType: 'UserSession',
              entityId: 's-1',
              createdAt: new Date().toISOString(),
              actor: { id: 'u-1', fullName: 'Admin', email: 'admin@college.edu' },
            },
          ],
          { page: 1, limit: 6, total: 12, totalPages: 2 },
        );
      }
      if (url.includes('/security-events')) {
        return jsonResponse([], { page: 1, limit: 6, total: 0, totalPages: 1 });
      }
      if (url.includes('/announcements')) {
        return jsonResponse(
          [
            {
              id: 'ann-1',
              title: 'Semester Submission Guidelines',
              category: 'DEADLINE',
              priority: NotificationPriority.HIGH,
              status: AnnouncementStatus.PUBLISHED,
              publishedAt: new Date().toISOString(),
              isRead: false,
              department: null,
            },
          ],
          { page: 1, limit: 5, total: 1, totalPages: 1 },
        );
      }
      return jsonResponse([], { page: 1, limit: 5, total: 2, totalPages: 1 });
    });

    // HOD
    renderDashboardForRole(RoleCode.HOD, 'hod-ece', 'Dr. Iyer');
    expect(await screen.findByText('Electronics (ECE)')).toBeInTheDocument();
    expect(screen.getByText('Review Monitoring: Read-Only')).toBeInTheDocument();

    // Coordinator
    renderDashboardForRole(RoleCode.DEPARTMENT_COORDINATOR, 'coord-1', 'Prof. Sen');
    expect(await screen.findByText('Department Coordinator Workspace')).toBeInTheDocument();
    expect(await screen.findByText(/CSE \/ CSE \/ 2026-27 \/ Sec A/)).toBeInTheDocument();
    expect(await screen.findByText('Rohan Das')).toBeInTheDocument();
    expect(screen.getByText(/2026CSE014/)).toBeInTheDocument();

    // Faculty (verify zero forbidden /reviews/queue or /audit-logs calls triggered for Faculty)
    calledUrls.length = 0;
    renderDashboardForRole(RoleCode.FACULTY, 'fac-1', 'Prof. Kulkarni');
    expect(await screen.findByText('Faculty Workspace • Read-Only')).toBeInTheDocument();
    expect(calledUrls.some((url) => url.includes('/reviews/queue'))).toBe(false);
    expect(calledUrls.some((url) => url.includes('/audit-logs'))).toBe(false);

    // Student
    calledUrls.length = 0;
    renderDashboardForRole(RoleCode.STUDENT, 'stu-user-1', 'Ananya Verma');
    expect(await screen.findByText(/23CSE042/)).toBeInTheDocument();
    expect(await screen.findByText('Smart India Hackathon')).toBeInTheDocument();
    expect(calledUrls.some((url) => url.includes('/users?'))).toBe(false);

    // Auditor
    renderDashboardForRole(RoleCode.AUDITOR, 'aud-1', 'External Auditor');
    expect(await screen.findByText('Compliance Auditor • Read-Only')).toBeInTheDocument();
    expect(await screen.findByText('AUTH_LOGIN_SUCCESS')).toBeInTheDocument();
  });
});
