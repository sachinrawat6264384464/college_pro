'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { AchievementLevel, SemesterStatus, SubmissionStatus } from '@cms/shared';
import { zodResolver } from '@hookform/resolvers/zod';
import { CalendarClock, Plus } from 'lucide-react';
import { useForm } from 'react-hook-form';
import { FormField } from '@/components/common/form-field';
import { PageHeader } from '@/components/common/page-header';
import { SubmissionStatusBadge } from '@/components/common/status-badge';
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
import type { AchievementCatalogItem, SubmissionListItem } from '@/features/achievements/api';
import { CategoriesCatalogPanel } from '@/features/achievements/components/categories-catalog-panel';
import {
  useAchievementMutations,
  useCategoriesQuery,
  useMySubmissionsQuery,
} from '@/features/achievements/hooks';
import { type SubmissionFormValues, submissionFormSchema } from '@/features/achievements/schemas';
import { useSemestersQuery } from '@/features/core/hooks';
import { getFriendlyErrorMessage } from '@/lib/api-error';

export function MySubmissionsView() {
  const router = useRouter();
  const [page, setPage] = useState(1);
  const [limit, setLimit] = useState(10);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [semesterFilter, setSemesterFilter] = useState('ALL');
  const [categoryFilter, setCategoryFilter] = useState('ALL');
  const [sortBy, setSortBy] = useState<'createdAt' | 'submittedAt' | 'achievementDate' | 'status'>(
    'createdAt',
  );
  const [sortOrder, setSortOrder] = useState<'asc' | 'desc'>('desc');
  const [createOpen, setCreateOpen] = useState(false);

  const submissionsQuery = useMySubmissionsQuery({
    page,
    limit,
    search: search.trim() || undefined,
    semesterId: semesterFilter !== 'ALL' ? semesterFilter : undefined,
    status: statusFilter !== 'ALL' ? (statusFilter as SubmissionStatus) : undefined,
    categoryId: categoryFilter !== 'ALL' ? categoryFilter : undefined,
    sortBy,
    sortOrder,
  });

  const categoriesQuery = useCategoriesQuery({ isActive: true, limit: 50 });
  const activeSemestersQuery = useSemestersQuery({ limit: 50 });
  const mutations = useAchievementMutations();

  const form = useForm<SubmissionFormValues>({
    resolver: zodResolver(submissionFormSchema),
    defaultValues: {
      categoryId: '',
      achievementId: '',
      eventName: '',
      organizerName: '',
      level: AchievementLevel.COLLEGE,
      achievementDate: '',
      positionOrAward: '',
      description: '',
      submitNow: false,
    },
  });

  const activeCategoryId = form.watch('categoryId');
  const selectedCategory = (
    Array.isArray(categoriesQuery.data?.items) ? categoriesQuery.data.items : []
  ).find((c) => c.id === activeCategoryId);
  const requiresCert = selectedCategory?.requiresCertificate ?? true;

  const openFromCatalog = (ev: AchievementCatalogItem) => {
    form.reset({
      categoryId: ev.category.id,
      achievementId: ev.id,
      eventName: ev.title,
      organizerName: ev.organizerName,
      level: ev.level,
      achievementDate: ev.eventDate.slice(0, 10),
      positionOrAward: '',
      description: ev.description ?? '',
      submitNow: false,
    });
    setCreateOpen(true);
  };

  const handleCreate = async (values: SubmissionFormValues) => {
    const created = await mutations.createSubmission.mutateAsync({
      categoryId: values.categoryId,
      achievementId: values.achievementId || undefined,
      eventName: values.eventName,
      organizerName: values.organizerName,
      level: values.level,
      achievementDate: values.achievementDate,
      positionOrAward: values.positionOrAward || undefined,
      description: values.description || undefined,
      submitNow: requiresCert ? false : Boolean(values.submitNow),
    });
    form.reset();
    setCreateOpen(false);
    router.push(`/submissions/${created.id}`);
  };

  const columns: DataTableColumn<SubmissionListItem>[] = [
    {
      key: 'eventName',
      header: 'Achievement',
      render: (r) => (
        <div>
          <Link href={`/submissions/${r.id}`} className="font-semibold text-primary hover:underline">
            {r.eventName}
          </Link>
          <p className="text-xs text-muted-foreground">
            {r.organizerName} • {r.category.name}
          </p>
        </div>
      ),
    },
    {
      key: 'semester',
      header: 'Semester',
      render: (r) => <Badge variant="outline">Sem {r.semester.number}</Badge>,
    },
    {
      key: 'achievementDate',
      header: 'Event Date',
      sortable: true,
      render: (r) => new Date(r.achievementDate).toLocaleDateString(),
    },
    {
      key: 'status',
      header: 'Status',
      sortable: true,
      render: (r) => (
        <div className="flex flex-wrap items-center gap-1.5">
          <SubmissionStatusBadge status={r.status} />
          {r.isLate ? <Badge variant="warning">Late</Badge> : null}
          {r.submissionVersion > 1 ? (
            <Badge variant="outline">v{r.submissionVersion}</Badge>
          ) : null}
        </div>
      ),
    },
    {
      key: 'certificates',
      header: 'Files',
      render: (r) => <span className="tabular-nums">{r._count.certificates}</span>,
    },
    {
      key: 'actions',
      header: 'Manage',
      render: (r) => (
        <Button variant="outline" size="sm" asChild>
          <Link href={`/submissions/${r.id}`}>
            {r.status === SubmissionStatus.DRAFT || r.status === SubmissionStatus.CHANGES_REQUESTED
              ? 'Open / Edit'
              : 'View'}
          </Link>
        </Button>
      ),
    },
  ];

  const activeSemester =
    (activeSemestersQuery.data?.items ?? []).find((s) => s.status === SemesterStatus.ACTIVE) ??
    activeSemestersQuery.data?.items[0];

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Student Achievements"
        title="My Achievements"
        description="Create draft achievements, attach verified PDF/JPG/PNG certificates, and track coordinator approval status."
        actions={
          <Button size="sm" onClick={() => setCreateOpen(true)}>
            <Plus className="h-4 w-4" aria-hidden="true" />
            New Achievement
          </Button>
        }
      />

      {activeSemester ? (
        <div className="flex items-start gap-3 rounded-lg border bg-card p-3.5 text-sm shadow-sm">
          <CalendarClock className="mt-0.5 h-4 w-4 shrink-0 text-primary" aria-hidden="true" />
          <div className="space-y-0.5">
            <p className="font-medium text-foreground">
              Active Term: {activeSemester.name} ({activeSemester.academicYear.label})
            </p>
            <p className="text-xs text-muted-foreground">
              {activeSemester.submissionDeadline
                ? `Submission deadline: ${new Date(activeSemester.submissionDeadline).toLocaleDateString()}`
                : 'No submission cutoff configured.'}
              {activeSemester.allowLateSubmissions && activeSemester.lateSubmissionUntil
                ? ` • Late grace window open until ${new Date(activeSemester.lateSubmissionUntil).toLocaleDateString()} (flagged Late).`
                : ''}
            </p>
          </div>
        </div>
      ) : null}

      <Tabs defaultValue="submissions" className="space-y-4">
        <TabsList>
          <TabsTrigger value="submissions">My Submissions</TabsTrigger>
          <TabsTrigger value="catalog">Categories & Event Catalog</TabsTrigger>
        </TabsList>

        <TabsContent value="submissions" className="space-y-4">
          <FilterBar
            searchValue={search}
            onSearchChange={(val) => {
              setSearch(val);
              setPage(1);
            }}
            searchPlaceholder="Search event or organizer..."
            hasActiveFilters={Boolean(
              search || statusFilter !== 'ALL' || semesterFilter !== 'ALL' || categoryFilter !== 'ALL',
            )}
            onResetFilters={() => {
              setSearch('');
              setStatusFilter('ALL');
              setSemesterFilter('ALL');
              setCategoryFilter('ALL');
              setPage(1);
            }}
          >
            <Select
              value={statusFilter}
              onValueChange={(v) => {
                setStatusFilter(v);
                setPage(1);
              }}
            >
              <SelectTrigger aria-label="Filter by status" className="w-[180px]">
                <SelectValue placeholder="All statuses" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="ALL">All Statuses</SelectItem>
                <SelectItem value={SubmissionStatus.DRAFT}>Draft</SelectItem>
                <SelectItem value={SubmissionStatus.SUBMITTED}>
                  Pending (Waiting for Coordinator Approval)
                </SelectItem>
                <SelectItem value={SubmissionStatus.UNDER_REVIEW}>
                  Under Review (Waiting for Approval)
                </SelectItem>
                <SelectItem value={SubmissionStatus.CHANGES_REQUESTED}>Changes Requested</SelectItem>
                <SelectItem value={SubmissionStatus.APPROVED}>Approved</SelectItem>
                <SelectItem value={SubmissionStatus.REJECTED}>Rejected</SelectItem>
              </SelectContent>
            </Select>

            <Select
              value={categoryFilter}
              onValueChange={(v) => {
                setCategoryFilter(v);
                setPage(1);
              }}
            >
              <SelectTrigger aria-label="Filter by category" className="w-[200px]">
                <SelectValue placeholder="All categories" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="ALL">All Categories</SelectItem>
                {(Array.isArray(categoriesQuery.data?.items) ? categoriesQuery.data.items : []).map(
                  (c) => (
                    <SelectItem key={c.id} value={c.id}>
                      {c.name}
                    </SelectItem>
                  ),
                )}
              </SelectContent>
            </Select>

            <Select
              value={semesterFilter}
              onValueChange={(v) => {
                setSemesterFilter(v);
                setPage(1);
              }}
            >
              <SelectTrigger aria-label="Filter by semester" className="w-[180px]">
                <SelectValue placeholder="All semesters" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="ALL">All Semesters</SelectItem>
                {(
                  Array.isArray(activeSemestersQuery.data?.items)
                    ? activeSemestersQuery.data.items
                    : []
                ).map((s) => (
                  <SelectItem key={s.id} value={s.id}>
                    Sem {s.number} — {s.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </FilterBar>

          <DataTable
            columns={columns}
            data={submissionsQuery.data?.items ?? []}
            rowKey={(r) => r.id}
            isLoading={submissionsQuery.isLoading}
            errorMessage={
              submissionsQuery.error ? getFriendlyErrorMessage(submissionsQuery.error) : null
            }
            onRetry={() => void submissionsQuery.refetch()}
            sortBy={sortBy}
            sortOrder={sortOrder}
            onSortChange={(k, order) => {
              setSortBy(k as typeof sortBy);
              setSortOrder(order);
              setPage(1);
            }}
            pagination={submissionsQuery.data?.meta}
            onPageChange={setPage}
            onLimitChange={(l) => {
              setLimit(l);
              setPage(1);
            }}
          />
        </TabsContent>

        <TabsContent value="catalog">
          <CategoriesCatalogPanel onSelectEventForSubmission={openFromCatalog} />
        </TabsContent>
      </Tabs>

      {/* Create Draft / Submission Modal */}
      <Dialog open={createOpen} onOpenChange={setCreateOpen}>
        <DialogContent className="max-h-[90vh] max-w-xl overflow-y-auto">
          <DialogHeader>
            <DialogTitle>New Achievement Submission</DialogTitle>
            <DialogDescription>
              {requiresCert
                ? 'Save your draft first, then upload your certificate on the submission detail page before submitting.'
                : 'Fill in event details and save as a draft or submit immediately.'}
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={form.handleSubmit(handleCreate)} className="space-y-3">
            <FormField
              id="sub-cat"
              label="Category"
              required
              error={form.formState.errors.categoryId?.message}
            >
              <Select
                value={form.watch('categoryId')}
                onValueChange={(val) => form.setValue('categoryId', val, { shouldValidate: true })}
              >
                <SelectTrigger id="sub-cat">
                  <SelectValue placeholder="Select category" />
                </SelectTrigger>
                <SelectContent>
                  {(categoriesQuery.data?.items ?? []).map((c) => (
                    <SelectItem key={c.id} value={c.id}>
                      {c.name} ({c.requiresCertificate ? 'Cert required' : 'Optional cert'})
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </FormField>

            <FormField
              id="sub-ev"
              label="Event Name"
              required
              error={form.formState.errors.eventName?.message}
            >
              <Input id="sub-ev" {...form.register('eventName')} />
            </FormField>

            <FormField
              id="sub-org"
              label="Organizer Name"
              required
              error={form.formState.errors.organizerName?.message}
            >
              <Input id="sub-org" {...form.register('organizerName')} />
            </FormField>

            <div className="grid grid-cols-2 gap-3">
              <FormField id="sub-lvl" label="Level" required>
                <Select
                  value={form.watch('level')}
                  onValueChange={(val) => form.setValue('level', val as AchievementLevel)}
                >
                  <SelectTrigger id="sub-lvl">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {Object.values(AchievementLevel).map((lvl) => (
                      <SelectItem key={lvl} value={lvl}>
                        {lvl}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </FormField>
              <FormField
                id="sub-date"
                label="Achievement Date"
                required
                error={form.formState.errors.achievementDate?.message}
              >
                <Input id="sub-date" type="date" {...form.register('achievementDate')} />
              </FormField>
            </div>

            <FormField id="sub-award" label="Position / Award">
              <Input
                id="sub-award"
                placeholder="e.g. Winner / Participant"
                {...form.register('positionOrAward')}
              />
            </FormField>

            <FormField id="sub-desc" label="Description">
              <Textarea id="sub-desc" {...form.register('description')} />
            </FormField>

            {!requiresCert ? (
              <label className="flex items-center gap-2 text-sm">
                <input type="checkbox" {...form.register('submitNow')} />
                <span>Submit immediately for review</span>
              </label>
            ) : null}

            <DialogFooter>
              <Button variant="outline" onClick={() => setCreateOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" disabled={mutations.createSubmission.isPending}>
                {mutations.createSubmission.isPending
                  ? 'Saving...'
                  : requiresCert
                    ? 'Save Draft & Attach Certificate'
                    : 'Save Achievement'}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
