'use client';

import Link from 'next/link';
import { PageHeader } from '@/components/common/page-header';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { formatRoleLabel } from '@/lib/navigation';
import { useAuthStore } from '@/stores/auth-store';

export default function DashboardPage() {
  const user = useAuthStore((state) => state.user);

  if (!user) {
    return null;
  }

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Authenticated Session"
        title={`Welcome, ${user.fullName}`}
        description="Session verified via server-side JWT & rotating HTTP-only refresh cookie. Role-specific dashboards arrive in Stage 4."
        actions={
          <Button variant="outline" asChild>
            <Link href="/profile">Account & Sessions</Link>
          </Button>
        }
      />

      <Card>
        <CardHeader>
          <CardTitle>Active Identity Context</CardTitle>
          <CardDescription>
            Server-verified profile attributes returned from `/api/v1/auth/me`.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-3 text-sm">
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-medium text-muted-foreground">Email:</span>
            <span className="font-medium text-foreground">{user.email}</span>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-medium text-muted-foreground">Assigned Roles:</span>
            {user.roles.map((role) => (
              <Badge key={role} variant="secondary">
                {formatRoleLabel(role)}
              </Badge>
            ))}
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-medium text-muted-foreground">Last Login:</span>
            <span className="text-foreground">
              {user.lastLoginAt ? new Date(user.lastLoginAt).toLocaleString() : 'First session'}
            </span>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
