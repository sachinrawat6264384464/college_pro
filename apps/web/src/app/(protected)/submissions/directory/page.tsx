import { RoleCode } from '@cms/shared';
import { ProtectedRoute } from '@/components/auth/protected-route';
import { SubmissionDirectoryView } from '@/features/achievements/components/submission-directory-view';

export default function SubmissionsDirectoryPage() {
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
      <SubmissionDirectoryView />
    </ProtectedRoute>
  );
}
