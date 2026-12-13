import { Suspense } from 'react';
import { LoadingState } from '@/components/common/status-state';
import { AuthShell } from '@/components/layout/auth-shell';
import { ResetPasswordForm } from '@/features/auth/components/reset-password-form';

export default function ResetPasswordPage() {
  return (
    <AuthShell
      title="Set password."
      description="Create a strong new password using your single-use token."
      liquidSide="left"
      heroTitle={'Almost\nthere.'}
      heroSubtitle="Secure your institutional session with Argon2 protection."
      footer="College Management System • Enterprise Edition"
    >
      <Suspense fallback={<LoadingState rows={3} />}>
        <ResetPasswordForm />
      </Suspense>
    </AuthShell>
  );
}
