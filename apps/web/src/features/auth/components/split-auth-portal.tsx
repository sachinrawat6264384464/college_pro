'use client';

import { Suspense, useEffect, useRef, useState } from 'react';
import { LoadingState } from '@/components/common/status-state';
import { AuthShell, type LiquidSweepDirection } from '@/components/layout/auth-shell';
import { ForgotPasswordForm } from '@/features/auth/components/forgot-password-form';
import { LoginForm } from '@/features/auth/components/login-form';

export interface SplitAuthPortalProps {
  initialMode?: 'login' | 'forgot';
  syncRouteUrl?: boolean;
  onActiveSweepChange?: (direction: LiquidSweepDirection) => void;
}

export function SplitAuthPortal({
  initialMode = 'login',
  syncRouteUrl = false,
  onActiveSweepChange,
}: SplitAuthPortalProps) {
  const [mode, setMode] = useState<'login' | 'forgot'>(initialMode);
  const [isSurging, setIsSurging] = useState(false);
  const [sweepDirection, setSweepDirection] = useState<LiquidSweepDirection>(null);
  const [sweepMode, setSweepMode] = useState<'flip' | 'flood'>('flip');
  const sweepTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const swapTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const savedLoginSearchRef = useRef<string>('');

  useEffect(() => {
    if (syncRouteUrl && typeof window !== 'undefined' && initialMode === 'login') {
      savedLoginSearchRef.current = window.location.search;
    }
  }, [initialMode, syncRouteUrl]);

  useEffect(() => {
    return () => {
      if (sweepTimerRef.current) clearTimeout(sweepTimerRef.current);
      if (swapTimerRef.current) clearTimeout(swapTimerRef.current);
    };
  }, []);

  const updateSweepDirection = (dir: LiquidSweepDirection) => {
    setSweepDirection(dir);
    onActiveSweepChange?.(dir);
  };

  const triggerLiquidMode = (nextMode: 'login' | 'forgot') => {
    if (nextMode === mode) return;
    if (sweepTimerRef.current) clearTimeout(sweepTimerRef.current);
    if (swapTimerRef.current) clearTimeout(swapTimerRef.current);

    setSweepMode('flip');
    updateSweepDirection(nextMode === 'forgot' ? 'to-left' : 'to-right');
    swapTimerRef.current = setTimeout(() => {
      setMode(nextMode);
      if (syncRouteUrl && typeof window !== 'undefined') {
        const nextUrl =
          nextMode === 'forgot' ? '/forgot-password' : `/login${savedLoginSearchRef.current}`;
        window.history.replaceState(null, '', nextUrl);
      }
    }, 850);
    sweepTimerRef.current = setTimeout(() => {
      updateSweepDirection(null);
    }, 1670);
  };

  const handleSignInSuccessSweep = () =>
    new Promise<void>((resolve) => {
      setSweepMode('flood');
      updateSweepDirection('to-left');
      setTimeout(resolve, 1400);
    });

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
