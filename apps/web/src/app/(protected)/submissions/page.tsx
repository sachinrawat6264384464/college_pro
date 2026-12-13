import { RoleCode } from '@cms/shared';
import { ProtectedRoute } from '@/components/auth/protected-route';
import { MySubmissionsView } from '@/features/achievements/components/my-submissions-view';

export default function MySubmissionsPage() {
  return (
    <ProtectedRoute allowedRoles={[RoleCode.STUDENT]}>
      <MySubmissionsView />
    </ProtectedRoute>
  );
}
