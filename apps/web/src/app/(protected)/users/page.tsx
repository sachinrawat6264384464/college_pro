import { RoleCode } from '@cms/shared';
import { ProtectedRoute } from '@/components/auth/protected-route';
import { UsersManager } from '@/features/core/components/users-manager';

export default function UsersPage() {
  return (
    <ProtectedRoute
      allowedRoles={[RoleCode.DEPARTMENT_COORDINATOR]}
    >
      <UsersManager />
    </ProtectedRoute>
  );
}
