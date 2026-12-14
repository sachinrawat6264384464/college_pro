'use client';

import { useState } from 'react';
import Link from 'next/link';
import { SubmissionStatus } from '@cms/shared';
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
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import type { SubmissionListItem } from '@/features/achievements/api';
import { CategoriesCatalogPanel } from '@/features/achievements/components/categories-catalog-panel';
import {
  useAllSubmissionsQuery,
  useCategoriesQuery,
} from '@/features/achievements/hooks';
import { useBranchesQuery, useDepartmentsQuery, useSemestersQuery } from '@/features/core/hooks';
import { getFriendlyErrorMessage } from '@/lib/api-error';

export function SubmissionDirectoryView() {
  const [page, setPage] = useState(1);
  const [limit, setLimit] = useState(10);
  const [search, setSearch] = useState('');
  const [departmentFilter, setDepartmentFilter] = useState('ALL');
  const [branchFilter, setBranchFilter] = useState('ALL');
  const [semesterFilter, setSemesterFilter] = useState('ALL');
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [categoryFilter, setCategoryFilter] = useState('ALL');
  const [lateFilter, setLateFilter] = useState('ALL');
  const [sortBy, setSortBy] = useState<'createdAt' | 'submittedAt' | 'achievementDate' | 'status'>(
    'createdAt',
  );
  const [sortOrder, setSortOrder] = useState<'asc' | 'desc'>('desc');

  const submissionsQuery = useAllSubmissionsQuery({
    page,
    limit,
    search: search.trim() || undefined,
    departmentId: departmentFilter !== 'ALL' ? departmentFilter : undefined,
    branchId: branchFilter !== 'ALL' ? branchFilter : undefined,
    semesterId: semesterFilter !== 'ALL' ? semesterFilter : undefined,
    status: statusFilter !== 'ALL' ? (statusFilter as SubmissionStatus) : undefined,
    categoryId: categoryFilter !== 'ALL' ? categoryFilter : undefined,
    isLate: lateFilter === 'LATE' ? true : lateFilter === 'ONTIME' ? false : undefined,
    sortBy,
    sortOrder,
  });

  const departmentsQuery = useDepartmentsQuery({ limit: 100 });
  const branchesQuery = useBranchesQuery({ limit: 100 });
  const semestersQuery = useSemestersQuery({ limit: 50 });
  const categoriesQuery = useCategoriesQuery({ limit: 50 });

  const columns: DataTableColumn<SubmissionListItem>[] = [
    {
      key: 'student',
      header: 'Student',
      render: (r) => (
        <div>
          <p className="font-medium text-foreground">{r.student.user.fullName}</p>
          <p className="text-xs text-muted-foreground">
            {r.student.enrollmentNumber} • {r.enrollment.branch.program.department.code} /{' '}
            {r.enrollment.branch.code}
          </p>
        </div>
      ),
    },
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
      render: (r) => (
        <Badge variant="outline">
          Sem {r.semester.number} — {r.semester.name}
        </Badge>
      ),
    },
    {
      key: 'achievementDate',
      header: 'Date',
      sortable: true,
      render: (r) => new Date(r.achievementDate).toLocaleDateString(),
    },
    {
      key: 'status',
      header: 'Status',
      sortable: true,
      render: (r) => (
        <div className="flex flex-wrap gap-1">
          <SubmissionStatusBadge status={r.status} />
          {r.isLate ? <Badge variant="warning">Late</Badge> : null}
          {r.submissionVersion > 1 ? (
            <Badge variant="outline">v{r.submissionVersion}</Badge>
          ) : null}
        </div>
      ),
    },
    {
      key: 'actions',
      header: 'Inspect',
      render: (r) => (
        <Button variant="outline" size="sm" asChild>
          <Link href={`/submissions/${r.id}`}>Details</Link>
        </Button>
      ),
    },
  ];

  const hasActiveFilters = Boolean(
    search ||
      departmentFilter !== 'ALL' ||
      branchFilter !== 'ALL' ||
      semesterFilter !== 'ALL' ||
      statusFilter !== 'ALL' ||
      categoryFilter !== 'ALL' ||
      lateFilter !== 'ALL',
  );

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Achievements Registry"
        title="Submission Directory & Categories"
        description="Browse scoped student achievements across semesters and inspect achievement categories and catalog events."
      />

      <Tabs defaultValue="directory" className="space-y-4">
        <TabsList>
          <TabsTrigger value="directory">Submissions Directory</TabsTrigger>
          <TabsTrigger value="categories">Categories & Catalog</TabsTrigger>
        </TabsList>

        <TabsContent value="directory" className="space-y-4">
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
              setDepartmentFilter('ALL');
              setBranchFilter('ALL');
              setSemesterFilter('ALL');
              setStatusFilter('ALL');
              setCategoryFilter('ALL');
              setLateFilter('ALL');
              setPage(1);
            }}
          >
            <Select
              value={departmentFilter}
              onValueChange={(v) => {
                setDepartmentFilter(v);
                setPage(1);
              }}
            >
              <SelectTrigger aria-label="Filter by department" className="w-[170px]">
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
              <SelectTrigger aria-label="Filter by branch" className="w-[150px]">
                <SelectValue placeholder="Branch" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="ALL">All Branches</SelectItem>
                {(Array.isArray(branchesQuery.data?.items) ? branchesQuery.data.items : []).map(
                  (b) => (
                    <SelectItem key={b.id} value={b.id}>
                      {b.code}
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
              value={statusFilter}
              onValueChange={(v) => {
                setStatusFilter(v);
                setPage(1);
              }}
            >
              <SelectTrigger aria-label="Filter by status" className="w-[170px]">
                <SelectValue placeholder="Status" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="ALL">All Statuses</SelectItem>
                {Object.values(SubmissionStatus).map((st) => (
                  <SelectItem key={st} value={st}>
                    {st}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>

            <Select
              value={categoryFilter}
              onValueChange={(v) => {
                setCategoryFilter(v);
                setPage(1);
              }}
            >
              <SelectTrigger aria-label="Filter by category" className="w-[180px]">
                <SelectValue placeholder="Category" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="ALL">All Categories</SelectItem>
                {(categoriesQuery.data?.items ?? []).map((c) => (
                  <SelectItem key={c.id} value={c.id}>
                    {c.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>

            <Select
              value={lateFilter}
              onValueChange={(v) => {
                setLateFilter(v);
                setPage(1);
              }}
            >
              <SelectTrigger aria-label="Filter by timeliness" className="w-[140px]">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="ALL">All Timing</SelectItem>
                <SelectItem value="ONTIME">On Time</SelectItem>
                <SelectItem value="LATE">Late Only</SelectItem>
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

        <TabsContent value="categories">
          <CategoriesCatalogPanel />
        </TabsContent>
      </Tabs>
    </div>
  );
}
