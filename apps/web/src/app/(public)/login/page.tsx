'use client';

import { Suspense, useState } from 'react';
import { LoadingState } from '@/components/common/status-state';
import { AuthShell, type LiquidSweepDirection } from '@/components/layout/auth-shell';
import { LoginForm } from '@/features/auth/components/login-form';

export default function LoginPage() {
  const [isSurging, setIsSurging] = useState(false);
  const [sweepDirection, setSweepDirection] = useState<LiquidSweepDirection>(null);

  const handleSignInSuccessSweep = () =>
    new Promise<void>((resolve) => {
      setSweepDirection('to-left');
      setTimeout(resolve, 1080);
    });

  return (
    <AuthShell
      title="Sign in."
      description="Let's get you started with your institutional workspace."
      liquidSide="right"
      heroTitle={'Hello,\nscholar.'}
      heroSubtitle="Your campus achievements start here."
      isSurging={isSurging}
      sweepDirection={sweepDirection}
      sweepMode="flood"
      footer="College Management System • Enterprise Edition"
    >
      <Suspense fallback={<LoadingState rows={3} />}>
        <LoginForm
          onSignInPendingChange={setIsSurging}
          onSignInSuccessSweep={handleSignInSuccessSweep}
        />
      </Suspense>
    </AuthShell>
  );
}
