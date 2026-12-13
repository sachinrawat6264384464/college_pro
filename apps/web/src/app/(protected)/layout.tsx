'use client';

import type { ReactNode } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import { ProtectedRoute } from '@/components/auth/protected-route';
import { AppShell } from '@/components/layout/app-shell';
import { useLogoutMutation } from '@/features/auth/hooks';
import { useUnreadNotificationCountQuery } from '@/features/dashboard/hooks';
import { NotificationBellMenu } from '@/features/notifications/components/notification-bell-menu';
import { useAuthStore } from '@/stores/auth-store';
import { toast } from '@/stores/toast-store';

function ProtectedAppShell({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const user = useAuthStore((state) => state.user);
  const logoutMutation = useLogoutMutation();
  const unreadQuery = useUnreadNotificationCountQuery();

  if (!user) {
    return null;
  }

  const handleSignOut = () => {
    logoutMutation.mutate(undefined, {
      onSettled: () => {
        toast.info('Signed out', 'Your session has been ended cleanly.');
        router.replace('/login');
      },
    });
  };

  return (
    <AppShell
      pathname={pathname}
      user={{
        fullName: user.fullName,
        email: user.email,
        roles: user.roles,
      }}
      unreadNotificationsCount={unreadQuery.data ?? 0}
      notificationSlot={<NotificationBellMenu unreadCount={unreadQuery.data ?? 0} />}
      onSignOut={handleSignOut}
    >
      {children}
    </AppShell>
  );
}

export default function ProtectedLayout({ children }: { children: ReactNode }) {
  return (
    <ProtectedRoute>
      <ProtectedAppShell>{children}</ProtectedAppShell>
    </ProtectedRoute>
  );
}
