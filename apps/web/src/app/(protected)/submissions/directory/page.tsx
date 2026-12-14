import { RoleCode } from '@cms/shared';
import { ProtectedRoute } from '@/components/auth/protected-route';
import { SubmissionDirectoryView } from '@/features/achievements/components/submission-directory-view';

export default function SubmissionsDirectoryPage() {
  return (
    <ProtectedRoute
      allowedRoles={[RoleCode.ADMIN, RoleCode.DEPARTMENT_COORDINATOR]}
    >
      <SubmissionDirectoryView />
    </ProtectedRoute>
  );
}
