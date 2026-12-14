import { ReportFormat, ReportType, RoleCode } from '@cms/shared';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ReactNode } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ReportsWorkspace } from '@/features/reports/components/reports-workspace';
import { useAuthStore } from '@/stores/auth-store';
import { useToastStore } from '@/stores/toast-store';

function renderWithQuery(ui: ReactNode) {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  return render(<QueryClientProvider client={client}>{ui}</QueryClientProvider>);
}

function jsonResponse(data: unknown, meta?: unknown): Response {
  return new Response(
    JSON.stringify({
      success: true,
      data,
      ...(meta ? { meta } : {}),
    }),
    { status: 200, headers: { 'Content-Type': 'application/json' } },
  );
}

function setActor(role: RoleCode, id = 'actor-1') {
  act(() => {
    useAuthStore.getState().setAuthenticated('valid-token', {
      id,
      institutionId: 'inst-1',
      email: `${role.toLowerCase()}@college.edu`,
      fullName: `${role} User`,
      phone: null,
      avatarUrl: null,
      roles: [role],
      lastLoginAt: null,
    });
  });
}

function installDefaultFetchMocks(options?: {
  onExport?: (payload: Record<string, unknown>) => void;
}) {
  return vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
    const url = typeof input === 'string' ? input : input.toString();

    if (url.includes('/reports/departments')) {
      return jsonResponse(
        {
          items: [
            {
              departmentId: 'dept-1',
              departmentCode: 'CSE',
              departmentName: 'Computer Science & Engineering',
              totalStudents: 42,
              totalCoordinators: 3,
              totalSubmissions: 15,
              pendingSubmissions: 4,
              approvedSubmissions: 9,
              rejectedSubmissions: 1,
              changesRequestedSubmissions: 1,
              lateSubmissions: 2,
            },
          ],
          summary: {
            totalDepartments: 1,
            totalStudents: 42,
            totalSubmissions: 15,
            pendingSubmissions: 4,
          },
        },
        { page: 1, limit: 20, total: 1, totalPages: 1 },
      );
    }

    if (url.includes('/reports/students')) {
      return jsonResponse(
        {
          items: [
            {
              studentId: 'stu-1',
              enrollmentNumber: '2026CSE001',
              studentName: 'Aarav Sharma',
              email: 'aarav@college.edu',
              departmentCode: 'CSE',
              branchCode: 'CSE',
              sectionName: 'A',
              academicYear: '2026-2027',
              totalSubmissions: 3,
              approvedCount: 2,
              pendingCount: 1,
              rejectedCount: 0,
              totalApprovedPoints: 40,
            },
          ],
          summary: {
            totalStudents: 1,
            totalSubmissions: 3,
            approvedCount: 2,
            totalApprovedPoints: 40,
          },
        },
        { page: 1, limit: 20, total: 1, totalPages: 1 },
      );
    }

    if (url.includes('/reports/history')) {
      return jsonResponse(
        [
          {
            id: 'exp-1',
            reportType: ReportType.DEPARTMENTS,
            format: ReportFormat.CSV,
            rowCount: 1,
            filtersJson: null,
            createdAt: '2026-10-15T10:00:00.000Z',
            exportedByUser: {
              id: 'u-admin',
              fullName: 'College Admin',
              email: 'admin@college.edu',
            },
          },
        ],
        { page: 1, limit: 20, total: 1, totalPages: 1 },
      );
    }

    if (url.includes('/reports/export') && init?.method === 'POST') {
      const payload = JSON.parse(String(init.body ?? '{}')) as Record<string, unknown>;
      options?.onExport?.(payload);
      return new Response('Department Code,Department Name\nCSE,Computer Science\n', {
        status: 200,
        headers: {
          'Content-Type': 'text/csv; charset=utf-8',
          'Content-Disposition': 'attachment; filename="departments-report-2026.csv"',
          'X-Export-Row-Count': '1',
          'X-Export-Log-Id': 'exp-created-1',
        },
      });
    }

    return jsonResponse([], { page: 1, limit: 100, total: 0, totalPages: 1 });
  });
}

describe('ReportsWorkspace', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    useAuthStore.getState().clearSession(null);
    useToastStore.getState().clear();
    if (!window.URL.createObjectURL) {
      Object.defineProperty(window.URL, 'createObjectURL', {
        writable: true,
        value: vi.fn(() => 'blob:mock-report'),
      });
    } else {
      vi.spyOn(window.URL, 'createObjectURL').mockReturnValue('blob:mock-report');
    }
    if (!window.URL.revokeObjectURL) {
      Object.defineProperty(window.URL, 'revokeObjectURL', {
        writable: true,
        value: vi.fn(),
      });
    } else {
      vi.spyOn(window.URL, 'revokeObjectURL').mockImplementation(() => {});
    }
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
  });

  it('allows College Admin to view datasets, switch report tabs, inspect export history, and export CSV', async () => {
    const user = userEvent.setup();
    const exportedPayloads: Record<string, unknown>[] = [];
    installDefaultFetchMocks({
      onExport: (payload) => exportedPayloads.push(payload),
    });
    setActor(RoleCode.COLLEGE_ADMIN, 'u-admin');

    renderWithQuery(<ReportsWorkspace />);

    expect(await screen.findByText('Computer Science & Engineering')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Export CSV/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Export XLSX/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Export PDF/i })).toBeInTheDocument();

    // Trigger CSV export
    await user.click(screen.getByRole('button', { name: /Export CSV/i }));
    await waitFor(() => {
      expect(exportedPayloads).toHaveLength(1);
    });
    expect(exportedPayloads[0]).toMatchObject({
      reportType: ReportType.DEPARTMENTS,
      format: ReportFormat.CSV,
    });
    expect(useToastStore.getState().toasts.some((item) => item.variant === 'success')).toBe(true);

    // Switch to Student report
    await user.click(screen.getByRole('tab', { name: 'Students' }));
    expect(await screen.findByText('Aarav Sharma')).toBeInTheDocument();

    // Switch to Export History
    await user.click(screen.getByRole('tab', { name: /Export History/i }));
    expect(await screen.findByText('College Admin')).toBeInTheDocument();
  });

  it('hides Export CSV/XLSX/PDF actions for read-only Auditor role', async () => {
    installDefaultFetchMocks();
    setActor(RoleCode.AUDITOR, 'u-auditor');

    renderWithQuery(<ReportsWorkspace />);

    expect(await screen.findByText('Computer Science & Engineering')).toBeInTheDocument();
    expect(screen.getByText('Read-Only Auditor')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Export CSV/i })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Export XLSX/i })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Export PDF/i })).not.toBeInTheDocument();
  });
});
