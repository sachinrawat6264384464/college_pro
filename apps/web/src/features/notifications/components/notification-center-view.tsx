'use client';

import { useState } from 'react';
import Link from 'next/link';
import {
  NotificationPriority,
  NotificationType,
  RoleCode,
} from '@cms/shared';
import { zodResolver } from '@hookform/resolvers/zod';
import { BellRing, Check, CheckCheck, ExternalLink, Info, Trash2 } from 'lucide-react';
import { useForm } from 'react-hook-form';
import { FormField } from '@/components/common/form-field';
import { PageHeader } from '@/components/common/page-header';
import { PriorityBadge } from '@/components/common/status-badge';
import { ConfirmDialog } from '@/components/common/status-state';
import { DataTable, type DataTableColumn } from '@/components/data-table/data-table';
import { FilterBar } from '@/components/data-table/filter-bar';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import type { NotificationItem } from '@/features/notifications/api';
import { resolveNotificationHref } from '@/features/notifications/components/notification-bell-menu';
import {
  useNotificationMutations,
  useNotificationsListQuery,
} from '@/features/notifications/hooks';
import {
  type DeadlineReminderFormValues,
  deadlineReminderSchema,
} from '@/features/notifications/schemas';
import { getFriendlyErrorMessage } from '@/lib/api-error';
import { hasAnyRole, useAuthStore } from '@/stores/auth-store';

