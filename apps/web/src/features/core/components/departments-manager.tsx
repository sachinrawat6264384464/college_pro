'use client';

import { useState } from 'react';
import { RoleCode } from '@cms/shared';
import { zodResolver } from '@hookform/resolvers/zod';
import { BarChart3, Plus, UserCheck } from 'lucide-react';
import { useForm } from 'react-hook-form';
import { FormField } from '@/components/common/form-field';
import { PageHeader } from '@/components/common/page-header';
import { ErrorState, LoadingState } from '@/components/common/status-state';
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
import {
  useAcademicMutations,
  useCampusesQuery,
  useDepartmentsQuery,
  useDepartmentStatsQuery,
  useUsersQuery,
} from '@/features/core/hooks';
import { type CreateDepartmentFormValues, createDepartmentSchema } from '@/features/core/schemas';
import type { DepartmentListItem } from '@/features/dashboard/api';
import { getFriendlyErrorMessage } from '@/lib/api-error';
import { hasAnyRole, useAuthStore } from '@/stores/auth-store';

export function DepartmentsManager() {
  const actor = useAuthStore((state) => state.user);
  const canManage = hasAnyRole(actor, [RoleCode.DEPARTMENT_COORDINATOR]);

  const [page, setPage] = useState(1);
  const [search, setSearch] = useState('');
  const [campusFilter, setCampusFilter] = useState('ALL');
  const [createOpen, setCreateOpen] = useState(false);
  const [editDept, setEditDept] = useState<DepartmentListItem | null>(null);
  const [editName, setEditName] = useState('');
  const [editActive, setEditActive] = useState(true);
  const [hodTarget, setHodTarget] = useState<DepartmentListItem | null>(null);
  const [selectedHodId, setSelectedHodId] = useState<string>('NONE');
  const [statsDeptId, setStatsDeptId] = useState<string | null>(null);

  const departmentsQuery = useDepartmentsQuery({
    page,
    limit: 10,
    search: search.trim() || undefined,
    campusId: campusFilter !== 'ALL' ? campusFilter : undefined,
  });
  const campusesQuery = useCampusesQuery({ limit: 50 });
  const hodCandidatesQuery = useUsersQuery(
    { roleCode: RoleCode.DEPARTMENT_COORDINATOR, isActive: true, limit: 100 },
    canManage,
  );
  const statsQuery = useDepartmentStatsQuery(statsDeptId);
  const mutations = useAcademicMutations();

  const createForm = useForm<CreateDepartmentFormValues>({
    resolver: zodResolver(createDepartmentSchema),
    defaultValues: { campusId: '', code: '', name: '', hodUserId: 'NONE' },
  });

  const handleCreate = async (values: CreateDepartmentFormValues) => {
    await mutations.createDepartment.mutateAsync({
      campusId: values.campusId,
      code: values.code,
      name: values.name,
      ...(values.hodUserId && values.hodUserId !== 'NONE' ? { hodUserId: values.hodUserId } : {}),
    });
    createForm.reset({ campusId: '', code: '', name: '', hodUserId: 'NONE' });
    setCreateOpen(false);
  };

  const columns: DataTableColumn<DepartmentListItem>[] = [
    {
      key: 'name',
      header: 'Department',
      render: (row) => (
        <div>
          <p className="font-medium text-foreground">
            {row.name} ({row.code})
          </p>
          <p className="text-xs text-muted-foreground">{row.campus.name}</p>
        </div>
      ),
    },
    {
      key: 'hod',
      header: 'Assigned HOD',
      render: (row) =>
        row.hod ? (
          <div>
            <p className="text-sm font-medium">{row.hod.fullName}</p>
            <p className="text-xs text-muted-foreground">{row.hod.email}</p>
          </div>
        ) : (
          <span className="text-xs text-muted-foreground">Unassigned</span>
        ),
    },
    {
      key: 'isActive',
      header: 'Status',
      render: (row) => (
        <Badge variant={row.isActive ? 'success' : 'secondary'}>
          {row.isActive ? 'Active' : 'Inactive'}
        </Badge>
      ),
    },
    {
      key: 'actions',
      header: 'Actions',
      render: (row) => (
        <div className="flex flex-wrap gap-1.5">
          <Button variant="outline" size="sm" onClick={() => setStatsDeptId(row.id)}>
            <BarChart3 className="h-3.5 w-3.5" aria-hidden="true" />
            Stats
          </Button>
          {canManage ? (
            <>
              <Button
                variant="outline"
                size="sm"
                onClick={() => {
                  setEditDept(row);
                  setEditName(row.name);
                  setEditActive(row.isActive);
                }}
              >
                Edit
              </Button>
              <Button
                variant="outline"
                size="sm"
                onClick={() => {
                  setHodTarget(row);
                  setSelectedHodId(row.hod?.id ?? 'NONE');
                }}
              >
                <UserCheck className="h-3.5 w-3.5" aria-hidden="true" />
                Assign HOD
              </Button>
            </>
          ) : null}
        </div>
      ),
    },
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Organizational Structure"
        title="Departments"
        description="Manage academic departments, assign Heads of Department, and inspect live department capacity metrics."
        actions={
          canManage ? (
            <Button size="sm" onClick={() => setCreateOpen(true)}>
              <Plus className="h-4 w-4" aria-hidden="true" />
              Create Department
            </Button>
          ) : (
            <Badge variant="outline">Read-Only Access</Badge>
          )
        }
      />

      <FilterBar
        searchValue={search}
        onSearchChange={(val) => {
          setSearch(val);
          setPage(1);
        }}
        searchPlaceholder="Search department code or name..."
        hasActiveFilters={Boolean(search || campusFilter !== 'ALL')}
        onResetFilters={() => {
          setSearch('');
          setCampusFilter('ALL');
          setPage(1);
        }}
      >
        <Select
          value={campusFilter}
          onValueChange={(val) => {
            setCampusFilter(val);
            setPage(1);
          }}
        >
          <SelectTrigger aria-label="Filter by campus" className="w-[200px]">
            <SelectValue placeholder="All campuses" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="ALL">All Campuses</SelectItem>
            {(campusesQuery.data?.items ?? []).map((campus) => (
              <SelectItem key={campus.id} value={campus.id}>
                {campus.code} — {campus.name}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </FilterBar>

      <DataTable
        columns={columns}
        data={departmentsQuery.data?.items ?? []}
        rowKey={(row) => row.id}
        isLoading={departmentsQuery.isLoading}
        errorMessage={
          departmentsQuery.error ? getFriendlyErrorMessage(departmentsQuery.error) : null
        }
        onRetry={() => void departmentsQuery.refetch()}
        pagination={departmentsQuery.data?.meta}
        onPageChange={setPage}
      />

      {/* Create Department Modal */}
      <Dialog open={createOpen} onOpenChange={setCreateOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Create Department</DialogTitle>
            <DialogDescription>Add a new academic department under a campus.</DialogDescription>
          </DialogHeader>
          <form onSubmit={createForm.handleSubmit(handleCreate)} className="space-y-4">
            <FormField
              id="dept-campus"
              label="Campus"
              required
              error={createForm.formState.errors.campusId?.message}
            >
              <Select
                value={createForm.watch('campusId')}
                onValueChange={(v) => createForm.setValue('campusId', v, { shouldValidate: true })}
              >
                <SelectTrigger id="dept-campus">
                  <SelectValue placeholder="Select campus" />
                </SelectTrigger>
                <SelectContent>
                  {(campusesQuery.data?.items ?? []).map((c) => (
                    <SelectItem key={c.id} value={c.id}>
                      {c.name} ({c.code})
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </FormField>

            <FormField
              id="dept-code"
              label="Department Code"
              required
              error={createForm.formState.errors.code?.message}
            >
              <Input id="dept-code" placeholder="CSE" {...createForm.register('code')} />
            </FormField>

            <FormField
              id="dept-name"
              label="Department Name"
              required
              error={createForm.formState.errors.name?.message}
            >
              <Input
                id="dept-name"
                placeholder="Computer Science & Engineering"
                {...createForm.register('name')}
              />
            </FormField>

            <FormField id="dept-hod" label="Optional Head of Department">
              <Select
                value={createForm.watch('hodUserId') || 'NONE'}
                onValueChange={(v) => createForm.setValue('hodUserId', v)}
              >
                <SelectTrigger id="dept-hod">
                  <SelectValue placeholder="Unassigned" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="NONE">Unassigned</SelectItem>
                  {(hodCandidatesQuery.data?.items ?? []).map((u) => (
                    <SelectItem key={u.id} value={u.id}>
                      {u.fullName} ({u.email})
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </FormField>

            <DialogFooter>
              <Button variant="outline" onClick={() => setCreateOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" disabled={mutations.createDepartment.isPending}>
                {mutations.createDepartment.isPending ? 'Creating...' : 'Create Department'}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Edit Department Modal */}
      <Dialog open={Boolean(editDept)} onOpenChange={(o) => !o && setEditDept(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Edit Department — {editDept?.code}</DialogTitle>
          </DialogHeader>
          <div className="space-y-4">
            <FormField id="edit-dept-name" label="Department Name" required>
              <Input
                id="edit-dept-name"
                value={editName}
                onChange={(e) => setEditName(e.target.value)}
              />
            </FormField>
            <label className="flex items-center gap-2 text-sm">
              <input
                type="checkbox"
                checked={editActive}
                onChange={(e) => setEditActive(e.target.checked)}
              />
              <span>Department is active</span>
            </label>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setEditDept(null)}>
              Cancel
            </Button>
            <Button
              disabled={editName.trim().length < 2 || mutations.updateDepartment.isPending}
              onClick={() => {
                if (!editDept) return;
                mutations.updateDepartment.mutate(
                  { id: editDept.id, payload: { name: editName.trim(), isActive: editActive } },
                  { onSuccess: () => setEditDept(null) },
                );
              }}
            >
              Save Changes
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Assign HOD Modal */}
      <Dialog open={Boolean(hodTarget)} onOpenChange={(o) => !o && setHodTarget(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Assign HOD — {hodTarget?.name}</DialogTitle>
            <DialogDescription>
              Choose an active coordinator account as department lead, or unassign.
            </DialogDescription>
          </DialogHeader>
          <Select value={selectedHodId} onValueChange={setSelectedHodId}>
            <SelectTrigger aria-label="Select HOD user">
              <SelectValue placeholder="Unassigned" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="NONE">Unassigned</SelectItem>
              {(hodCandidatesQuery.data?.items ?? []).map((u) => (
                <SelectItem key={u.id} value={u.id}>
                  {u.fullName} ({u.email})
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <DialogFooter>
            <Button variant="outline" onClick={() => setHodTarget(null)}>
              Cancel
            </Button>
            <Button
              disabled={mutations.assignHod.isPending}
              onClick={() => {
                if (!hodTarget) return;
                mutations.assignHod.mutate(
                  { id: hodTarget.id, hodUserId: selectedHodId === 'NONE' ? null : selectedHodId },
                  { onSuccess: () => setHodTarget(null) },
                );
              }}
            >
              Save HOD
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Department Statistics Modal */}
      <Dialog open={Boolean(statsDeptId)} onOpenChange={(o) => !o && setStatsDeptId(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>
              Department Statistics
              {statsQuery.data ? ` — ${statsQuery.data.department.name}` : ''}
            </DialogTitle>
          </DialogHeader>
          {statsQuery.isLoading ? (
            <LoadingState rows={3} className="border-0 p-0 shadow-none" />
          ) : statsQuery.error ? (
            <ErrorState message={getFriendlyErrorMessage(statsQuery.error)} />
          ) : statsQuery.data ? (
            <dl className="grid grid-cols-2 gap-3 text-sm">
              <div className="rounded-md border p-3">
                <dt className="text-xs text-muted-foreground">Active Programs</dt>
                <dd className="tabular-nums mt-1 text-lg font-semibold">
                  {statsQuery.data.metrics.programsCount}
                </dd>
              </div>
              <div className="rounded-md border p-3">
                <dt className="text-xs text-muted-foreground">Active Branches</dt>
                <dd className="tabular-nums mt-1 text-lg font-semibold">
                  {statsQuery.data.metrics.branchesCount}
                </dd>
              </div>
              <div className="rounded-md border p-3">
                <dt className="text-xs text-muted-foreground">Active Enrollments</dt>
                <dd className="tabular-nums mt-1 text-lg font-semibold">
                  {statsQuery.data.metrics.activeEnrollmentsCount}
                </dd>
              </div>
              <div className="rounded-md border p-3">
                <dt className="text-xs text-muted-foreground">Coordinators / Faculty</dt>
                <dd className="tabular-nums mt-1 text-lg font-semibold">
                  {statsQuery.data.metrics.activeCoordinatorsCount} /{' '}
                  {statsQuery.data.metrics.facultyCount}
                </dd>
              </div>
            </dl>
          ) : null}
        </DialogContent>
      </Dialog>
    </div>
  );
}
