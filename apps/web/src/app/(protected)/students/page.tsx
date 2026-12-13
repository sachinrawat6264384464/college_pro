import { RoleCode } from '@cms/shared';
import { ProtectedRoute } from '@/components/auth/protected-route';
import { StudentsManager } from '@/features/core/components/students-manager';

export default function StudentsPage() {
  return (
    <ProtectedRoute
      allowedRoles={[
        RoleCode.SUPER_ADMIN,
        RoleCode.COLLEGE_ADMIN,
        RoleCode.HOD,
        RoleCode.DEPARTMENT_COORDINATOR,
        RoleCode.FACULTY,
        RoleCode.AUDITOR,
      ]}
    >
      <StudentsManager />
    </ProtectedRoute>
  );
}
