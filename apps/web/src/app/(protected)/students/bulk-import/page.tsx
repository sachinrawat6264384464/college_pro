import { RoleCode } from '@cms/shared';
import { ProtectedRoute } from '@/components/auth/protected-route';
import { BulkImportView } from '@/features/core/components/bulk-import-view';

export default function BulkImportPage() {
  return (
    <ProtectedRoute allowedRoles={[RoleCode.ADMIN, RoleCode.DEPARTMENT_COORDINATOR]}>
      <BulkImportView />
    </ProtectedRoute>
  );
}
