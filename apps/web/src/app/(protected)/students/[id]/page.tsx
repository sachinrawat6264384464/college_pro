import { RoleCode } from '@cms/shared';
import { ProtectedRoute } from '@/components/auth/protected-route';
import { StudentDetailView } from '@/features/core/components/student-detail-view';

export default async function StudentDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;

  return (
    <ProtectedRoute
      allowedRoles={[RoleCode.ADMIN, RoleCode.DEPARTMENT_COORDINATOR]}
    >
      <StudentDetailView studentId={id} />
    </ProtectedRoute>
  );
}
