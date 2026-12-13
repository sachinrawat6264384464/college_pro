import { Suspense } from 'react';
import { LoadingState } from '@/components/common/status-state';
import { AuthShell } from '@/components/layout/auth-shell';
import { LoginForm } from '@/features/auth/components/login-form';

export default function LoginPage() {
  return (
    <AuthShell
      title="Sign in to CampusCore"
      description="Use your institutional account credentials to access department records, achievements, and reviews."
    >
      <Suspense fallback={<LoadingState rows={3} />}>
        <LoginForm />
      </Suspense>
    </AuthShell>
  );
}
