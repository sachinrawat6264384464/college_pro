import { RoleCode } from '@cms/shared';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { filterNavigationForRoles } from '@/lib/navigation';
import { AppShell } from './app-shell';

describe('AppShell & Role Navigation', () => {
  it('filters navigation strictly to permitted backend roles', () => {
    const studentLabels = filterNavigationForRoles([RoleCode.STUDENT]).flatMap((section) =>
      section.items.map((item) => item.label),
    );
    expect(studentLabels).toContain('My Achievements');
    expect(studentLabels).not.toContain('User Directory');
    expect(studentLabels).not.toContain('Review Queue');
    expect(studentLabels).not.toContain('Reports & Exports');
    expect(studentLabels).not.toContain('Audit & Security');

    const facultyLabels = filterNavigationForRoles([RoleCode.FACULTY]).flatMap((section) =>
      section.items.map((item) => item.label),
    );
    expect(facultyLabels).toContain('Students');
    expect(facultyLabels).toContain('Submissions');
    expect(facultyLabels).not.toContain('Review Queue');
    expect(facultyLabels).not.toContain('Reports & Exports');
    expect(facultyLabels).not.toContain('Audit & Security');

    const auditorLabels = filterNavigationForRoles([RoleCode.AUDITOR]).flatMap((section) =>
      section.items.map((item) => item.label),
    );
    expect(auditorLabels).toContain('Audit & Security');
    expect(auditorLabels).toContain('Review Queue');
    expect(auditorLabels).toContain('Reports & Exports');
    expect(auditorLabels).not.toContain('My Achievements');
  });

  it('renders AppShell with skip link, unread count badge, and user menu actions', async () => {
    const user = userEvent.setup();
    const onSignOut = vi.fn();

    render(
      <AppShell
        pathname="/reviews"
        unreadNotificationsCount={7}
        onSignOut={onSignOut}
        user={{
          fullName: 'Dr. Priya Nair',
          email: 'priya.nair@college.edu',
          roles: [RoleCode.DEPARTMENT_COORDINATOR],
          institutionName: 'National Institute of Technology',
        }}
      >
        <div>Review queue workspace</div>
      </AppShell>,
    );

    expect(screen.getByRole('link', { name: 'Skip to main content' })).toHaveAttribute(
      'href',
      '#main-content',
    );
    expect(screen.getByText('National Institute of Technology')).toBeInTheDocument();
    expect(screen.getByText('Department Coordinator')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Notifications (7 unread)' })).toBeInTheDocument();

    const nav = screen.getByRole('navigation', { name: 'Primary navigation' });
    expect(within(nav).getByRole('link', { name: 'Review Queue' })).toHaveAttribute(
      'aria-current',
      'page',
    );
    expect(within(nav).queryByRole('link', { name: 'User Directory' })).not.toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /Dr\. Priya Nair/i }));
    await user.click(screen.getByRole('menuitem', { name: 'Sign out' }));
    expect(onSignOut).toHaveBeenCalledTimes(1);
  });
});
