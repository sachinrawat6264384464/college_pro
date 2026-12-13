import { Suspense } from 'react';
import { LoadingState } from '@/components/common/status-state';
import { AuthShell } from '@/components/layout/auth-shell';
import { ResetPasswordForm } from '@/features/auth/components/reset-password-form';

export default function ResetPasswordPage() {
  return (
    <AuthShell
      title="Reset Password"
      description="Set a strong new password using the single-use reset token from your email."
    >
      <Suspense fallback={<LoadingState rows={3} />}>
        <ResetPasswordForm />
      </Suspense>
    </AuthShell>
  );
}
