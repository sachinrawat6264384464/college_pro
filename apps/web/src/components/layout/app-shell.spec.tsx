import { RoleCode } from '@cms/shared';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { filterNavigationForRoles } from '@/lib/navigation';
import { AppShell } from './app-shell';

describe('AppShell & Role Navigation', () => {
  it('filters navigation strictly by Admin, Department Coordinator, and Student roles', () => {
    const studentLabels = filterNavigationForRoles([RoleCode.STUDENT]).flatMap((section) =>
      section.items.map((item) => item.label),
    );
    expect(studentLabels).toContain('My Achievements');
    expect(studentLabels).not.toContain('User Directory');
    expect(studentLabels).not.toContain('Departments');
    expect(studentLabels).not.toContain('Coordinators');
    expect(studentLabels).not.toContain('Review Queue');
    expect(studentLabels).not.toContain('Reports & Exports');
    expect(studentLabels).not.toContain('Audit & Security');

    const coordLabels = filterNavigationForRoles([RoleCode.DEPARTMENT_COORDINATOR]).flatMap(
      (section) => section.items.map((item) => item.label),
    );
    expect(coordLabels).not.toContain('User Directory');
    expect(coordLabels).not.toContain('Departments');
    expect(coordLabels).not.toContain('Coordinators');
    expect(coordLabels).not.toContain('Audit & Security');
    expect(coordLabels).toContain('Academic Structure');
    expect(coordLabels).toContain('Students');
    expect(coordLabels).toContain('Student Credentials');
    expect(coordLabels).toContain('Submissions');
    expect(coordLabels).toContain('Review Queue');
    expect(coordLabels).toContain('Reports & Exports');
    expect(coordLabels).toContain('Announcements');
    expect(coordLabels).not.toContain('My Achievements');

    const adminLabels = filterNavigationForRoles([RoleCode.ADMIN]).flatMap((section) =>
      section.items.map((item) => item.label),
    );
    expect(adminLabels).toContain('User Directory');
    expect(adminLabels).toContain('Departments');
    expect(adminLabels).toContain('Academic Structure');
    expect(adminLabels).toContain('Coordinators');
    expect(adminLabels).toContain('Students');
    expect(adminLabels).toContain('Submissions');
    expect(adminLabels).toContain('Review Queue');
    expect(adminLabels).toContain('Reports & Exports');
    expect(adminLabels).toContain('Announcements');
    expect(adminLabels).toContain('Audit & Security');
    expect(adminLabels).not.toContain('My Achievements');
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
          roles: [RoleCode.ADMIN],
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
    expect(screen.getByText('Administrator')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Notifications (7 unread)' })).toBeInTheDocument();

    const nav = screen.getByRole('navigation', { name: 'Primary navigation' });
    expect(within(nav).getByRole('link', { name: 'Review Queue' })).toHaveAttribute(
      'aria-current',
      'page',
    );
    expect(within(nav).getByRole('link', { name: 'User Directory' })).toHaveAttribute(
      'href',
      '/users',
    );
    expect(within(nav).getByRole('link', { name: 'Departments' })).toHaveAttribute(
      'href',
      '/departments',
    );
    expect(within(nav).getByRole('link', { name: 'Audit & Security' })).toHaveAttribute(
      'href',
      '/audit',
    );

    await user.click(screen.getByRole('button', { name: /Dr\. Priya Nair/i }));
    await user.click(screen.getByRole('menuitem', { name: 'Sign out' }));
    expect(onSignOut).toHaveBeenCalledTimes(1);
  });
});
