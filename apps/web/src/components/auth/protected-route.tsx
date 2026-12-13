'use client';

import type { ReactNode } from 'react';
import { useEffect } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import type { RoleCode } from '@cms/shared';
import { ShieldAlert } from 'lucide-react';
import { LoadingState } from '@/components/common/status-state';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { hasAnyRole, useAuthStore } from '@/stores/auth-store';

export function ForbiddenView({
  title = 'Access Restricted',
  description = 'Your institutional account does not have permission to view this section.',
}: {
  title?: string;
  description?: string;
}) {
  return (
    <div className="mx-auto flex max-w-lg items-center justify-center py-12">
      <Card role="alert" className="w-full border-destructive/25 shadow-sm">
        <CardHeader>
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-md bg-destructive/10 text-destructive">
              <ShieldAlert className="h-5 w-5" aria-hidden="true" />
            </div>
            <div>
              <CardTitle>{title}</CardTitle>
              <CardDescription>{description}</CardDescription>
            </div>
          </div>
        </CardHeader>
        <CardContent className="flex flex-wrap gap-2">
          <Button asChild>
            <Link href="/dashboard">Return to Dashboard</Link>
          </Button>
          <Button variant="outline" asChild>
            <Link href="/profile">Account Settings</Link>
          </Button>
        </CardContent>
      </Card>
    </div>
  );
}

export function ProtectedRoute({
  allowedRoles,
  children,
}: {
  allowedRoles?: readonly RoleCode[];
  children: ReactNode;
}) {
  const router = useRouter();
  const pathname = usePathname();
  const status = useAuthStore((state) => state.status);
  const user = useAuthStore((state) => state.user);
  const sessionExpiredMessage = useAuthStore((state) => state.sessionExpiredMessage);

  useEffect(() => {
    if (status !== 'unauthenticated') {
      return;
    }

    const params = new URLSearchParams();
    if (pathname && pathname !== '/login') {
      params.set('next', pathname);
    }
    if (sessionExpiredMessage) {
      params.set('reason', 'expired');
    }
    const query = params.toString();
    router.replace(query ? `/login?${query}` : '/login');
  }, [pathname, router, sessionExpiredMessage, status]);

  if (status === 'idle' || status === 'loading') {
    return (
      <div className="mx-auto max-w-4xl px-4 py-12">
        <LoadingState rows={5} />
      </div>
    );
  }

  if (status === 'unauthenticated' || !user) {
    return (
      <div className="mx-auto max-w-md px-4 py-16 text-center text-sm text-muted-foreground">
        Redirecting to sign in...
      </div>
    );
  }

  if (allowedRoles && !hasAnyRole(user, allowedRoles)) {
    return <ForbiddenView />;
  }

  return <>{children}</>;
}
