'use client';

import Link from 'next/link';
import { zodResolver } from '@hookform/resolvers/zod';
import { AlertCircle, ArrowRight, CheckCircle2 } from 'lucide-react';
import { useForm } from 'react-hook-form';
import { FormField } from '@/components/common/form-field';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { useForgotPasswordMutation } from '@/features/auth/hooks';
import {
  type ForgotPasswordFormValues,
  forgotPasswordSchema,
} from '@/features/auth/schemas';
import { getFriendlyErrorMessage } from '@/lib/api-error';

export function ForgotPasswordForm({
  onBackToSignInClick,
}: {
  onBackToSignInClick?: () => void;
} = {}) {
  const mutation = useForgotPasswordMutation();

  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<ForgotPasswordFormValues>({
    resolver: zodResolver(forgotPasswordSchema),
    defaultValues: {
      email: '',
      institutionCode: '',
    },
  });

  const onSubmit = async (values: ForgotPasswordFormValues) => {
    try {
      await mutation.mutateAsync(values);
    } catch {
      // Displayed via mutation.error
    }
  };

  if (mutation.isSuccess) {
    return (
      <div className="space-y-4">
        <div
          role="status"
          className="flex items-start gap-2.5 rounded-md border border-success/30 bg-success/10 p-3.5 text-sm text-foreground"
        >
          <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-success" aria-hidden="true" />
          <p>{mutation.data.message}</p>
        </div>
        <div className="flex items-center justify-between text-xs">
          <Link href="/reset-password" className="font-bold text-[#111214] hover:underline">
            Have a reset token? Reset password
          </Link>
          {onBackToSignInClick ? (
            <button
              type="button"
              onClick={onBackToSignInClick}
              className="text-[#6b7280] hover:text-[#111214] hover:underline"
            >
              Back to sign in
            </button>
          ) : (
            <Link href="/login" className="text-[#6b7280] hover:text-[#111214] hover:underline">
              Back to sign in
            </Link>
          )}
        </div>
      </div>
    );
  }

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

      <FormField
        id="institutionCode"
        label="Institution Code"
        hint="Optional institution identifier if required."
        error={errors.institutionCode?.message}
      >
        <Input
          id="institutionCode"
          placeholder="DEFAULT_COLLEGE"
          aria-invalid={Boolean(errors.institutionCode)}
          {...register('institutionCode')}
        />
      </FormField>

      <Button type="submit" className="w-full" disabled={isSubmitting || mutation.isPending}>
        <span>{mutation.isPending ? 'Sending instructions...' : 'Send reset instructions'}</span>
        <ArrowRight className="h-4 w-4" aria-hidden="true" />
      </Button>

      <div className="flex flex-col items-center gap-1 pt-2 text-center text-[12.5px]">
        {onBackToSignInClick ? (
          <button
            type="button"
            onClick={onBackToSignInClick}
            className="font-bold text-[#111214] hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            Back to sign in
          </button>
        ) : (
          <Link href="/login" className="font-bold text-[#111214] hover:underline">
            Back to sign in
          </Link>
        )}
        <Link
          href="/reset-password"
          className="text-[11.5px] text-[#6b7280] hover:text-[#111214] hover:underline"
        >
          Already have a token?
        </Link>
      </div>
    </form>
  );
}
