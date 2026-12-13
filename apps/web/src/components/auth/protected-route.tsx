'use client';

import type { ReactNode } from 'react';
import { useEffect } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import type { RoleCode } from '@cms/shared';
import { ArrowRight, ShieldAlert } from 'lucide-react';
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
      <div className="flex min-h-screen items-center justify-center bg-[#f4f5f7] px-4 py-12">
        <div className="w-full max-w-sm rounded-[24px] border border-slate-200/80 bg-white p-8 text-center shadow-[0_20px_50px_-15px_rgba(15,23,42,0.12)]">
          <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-2xl bg-[#b7ff00] text-[#111214] shadow-sm">
            <svg width="24" height="17" viewBox="0 0 40 28" fill="none" aria-hidden="true">
              <path
                d="M2.5 23.5L11.2 6.8C12.3 4.7 15.2 4.6 16.5 6.6L20.4 13L25.1 5.6C26.4 3.5 29.5 3.6 30.6 5.8L38 20.5C38.8 22.1 37.6 24 35.8 24H27.4C26 24 24.8 23.1 24.4 21.8L22.5 16.4L19.1 21.8C18.5 22.8 17.4 23.5 16.1 23.5H2.5Z"
                fill="currentColor"
              />
            </svg>
          </div>
          <p className="text-base font-bold tracking-tight text-[#111214]">
            Checking session...
          </p>
          <p className="mt-1 text-xs text-[#6b7280]">
            Verifying your CampusCore institutional credentials.
          </p>
          <div className="mx-auto mt-5 h-1.5 w-36 overflow-hidden rounded-full bg-slate-100">
            <div className="h-full w-2/3 animate-pulse rounded-full bg-[#a8f500]" />
          </div>
        </div>
      </div>
    );
  }

  if (status === 'unauthenticated' || !user) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#f4f5f7] px-4 py-12">
        <div className="w-full max-w-sm rounded-[24px] border border-slate-200/80 bg-white p-8 text-center shadow-[0_20px_50px_-15px_rgba(15,23,42,0.12)]">
          <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-2xl bg-[#b7ff00] text-[#111214] shadow-sm">
            <svg width="24" height="17" viewBox="0 0 40 28" fill="none" aria-hidden="true">
              <path
                d="M2.5 23.5L11.2 6.8C12.3 4.7 15.2 4.6 16.5 6.6L20.4 13L25.1 5.6C26.4 3.5 29.5 3.6 30.6 5.8L38 20.5C38.8 22.1 37.6 24 35.8 24H27.4C26 24 24.8 23.1 24.4 21.8L22.5 16.4L19.1 21.8C18.5 22.8 17.4 23.5 16.1 23.5H2.5Z"
                fill="currentColor"
              />
            </svg>
          </div>
          <p className="text-base font-bold tracking-tight text-[#111214]">
            Redirecting to sign in...
          </p>
          <p className="mt-1 text-xs text-[#6b7280]">
            Sign in with your institutional account to continue.
          </p>
          <Button
            asChild
            className="mt-5 h-10 w-full rounded-xl bg-[#16171a] text-white hover:bg-[#27292e]"
          >
            <Link href="/login">
              <span>Go to Sign in</span>
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </Link>
          </Button>
        </div>
      </div>
    );
  }

  if (allowedRoles && !hasAnyRole(user, allowedRoles)) {
    return <ForbiddenView />;
  }

  return <>{children}</>;
}
