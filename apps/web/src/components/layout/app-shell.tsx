'use client';

import type { ReactNode } from 'react';
import { LiquidDisperseReveal } from '@/components/layout/liquid-disperse-reveal';
import { DesktopSidebar, MobileNavDrawer } from '@/components/layout/sidebar-nav';
import { type ShellUserInfo, Topbar } from '@/components/layout/topbar';
import { filterNavigationForRoles } from '@/lib/navigation';
import { cn } from '@/lib/utils';
import { useUiStore } from '@/stores/ui-store';

export interface AppShellProps {
  user: ShellUserInfo;
  pathname: string;
  unreadNotificationsCount?: number;
  notificationSlot?: ReactNode;
  onSignOut?: () => void;
  children: ReactNode;
}

export function AppShell({
  user,
  pathname,
  unreadNotificationsCount = 0,
  notificationSlot,
  onSignOut,
  children,
}: AppShellProps) {
  const sidebarCollapsed = useUiStore((state) => state.sidebarCollapsed);
  const mobileNavOpen = useUiStore((state) => state.mobileNavOpen);
  const postLoginLiquidReveal = useUiStore((state) => state.postLoginLiquidReveal);
  const toggleSidebarCollapsed = useUiStore((state) => state.toggleSidebarCollapsed);
  const setMobileNavOpen = useUiStore((state) => state.setMobileNavOpen);

  const sections = filterNavigationForRoles(user.roles);

  return (
    <div className="relative flex min-h-screen overflow-x-hidden bg-background text-foreground">
      <LiquidDisperseReveal />
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-50 focus:rounded-md focus:bg-primary focus:px-3 focus:py-2 focus:text-sm focus:font-medium focus:text-primary-foreground"
      >
        Skip to main content
      </a>

      <DesktopSidebar
        sections={sections}
        pathname={pathname}
        collapsed={sidebarCollapsed}
        onToggleCollapse={toggleSidebarCollapsed}
      />

      <MobileNavDrawer
        open={mobileNavOpen}
        onOpenChange={setMobileNavOpen}
        sections={sections}
        pathname={pathname}
      />

      <div className="flex min-w-0 flex-1 flex-col">
        <Topbar
          user={user}
          unreadNotificationsCount={unreadNotificationsCount}
          notificationSlot={notificationSlot}
          onOpenMobileNav={() => setMobileNavOpen(true)}
          onSignOut={onSignOut}
        />
        <main
          id="main-content"
          className={cn(
            'mx-auto w-full max-w-7xl flex-1 p-4 transition-transform duration-700 ease-out sm:p-6 lg:p-8',
            postLoginLiquidReveal ? 'scale-[0.97]' : 'scale-100',
          )}
        >
          {children}
        </main>
      </div>
    </div>
  );
}
