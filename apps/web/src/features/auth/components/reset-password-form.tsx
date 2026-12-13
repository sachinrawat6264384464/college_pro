'use client';

import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { zodResolver } from '@hookform/resolvers/zod';
import { AlertCircle, ArrowRight } from 'lucide-react';
import { useForm } from 'react-hook-form';
import { FormField } from '@/components/common/form-field';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { useResetPasswordMutation } from '@/features/auth/hooks';
import {
  type ResetPasswordFormValues,
  resetPasswordSchema,
} from '@/features/auth/schemas';
import { getFriendlyErrorMessage } from '@/lib/api-error';
import { toast } from '@/stores/toast-store';

export function ResetPasswordForm() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const tokenParam = searchParams.get('token') ?? '';
  const mutation = useResetPasswordMutation();

  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<ResetPasswordFormValues>({
    resolver: zodResolver(resetPasswordSchema),
    defaultValues: {
      token: tokenParam,
      newPassword: '',
      confirmPassword: '',
    },
  });

  const onSubmit = async (values: ResetPasswordFormValues) => {
    try {
      await mutation.mutateAsync({
        token: values.token,
        newPassword: values.newPassword,
      });
      toast.success('Password reset', 'You can now sign in with your new password.');
      router.replace('/login');
    } catch {
      // Rendered inline via mutation.error
    }
  };

  return (
    <form onSubmit={handleSubmit(onSubmit)} className="space-y-4" noValidate>
      {mutation.error ? (
        <div
          role="alert"
          className="flex items-start gap-2.5 rounded-md border border-destructive/30 bg-destructive/10 p-3 text-xs font-medium text-destructive"
        >
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          <span>{getFriendlyErrorMessage(mutation.error)}</span>
        </div>
      ) : null}

      <FormField
        id="token"
        label="Reset Token"
        required
        hint="Paste the reset token from your email if not pre-filled."
        error={errors.token?.message}
      >
        <Input
          id="token"
          placeholder="Paste single-use reset token"
          aria-invalid={Boolean(errors.token)}
          {...register('token')}
        />
      </FormField>

      <FormField
        id="newPassword"
        label="New Password"
        required
        hint="At least 8 characters with uppercase, lowercase, number, and special character."
        error={errors.newPassword?.message}
      >
        <Input
          id="newPassword"
          type="password"
          autoComplete="new-password"
          aria-invalid={Boolean(errors.newPassword)}
          {...register('newPassword')}
        />
      </FormField>

      <FormField
        id="confirmPassword"
        label="Confirm New Password"
        required
        error={errors.confirmPassword?.message}
      >
        <Input
          id="confirmPassword"
          type="password"
          autoComplete="new-password"
          aria-invalid={Boolean(errors.confirmPassword)}
          {...register('confirmPassword')}
        />
      </FormField>

      <Button type="submit" className="w-full" disabled={isSubmitting || mutation.isPending}>
        <span>{mutation.isPending ? 'Updating password...' : 'Reset password'}</span>
        <ArrowRight className="h-4 w-4" aria-hidden="true" />
      </Button>

      <div className="pt-2 text-center text-[12.5px]">
        <Link href="/login" className="font-bold text-[#111214] hover:underline">
          Back to sign in
        </Link>
      </div>
    </form>
  );
}
