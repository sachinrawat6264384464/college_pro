'use client';

import { RoleCode } from '@cms/shared';
import { PageHeader } from '@/components/common/page-header';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import {
  ChangePasswordCard,
  SessionsCard,
} from '@/features/auth/components/security-settings';
import { StudentSelfProfileSection } from '@/features/core/components/student-self-profile';
import { NotificationPreferencesCard } from '@/features/notifications/components/notification-preferences-card';
import { formatRoleLabel } from '@/lib/navigation';
import { hasAnyRole, useAuthStore } from '@/stores/auth-store';

export default function ProfilePage() {
  const user = useAuthStore((state) => state.user);

  if (!user) {
    return null;
  }

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Account & Security"
        title="Profile & Session Security"
        description="Manage your password and inspect active institutional sign-in sessions."
      />

      <Tabs defaultValue="security" className="space-y-4">
        <TabsList>
          <TabsTrigger value="account">Account Details</TabsTrigger>
          <TabsTrigger value="security">Password & Sessions</TabsTrigger>
          <TabsTrigger value="preferences">Notification Preferences</TabsTrigger>
        </TabsList>

        <TabsContent value="account" className="space-y-6">
          <Card>
            <CardHeader>
              <CardTitle>{user.fullName}</CardTitle>
              <CardDescription>{user.email}</CardDescription>
            </CardHeader>
            <CardContent className="space-y-3 text-sm">
              <div>
                <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
                  Assigned Roles
                </p>
                <div className="mt-1.5 flex flex-wrap gap-2">
                  {user.roles.map((role) => (
                    <Badge key={role} variant="secondary">
                      {formatRoleLabel(role)}
                    </Badge>
                  ))}
                </div>
              </div>
              <div>
                <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
                  Phone Number
                </p>
                <p className="mt-1 text-foreground">{user.phone || 'Not provided'}</p>
              </div>
            </CardContent>
          </Card>

          {hasAnyRole(user, [RoleCode.STUDENT]) ? <StudentSelfProfileSection /> : null}
        </TabsContent>

        <TabsContent value="security" className="space-y-6">
          <ChangePasswordCard />
          <SessionsCard />
        </TabsContent>

        <TabsContent value="preferences">
          <NotificationPreferencesCard />
        </TabsContent>
      </Tabs>
    </div>
  );
}
