'use client';

import Link from 'next/link';
import { AuthShell } from '@/components/layout/auth-shell';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { useAuthStore } from '@/stores/auth-store';

export default function HomePage() {
  const status = useAuthStore((state) => state.status);
  const user = useAuthStore((state) => state.user);

  return (
    <AuthShell
      title="Institutional Portal"
      description="Multi-department academic structure, student achievement submissions, and certificate verification platform."
      footer="College Management System • Enterprise Edition"
    >
      <div className="space-y-5">
        <div className="flex flex-wrap items-center gap-2">
          <Badge variant="info">RBAC & Scope Verified</Badge>
          <Badge variant="outline">HTTP-Only Session Security</Badge>
        </div>

        <p className="text-sm leading-relaxed text-muted-foreground">
          {status === 'authenticated' && user
            ? `Signed in as ${user.fullName} (${user.email}). Continue to your role workspace.`
            : 'Sign in with your institutional account credentials to submit achievements, verify certificates, or manage academic operations.'}
        </p>

        <div className="flex flex-wrap gap-2">
          {status === 'authenticated' ? (
            <Button asChild className="w-full sm:w-auto">
              <Link href="/dashboard">Open Dashboard</Link>
            </Button>
          ) : (
            <>
              <Button asChild className="w-full sm:w-auto">
                <Link href="/login">Sign in to Portal</Link>
              </Button>
              <Button variant="outline" asChild className="w-full sm:w-auto">
                <Link href="/forgot-password">Reset Password</Link>
              </Button>
            </>
          )}
        </div>
      </div>
    </AuthShell>
  );
}
