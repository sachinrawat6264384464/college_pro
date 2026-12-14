import { RoleCode } from '@cms/shared';
import { ProtectedRoute } from '@/components/auth/protected-route';
import { StudentsManager } from '@/features/core/components/students-manager';

export default function StudentsPage() {
  return (
    <ProtectedRoute
      allowedRoles={[RoleCode.ADMIN, RoleCode.DEPARTMENT_COORDINATOR]}
    >
      <StudentsManager />
    </ProtectedRoute>
  );
}
