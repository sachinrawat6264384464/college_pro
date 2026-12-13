'use client';

import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { zodResolver } from '@hookform/resolvers/zod';
import { AlertCircle, ArrowRight, Eye, EyeOff } from 'lucide-react';
import { useForm } from 'react-hook-form';
import { FormField } from '@/components/common/form-field';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { useLoginMutation } from '@/features/auth/hooks';
import { type LoginFormValues, loginSchema } from '@/features/auth/schemas';
import { getFriendlyErrorMessage } from '@/lib/api-error';
import { getSafeRedirectPath } from '@/lib/redirect-utils';
import { useAuthStore } from '@/stores/auth-store';
import { toast } from '@/stores/toast-store';
import { useUiStore } from '@/stores/ui-store';

export function LoginForm({
  onForgotPasswordClick,
  onSignInPendingChange,
  onSignInSuccessSweep,
}: {
  onForgotPasswordClick?: () => void;
  onSignInPendingChange?: (pending: boolean) => void;
  onSignInSuccessSweep?: () => Promise<void>;
} = {}) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const status = useAuthStore((state) => state.status);
  const sessionExpiredMessage = useAuthStore((state) => state.sessionExpiredMessage);
  const clearExpiredMessage = useAuthStore((state) => state.clearExpiredMessage);

  const [showPassword, setShowPassword] = useState(false);
  const [showInstitutionCode, setShowInstitutionCode] = useState(false);
  const holdingForSweepRef = useRef(false);

  const nextPath = getSafeRedirectPath(searchParams.get('next'), '/dashboard');
  const reason = searchParams.get('reason');
  const loginMutation = useLoginMutation();

  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<LoginFormValues>({
    resolver: zodResolver(loginSchema),
    defaultValues: {
      email: '',
      password: '',
      institutionCode: '',
    },
  });

  useEffect(() => {
    router.prefetch?.(nextPath);
  }, [nextPath, router]);

  useEffect(() => {
    if (status === 'authenticated' && !holdingForSweepRef.current) {
      router.replace(nextPath);
    }
  }, [nextPath, router, status]);

  const onSubmit = async (values: LoginFormValues) => {
    clearExpiredMessage();
    onSignInPendingChange?.(true);
    holdingForSweepRef.current = Boolean(onSignInSuccessSweep);
    try {
      await loginMutation.mutateAsync(values);
      toast.success('Signed in', 'Welcome back to CampusCore.');
      if (onSignInSuccessSweep) {
        await onSignInSuccessSweep();
        useUiStore.getState().triggerPostLoginLiquidReveal();
      }
      router.replace(nextPath);
    } catch {
      holdingForSweepRef.current = false;
      // Handled inline via loginMutation.error
    } finally {
      onSignInPendingChange?.(false);
    }
  };

  const serverError = loginMutation.error
    ? getFriendlyErrorMessage(loginMutation.error, 'Invalid email or password.')
    : null;

  const expiredBanner =
    sessionExpiredMessage ??
    (reason === 'expired' ? 'Your session has expired. Please sign in again.' : null);

  return (
    <form onSubmit={handleSubmit(onSubmit)} className="space-y-4" noValidate>
      {expiredBanner && !serverError ? (
        <div
          role="status"
          className="flex items-start gap-2.5 rounded-md border border-warning/30 bg-warning/10 p-3 text-xs text-foreground"
        >
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-warning" aria-hidden="true" />
          <span>{expiredBanner}</span>
        </div>
      ) : null}

      {serverError ? (
        <div
          role="alert"
          className="flex items-start gap-2.5 rounded-md border border-destructive/30 bg-destructive/10 p-3 text-xs font-medium text-destructive"
        >
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          <span>{serverError}</span>
        </div>
      ) : null}

      <FormField id="email" label="Institutional Email" required error={errors.email?.message}>
        <Input
          id="email"
          type="email"
          autoComplete="email"
          placeholder="name@college.edu"
          aria-invalid={Boolean(errors.email)}
          {...register('email')}
        />
      </FormField>

      <FormField id="password" label="Password" required error={errors.password?.message}>
        <div className="relative">
          <Input
            id="password"
            type={showPassword ? 'text' : 'password'}
            autoComplete="current-password"
            placeholder="Enter your password"
            aria-invalid={Boolean(errors.password)}
            className="pr-10"
            {...register('password')}
          />
          <button
            type="button"
            aria-label={showPassword ? 'Hide password' : 'Show password'}
            onClick={() => setShowPassword((prev) => !prev)}
            className="absolute right-2.5 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            {showPassword ? (
              <EyeOff className="h-4 w-4" aria-hidden="true" />
            ) : (
              <Eye className="h-4 w-4" aria-hidden="true" />
            )}
          </button>
        </div>
      </FormField>

      <div>
        <button
          type="button"
          onClick={() => setShowInstitutionCode((prev) => !prev)}
          className="text-xs font-medium text-primary hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          {showInstitutionCode ? 'Hide institution code' : 'Signing in with an institution code?'}
        </button>
      </div>

      {showInstitutionCode ? (
        <FormField
          id="institutionCode"
          label="Institution Code"
          hint="Optional unless your email belongs to multiple institutions."
          error={errors.institutionCode?.message}
        >
          <Input
            id="institutionCode"
            placeholder="e.g. DEFAULT_COLLEGE"
            aria-invalid={Boolean(errors.institutionCode)}
            {...register('institutionCode')}
          />
        </FormField>
      ) : null}

      <Button
        type="submit"
        className="w-full"
        disabled={isSubmitting || loginMutation.isPending}
      >
        <span>{loginMutation.isPending ? 'Signing in...' : 'Sign in'}</span>
        <ArrowRight className="h-4 w-4" aria-hidden="true" />
      </Button>

      <div className="flex flex-col items-center gap-1 pt-2 text-center text-[12.5px]">
        {onForgotPasswordClick ? (
          <button
            type="button"
            onClick={onForgotPasswordClick}
            className="font-bold text-[#111214] hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            Forgot password?
          </button>
        ) : (
          <Link href="/forgot-password" className="font-bold text-[#111214] hover:underline">
            Forgot password?
          </Link>
        )}
        <Link href="/" className="text-[11.5px] text-[#6b7280] hover:text-[#111214] hover:underline">
          Portal home
        </Link>
      </div>
    </form>
  );
}
