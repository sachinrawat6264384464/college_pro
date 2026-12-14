import {
  AnnouncementStatus,
  NotificationPriority,
  NotificationType,
  RoleCode,
} from '@cms/shared';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ReactNode } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { AnnouncementDetailView } from '@/features/notifications/components/announcement-detail-view';
import { AnnouncementsView } from '@/features/notifications/components/announcements-view';
import {
  NotificationBellMenu,
  resolveNotificationHref,
} from '@/features/notifications/components/notification-bell-menu';
import { NotificationCenterView } from '@/features/notifications/components/notification-center-view';
import { NotificationPreferencesCard } from '@/features/notifications/components/notification-preferences-card';
import { useAuthStore } from '@/stores/auth-store';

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

describe('Notifications, Preferences & Announcements Screens', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    useAuthStore.getState().clearSession(null);
  });

  it('renders NotificationBellMenu, loads notifications on open, and resolves role deep links', async () => {
    const user = userEvent.setup();

    expect(
      resolveNotificationHref(
        { entityType: 'AchievementSubmission', entityId: 'sub-9' },
        [RoleCode.STUDENT],
      ),
    ).toBe('/submissions/sub-9');
    expect(
      resolveNotificationHref(
        { entityType: 'AchievementSubmission', entityId: 'sub-9' },
        [RoleCode.DEPARTMENT_COORDINATOR],
      ),
    ).toBe('/reviews/sub-9');

    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
      const url = String(input);
      if (url.includes('/notifications/read-all') && init?.method === 'PATCH') {
        return jsonResponse({ updatedCount: 1 });
      }
      if (url.includes('/notifications?')) {
        return jsonResponse(
          [
            {
              id: 'nr-1',
              notificationId: 'n-1',
              type: NotificationType.ACHIEVEMENT_APPROVED,
              priority: NotificationPriority.HIGH,
              title: 'Achievement Approved',
              message: 'Your IEEE Robotics submission was approved.',
              entityType: 'AchievementSubmission',
              entityId: 'sub-9',
              expiresAt: null,
              isRead: false,
              readAt: null,
              archivedAt: null,
              createdAt: new Date().toISOString(),
            },
          ],
          { page: 1, limit: 6, total: 1, totalPages: 1 },
        );
      }
      return jsonResponse({});
    });

    setActor(RoleCode.STUDENT);
    renderWithQuery(<NotificationBellMenu unreadCount={5} />);

    await user.click(screen.getByRole('button', { name: 'Notifications (5 unread)' }));
    expect(await screen.findByText('Achievement Approved')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Mark all read' }));
    await waitFor(() => {
      expect(
        fetchSpy.mock.calls.some(([url]) => String(url).includes('/notifications/read-all')),
      ).toBe(true);
    });
  });

  it('displays mandatory policy guidance in NotificationCenter and toggles preferences safely', async () => {
    const user = userEvent.setup();

    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
      const url = String(input);
      if (url.endsWith('/notification-preferences/me') && init?.method === 'PATCH') {
        return jsonResponse({
          inAppEnabled: false,
          emailEnabled: true,
          announcementEmailEnabled: true,
          deadlineRemindersEnabled: true,
        });
      }
      if (url.endsWith('/notification-preferences/me')) {
        return jsonResponse({
          inAppEnabled: true,
          emailEnabled: true,
          announcementEmailEnabled: true,
          deadlineRemindersEnabled: true,
        });
      }
      if (url.includes('/notifications')) {
        return jsonResponse([], { page: 1, limit: 10, total: 0, totalPages: 1 });
      }
      return jsonResponse({});
    });

    setActor(RoleCode.STUDENT);
    const { unmount } = renderWithQuery(<NotificationCenterView />);
    expect(await screen.findByText(/Mandatory workflow decisions/i)).toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: 'Dispatch Deadline Reminders' }),
    ).not.toBeInTheDocument();
    unmount();

    renderWithQuery(<NotificationPreferencesCard />);
    const inAppSwitch = await screen.findByRole('switch', {
      name: /Optional In-App Notifications/i,
    });
    await user.click(inAppSwitch);

    await waitFor(() => {
      expect(
        fetchSpy.mock.calls.some(
          ([url, init]) =>
            String(url).endsWith('/notification-preferences/me') && init?.method === 'PATCH',
        ),
      ).toBe(true);
    });
  });

  it('enforces HOD department-only audience scope and blocks Coordinators from managing announcements', async () => {
    const user = userEvent.setup();

    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
      const url = String(input);
      if (url.includes('/departments')) {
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
            {
              id: 'dept-cse',
              code: 'CSE',
              name: 'Computer Science',
              isActive: true,
              campus: { id: 'c1', code: 'MAIN', name: 'Main' },
              hod: { id: 'hod-cse', fullName: 'Dr. Rao', email: 'rao@college.edu' },
            },
          ],
          { page: 1, limit: 100, total: 2, totalPages: 1 },
        );
      }
      if (url.endsWith('/announcements/ann-1/read') && init?.method === 'POST') {
        return jsonResponse({
          announcementId: 'ann-1',
          isRead: true,
          readAt: new Date().toISOString(),
        });
      }
      if (url.endsWith('/announcements/ann-1')) {
        return jsonResponse({
          id: 'ann-1',
          title: 'ECE Lab Viva Schedule',
          content: 'Lab evaluation begins next week.',
          category: 'ACADEMIC',
          priority: NotificationPriority.HIGH,
          status: AnnouncementStatus.PUBLISHED,
          departmentId: 'dept-ece',
          targetRoles: [RoleCode.STUDENT],
          startsAt: null,
          publishedAt: new Date().toISOString(),
          expiresAt: null,
          archivedAt: null,
          createdAt: new Date().toISOString(),
          isRead: false,
          readAt: null,
          department: { id: 'dept-ece', code: 'ECE', name: 'Electronics' },
          createdByUser: { id: 'hod-ece', fullName: 'Dr. Iyer', email: 'iyer@college.edu' },
        });
      }
      if (url.includes('/announcements')) {
        return jsonResponse([], { page: 1, limit: 10, total: 0, totalPages: 1 });
      }
      return jsonResponse({});
    });

    // Coordinator sees read-only announcements view (cannot create or manage announcements)
    setActor(RoleCode.DEPARTMENT_COORDINATOR, 'coord-1');
    const { unmount: unmountCoord } = renderWithQuery(<AnnouncementsView />);
    await waitFor(() => {
      expect(screen.getByText('Announcements')).toBeInTheDocument();
    });
    expect(screen.queryByRole('button', { name: 'New Announcement' })).not.toBeInTheDocument();
    unmountCoord();

    // Admin can manage both Institution-Wide and department announcements
    setActor(RoleCode.ADMIN, 'admin-1');
    const { unmount } = renderWithQuery(<AnnouncementsView />);
    await user.click(await screen.findByRole('button', { name: 'New Announcement' }));

    await user.click(screen.getByRole('combobox', { name: /Department Scope/i }));
    expect(await screen.findByRole('option', { name: 'Institution-Wide' })).toBeInTheDocument();
    expect(await screen.findByRole('option', { name: 'ECE — Electronics' })).toBeInTheDocument();
    expect(await screen.findByRole('option', { name: 'CSE — Computer Science' })).toBeInTheDocument();
    unmount();

    // Student cannot manage announcements
    setActor(RoleCode.STUDENT, 'stu-view');
    const { unmount: unmountStu } = renderWithQuery(<AnnouncementsView />);
    await waitFor(() => {
      expect(screen.getByText('Announcements')).toBeInTheDocument();
    });
    expect(screen.queryByRole('button', { name: 'New Announcement' })).not.toBeInTheDocument();
    expect(screen.queryByRole('tab', { name: 'Manage Announcements' })).not.toBeInTheDocument();
    unmountStu();

    // Opening unread published announcement detail marks it read automatically
    setActor(RoleCode.STUDENT, 'stu-1');
    renderWithQuery(<AnnouncementDetailView announcementId="ann-1" />);
    expect(await screen.findByText('ECE Lab Viva Schedule')).toBeInTheDocument();
    await waitFor(() => {
      expect(
        fetchSpy.mock.calls.some(
          ([url, init]) => String(url).endsWith('/announcements/ann-1/read') && init?.method === 'POST',
        ),
      ).toBe(true);
    });
  });
});
