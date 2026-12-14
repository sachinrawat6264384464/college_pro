'use client';

import { useState } from 'react';
import Link from 'next/link';
import { RoleCode, SubmissionStatus } from '@cms/shared';
import { AlertTriangle, CheckSquare } from 'lucide-react';
import { PageHeader } from '@/components/common/page-header';
import { SubmissionStatusBadge } from '@/components/common/status-badge';
import { DataTable, type DataTableColumn } from '@/components/data-table/data-table';
import { FilterBar } from '@/components/data-table/filter-bar';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { useCategoriesQuery } from '@/features/achievements/hooks';
import { useBranchesQuery, useDepartmentsQuery, useSemestersQuery } from '@/features/core/hooks';
import type { ReviewQueueItem } from '@/features/reviews/api';
import { useReviewQueueQuery } from '@/features/reviews/hooks';
import { getFriendlyErrorMessage } from '@/lib/api-error';
import { hasAnyRole, useAuthStore } from '@/stores/auth-store';

type QueueStatusFilter =
  | 'PENDING_QUEUE'
  | 'INCLUDE_ALL'
  | SubmissionStatus.SUBMITTED
  | SubmissionStatus.UNDER_REVIEW
  | SubmissionStatus.CHANGES_REQUESTED
  | SubmissionStatus.APPROVED
  | SubmissionStatus.REJECTED;

