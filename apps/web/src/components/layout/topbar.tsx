'use client';

import type { ReactNode } from 'react';
import Link from 'next/link';
import { Bell, LogOut, Menu, UserCircle2 } from 'lucide-react';
import type { RoleCode } from '@cms/shared';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { formatRoleLabel } from '@/lib/navigation';

export interface ShellUserInfo {
  fullName: string;
  email: string;
  roles: RoleCode[];
  institutionName?: string;
}

export interface TopbarProps {
  user: ShellUserInfo;
  unreadNotificationsCount?: number;
  notificationSlot?: ReactNode;
  onOpenMobileNav: () => void;
  onSignOut?: () => void;
}

export function Topbar({
  user,
  unreadNotificationsCount = 0,
  notificationSlot,
  onOpenMobileNav,
  onSignOut,
}: TopbarProps) {
  const primaryRole = user.roles[0];

  return (
    <header className="sticky top-0 z-30 flex h-16 items-center justify-between gap-4 border-b bg-card px-4 sm:px-6">
      <div className="flex min-w-0 items-center gap-3">
        <Button
          variant="outline"
          size="icon"
          aria-label="Open navigation menu"
          onClick={onOpenMobileNav}
          className="lg:hidden"
        >
          <Menu className="h-4 w-4" aria-hidden="true" />
        </Button>
        <div className="hidden min-w-0 items-center gap-2 sm:flex">
          <span className="truncate text-sm font-medium text-foreground">
            {user.institutionName ?? 'Institutional Workspace'}
          </span>
          {primaryRole ? <Badge variant="secondary">{formatRoleLabel(primaryRole)}</Badge> : null}
        </div>
      </div>

      <div className="flex items-center gap-2">
        {notificationSlot ?? (
          <Button variant="ghost" size="icon" asChild className="relative">
            <Link
              href="/notifications"
              aria-label={
                unreadNotificationsCount > 0
                  ? `Notifications (${unreadNotificationsCount} unread)`
                  : 'Notifications'
              }
            >
              <Bell className="h-4 w-4" aria-hidden="true" />
              {unreadNotificationsCount > 0 ? (
                <span className="tabular-nums absolute -right-0.5 -top-0.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-destructive px-1 text-[10px] font-semibold text-destructive-foreground">
                  {unreadNotificationsCount > 99 ? '99+' : unreadNotificationsCount}
                </span>
              ) : null}
            </Link>
          </Button>
        )}

        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button variant="outline" size="sm" className="gap-2">
              <UserCircle2 className="h-4 w-4 text-primary" aria-hidden="true" />
              <span className="hidden max-w-[160px] truncate sm:inline">{user.fullName}</span>
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-60">
            <DropdownMenuLabel className="font-normal">
              <div className="space-y-1">
                <p className="truncate text-sm font-medium text-foreground">{user.fullName}</p>
                <p className="truncate text-xs text-muted-foreground">{user.email}</p>
              </div>
            </DropdownMenuLabel>
            <DropdownMenuSeparator />
            <DropdownMenuItem asChild>
              <Link href="/profile">Profile & Preferences</Link>
            </DropdownMenuItem>
            <DropdownMenuItem asChild>
              <Link href="/notifications">Notification Center</Link>
            </DropdownMenuItem>
            {onSignOut ? (
              <>
                <DropdownMenuSeparator />
                <DropdownMenuItem
                  onClick={onSignOut}
                  className="text-destructive focus:text-destructive"
                >
                  <LogOut className="h-4 w-4" aria-hidden="true" />
                  Sign out
                </DropdownMenuItem>
              </>
            ) : null}
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
    </header>
  );
}
