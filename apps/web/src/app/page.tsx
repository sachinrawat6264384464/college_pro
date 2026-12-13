'use client';

import { Suspense, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { ArrowRight } from 'lucide-react';
import { LoadingState } from '@/components/common/status-state';
import { AuthShell, type LiquidSweepDirection } from '@/components/layout/auth-shell';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { ForgotPasswordForm } from '@/features/auth/components/forgot-password-form';
import { LoginForm } from '@/features/auth/components/login-form';
import { useAuthStore } from '@/stores/auth-store';

export default function HomePage() {
  const status = useAuthStore((state) => state.status);
  const user = useAuthStore((state) => state.user);
  const [mode, setMode] = useState<'login' | 'forgot'>('login');
  const [isSurging, setIsSurging] = useState(false);
  const [sweepDirection, setSweepDirection] = useState<LiquidSweepDirection>(null);
  const [sweepMode, setSweepMode] = useState<'flip' | 'flood'>('flip');
  const sweepTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const swapTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => {
      if (sweepTimerRef.current) clearTimeout(sweepTimerRef.current);
      if (swapTimerRef.current) clearTimeout(swapTimerRef.current);
    };
  }, []);

  const triggerLiquidMode = (nextMode: 'login' | 'forgot') => {
    if (nextMode === mode) return;
    if (sweepTimerRef.current) clearTimeout(sweepTimerRef.current);
    if (swapTimerRef.current) clearTimeout(swapTimerRef.current);

    setSweepMode('flip');
    setSweepDirection(nextMode === 'forgot' ? 'to-left' : 'to-right');
    swapTimerRef.current = setTimeout(() => {
      setMode(nextMode);
    }, 625);
    sweepTimerRef.current = setTimeout(() => {
      setSweepDirection(null);
    }, 1220);
  };

  const handleSignInSuccessSweep = () =>
    new Promise<void>((resolve) => {
      setSweepMode('flood');
      setSweepDirection('to-left');
      setTimeout(resolve, 1080);
    });

  if (status === 'authenticated' && user && sweepDirection !== 'to-left') {
    return (
      <AuthShell
        title="Welcome back."
        description={`Signed in as ${user.fullName} (${user.email}). Continue to your role workspace.`}
        liquidSide="right"
        heroTitle={'Hello,\nscholar.'}
        heroSubtitle="Multi-department achievements, verified."
        footer="College Management System • Enterprise Edition"
      >
        <div className="space-y-4">
          <div className="flex flex-wrap items-center gap-2">
            <Badge variant="info">RBAC &amp; Scope Verified</Badge>
            <Badge variant="outline">HTTP-Only Session Security</Badge>
          </div>
          <Button asChild className="h-11 w-full rounded-[12px] bg-[#16171a] text-white hover:bg-[#27292e]">
            <Link href="/dashboard">
              <span>Open Dashboard</span>
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </Link>
          </Button>
        </div>
      </AuthShell>
    );
  }

  return (
    <AuthShell
      title={mode === 'login' ? 'Sign in.' : 'Reset access.'}
      description={
        mode === 'login'
          ? "Let's get you started with your institutional workspace."
          : 'Enter your institutional email to receive a reset link.'
      }
      liquidSide={mode === 'login' ? 'right' : 'left'}
      heroTitle={mode === 'login' ? 'Hello,\nscholar.' : 'Welcome\nback.'}
      heroSubtitle={
        mode === 'login'
          ? 'Your campus achievements start here.'
          : 'Sign in or recover your institutional credentials.'
      }
      isSurging={isSurging}
      sweepDirection={sweepDirection}
      sweepMode={sweepMode}
      footer="College Management System • Enterprise Edition"
    >
      {mode === 'login' ? (
        <Suspense fallback={<LoadingState rows={3} />}>
          <LoginForm
            onForgotPasswordClick={() => triggerLiquidMode('forgot')}
            onSignInPendingChange={setIsSurging}
            onSignInSuccessSweep={handleSignInSuccessSweep}
          />
        </Suspense>
      ) : (
        <ForgotPasswordForm onBackToSignInClick={() => triggerLiquidMode('login')} />
      )}
    </AuthShell>
  );
}
