import { RoleCode } from '@cms/shared';
import { ProtectedRoute } from '@/components/auth/protected-route';
import { DepartmentsManager } from '@/features/core/components/departments-manager';

export default function DepartmentsPage() {
  return (
    <ProtectedRoute
      allowedRoles={[RoleCode.ADMIN]}
    >
      <DepartmentsManager />
    </ProtectedRoute>
  );
}
