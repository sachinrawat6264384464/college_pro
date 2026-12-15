import { RoleCode } from '@cms/shared';
import { ProtectedRoute } from '@/components/auth/protected-route';
import { StudentCredentialsManager } from '@/features/core/components/student-credentials-manager';

export default function StudentCredentialsPage() {
  return (
    <ProtectedRoute allowedRoles={[RoleCode.ADMIN, RoleCode.DEPARTMENT_COORDINATOR]}>
      <StudentCredentialsManager />
    </ProtectedRoute>
  );
}
