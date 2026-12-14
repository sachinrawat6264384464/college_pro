import { RoleCode } from '@cms/shared';
import { ProtectedRoute } from '@/components/auth/protected-route';
import { ReportsWorkspace } from '@/features/reports/components/reports-workspace';

const REPORT_READ_ROLES = [RoleCode.ADMIN, RoleCode.DEPARTMENT_COORDINATOR] as const;

export default function ReportsPage() {
  return (
    <ProtectedRoute allowedRoles={[...REPORT_READ_ROLES]}>
      <ReportsWorkspace />
    </ProtectedRoute>
  );
}
