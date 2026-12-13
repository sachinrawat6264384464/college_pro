'use client';

import { useState } from 'react';
import Link from 'next/link';
import { AnnouncementStatus, NotificationPriority, RoleCode } from '@cms/shared';
import { zodResolver } from '@hookform/resolvers/zod';
import { Archive, Edit3, Plus, Send } from 'lucide-react';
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
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Textarea } from '@/components/ui/textarea';
import { useDepartmentsQuery } from '@/features/core/hooks';
import type { AnnouncementRecord } from '@/features/notifications/api';
import {
  useAnnouncementMutations,
  useAnnouncementsListQuery,
} from '@/features/notifications/hooks';
import {
  ANNOUNCEMENT_STATUS_LABELS,
  type AnnouncementFormValues,
  announcementFormSchema,
} from '@/features/notifications/schemas';
import { getFriendlyErrorMessage } from '@/lib/api-error';
import { formatRoleLabel } from '@/lib/navigation';
import { hasAnyRole, useAuthStore } from '@/stores/auth-store';

const ALL_TARGET_ROLES: readonly RoleCode[] = [
  RoleCode.SUPER_ADMIN,
  RoleCode.COLLEGE_ADMIN,
  RoleCode.HOD,
  RoleCode.DEPARTMENT_COORDINATOR,
  RoleCode.FACULTY,
  RoleCode.STUDENT,
  RoleCode.AUDITOR,
];

function AnnouncementStatusBadge({ status }: { status: AnnouncementStatus }) {
  if (status === AnnouncementStatus.PUBLISHED) {
    return <Badge variant="success">{ANNOUNCEMENT_STATUS_LABELS[status]}</Badge>;
  }
  if (status === AnnouncementStatus.SCHEDULED) {
    return <Badge variant="info">{ANNOUNCEMENT_STATUS_LABELS[status]}</Badge>;
  }
  if (status === AnnouncementStatus.ARCHIVED) {
    return <Badge variant="outline">{ANNOUNCEMENT_STATUS_LABELS[status]}</Badge>;
  }
  return <Badge variant="secondary">{ANNOUNCEMENT_STATUS_LABELS[status]}</Badge>;
}

