'use client';

import { Suspense, useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { ArrowRight, LogOut, ShieldCheck } from 'lucide-react';
import { LoadingState } from '@/components/common/status-state';
import { AuthShell, type LiquidSweepDirection } from '@/components/layout/auth-shell';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { ForgotPasswordForm } from '@/features/auth/components/forgot-password-form';
import { LoginForm } from '@/features/auth/components/login-form';
import { useLogoutMutation } from '@/features/auth/hooks';
import { formatRoleLabel } from '@/lib/navigation';
import { useAuthStore } from '@/stores/auth-store';
import { useUiStore } from '@/stores/ui-store';

function getInitials(fullName: string): string {
  const parts = fullName.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'CC';
  if (parts.length === 1) return parts[0]!.slice(0, 2).toUpperCase();
  return `${parts[0]![0] ?? ''}${parts[parts.length - 1]![0] ?? ''}`.toUpperCase();
}

export default function HomePage() {
  const router = useRouter();
  const status = useAuthStore((state) => state.status);
  const user = useAuthStore((state) => state.user);
  const logoutMutation = useLogoutMutation();

  const [mode, setMode] = useState<'login' | 'forgot'>('login');
  const [isSurging, setIsSurging] = useState(false);
  const [sweepDirection, setSweepDirection] = useState<LiquidSweepDirection>(null);
  const [sweepMode, setSweepMode] = useState<'flip' | 'flood'>('flip');
  const sweepTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const swapTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    router.prefetch?.('/dashboard');
  }, [router]);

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
    }, 850);
    sweepTimerRef.current = setTimeout(() => {
      setSweepDirection(null);
    }, 1670);
  };

  const handleSignInSuccessSweep = () =>
    new Promise<void>((resolve) => {
      setSweepMode('flood');
      setSweepDirection('to-left');
      setTimeout(resolve, 1400);
    });

  const handleOpenDashboard = async () => {
    setSweepMode('flood');
    setSweepDirection('to-left');
    await new Promise<void>((resolve) => setTimeout(resolve, 1100));
    useUiStore.getState().triggerPostLoginLiquidReveal();
    router.push('/dashboard');
  };

  if (status === 'authenticated' && user && sweepDirection !== 'to-left') {
    const primaryRole = user.roles[0] ? formatRoleLabel(user.roles[0]) : 'Authorized User';
    const firstName = user.fullName.trim().split(/\s+/)[0] ?? 'there';

    return (
      <AuthShell
        title="Welcome back."
        description="Your institutional session is active. Continue to your workspace or switch accounts."
        liquidSide="right"
        heroTitle={`Ready,\n${firstName}.`}
        heroSubtitle="Multi-department achievements, verified."
        sweepDirection={sweepDirection}
        sweepMode={sweepMode}
        footer="College Management System • Enterprise Edition"
      >
        <div className="space-y-4">
          <div className="rounded-2xl border border-slate-200/80 bg-[#f8f9fb] p-4">
            <div className="flex items-center gap-3">
              <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-[#b7ff00] text-sm font-extrabold text-[#111214] shadow-sm">
                {getInitials(user.fullName)}
              </div>
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-bold text-[#111214]">{user.fullName}</p>
                <p className="truncate text-xs text-[#6b7280]">{user.email}</p>
              </div>
            </div>

            <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-slate-200/70 pt-3">
              <Badge variant="info">{primaryRole}</Badge>
              <Badge variant="outline" className="gap-1 text-[11px]">
                <ShieldCheck className="h-3 w-3 text-success" aria-hidden="true" />
                Verified Session
              </Badge>
            </div>
          </div>

          <div className="space-y-2.5">
            <Button
              type="button"
              onClick={() => void handleOpenDashboard()}
              className="h-11 w-full rounded-[12px] bg-[#16171a] text-sm font-semibold text-white hover:bg-[#27292e]"
            >
              <span>Open Dashboard</span>
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </Button>

            <Button
              type="button"
              variant="outline"
              disabled={logoutMutation.isPending}
              onClick={() => logoutMutation.mutate()}
              className="h-10 w-full rounded-[12px] border-slate-200 text-xs font-semibold text-[#4b5563] hover:bg-slate-50 hover:text-[#111214]"
            >
              <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
              <span>
                {logoutMutation.isPending ? 'Signing out...' : 'Sign out / Switch account'}
              </span>
            </Button>
          </div>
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