export function ReviewQueueView() {
  const actor = useAuthStore((state) => state.user);
  const isCoordinator = actor?.roles.includes(RoleCode.DEPARTMENT_COORDINATOR) ?? false;
  const isAdmin = hasAnyRole(actor, [RoleCode.ADMIN]);

  const [page, setPage] = useState(1);
  const [limit, setLimit] = useState(10);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<QueueStatusFilter>('PENDING_QUEUE');
  const [departmentFilter, setDepartmentFilter] = useState('ALL');
  const [branchFilter, setBranchFilter] = useState('ALL');
  const [semesterFilter, setSemesterFilter] = useState('ALL');
  const [categoryFilter, setCategoryFilter] = useState('ALL');
  const [duplicateOnly, setDuplicateOnly] = useState('ALL');
  const [lateOnly, setLateOnly] = useState('ALL');
  const [sortBy, setSortBy] = useState<
    'submittedAt' | 'createdAt' | 'achievementDate' | 'lastReviewedAt'
  >('submittedAt');
  const [sortOrder, setSortOrder] = useState<'asc' | 'desc'>('desc');

  const queueQuery = useReviewQueueQuery({
    page,
    limit,
    search: search.trim() || undefined,
    status:
      statusFilter !== 'PENDING_QUEUE' && statusFilter !== 'INCLUDE_ALL'
        ? statusFilter
        : undefined,
    includeDecided: statusFilter === 'INCLUDE_ALL' ? true : undefined,
    departmentId: departmentFilter !== 'ALL' ? departmentFilter : undefined,
    branchId: branchFilter !== 'ALL' ? branchFilter : undefined,
    semesterId: semesterFilter !== 'ALL' ? semesterFilter : undefined,
    categoryId: categoryFilter !== 'ALL' ? categoryFilter : undefined,
    hasDuplicateWarning: duplicateOnly === 'DUPLICATES' ? true : undefined,
    isLate: lateOnly === 'LATE' ? true : undefined,
    sortBy,
    sortOrder,
  });

  const departmentsQuery = useDepartmentsQuery({ limit: 100 });
  const branchesQuery = useBranchesQuery({ limit: 100 });
  const semestersQuery = useSemestersQuery({ limit: 50 });
  const categoriesQuery = useCategoriesQuery({ limit: 50 });

  const columns: DataTableColumn<ReviewQueueItem>[] = [
    {
      key: 'student',
      header: 'Student & Scope',
      render: (r) => (
        <div>
          <p className="font-medium text-foreground">{r.student.user.fullName}</p>
          <p className="text-xs text-muted-foreground">
            {r.student.enrollmentNumber} • {r.enrollment.branch.program.department.code} /{' '}
            {r.enrollment.branch.code} • Sec {r.enrollment.section.name}
          </p>
        </div>
      ),
    },
    {
      key: 'eventName',
      header: 'Achievement',
      render: (r) => (
        <div>
          <Link href={`/reviews/${r.id}`} className="font-semibold text-primary hover:underline">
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
      key: 'submittedAt',
      header: 'Submitted',
      sortable: true,
      render: (r) => (
        <span className="text-xs text-muted-foreground">
          {r.submittedAt ? new Date(r.submittedAt).toLocaleDateString() : '—'}
        </span>
      ),
    },
    {
      key: 'flags',
      header: 'Flags & Status',
      render: (r) => (
        <div className="flex flex-wrap items-center gap-1.5">
          <SubmissionStatusBadge status={r.status} />
          {r.isLate ? <Badge variant="warning">Late</Badge> : null}
          {r.hasDuplicateWarning ? (
            <Badge variant="warning" className="gap-1">
              <AlertTriangle className="h-3 w-3" aria-hidden="true" />
              Duplicate SHA-256
            </Badge>
          ) : null}
          {r.submissionVersion > 1 ? <Badge variant="outline">v{r.submissionVersion}</Badge> : null}
        </div>
      ),
    },
    {
      key: 'actions',
      header: 'Action',
      render: (r) => (
        <Button variant="outline" size="sm" asChild>
          <Link href={`/reviews/${r.id}`}>
            <CheckSquare className="h-3.5 w-3.5" aria-hidden="true" />
            {isCoordinator ? 'Review' : 'Inspect'}
          </Link>
        </Button>
      ),
    },
  ];

  const hasActiveFilters = Boolean(
    search ||
      statusFilter !== 'PENDING_QUEUE' ||
      departmentFilter !== 'ALL' ||
      branchFilter !== 'ALL' ||
      semesterFilter !== 'ALL' ||
      categoryFilter !== 'ALL' ||
      duplicateOnly !== 'ALL' ||
      lateOnly !== 'ALL',
  );

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Approval Workflow"
        title="Review Queue"
        description={
          isCoordinator
            ? 'Verify scoped student achievements, inspect duplicate certificate alerts, and record review decisions.'
            : isAdmin
              ? 'Monitor institution-wide pending and decided submissions, or apply audited administrative overrides.'
              : 'Read-only monitoring of department submissions and coordinator review history.'
        }
        actions={
          !isCoordinator && !isAdmin ? <Badge variant="outline">Read-Only Monitoring</Badge> : undefined
        }
      />

      <FilterBar
        searchValue={search}
        onSearchChange={(val) => {
          setSearch(val);
          setPage(1);
        }}
        searchPlaceholder="Search student, enrollment #, or event..."
        hasActiveFilters={hasActiveFilters}
        onResetFilters={() => {
          setSearch('');
          setStatusFilter('PENDING_QUEUE');
          setDepartmentFilter('ALL');
          setBranchFilter('ALL');
          setSemesterFilter('ALL');
          setCategoryFilter('ALL');
          setDuplicateOnly('ALL');
          setLateOnly('ALL');
          setPage(1);
        }}
      >
        <Select
          value={statusFilter}
          onValueChange={(v) => {
            setStatusFilter(v as QueueStatusFilter);
            setPage(1);
          }}
        >
          <SelectTrigger aria-label="Filter queue status" className="w-[190px]">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="PENDING_QUEUE">Pending Review (Default)</SelectItem>
            <SelectItem value="INCLUDE_ALL">All Non-Draft</SelectItem>
            <SelectItem value={SubmissionStatus.SUBMITTED}>Submitted</SelectItem>
            <SelectItem value={SubmissionStatus.UNDER_REVIEW}>Under Review</SelectItem>
            <SelectItem value={SubmissionStatus.CHANGES_REQUESTED}>Changes Requested</SelectItem>
            <SelectItem value={SubmissionStatus.APPROVED}>Approved</SelectItem>
            <SelectItem value={SubmissionStatus.REJECTED}>Rejected</SelectItem>
          </SelectContent>
        </Select>

        <Select
          value={departmentFilter}
          onValueChange={(v) => {
            setDepartmentFilter(v);
            setPage(1);
          }}
        >
          <SelectTrigger aria-label="Filter by department" className="w-[160px]">
            <SelectValue placeholder="Department" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="ALL">All Departments</SelectItem>
            {(Array.isArray(departmentsQuery.data?.items) ? departmentsQuery.data.items : []).map(
              (d) => (
                <SelectItem key={d.id} value={d.id}>
                  {d.code}
                </SelectItem>
              ),
            )}
          </SelectContent>
        </Select>

        <Select
          value={branchFilter}
          onValueChange={(v) => {
            setBranchFilter(v);
            setPage(1);
          }}
        >
          <SelectTrigger aria-label="Filter by branch" className="w-[140px]">
            <SelectValue placeholder="Branch" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="ALL">All Branches</SelectItem>
            {(Array.isArray(branchesQuery.data?.items) ? branchesQuery.data.items : []).map((b) => (
              <SelectItem key={b.id} value={b.id}>
                {b.code}
              </SelectItem>
            ))}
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
            <SelectValue placeholder="Semester" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="ALL">All Semesters</SelectItem>
            {(Array.isArray(semestersQuery.data?.items) ? semestersQuery.data.items : []).map(
              (s) => (
                <SelectItem key={s.id} value={s.id}>
                  Sem {s.number} — {s.name}
                </SelectItem>
              ),
            )}
          </SelectContent>
        </Select>

        <Select
          value={categoryFilter}
          onValueChange={(v) => {
            setCategoryFilter(v);
            setPage(1);
          }}
        >
          <SelectTrigger aria-label="Filter by category" className="w-[170px]">
            <SelectValue placeholder="Category" />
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
          value={duplicateOnly}
          onValueChange={(v) => {
            setDuplicateOnly(v);
            setPage(1);
          }}
        >
          <SelectTrigger aria-label="Filter by duplicate warnings" className="w-[170px]">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="ALL">All Certificates</SelectItem>
            <SelectItem value="DUPLICATES">Duplicate Warnings Only</SelectItem>
          </SelectContent>
        </Select>

        <Select
          value={lateOnly}
          onValueChange={(v) => {
            setLateOnly(v);
            setPage(1);
          }}
        >
          <SelectTrigger aria-label="Filter by late flag" className="w-[130px]">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="ALL">All Timing</SelectItem>
            <SelectItem value="LATE">Late Only</SelectItem>
          </SelectContent>
        </Select>
      </FilterBar>

      <DataTable
        columns={columns}
        data={queueQuery.data?.items ?? []}
        rowKey={(r) => r.id}
        isLoading={queueQuery.isLoading}
        errorMessage={queueQuery.error ? getFriendlyErrorMessage(queueQuery.error) : null}
        onRetry={() => void queueQuery.refetch()}
        emptyTitle="No submissions in queue"
        emptyDescription="There are no submissions matching your current scope and filters."
        sortBy={sortBy}
        sortOrder={sortOrder}
        onSortChange={(k, order) => {
          setSortBy(k as typeof sortBy);
          setSortOrder(order);
          setPage(1);
        }}
        pagination={queueQuery.data?.meta}
        onPageChange={setPage}
        onLimitChange={(l) => {
          setLimit(l);
          setPage(1);
        }}
      />
    </div>
  );
}
