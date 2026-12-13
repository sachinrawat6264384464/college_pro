import { RoleCode } from '@cms/shared';
import { ProtectedRoute } from '@/components/auth/protected-route';
import { AuditLogsView } from '@/features/audit/components/audit-logs-view';

export default function AuditPage() {
  return (
    <ProtectedRoute
      allowedRoles={[RoleCode.SUPER_ADMIN, RoleCode.COLLEGE_ADMIN, RoleCode.AUDITOR]}
    >
      <AuditLogsView />
    </ProtectedRoute>
  );
}
