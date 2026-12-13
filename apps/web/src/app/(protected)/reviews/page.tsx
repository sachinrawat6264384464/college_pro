import { RoleCode } from '@cms/shared';
import { ProtectedRoute } from '@/components/auth/protected-route';
import { ReviewQueueView } from '@/features/reviews/components/review-queue-view';

export default function ReviewsQueuePage() {
  return (
    <ProtectedRoute
      allowedRoles={[
        RoleCode.SUPER_ADMIN,
        RoleCode.COLLEGE_ADMIN,
        RoleCode.HOD,
        RoleCode.DEPARTMENT_COORDINATOR,
        RoleCode.AUDITOR,
      ]}
    >
      <ReviewQueueView />
    </ProtectedRoute>
  );
}
