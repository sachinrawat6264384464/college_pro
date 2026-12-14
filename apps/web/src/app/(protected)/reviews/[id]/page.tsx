import { RoleCode } from '@cms/shared';
import { ProtectedRoute } from '@/components/auth/protected-route';
import { ReviewDetailView } from '@/features/reviews/components/review-detail-view';

export default async function ReviewDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;

  return (
    <ProtectedRoute
      allowedRoles={[RoleCode.ADMIN, RoleCode.DEPARTMENT_COORDINATOR]}
    >
      <ReviewDetailView submissionId={id} />
    </ProtectedRoute>
  );
}