export function AnnouncementsView() {
  const actor = useAuthStore((state) => state.user);
  const isGlobalAdmin = hasAnyRole(actor, [RoleCode.SUPER_ADMIN, RoleCode.COLLEGE_ADMIN]);
  const isHod = actor?.roles.includes(RoleCode.HOD) ?? false;
  const canManage = isGlobalAdmin || isHod;

  const [tab, setTab] = useState<'feed' | 'manage'>('feed');
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState('');
  const [priorityFilter, setPriorityFilter] = useState('ALL');
  const [unreadOnly, setUnreadOnly] = useState(false);
  const [manageStatusFilter, setManageStatusFilter] = useState('ALL');

  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<AnnouncementRecord | null>(null);
  const [archiveTarget, setArchiveTarget] = useState<AnnouncementRecord | null>(null);

  const departmentsQuery = useDepartmentsQuery({ limit: 100 });
  const allDepartments = departmentsQuery.data?.items ?? [];
  const hodDepartments = allDepartments.filter((dept) => dept.hod?.id === actor?.id);
  const manageableDepartments = isGlobalAdmin ? allDepartments : hodDepartments;

  const feedQuery = useAnnouncementsListQuery({
    page,
    limit: 10,
    search: search.trim() || undefined,
    priority: priorityFilter !== 'ALL' ? (priorityFilter as NotificationPriority) : undefined,
    unreadOnly: unreadOnly ? true : undefined,
    includeManageView: false,
  });

  const manageQuery = useAnnouncementsListQuery({
    page,
    limit: 10,
    search: search.trim() || undefined,
    status: manageStatusFilter !== 'ALL' ? (manageStatusFilter as AnnouncementStatus) : undefined,
    includeManageView: true,
  });

  const mutations = useAnnouncementMutations();

  const form = useForm<AnnouncementFormValues>({
    resolver: zodResolver(announcementFormSchema),
    defaultValues: {
      title: '',
      content: '',
      category: 'GENERAL',
      priority: NotificationPriority.NORMAL,
      departmentId: isGlobalAdmin ? 'INSTITUTION' : (hodDepartments[0]?.id ?? ''),
      targetRoles: [],
      startsAt: '',
      expiresAt: '',
      publishMode: 'NOW',
      scheduledFor: '',
    },
  });

  const openCreateModal = () => {
    setEditing(null);
    form.reset({
      title: '',
      content: '',
      category: 'GENERAL',
      priority: NotificationPriority.NORMAL,
      departmentId: isGlobalAdmin ? 'INSTITUTION' : (hodDepartments[0]?.id ?? ''),
      targetRoles: [],
      startsAt: '',
      expiresAt: '',
      publishMode: 'NOW',
      scheduledFor: '',
    });
    setModalOpen(true);
  };

  const openEditModal = (row: AnnouncementRecord) => {
    setEditing(row);
    form.reset({
      title: row.title,
      content: row.content,
      category: row.category,
      priority: row.priority,
      departmentId: row.departmentId ?? 'INSTITUTION',
      targetRoles: row.targetRoles,
      startsAt: row.startsAt ? row.startsAt.slice(0, 16) : '',
      expiresAt: row.expiresAt ? row.expiresAt.slice(0, 16) : '',
      publishMode: row.status === AnnouncementStatus.SCHEDULED ? 'SCHEDULE' : 'DRAFT',
      scheduledFor: row.publishedAt ? row.publishedAt.slice(0, 16) : '',
    });
    setModalOpen(true);
  };

  const handleSubmit = async (values: AnnouncementFormValues) => {
    const resolvedDeptId =
      values.departmentId === 'INSTITUTION' ? null : values.departmentId || null;

    if (editing) {
      await mutations.updateAnnouncement.mutateAsync({
        id: editing.id,
        payload: {
          title: values.title,
          content: values.content,
          category: values.category,
          priority: values.priority,
          departmentId: resolvedDeptId,
          targetRoles: values.targetRoles,
          startsAt: values.startsAt ? new Date(values.startsAt).toISOString() : null,
          expiresAt: values.expiresAt ? new Date(values.expiresAt).toISOString() : null,
        },
      });
    } else {
      await mutations.createAnnouncement.mutateAsync({
        title: values.title,
        content: values.content,
        category: values.category,
        priority: values.priority,
        departmentId: resolvedDeptId,
        targetRoles: values.targetRoles,
        startsAt: values.startsAt ? new Date(values.startsAt).toISOString() : undefined,
        expiresAt: values.expiresAt ? new Date(values.expiresAt).toISOString() : undefined,
        publishNow: values.publishMode === 'NOW',
        scheduledFor:
          values.publishMode === 'SCHEDULE' && values.scheduledFor
            ? new Date(values.scheduledFor).toISOString()
            : undefined,
      });
    }
    setModalOpen(false);
  };

  const feedColumns: DataTableColumn<AnnouncementRecord>[] = [
    {
      key: 'title',
      header: 'Announcement',
      render: (r) => (
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            {!r.isRead ? <span className="h-2 w-2 rounded-full bg-primary" aria-label="Unread" /> : null}
            <Link href={`/announcements/${r.id}`} className="font-semibold text-primary hover:underline">
              {r.title}
            </Link>
          </div>
          <p className="line-clamp-2 text-xs text-muted-foreground">{r.content}</p>
        </div>
      ),
    },
    {
      key: 'audience',
      header: 'Audience',
      render: (r) => (
        <div className="flex flex-wrap gap-1 text-xs">
          <Badge variant="secondary">{r.department ? r.department.code : 'Institution-Wide'}</Badge>
          {r.targetRoles.length > 0 ? (
            <Badge variant="outline">{r.targetRoles.length} Role(s)</Badge>
          ) : (
            <Badge variant="outline">All Roles</Badge>
          )}
        </div>
      ),
    },
    { key: 'priority', header: 'Priority', render: (r) => <PriorityBadge priority={r.priority} /> },
    {
      key: 'publishedAt',
      header: 'Published',
      render: (r) =>
        r.publishedAt ? new Date(r.publishedAt).toLocaleDateString() : new Date(r.createdAt).toLocaleDateString(),
    },
    {
      key: 'action',
      header: 'Read',
      render: (r) => (
        <Button variant="outline" size="sm" asChild>
          <Link href={`/announcements/${r.id}`}>View</Link>
        </Button>
      ),
    },
  ];

  const manageColumns: DataTableColumn<AnnouncementRecord>[] = [
    {
      key: 'title',
      header: 'Announcement',
      render: (r) => (
        <div>
          <Link href={`/announcements/${r.id}`} className="font-semibold text-primary hover:underline">
            {r.title}
          </Link>
          <p className="text-xs text-muted-foreground">
            {r.department ? r.department.code : 'Institution-Wide'} • {r.category}
          </p>
        </div>
      ),
    },
    {
      key: 'status',
      header: 'Status',
      render: (r) => <AnnouncementStatusBadge status={r.status} />,
    },
    { key: 'priority', header: 'Priority', render: (r) => <PriorityBadge priority={r.priority} /> },
    {
      key: 'actions',
      header: 'Actions',
      render: (r) => (
        <div className="flex flex-wrap gap-1.5">
          {r.status === AnnouncementStatus.DRAFT || r.status === AnnouncementStatus.SCHEDULED ? (
            <>
              <Button variant="outline" size="sm" onClick={() => openEditModal(r)}>
                <Edit3 className="h-3.5 w-3.5" aria-hidden="true" />
                Edit
              </Button>
              <Button
                size="sm"
                onClick={() => mutations.publishAnnouncement.mutate({ id: r.id })}
              >
                <Send className="h-3.5 w-3.5" aria-hidden="true" />
                Publish Now
              </Button>
            </>
          ) : null}
          {r.status !== AnnouncementStatus.ARCHIVED ? (
            <Button variant="ghost" size="sm" onClick={() => setArchiveTarget(r)}>
              <Archive className="h-3.5 w-3.5 text-destructive" aria-hidden="true" />
              Archive
            </Button>
          ) : null}
        </div>
      ),
    },
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Communications"
        title="Announcements"
        description={
          canManage
            ? isGlobalAdmin
              ? 'Read notices or publish institution-wide and department-targeted announcements.'
              : 'Read notices or publish announcements strictly for your assigned department(s).'
            : 'Institutional and department announcements targeted to your role.'
        }
        actions={
          canManage ? (
            <Button size="sm" onClick={openCreateModal}>
              <Plus className="h-4 w-4" aria-hidden="true" />
              New Announcement
            </Button>
          ) : undefined
        }
      />

      <Tabs
        value={tab}
        onValueChange={(v) => {
          setTab(v as 'feed' | 'manage');
          setPage(1);
        }}
        className="space-y-4"
      >
        {canManage ? (
          <TabsList>
            <TabsTrigger value="feed">Published Notices</TabsTrigger>
            <TabsTrigger value="manage">Manage Announcements</TabsTrigger>
          </TabsList>
        ) : null}

        <FilterBar
          searchValue={search}
          onSearchChange={(val) => {
            setSearch(val);
            setPage(1);
          }}
          searchPlaceholder="Search announcements..."
          hasActiveFilters={Boolean(
            search || priorityFilter !== 'ALL' || unreadOnly || manageStatusFilter !== 'ALL',
          )}
          onResetFilters={() => {
            setSearch('');
            setPriorityFilter('ALL');
            setUnreadOnly(false);
            setManageStatusFilter('ALL');
            setPage(1);
          }}
        >
          {tab === 'feed' ? (
            <>
              <Select
                value={priorityFilter}
                onValueChange={(v) => {
                  setPriorityFilter(v);
                  setPage(1);
                }}
              >
                <SelectTrigger aria-label="Filter by priority" className="w-[150px]">
                  <SelectValue />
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
                  checked={unreadOnly}
                  onChange={(e) => {
                    setUnreadOnly(e.target.checked);
                    setPage(1);
                  }}
                />
                <span>Unread only</span>
              </label>
            </>
          ) : (
            <Select
              value={manageStatusFilter}
              onValueChange={(v) => {
                setManageStatusFilter(v);
                setPage(1);
              }}
            >
              <SelectTrigger aria-label="Filter manage status" className="w-[160px]">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="ALL">All Statuses</SelectItem>
                {Object.values(AnnouncementStatus).map((st) => (
                  <SelectItem key={st} value={st}>
                    {st}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          )}
        </FilterBar>

        <TabsContent value="feed">
          <DataTable
            columns={feedColumns}
            data={feedQuery.data?.items ?? []}
            rowKey={(r) => r.id}
            isLoading={feedQuery.isLoading}
            errorMessage={feedQuery.error ? getFriendlyErrorMessage(feedQuery.error) : null}
            pagination={feedQuery.data?.meta}
            onPageChange={setPage}
          />
        </TabsContent>

        {canManage ? (
          <TabsContent value="manage">
            <DataTable
              columns={manageColumns}
              data={manageQuery.data?.items ?? []}
              rowKey={(r) => r.id}
              isLoading={manageQuery.isLoading}
              errorMessage={manageQuery.error ? getFriendlyErrorMessage(manageQuery.error) : null}
              pagination={manageQuery.data?.meta}
              onPageChange={setPage}
            />
          </TabsContent>
        ) : null}
      </Tabs>

      {/* Create / Edit Announcement Modal */}
      <Dialog open={modalOpen} onOpenChange={setModalOpen}>
        <DialogContent className="max-h-[90vh] max-w-2xl overflow-y-auto">
          <DialogHeader>
            <DialogTitle>{editing ? 'Edit Announcement' : 'Create Announcement'}</DialogTitle>
            <DialogDescription>
              {isGlobalAdmin
                ? 'Choose institution-wide or department targeting. HIGH and CRITICAL announcements also trigger email delivery for eligible subscribers.'
                : 'HOD announcements are strictly scoped to your assigned department.'}
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={form.handleSubmit(handleSubmit)} className="space-y-3">
            <FormField
              id="ann-title"
              label="Title"
              required
              error={form.formState.errors.title?.message}
            >
              <Input id="ann-title" {...form.register('title')} />
            </FormField>

            <FormField
              id="ann-content"
              label="Announcement Content"
              required
              error={form.formState.errors.content?.message}
            >
              <Textarea id="ann-content" rows={4} {...form.register('content')} />
            </FormField>

            <div className="grid gap-3 sm:grid-cols-3">
              <FormField id="ann-cat" label="Category" required>
                <Input id="ann-cat" placeholder="ACADEMIC" {...form.register('category')} />
              </FormField>

              <FormField id="ann-prio" label="Priority" required>
                <Select
                  value={form.watch('priority')}
                  onValueChange={(v) => form.setValue('priority', v as NotificationPriority)}
                >
                  <SelectTrigger id="ann-prio">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {Object.values(NotificationPriority).map((p) => (
                      <SelectItem key={p} value={p}>
                        {p}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </FormField>

              <FormField id="ann-dept" label="Department Scope" required>
                <Select
                  value={form.watch('departmentId')}
                  onValueChange={(v) => form.setValue('departmentId', v)}
                >
                  <SelectTrigger id="ann-dept">
                    <SelectValue placeholder="Select scope" />
                  </SelectTrigger>
                  <SelectContent>
                    {isGlobalAdmin ? (
                      <SelectItem value="INSTITUTION">Institution-Wide</SelectItem>
                    ) : null}
                    {manageableDepartments.map((d) => (
                      <SelectItem key={d.id} value={d.id}>
                        {d.code} — {d.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </FormField>
            </div>

            <div className="space-y-1.5">
              <p className="text-sm font-medium">
                Target Roles (leave unchecked to target all roles)
              </p>
              <div className="grid grid-cols-2 gap-2 rounded-md border p-3 text-xs sm:grid-cols-3">
                {ALL_TARGET_ROLES.map((role) => {
                  const selected = form.watch('targetRoles');
                  const checked = selected.includes(role);
                  return (
                    <label key={role} className="flex cursor-pointer items-center gap-2">
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={(e) => {
                          const next = e.target.checked
                            ? [...selected, role]
                            : selected.filter((r) => r !== role);
                          form.setValue('targetRoles', next);
                        }}
                      />
                      <span>{formatRoleLabel(role)}</span>
                    </label>
                  );
                })}
              </div>
            </div>

            {!editing ? (
              <div className="grid gap-3 sm:grid-cols-2">
                <FormField id="ann-pub-mode" label="Publication Mode">
                  <Select
                    value={form.watch('publishMode')}
                    onValueChange={(v) =>
                      form.setValue('publishMode', v as AnnouncementFormValues['publishMode'])
                    }
                  >
                    <SelectTrigger id="ann-pub-mode">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="NOW">Publish Immediately</SelectItem>
                      <SelectItem value="SCHEDULE">Schedule for Later</SelectItem>
                      <SelectItem value="DRAFT">Save as Draft</SelectItem>
                    </SelectContent>
                  </Select>
                </FormField>

                {form.watch('publishMode') === 'SCHEDULE' ? (
                  <FormField id="ann-sched" label="Scheduled Date & Time" required>
                    <Input
                      id="ann-sched"
                      type="datetime-local"
                      {...form.register('scheduledFor')}
                    />
                  </FormField>
                ) : null}
              </div>
            ) : null}

            <div className="grid gap-3 sm:grid-cols-2">
              <FormField id="ann-starts" label="Visibility Starts At (Optional)">
                <Input id="ann-starts" type="datetime-local" {...form.register('startsAt')} />
              </FormField>
              <FormField id="ann-expires" label="Expires At (Optional)">
                <Input id="ann-expires" type="datetime-local" {...form.register('expiresAt')} />
              </FormField>
            </div>

            <DialogFooter>
              <Button variant="outline" onClick={() => setModalOpen(false)}>
                Cancel
              </Button>
              <Button
                type="submit"
                disabled={
                  mutations.createAnnouncement.isPending || mutations.updateAnnouncement.isPending
                }
              >
                {editing ? 'Save Changes' : 'Create Announcement'}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <ConfirmDialog
        open={Boolean(archiveTarget)}
        onOpenChange={(o) => !o && setArchiveTarget(null)}
        title="Archive announcement?"
        description="Archived notices are removed from active feeds while preserving read history and audit logs."
        confirmLabel="Archive"
        variant="destructive"
        isPending={mutations.archiveAnnouncement.isPending}
        onConfirm={() => {
          if (!archiveTarget) return;
          mutations.archiveAnnouncement.mutate(archiveTarget.id, {
            onSuccess: () => setArchiveTarget(null),
          });
        }}
      />
    </div>
  );
}
