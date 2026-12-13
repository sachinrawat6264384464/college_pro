'use client';

import { useState } from 'react';
import { zodResolver } from '@hookform/resolvers/zod';
import { Laptop, ShieldAlert } from 'lucide-react';
import { useForm } from 'react-hook-form';
import { FormField } from '@/components/common/form-field';
import { ConfirmDialog, EmptyState, ErrorState, LoadingState } from '@/components/common/status-state';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import type { AuthSessionItem } from '@/features/auth/api';
import {
  useAuthSessionsQuery,
  useChangePasswordMutation,
  useRevokeAllSessionsMutation,
  useRevokeSessionMutation,
} from '@/features/auth/hooks';
import {
  type ChangePasswordFormValues,
  changePasswordSchema,
} from '@/features/auth/schemas';
import { getFriendlyErrorMessage } from '@/lib/api-error';

export function ChangePasswordCard() {
  const changePasswordMutation = useChangePasswordMutation();

  const {
    register,
    handleSubmit,
    reset,
    formState: { errors, isSubmitting },
  } = useForm<ChangePasswordFormValues>({
    resolver: zodResolver(changePasswordSchema),
    defaultValues: {
      currentPassword: '',
      newPassword: '',
      confirmPassword: '',
    },
  });

  const onSubmit = async (values: ChangePasswordFormValues) => {
    try {
      await changePasswordMutation.mutateAsync({
        currentPassword: values.currentPassword,
        newPassword: values.newPassword,
      });
      reset();
    } catch {
      // Toast shown by mutation onError
    }
  };

  return (
    <Card>
      <CardHeader>
        <CardTitle>Change Password</CardTitle>
        <CardDescription>
          Updating your password automatically revokes all other active sessions.
        </CardDescription>
      </CardHeader>
      <CardContent>
        <form onSubmit={handleSubmit(onSubmit)} className="max-w-md space-y-4" noValidate>
          <FormField
            id="currentPassword"
            label="Current Password"
            required
            error={errors.currentPassword?.message}
          >
            <Input
              id="currentPassword"
              type="password"
              autoComplete="current-password"
              aria-invalid={Boolean(errors.currentPassword)}
              {...register('currentPassword')}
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

          <Button
            type="submit"
            disabled={isSubmitting || changePasswordMutation.isPending}
          >
            {changePasswordMutation.isPending ? 'Updating...' : 'Update Password'}
          </Button>
        </form>
      </CardContent>
    </Card>
  );
}

function getSessionStatusBadge(session: AuthSessionItem) {
  if (session.revokedAt) {
    return <Badge variant="secondary">Revoked</Badge>;
  }
  if (new Date(session.expiresAt) <= new Date()) {
    return <Badge variant="warning">Expired</Badge>;
  }
  return <Badge variant="success">Active</Badge>;
}

export function SessionsCard() {
  const sessionsQuery = useAuthSessionsQuery();
  const revokeSessionMutation = useRevokeSessionMutation();
  const revokeAllMutation = useRevokeAllSessionsMutation();

  const [sessionToRevoke, setSessionToRevoke] = useState<AuthSessionItem | null>(null);
  const [confirmRevokeAllOpen, setConfirmRevokeAllOpen] = useState(false);

  if (sessionsQuery.isLoading) {
    return <LoadingState rows={3} />;
  }

  if (sessionsQuery.error) {
    return (
      <ErrorState
        message={getFriendlyErrorMessage(sessionsQuery.error)}
        onRetry={() => void sessionsQuery.refetch()}
      />
    );
  }

  const sessions = sessionsQuery.data ?? [];

  return (
    <Card>
      <CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <CardTitle>Active & Recent Sessions</CardTitle>
          <CardDescription>
            Inspect signed-in devices and revoke suspicious or unused sessions.
          </CardDescription>
        </div>
        <Button
          variant="destructive"
          size="sm"
          disabled={sessions.length === 0 || revokeAllMutation.isPending}
          onClick={() => setConfirmRevokeAllOpen(true)}
        >
          <ShieldAlert className="h-4 w-4" aria-hidden="true" />
          Sign out all sessions
        </Button>
      </CardHeader>

      <CardContent>
        {sessions.length === 0 ? (
          <EmptyState
            title="No sessions found"
            description="No recent session records are available for this account."
          />
        ) : (
          <div className="divide-y rounded-md border">
            {sessions.map((session) => {
              const canRevoke =
                !session.revokedAt && new Date(session.expiresAt) > new Date();
              return (
                <div
                  key={session.id}
                  className="flex flex-col gap-3 p-3.5 sm:flex-row sm:items-center sm:justify-between"
                >
                  <div className="flex min-w-0 items-start gap-3">
                    <div className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-md bg-secondary text-primary">
                      <Laptop className="h-4 w-4" aria-hidden="true" />
                    </div>
                    <div className="min-w-0 space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <p className="truncate text-sm font-medium text-foreground">
                          {session.userAgent || 'Browser / API client'}
                        </p>
                        {session.isCurrent ? <Badge variant="info">Current</Badge> : null}
                        {getSessionStatusBadge(session)}
                      </div>
                      <p className="text-xs text-muted-foreground">
                        IP: {session.ipAddress ?? 'Unknown'} • Started{' '}
                        {new Date(session.createdAt).toLocaleString()}
                      </p>
                    </div>
                  </div>

                  {canRevoke ? (
                    <Button
                      variant="outline"
                      size="sm"
                      disabled={revokeSessionMutation.isPending}
                      onClick={() => setSessionToRevoke(session)}
                    >
                      Revoke
                    </Button>
                  ) : null}
                </div>
              );
            })}
          </div>
        )}
      </CardContent>

      <ConfirmDialog
        open={Boolean(sessionToRevoke)}
        onOpenChange={(open) => {
          if (!open) {
            setSessionToRevoke(null);
          }
        }}
        title="Revoke this session?"
        description="The signed-in device using this session will need to authenticate again."
        confirmLabel="Revoke Session"
        variant="destructive"
        isPending={revokeSessionMutation.isPending}
        onConfirm={() => {
          if (!sessionToRevoke) {
            return;
          }
          revokeSessionMutation.mutate(sessionToRevoke.id, {
            onSuccess: () => setSessionToRevoke(null),
          });
        }}
      />

      <ConfirmDialog
        open={confirmRevokeAllOpen}
        onOpenChange={setConfirmRevokeAllOpen}
        title="Sign out all active sessions?"
        description="This immediately revokes every active session, including your current browser session."
        confirmLabel="Sign out everywhere"
        variant="destructive"
        isPending={revokeAllMutation.isPending}
        onConfirm={() => {
          revokeAllMutation.mutate(undefined, {
            onSuccess: () => setConfirmRevokeAllOpen(false),
          });
        }}
      />
    </Card>
  );
}
