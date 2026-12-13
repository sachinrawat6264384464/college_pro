import { RoleCode } from '@cms/shared';
import { ProtectedRoute } from '@/components/auth/protected-route';
import { CoordinatorsManager } from '@/features/core/components/coordinators-manager';

export default function CoordinatorsPage() {
  return (
    <ProtectedRoute
      allowedRoles={[
        RoleCode.SUPER_ADMIN,
        RoleCode.COLLEGE_ADMIN,
        RoleCode.HOD,
        RoleCode.DEPARTMENT_COORDINATOR,
        RoleCode.AUDITOR,
      ]}
    >
      <CoordinatorsManager />
    </ProtectedRoute>
  );
}