export function NotificationCenterView() {
  const actor = useAuthStore((state) => state.user);
  const canDispatchReminders = hasAnyRole(actor, [RoleCode.SUPER_ADMIN, RoleCode.COLLEGE_ADMIN]);

  const [page, setPage] = useState(1);
  const [limit, setLimit] = useState(10);
  const [search, setSearch] = useState('');
  const [readFilter, setReadFilter] = useState('ALL');
  const [typeFilter, setTypeFilter] = useState('ALL');
  const [priorityFilter, setPriorityFilter] = useState('ALL');
  const [includeArchived, setIncludeArchived] = useState(false);
  const [sortBy, setSortBy] = useState<'createdAt' | 'priority'>('createdAt');
  const [sortOrder, setSortOrder] = useState<'asc' | 'desc'>('desc');
  const [deleteTarget, setDeleteTarget] = useState<NotificationItem | null>(null);
  const [reminderModalOpen, setReminderModalOpen] = useState(false);

  const listQuery = useNotificationsListQuery({
    page,
    limit,
    search: search.trim() || undefined,
    isRead: readFilter === 'UNREAD' ? false : readFilter === 'READ' ? true : undefined,
    type: typeFilter !== 'ALL' ? (typeFilter as NotificationType) : undefined,
    priority: priorityFilter !== 'ALL' ? (priorityFilter as NotificationPriority) : undefined,
    includeArchived,
    sortBy,
    sortOrder,
  });

  const mutations = useNotificationMutations();

  const reminderForm = useForm<DeadlineReminderFormValues>({
    resolver: zodResolver(deadlineReminderSchema),
    defaultValues: { withinHours: 72 },
  });

  const columns: DataTableColumn<NotificationItem>[] = [
    {
      key: 'title',
      header: 'Notification',
      render: (row) => (
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            {!row.isRead ? (
              <span className="h-2 w-2 rounded-full bg-primary" aria-label="Unread" />
            ) : null}
            <span className={row.isRead ? 'font-medium text-foreground' : 'font-semibold text-foreground'}>
              {row.title}
            </span>
          </div>
          <p className="text-xs text-muted-foreground">{row.message}</p>
        </div>
      ),
    },
    {
      key: 'type',
      header: 'Type',
      render: (row) => <Badge variant="outline">{row.type.replace(/_/g, ' ')}</Badge>,
    },
    {
      key: 'priority',
      header: 'Priority',
      sortable: true,
      render: (row) => <PriorityBadge priority={row.priority} />,
    },
    {
      key: 'createdAt',
      header: 'Received',
      sortable: true,
      render: (row) => (
        <span className="text-xs text-muted-foreground">
          {new Date(row.createdAt).toLocaleString()}
        </span>
      ),
    },
    {
      key: 'actions',
      header: 'Actions',
      render: (row) => {
        const href = resolveNotificationHref(row, actor?.roles ?? []);
        return (
          <div className="flex flex-wrap items-center gap-1.5">
            {href ? (
              <Button variant="outline" size="sm" asChild>
                <Link href={href}>
                  <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                  Open
                </Link>
              </Button>
            ) : null}
            {!row.isRead ? (
              <Button
                variant="outline"
                size="sm"
                onClick={() => mutations.markAsRead.mutate(row.id)}
              >
                <Check className="h-3.5 w-3.5" aria-hidden="true" />
                Mark Read
              </Button>
            ) : null}
            <Button
              variant="ghost"
              size="sm"
              aria-label={`Delete notification ${row.title}`}
              onClick={() => setDeleteTarget(row)}
            >
              <Trash2 className="h-3.5 w-3.5 text-destructive" aria-hidden="true" />
            </Button>
          </div>
        );
      },
    },
  ];

  const hasActiveFilters = Boolean(
    search || readFilter !== 'ALL' || typeFilter !== 'ALL' || priorityFilter !== 'ALL' || includeArchived,
  );

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Inbox & Alerts"
        title="Notification Center"
        description="Review workflow updates, announcement notices, and upcoming submission deadlines."
        actions={
          <>
            {canDispatchReminders ? (
              <Button variant="outline" size="sm" onClick={() => setReminderModalOpen(true)}>
                <BellRing className="h-4 w-4" aria-hidden="true" />
                Dispatch Deadline Reminders
              </Button>
            ) : null}
            <Button
              size="sm"
              disabled={mutations.markAllAsRead.isPending}
              onClick={() => mutations.markAllAsRead.mutate()}
            >
              <CheckCheck className="h-4 w-4" aria-hidden="true" />
              Mark All Read
            </Button>
          </>
        }
      />

      <div className="flex items-start gap-2.5 rounded-lg border bg-card p-3.5 text-xs text-muted-foreground shadow-sm">
        <Info className="mt-0.5 h-4 w-4 shrink-0 text-info" aria-hidden="true" />
        <span>
          Mandatory workflow decisions (<strong>Approved</strong>, <strong>Rejected</strong>,{' '}
          <strong>Changes Requested</strong>) and <strong>SYSTEM</strong> notices always remain
          visible in your inbox regardless of optional channel settings. Manage channel rules under{' '}
          <Link href="/profile" className="font-medium text-primary hover:underline">
            Profile & Preferences
          </Link>
          .
        </span>
      </div>

      <FilterBar
        searchValue={search}
        onSearchChange={(val) => {
          setSearch(val);
          setPage(1);
        }}
        searchPlaceholder="Search notifications..."
        hasActiveFilters={hasActiveFilters}
        onResetFilters={() => {
          setSearch('');
          setReadFilter('ALL');
          setTypeFilter('ALL');
          setPriorityFilter('ALL');
          setIncludeArchived(false);
          setPage(1);
        }}
      >
        <Select
          value={readFilter}
          onValueChange={(v) => {
            setReadFilter(v);
            setPage(1);
          }}
        >
          <SelectTrigger aria-label="Filter by read state" className="w-[140px]">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="ALL">All States</SelectItem>
            <SelectItem value="UNREAD">Unread Only</SelectItem>
            <SelectItem value="READ">Read Only</SelectItem>
          </SelectContent>
        </Select>

        <Select
          value={typeFilter}
          onValueChange={(v) => {
            setTypeFilter(v);
            setPage(1);
          }}
        >
          <SelectTrigger aria-label="Filter by notification type" className="w-[210px]">
            <SelectValue placeholder="All types" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="ALL">All Types</SelectItem>
            {Object.values(NotificationType).map((t) => (
              <SelectItem key={t} value={t}>
                {t.replace(/_/g, ' ')}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>

        <Select
          value={priorityFilter}
          onValueChange={(v) => {
            setPriorityFilter(v);
            setPage(1);
          }}
        >
          <SelectTrigger aria-label="Filter by priority" className="w-[140px]">
            <SelectValue placeholder="Priority" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="ALL">All Priorities</SelectItem>
            {Object.values(NotificationPriority).map((p) => (
              <SelectItem key={p} value={p}>
                {p}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>

        <label className="flex items-center gap-2 text-xs text-muted-foreground">
          <input
            type="checkbox"
            checked={includeArchived}
            onChange={(e) => {
              setIncludeArchived(e.target.checked);
              setPage(1);
            }}
          />
          <span>Include archived</span>
        </label>
      </FilterBar>

      <DataTable
        columns={columns}
        data={listQuery.data?.items ?? []}
        rowKey={(r) => r.id}
        isLoading={listQuery.isLoading}
        errorMessage={listQuery.error ? getFriendlyErrorMessage(listQuery.error) : null}
        onRetry={() => void listQuery.refetch()}
        emptyTitle="Your inbox is clear"
        emptyDescription="No notifications match your active filters."
        sortBy={sortBy}
        sortOrder={sortOrder}
        onSortChange={(k, order) => {
          setSortBy(k as 'createdAt' | 'priority');
          setSortOrder(order);
          setPage(1);
        }}
        pagination={listQuery.data?.meta}
        onPageChange={setPage}
        onLimitChange={(l) => {
          setLimit(l);
          setPage(1);
        }}
      />

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        onOpenChange={(o) => !o && setDeleteTarget(null)}
        title="Archive notification?"
        description="Soft-deleting removes this alert from your default inbox while preserving institutional audit logs."
        confirmLabel="Archive"
        variant="destructive"
        isPending={mutations.deleteNotification.isPending}
        onConfirm={() => {
          if (!deleteTarget) return;
          mutations.deleteNotification.mutate(deleteTarget.id, {
            onSuccess: () => setDeleteTarget(null),
          });
        }}
      />

      <Dialog open={reminderModalOpen} onOpenChange={setReminderModalOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Dispatch Upcoming Deadline Reminders</DialogTitle>
            <DialogDescription>
              Notifies active enrolled students whose open semester deadline falls within the
              selected window (daily idempotent).
            </DialogDescription>
          </DialogHeader>
          <form
            onSubmit={reminderForm.handleSubmit(async (v) => {
              await mutations.dispatchReminders.mutateAsync(v.withinHours);
              setReminderModalOpen(false);
            })}
            className="space-y-4"
          >
            <FormField
              id="rem-hours"
              label="Lookahead Window (Hours)"
              required
              hint="Allowed range: 1 to 336 hours (default 72h)."
              error={reminderForm.formState.errors.withinHours?.message}
            >
              <Input id="rem-hours" type="number" {...reminderForm.register('withinHours')} />
            </FormField>
            <DialogFooter>
              <Button variant="outline" onClick={() => setReminderModalOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" disabled={mutations.dispatchReminders.isPending}>
                {mutations.dispatchReminders.isPending ? 'Dispatching...' : 'Send Reminders'}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
