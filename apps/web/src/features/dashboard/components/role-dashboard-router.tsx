'use client';

import { RoleCode } from '@cms/shared';
import { ForbiddenView } from '@/components/auth/protected-route';
import { resolvePrimaryDashboardRole } from '@/features/dashboard/api';
import { AdminDashboard } from '@/features/dashboard/components/admin-dashboard';
import { CoordinatorDashboard } from '@/features/dashboard/components/coordinator-dashboard';
import { StudentDashboard } from '@/features/dashboard/components/student-dashboard';
import { useAuthStore } from '@/stores/auth-store';

export function RoleDashboardRouter() {
  const user = useAuthStore((state) => state.user);

  if (!user || user.roles.length === 0) {
    return (
      <ForbiddenView
        title="No Active Roles Assigned"
        description="Your account currently has no active role assignments. Contact an administrator."
      />
    );
  }

  const primaryRole = resolvePrimaryDashboardRole(user.roles);

  switch (primaryRole) {
    case RoleCode.ADMIN:
      return <AdminDashboard fullName={user.fullName} isSuperAdmin />;
    case RoleCode.DEPARTMENT_COORDINATOR:
      return <CoordinatorDashboard userId={user.id} fullName={user.fullName} />;
    case RoleCode.STUDENT:
      return <StudentDashboard userId={user.id} fullName={user.fullName} />;
    default:
      return <ForbiddenView />;
  }
}
