import { Suspense } from 'react';
import { LoadingState } from '@/components/common/status-state';
import { AuthShell } from '@/components/layout/auth-shell';
import { LoginForm } from '@/features/auth/components/login-form';

export default function LoginPage() {
  return (
    <AuthShell
      title="Sign in."
      description="Let's get you started with your institutional workspace."
      liquidSide="right"
      heroTitle={'Hello,\nscholar.'}
      heroSubtitle="Your campus achievements start here."
      footer="College Management System • Enterprise Edition"
    >
      <Suspense fallback={<LoadingState rows={3} />}>
        <LoginForm />
      </Suspense>
    </AuthShell>
  );
}
