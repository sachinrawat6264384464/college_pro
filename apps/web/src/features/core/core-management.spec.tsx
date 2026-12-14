import { EnrollmentStatus, RoleCode, SemesterStatus, StudentStatus } from '@cms/shared';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ReactNode } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { AcademicManager } from '@/features/core/components/academic-manager';
import { BulkImportView } from '@/features/core/components/bulk-import-view';
import { StudentDetailView } from '@/features/core/components/student-detail-view';
import { StudentSelfProfileSection } from '@/features/core/components/student-self-profile';
import { UsersManager } from '@/features/core/components/users-manager';
import { useAuthStore } from '@/stores/auth-store';

vi.mock('next/navigation', () => ({
  useRouter: () => ({ replace: vi.fn(), push: vi.fn() }),
  usePathname: () => '/students',
  useSearchParams: () => new URLSearchParams(),
}));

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

describe('Core Management Screens & Workflows', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    useAuthStore.getState().clearSession(null);
  });

  it('restricts Student and Department Coordinator from User Directory management while allowing Admin full role controls', async () => {
    const user = userEvent.setup();
    vi.spyOn(globalThis, 'fetch').mockImplementation(async () =>
      jsonResponse(
        [
          {
            id: 'u-1',
            institutionId: 'inst-1',
            email: 'coord@college.edu',
            fullName: 'Dr. Menon',
            phone: null,
            avatarUrl: null,
            isActive: true,
            lastLoginAt: null,
            createdAt: new Date().toISOString(),
            updatedAt: new Date().toISOString(),
            roles: [RoleCode.DEPARTMENT_COORDINATOR],
          },
        ],
        { page: 1, limit: 10, total: 1, totalPages: 1 },
      ),
    );

    setActor(RoleCode.STUDENT);
    const { unmount } = renderWithQuery(<UsersManager />);

    expect(await screen.findByText('Dr. Menon')).toBeInTheDocument();
    expect(screen.getByText('Read-Only Access')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Create User' })).not.toBeInTheDocument();
    unmount();

    setActor(RoleCode.DEPARTMENT_COORDINATOR);
    const { unmount: unmountCoord } = renderWithQuery(<UsersManager />);
    expect(await screen.findByText('Dr. Menon')).toBeInTheDocument();
    expect(screen.getByText('Read-Only Access')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Create User' })).not.toBeInTheDocument();
    unmountCoord();

    setActor(RoleCode.ADMIN);
    renderWithQuery(<UsersManager />);
    await user.click(await screen.findByRole('button', { name: 'Create User' }));

    expect(screen.getByRole('dialog')).toBeInTheDocument();
    expect(screen.getByLabelText('Administrator')).toBeInTheDocument();
    expect(screen.getByLabelText('Department Coordinator')).toBeInTheDocument();
    expect(screen.getByLabelText('Student')).toBeInTheDocument();
  });

  it('requires confirmation before closing an active semester in AcademicManager', async () => {
    const user = userEvent.setup();
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
      const url = String(input);
      if (url.includes('/semesters/sem-1/close') && init?.method === 'PATCH') {
        return jsonResponse({ id: 'sem-1', status: SemesterStatus.CLOSED });
      }
      if (url.includes('/semesters')) {
        return jsonResponse(
          [
            {
              id: 'sem-1',
              number: 5,
              name: 'Semester 5',
              status: SemesterStatus.ACTIVE,
              startDate: '2026-07-01T00:00:00.000Z',
              endDate: '2026-12-20T00:00:00.000Z',
              submissionDeadline: '2026-12-10T00:00:00.000Z',
              allowLateSubmissions: true,
              lateSubmissionUntil: '2026-12-15T00:00:00.000Z',
              closedAt: null,
              academicYear: { id: 'ay-1', label: '2026-2027' },
            },
          ],
          { page: 1, limit: 50, total: 1, totalPages: 1 },
        );
      }
      return jsonResponse([], { page: 1, limit: 50, total: 0, totalPages: 1 });
    });

    setActor(RoleCode.ADMIN);
    renderWithQuery(<AcademicManager />);

    expect(await screen.findByText('#5 — Semester 5')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Close' }));

    expect(screen.getByRole('alertdialog')).toHaveTextContent('Close Semester 5?');
    await user.click(screen.getByRole('button', { name: 'Close Semester' }));

    await waitFor(() => {
      expect(
        fetchSpy.mock.calls.some(
          ([url, init]) => url.toString().includes('/semesters/sem-1/close') && init?.method === 'PATCH',
        ),
      ).toBe(true);
    });
  });

  it('blocks bulk import commit on validation errors and allows all-or-nothing commit when valid', async () => {
    const user = userEvent.setup();
    let previewCallCount = 0;

    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url = String(input);
      if (url.endsWith('/students/bulk-import/preview')) {
        previewCallCount += 1;
        if (previewCallCount === 1) {
          return jsonResponse({
            totalRows: 1,
            validCount: 0,
            errorCount: 1,
            canCommit: false,
            errors: [{ rowNumber: 2, field: 'branchCode', message: 'Unknown branchCode "XYZ"' }],
            validRows: [],
          });
        }
        return jsonResponse({
          totalRows: 1,
          validCount: 1,
          errorCount: 0,
          canCommit: true,
          errors: [],
          validRows: [
            {
              rowNumber: 2,
              enrollmentNumber: '2026CSE101',
              fullName: 'Aarav Sharma',
              email: 'aarav@college.edu',
              admissionYear: 2026,
              branchCode: 'CSE',
              academicYearLabel: '2026-2027',
              sectionName: 'A',
              semesterNumber: 1,
            },
          ],
        });
      }
      if (url.endsWith('/students/bulk-import/commit')) {
        return jsonResponse({
          importedCount: 1,
          filename: 'roster.csv',
          activationEmailsSent: false,
        });
      }
      return jsonResponse({});
    });

    setActor(RoleCode.DEPARTMENT_COORDINATOR);
    renderWithQuery(<BulkImportView />);

    const fileInput = screen.getByLabelText('Select CSV or XLSX import file') as HTMLInputElement;
    const csvFile = new File(['enrollmentNumber,fullName\n'], 'roster.csv', { type: 'text/csv' });
    await user.upload(fileInput, csvFile);

    await user.click(screen.getByRole('button', { name: 'Run Dry-Run Preview' }));
    expect(await screen.findByText('Unknown branchCode "XYZ"')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Commit 0 Students' })).toBeDisabled();

    await user.click(screen.getByRole('button', { name: 'Run Dry-Run Preview' }));
    const commitBtn = await screen.findByRole('button', { name: 'Commit 1 Students' });
    expect(commitBtn).toBeEnabled();

    await user.click(commitBtn);
    expect(screen.getByRole('alertdialog')).toHaveTextContent('Commit bulk student import?');
    await user.click(screen.getByRole('button', { name: 'Commit Import' }));

    await waitFor(() => {
      expect(
        fetchSpy.mock.calls.some(([url]) => String(url).endsWith('/students/bulk-import/commit')),
      ).toBe(true);
    });
  });

  it('keeps Student read-only on StudentDetailView and allows Student contact edits in self profile', async () => {
    const user = userEvent.setup();

    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url = String(input);
      if (url.includes('/students/stu-1')) {
        return jsonResponse({
          id: 'stu-1',
          enrollmentNumber: '2026CSE001',
          rollNumber: '01',
          admissionYear: 2026,
          status: StudentStatus.ACTIVE,
          user: {
            id: 'u-stu',
            email: 'aarav@college.edu',
            fullName: 'Aarav Sharma',
            phone: '+91-9999999999',
            isActive: true,
          },
          enrollments: [
            {
              id: 'enr-1',
              status: EnrollmentStatus.ACTIVE,
              branch: {
                id: 'b-1',
                code: 'CSE',
                name: 'Computer Science',
                program: {
                  id: 'p-1',
                  code: 'BTECH',
                  name: 'B.Tech',
                  department: { id: 'd-1', code: 'CSE', name: 'CSE Dept' },
                },
              },
              academicYear: { id: 'ay-1', label: '2026-2027' },
              section: { id: 's-1', name: 'A' },
              semester: { id: 'sem-1', number: 1, name: 'Sem 1' },
            },
          ],
          statusHistory: [],
        });
      }
      if (url.includes('/students/me')) {
        return jsonResponse({
          id: 'stu-1',
          enrollmentNumber: '2026CSE001',
          admissionYear: 2026,
          status: StudentStatus.ACTIVE,
          user: {
            id: 'u-stu',
            email: 'aarav@college.edu',
            fullName: 'Aarav Sharma',
            phone: '+91-9999999999',
            avatarUrl: null,
            isActive: true,
          },
          enrollments: [],
        });
      }
      return jsonResponse([], { page: 1, limit: 50, total: 0, totalPages: 1 });
    });

    setActor(RoleCode.STUDENT);
    const { unmount } = renderWithQuery(<StudentDetailView studentId="stu-1" />);
    expect(await screen.findByText(/Aarav Sharma \(2026CSE001\)/)).toBeInTheDocument();
    expect(screen.getByText('Read-Only View')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Promote / Enroll' })).not.toBeInTheDocument();
    unmount();

    setActor(RoleCode.STUDENT, 'u-stu');
    renderWithQuery(<StudentSelfProfileSection />);
    expect(await screen.findByText('Enrollment #2026CSE001')).toBeInTheDocument();

    const avatarInput = screen.getByLabelText('Profile Photo URL');
    await user.type(avatarInput, 'not-a-url');
    await user.click(screen.getByRole('button', { name: 'Save Contact Info' }));
    expect(await screen.findByText('Enter a valid http(s) URL')).toBeInTheDocument();
  });
});
