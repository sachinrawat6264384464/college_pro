import { RoleCode } from '@cms/shared';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ReactNode } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ProtectedRoute } from '@/components/auth/protected-route';
import { ForgotPasswordForm } from '@/features/auth/components/forgot-password-form';
import { LoginForm } from '@/features/auth/components/login-form';
import { ResetPasswordForm } from '@/features/auth/components/reset-password-form';
import { SessionsCard } from '@/features/auth/components/security-settings';
import { useAuthStore } from '@/stores/auth-store';

const replaceMock = vi.fn();
let currentPathname = '/reviews';
let currentSearchParams = new URLSearchParams();

vi.mock('next/navigation', () => ({
  useRouter: () => ({
    replace: replaceMock,
    push: vi.fn(),
  }),
  usePathname: () => currentPathname,
  useSearchParams: () => currentSearchParams,
}));

function renderWithQuery(ui: ReactNode) {
  const client = new QueryClient({
    defaultOptions: {
      queries: { retry: false },
      mutations: { retry: false },
    },
  });
  return render(<QueryClientProvider client={client}>{ui}</QueryClientProvider>);
}

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

describe('Auth Forms & Route Protection', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    replaceMock.mockReset();
    window.localStorage.clear();
    currentPathname = '/reviews';
    currentSearchParams = new URLSearchParams();
    useAuthStore.getState().clearSession(null);
  });

  it('validates login inputs and authenticates via API without localStorage', async () => {
    const user = userEvent.setup();

    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      jsonResponse({
        success: true,
        data: {
          accessToken: 'jwt-in-memory-token',
          expiresIn: '15m',
          user: {
            id: 'stu-1',
            institutionId: 'inst-1',
            email: 'student@college.edu',
            fullName: 'Student One',
            phone: null,
            avatarUrl: null,
            roles: [RoleCode.STUDENT],
            lastLoginAt: null,
          },
        },
      }),
    );

    renderWithQuery(<LoginForm />);

    await user.click(screen.getByRole('button', { name: 'Sign in' }));
    expect(
      await screen.findByText('Enter a valid institutional email or enrollment number'),
    ).toBeInTheDocument();
    expect(screen.getByText('Password is required')).toBeInTheDocument();

    await user.type(screen.getByLabelText(/Institutional Email/i), 'student@college.edu');
    await user.type(screen.getByLabelText(/^Password/), 'StrongPass!1');
    await user.click(screen.getByRole('button', { name: 'Sign in' }));

    await waitFor(() => {
      expect(useAuthStore.getState().status).toBe('authenticated');
    });
    expect(useAuthStore.getState().accessToken).toBe('jwt-in-memory-token');
    expect(window.localStorage.length).toBe(0);
    expect(replaceMock).toHaveBeenCalledWith('/dashboard');
  });

  it('allows Student sign-in using Enrollment Number as username', async () => {
    const user = userEvent.setup();

    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      jsonResponse({
        success: true,
        data: {
          accessToken: 'jwt-enrollment-token',
          expiresIn: '15m',
          user: {
            id: 'stu-1',
            institutionId: 'inst-1',
            email: 'student@college.edu',
            fullName: 'Student One',
            phone: null,
            avatarUrl: null,
            roles: [RoleCode.STUDENT],
            lastLoginAt: null,
          },
        },
      }),
    );

    renderWithQuery(<LoginForm />);
    await user.type(screen.getByLabelText(/Institutional Email/i), '2026IT1001');
    await user.type(screen.getByLabelText(/^Password/), 'Cms@74kM2pQx');
    await user.click(screen.getByRole('button', { name: 'Sign in' }));

    await waitFor(() => {
      expect(useAuthStore.getState().status).toBe('authenticated');
    });
    expect(replaceMock).toHaveBeenCalledWith('/dashboard');
  });

  it('remembers email safely without storing passwords or tokens when opt-in checkbox is enabled', async () => {
    const user = userEvent.setup();

    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      jsonResponse({
        success: true,
        data: {
          accessToken: 'jwt-in-memory-token',
          expiresIn: '15m',
          user: {
            id: 'stu-1',
            institutionId: 'inst-1',
            email: 'student@college.edu',
            fullName: 'Student One',
            phone: null,
            avatarUrl: null,
            roles: [RoleCode.STUDENT],
            lastLoginAt: null,
          },
        },
      }),
    );

    const { unmount } = renderWithQuery(<LoginForm />);
    await user.type(screen.getByLabelText(/Institutional Email/), 'student@college.edu');
    await user.type(screen.getByLabelText(/^Password/), 'StrongPass!1');
    await user.click(screen.getByLabelText(/Save email & password in browser/i));
    await user.click(screen.getByRole('button', { name: 'Sign in' }));

    await waitFor(() => {
      expect(useAuthStore.getState().status).toBe('authenticated');
    });

    expect(window.localStorage.getItem('cms_remembered_email')).toBe('student@college.edu');
    expect(JSON.stringify(window.localStorage)).not.toContain('StrongPass!1');
    expect(JSON.stringify(window.localStorage)).not.toContain('jwt-in-memory-token');

    unmount();
    useAuthStore.getState().clearSession(null);
    renderWithQuery(<LoginForm />);
    expect(screen.getByLabelText(/Institutional Email/)).toHaveValue('student@college.edu');
    expect(screen.getByLabelText(/Save email & password in browser/i)).toBeChecked();
  });

  it('handles forgot-password enumeration-safe feedback and reset-password strong validation', async () => {
    const user = userEvent.setup();

    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      jsonResponse({
        success: true,
        data: {
          message:
            'If an account exists for that email address, password reset instructions have been sent.',
        },
      }),
    );

    renderWithQuery(<ForgotPasswordForm />);
    await user.type(screen.getByLabelText(/Institutional Email/), 'nobody@college.edu');
    await user.click(screen.getByRole('button', { name: 'Send reset instructions' }));

    expect(
      await screen.findByText(/If an account exists for that email address/),
    ).toBeInTheDocument();

    currentSearchParams = new URLSearchParams('token=valid-reset-token-1234567890');
    renderWithQuery(<ResetPasswordForm />);

    await user.type(screen.getByLabelText(/^New Password/), 'weak');
    await user.type(screen.getByLabelText(/Confirm New Password/), 'weak');
    await user.click(screen.getByRole('button', { name: 'Reset password' }));

    expect(
      await screen.findByText('Password must be at least 8 characters'),
    ).toBeInTheDocument();
  });

  it('enforces authentication redirect and role restriction in ProtectedRoute', async () => {
    useAuthStore.getState().clearSession('Session expired');

    const { rerender } = render(
      <ProtectedRoute allowedRoles={[RoleCode.DEPARTMENT_COORDINATOR]}>
        <div>Protected Review Screen</div>
      </ProtectedRoute>,
    );

    await waitFor(() => {
      expect(replaceMock).toHaveBeenCalledWith('/login?next=%2Freviews&reason=expired');
    });

    act(() => {
      useAuthStore.getState().setAuthenticated('token-student', {
        id: 'stu-1',
        institutionId: 'inst-1',
        email: 'student@college.edu',
        fullName: 'Student One',
        phone: null,
        avatarUrl: null,
        roles: [RoleCode.STUDENT],
        lastLoginAt: null,
      });
    });

    rerender(
      <ProtectedRoute allowedRoles={[RoleCode.DEPARTMENT_COORDINATOR]}>
        <div>Protected Review Screen</div>
      </ProtectedRoute>,
    );

    expect(screen.getByRole('alert')).toHaveTextContent('Access Restricted');
    expect(screen.queryByText('Protected Review Screen')).not.toBeInTheDocument();

    act(() => {
      useAuthStore.getState().setAuthenticated('token-coord', {
        id: 'coord-1',
        institutionId: 'inst-1',
        email: 'coord@college.edu',
        fullName: 'Coordinator One',
        phone: null,
        avatarUrl: null,
        roles: [RoleCode.DEPARTMENT_COORDINATOR],
        lastLoginAt: null,
      });
    });

    rerender(
      <ProtectedRoute allowedRoles={[RoleCode.DEPARTMENT_COORDINATOR]}>
        <div>Protected Review Screen</div>
      </ProtectedRoute>,
    );

    expect(screen.getByText('Protected Review Screen')).toBeInTheDocument();
  });

  it('lists active sessions and requires confirmation before revoking a session', async () => {
    const user = userEvent.setup();
    useAuthStore.getState().setAuthenticated('token-admin', {
      id: 'admin-1',
      institutionId: 'inst-1',
      email: 'admin@college.edu',
      fullName: 'Admin One',
      phone: null,
      avatarUrl: null,
      roles: [RoleCode.DEPARTMENT_COORDINATOR],
      lastLoginAt: null,
    });

    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
      const url = String(input);
      if (url.endsWith('/auth/sessions') && (!init?.method || init.method === 'GET')) {
        return jsonResponse({
          success: true,
          data: [
            {
              id: 'sess-1',
              ipAddress: '127.0.0.1',
              userAgent: 'Chrome Desktop',
              expiresAt: new Date(Date.now() + 3_600_000).toISOString(),
              revokedAt: null,
              createdAt: new Date().toISOString(),
              updatedAt: new Date().toISOString(),
              isCurrent: true,
            },
          ],
        });
      }
      if (url.endsWith('/auth/sessions/sess-1') && init?.method === 'DELETE') {
        return jsonResponse({ success: true, data: { message: 'Session revoked' } });
      }
      return jsonResponse({ success: true, data: [] });
    });

    renderWithQuery(<SessionsCard />);

    expect(await screen.findByText('Chrome Desktop')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Revoke' }));
    expect(screen.getByRole('alertdialog')).toHaveTextContent('Revoke this session?');

    await user.click(screen.getByRole('button', { name: 'Revoke Session' }));
    await waitFor(() => {
      const deleteCall = fetchSpy.mock.calls.find(
        ([url, init]) => String(url).endsWith('/auth/sessions/sess-1') && init?.method === 'DELETE',
      );
      expect(deleteCall).toBeDefined();
    });
  });
});
