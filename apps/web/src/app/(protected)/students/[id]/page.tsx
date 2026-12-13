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
      allowedRoles={[
        RoleCode.SUPER_ADMIN,
        RoleCode.COLLEGE_ADMIN,
        RoleCode.HOD,
        RoleCode.DEPARTMENT_COORDINATOR,
        RoleCode.FACULTY,
        RoleCode.AUDITOR,
      ]}
    >
      <StudentDetailView studentId={id} />
    </ProtectedRoute>
  );
}
