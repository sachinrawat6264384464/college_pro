'use client';

import { useState } from 'react';
import Link from 'next/link';
import { Bell, CheckCheck } from 'lucide-react';
import { RoleCode } from '@cms/shared';
import { PriorityBadge } from '@/components/common/status-badge';
import { Button } from '@/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import {
  useNotificationMutations,
  useNotificationsListQuery,
} from '@/features/notifications/hooks';
import type { NotificationItem } from '@/features/notifications/api';
import { hasAnyRole, useAuthStore } from '@/stores/auth-store';

export function resolveNotificationHref(
  item: Pick<NotificationItem, 'entityType' | 'entityId'>,
  roles: readonly RoleCode[],
): string | null {
  if (!item.entityId) {
    return null;
  }
  if (item.entityType === 'Announcement') {
    return `/announcements/${item.entityId}`;
  }
  if (item.entityType === 'AchievementSubmission') {
    const canReview = roles.some((role) =>
      [
        RoleCode.SUPER_ADMIN,
        RoleCode.COLLEGE_ADMIN,
        RoleCode.HOD,
        RoleCode.DEPARTMENT_COORDINATOR,
        RoleCode.AUDITOR,
      ].includes(role),
    );
    return canReview ? `/reviews/${item.entityId}` : `/submissions/${item.entityId}`;
  }
  return null;
}

export function NotificationBellMenu({ unreadCount }: { unreadCount: number }) {
  const actor = useAuthStore((state) => state.user);
  const [open, setOpen] = useState(false);

  const listQuery = useNotificationsListQuery({ limit: 6 }, open);
  const mutations = useNotificationMutations();
  const isStaff = actor
    ? hasAnyRole(actor, [
        RoleCode.SUPER_ADMIN,
        RoleCode.COLLEGE_ADMIN,
        RoleCode.HOD,
        RoleCode.DEPARTMENT_COORDINATOR,
        RoleCode.AUDITOR,
      ])
    : false;
  void isStaff;

  return (
    <DropdownMenu open={open} onOpenChange={setOpen}>
      <DropdownMenuTrigger asChild>
        <Button
          variant="ghost"
          size="icon"
          className="relative"
          aria-label={
            unreadCount > 0 ? `Notifications (${unreadCount} unread)` : 'Notifications'
          }
        >
          <Bell className="h-4 w-4" aria-hidden="true" />
          {unreadCount > 0 ? (
            <span className="tabular-nums absolute -right-0.5 -top-0.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-destructive px-1 text-[10px] font-semibold text-destructive-foreground">
              {unreadCount > 99 ? '99+' : unreadCount}
            </span>
          ) : null}
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-80">
        <div className="flex items-center justify-between px-2.5 py-2">
          <DropdownMenuLabel className="p-0 text-xs font-semibold uppercase tracking-wider">
            Notifications ({unreadCount} unread)
          </DropdownMenuLabel>
          {unreadCount > 0 ? (
            <button
              type="button"
              onClick={() => mutations.markAllAsRead.mutate()}
              className="inline-flex items-center gap-1 text-xs font-medium text-primary hover:underline"
            >
              <CheckCheck className="h-3.5 w-3.5" aria-hidden="true" />
              Mark all read
            </button>
          ) : null}
        </div>
        <DropdownMenuSeparator />

        {listQuery.isLoading ? (
          <div className="px-3 py-4 text-xs text-muted-foreground">Loading notifications...</div>
        ) : (listQuery.data?.items ?? []).length === 0 ? (
          <div className="px-3 py-6 text-center text-xs text-muted-foreground">
            You have no notifications.
          </div>
        ) : (
          <div className="max-h-80 overflow-y-auto">
            {(listQuery.data?.items ?? []).map((item) => {
              const targetHref = resolveNotificationHref(item, actor?.roles ?? []);
              return (
                <DropdownMenuItem
                  key={item.id}
                  onSelect={() => {
                    if (!item.isRead) {
                      mutations.markAsRead.mutate(item.id);
                    }
                  }}
                  className="flex flex-col items-start gap-1 py-2.5"
                  asChild={Boolean(targetHref)}
                >
                  {targetHref ? (
                    <Link href={targetHref}>
                      <div className="flex w-full items-center justify-between gap-2">
                        <span className="truncate text-xs font-semibold text-foreground">
                          {item.title}
                        </span>
                        <PriorityBadge priority={item.priority} />
                      </div>
                      <p className="line-clamp-2 text-xs text-muted-foreground">{item.message}</p>
                      <span className="text-[11px] text-muted-foreground">
                        {item.isRead ? 'Read' : 'Unread'} •{' '}
                        {new Date(item.createdAt).toLocaleDateString()}
                      </span>
                    </Link>
                  ) : (
                    <div>
                      <div className="flex w-full items-center justify-between gap-2">
                        <span className="truncate text-xs font-semibold text-foreground">
                          {item.title}
                        </span>
                        <PriorityBadge priority={item.priority} />
                      </div>
                      <p className="line-clamp-2 text-xs text-muted-foreground">{item.message}</p>
                    </div>
                  )}
                </DropdownMenuItem>
              );
            })}
          </div>
        )}

        <DropdownMenuSeparator />
        <DropdownMenuItem asChild className="justify-center text-xs font-semibold text-primary">
          <Link href="/notifications">Open Notification Center</Link>
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
