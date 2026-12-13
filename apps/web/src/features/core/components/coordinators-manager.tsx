'use client';

import { useState } from 'react';
import { RoleCode } from '@cms/shared';
import { zodResolver } from '@hookform/resolvers/zod';
import { Ban, Plus } from 'lucide-react';
import { useForm } from 'react-hook-form';
import { FormField } from '@/components/common/form-field';
import { PageHeader } from '@/components/common/page-header';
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
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import {
  useAcademicYearsQuery,
  useBranchesQuery,
  useCoordinatorAssignmentsQuery,
  useCoordinatorMutations,
  useCoordinatorWorkloadQuery,
  useDepartmentsQuery,
  useSectionsQuery,
  useUsersQuery,
} from '@/features/core/hooks';
import {
  type CreateCoordinatorAssignmentFormValues,
  createCoordinatorAssignmentSchema,
} from '@/features/core/schemas';
import type { CoordinatorAssignmentItem, CoordinatorWorkloadItem } from '@/features/dashboard/api';
import { getFriendlyErrorMessage } from '@/lib/api-error';
import { hasAnyRole, useAuthStore } from '@/stores/auth-store';

export function CoordinatorsManager() {
  const actor = useAuthStore((state) => state.user);
  const canManage = hasAnyRole(actor, [RoleCode.SUPER_ADMIN, RoleCode.COLLEGE_ADMIN]);
  const canViewWorkload = hasAnyRole(actor, [
    RoleCode.SUPER_ADMIN,
    RoleCode.COLLEGE_ADMIN,
    RoleCode.HOD,
    RoleCode.AUDITOR,
  ]);

  const [page, setPage] = useState(1);
  const [departmentFilter, setDepartmentFilter] = useState('ALL');
  const [activeFilter, setActiveFilter] = useState('ALL');
  const [createOpen, setCreateOpen] = useState(false);
  const [deactivateTarget, setDeactivateTarget] = useState<CoordinatorAssignmentItem | null>(null);

  const assignmentsQuery = useCoordinatorAssignmentsQuery({
    page,
    limit: 10,
    departmentId: departmentFilter !== 'ALL' ? departmentFilter : undefined,
    isActive: activeFilter === 'ACTIVE' ? true : activeFilter === 'INACTIVE' ? false : undefined,
  });

  const workloadQuery = useCoordinatorWorkloadQuery(
    departmentFilter !== 'ALL' ? departmentFilter : undefined,
    canViewWorkload,
  );

  const departmentsQuery = useDepartmentsQuery({ limit: 100 });
  const coordinatorUsersQuery = useUsersQuery(
    { roleCode: RoleCode.DEPARTMENT_COORDINATOR, isActive: true, limit: 100 },
    canManage,
  );
  const branchesQuery = useBranchesQuery({ limit: 100 });
  const yearsQuery = useAcademicYearsQuery({ limit: 50 });
  const sectionsQuery = useSectionsQuery({ limit: 100 });
  const mutations = useCoordinatorMutations();

  const form = useForm<CreateCoordinatorAssignmentFormValues>({
    resolver: zodResolver(createCoordinatorAssignmentSchema),
    defaultValues: {
      coordinatorUserId: '',
      departmentId: '',
      branchId: 'ALL',
      academicYearId: 'ALL',
      sectionId: 'ALL',
    },
  });

  const selectedDeptId = form.watch('departmentId');
  const selectedBranchId = form.watch('branchId');
  const selectedYearId = form.watch('academicYearId');

  const filteredBranches = (branchesQuery.data?.items ?? []).filter(
    (b) => !selectedDeptId || b.program.departmentId === selectedDeptId,
  );
  const filteredSections = (sectionsQuery.data?.items ?? []).filter((s) => {
    const matchBranch = !selectedBranchId || selectedBranchId === 'ALL' || s.branch.id === selectedBranchId;
    const matchYear = !selectedYearId || selectedYearId === 'ALL' || s.academicYear.id === selectedYearId;
    return matchBranch && matchYear;
  });

  const handleCreate = async (values: CreateCoordinatorAssignmentFormValues) => {
    await mutations.createAssignment.mutateAsync({
      coordinatorUserId: values.coordinatorUserId,
      departmentId: values.departmentId,
      ...(values.branchId && values.branchId !== 'ALL' ? { branchId: values.branchId } : {}),
      ...(values.academicYearId && values.academicYearId !== 'ALL'
        ? { academicYearId: values.academicYearId }
        : {}),
      ...(values.sectionId && values.sectionId !== 'ALL' ? { sectionId: values.sectionId } : {}),
    });
    form.reset({
      coordinatorUserId: '',
      departmentId: '',
      branchId: 'ALL',
      academicYearId: 'ALL',
      sectionId: 'ALL',
    });
    setCreateOpen(false);
  };

  const assignmentColumns: DataTableColumn<CoordinatorAssignmentItem>[] = [
    {
      key: 'coordinator',
      header: 'Coordinator',
      render: (r) => (
        <div>
          <p className="font-medium text-foreground">{r.coordinator.fullName}</p>
          <p className="text-xs text-muted-foreground">{r.coordinator.email}</p>
        </div>
      ),
    },
    {
      key: 'scope',
      header: 'Assigned Scope',
      render: (r) => (
        <div className="flex flex-wrap gap-1 text-xs">
          <Badge variant="secondary">{r.department.code}</Badge>
          {r.branch ? <Badge variant="outline">{r.branch.code}</Badge> : null}
          {r.academicYear ? <Badge variant="outline">{r.academicYear.label}</Badge> : null}
          {r.section ? (
            <Badge variant="outline">Sec {r.section.name}</Badge>
          ) : (
            <Badge variant="outline">All Sections</Badge>
          )}
        </div>
      ),
    },
    {
      key: 'status',
      header: 'Status',
      render: (r) => (
        <Badge variant={r.isActive ? 'success' : 'secondary'}>
          {r.isActive ? 'Active' : 'Deactivated'}
        </Badge>
      ),
    },
    ...(canManage
      ? [
          {
            key: 'actions',
            header: 'Actions',
            render: (r: CoordinatorAssignmentItem) =>
              r.isActive ? (
                <Button variant="outline" size="sm" onClick={() => setDeactivateTarget(r)}>
                  <Ban className="h-3.5 w-3.5" aria-hidden="true" />
                  Deactivate
                </Button>
              ) : (
                <span className="text-xs text-muted-foreground">Historical</span>
              ),
          } satisfies DataTableColumn<CoordinatorAssignmentItem>,
        ]
      : []),
  ];

  const workloadColumns: DataTableColumn<CoordinatorWorkloadItem>[] = [
    {
      key: 'coordinator',
      header: 'Coordinator',
      render: (r) => (
        <div>
          <p className="font-medium text-foreground">{r.coordinator.fullName}</p>
          <p className="text-xs text-muted-foreground">{r.coordinator.email}</p>
        </div>
      ),
    },
    {
      key: 'departments',
      header: 'Departments',
      render: (r) => r.departments.join(', '),
    },
    {
      key: 'activeAssignmentsCount',
      header: 'Active Scopes',
      render: (r) => <span className="tabular-nums font-medium">{r.activeAssignmentsCount}</span>,
    },
    {
      key: 'reviewsCompletedCount',
      header: 'Reviews Completed',
      render: (r) => <Badge variant="secondary">{r.reviewsCompletedCount}</Badge>,
    },
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Scope Isolation"
        title="Coordinator Assignments"
        description="Assign department, branch, academic year, and section scopes cleanly while preserving historical allocations."
        actions={
          canManage ? (
            <Button size="sm" onClick={() => setCreateOpen(true)}>
              <Plus className="h-4 w-4" aria-hidden="true" />
              Assign Coordinator
            </Button>
          ) : (
            <Badge variant="outline">Read-Only Access</Badge>
          )
        }
      />

      <FilterBar
        hasActiveFilters={departmentFilter !== 'ALL' || activeFilter !== 'ALL'}
        onResetFilters={() => {
          setDepartmentFilter('ALL');
          setActiveFilter('ALL');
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
          <SelectTrigger aria-label="Filter by department" className="w-[210px]">
            <SelectValue placeholder="All departments" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="ALL">All Departments</SelectItem>
            {(departmentsQuery.data?.items ?? []).map((d) => (
              <SelectItem key={d.id} value={d.id}>
                {d.code} — {d.name}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>

        <Select
          value={activeFilter}
          onValueChange={(v) => {
            setActiveFilter(v);
            setPage(1);
          }}
        >
          <SelectTrigger aria-label="Filter by assignment status" className="w-[160px]">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="ALL">All Statuses</SelectItem>
            <SelectItem value="ACTIVE">Active</SelectItem>
            <SelectItem value="INACTIVE">Deactivated</SelectItem>
          </SelectContent>
        </Select>
      </FilterBar>

      <Tabs defaultValue="assignments" className="space-y-4">
        <TabsList>
          <TabsTrigger value="assignments">Scope Assignments</TabsTrigger>
          {canViewWorkload ? <TabsTrigger value="workload">Workload Summary</TabsTrigger> : null}
        </TabsList>

        <TabsContent value="assignments">
          <DataTable
            columns={assignmentColumns}
            data={assignmentsQuery.data?.items ?? []}
            rowKey={(r) => r.id}
            isLoading={assignmentsQuery.isLoading}
            errorMessage={
              assignmentsQuery.error ? getFriendlyErrorMessage(assignmentsQuery.error) : null
            }
            pagination={assignmentsQuery.data?.meta}
            onPageChange={setPage}
          />
        </TabsContent>

        {canViewWorkload ? (
          <TabsContent value="workload">
            <DataTable
              columns={workloadColumns}
              data={workloadQuery.data ?? []}
              rowKey={(r) => r.coordinator.id}
              isLoading={workloadQuery.isLoading}
              errorMessage={
                workloadQuery.error ? getFriendlyErrorMessage(workloadQuery.error) : null
              }
            />
          </TabsContent>
        ) : null}
      </Tabs>

      {/* Assign Coordinator Modal */}
      <Dialog open={createOpen} onOpenChange={setCreateOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Create Coordinator Assignment</DialogTitle>
            <DialogDescription>
              Scope a Department Coordinator to a department and optional branch, year, or section.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={form.handleSubmit(handleCreate)} className="space-y-3">
            <FormField
              id="ca-user"
              label="Coordinator User"
              required
              error={form.formState.errors.coordinatorUserId?.message}
            >
              <Select
                value={form.watch('coordinatorUserId')}
                onValueChange={(v) =>
                  form.setValue('coordinatorUserId', v, { shouldValidate: true })
                }
              >
                <SelectTrigger id="ca-user">
                  <SelectValue placeholder="Select coordinator" />
                </SelectTrigger>
                <SelectContent>
                  {(coordinatorUsersQuery.data?.items ?? []).map((u) => (
                    <SelectItem key={u.id} value={u.id}>
                      {u.fullName} ({u.email})
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </FormField>

            <FormField
              id="ca-dept"
              label="Department"
              required
              error={form.formState.errors.departmentId?.message}
            >
              <Select
                value={form.watch('departmentId')}
                onValueChange={(v) => {
                  form.setValue('departmentId', v, { shouldValidate: true });
                  form.setValue('branchId', 'ALL');
                  form.setValue('sectionId', 'ALL');
                }}
              >
                <SelectTrigger id="ca-dept">
                  <SelectValue placeholder="Select department" />
                </SelectTrigger>
                <SelectContent>
                  {(departmentsQuery.data?.items ?? []).map((d) => (
                    <SelectItem key={d.id} value={d.id}>
                      {d.code} — {d.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </FormField>

            <FormField id="ca-branch" label="Branch (Optional)">
              <Select
                value={form.watch('branchId') || 'ALL'}
                onValueChange={(v) => {
                  form.setValue('branchId', v);
                  form.setValue('sectionId', 'ALL');
                }}
              >
                <SelectTrigger id="ca-branch">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="ALL">All Branches in Department</SelectItem>
                  {filteredBranches.map((b) => (
                    <SelectItem key={b.id} value={b.id}>
                      {b.code} — {b.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </FormField>

            <FormField id="ca-year" label="Academic Year (Optional)">
              <Select
                value={form.watch('academicYearId') || 'ALL'}
                onValueChange={(v) => form.setValue('academicYearId', v)}
              >
                <SelectTrigger id="ca-year">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="ALL">All Academic Years</SelectItem>
                  {(yearsQuery.data?.items ?? []).map((y) => (
                    <SelectItem key={y.id} value={y.id}>
                      {y.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </FormField>

            <FormField id="ca-sec" label="Section (Optional)">
              <Select
                value={form.watch('sectionId') || 'ALL'}
                onValueChange={(v) => form.setValue('sectionId', v)}
              >
                <SelectTrigger id="ca-sec">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="ALL">All Sections</SelectItem>
                  {filteredSections.map((s) => (
                    <SelectItem key={s.id} value={s.id}>
                      {s.branch.code} / {s.academicYear.label} — Section {s.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </FormField>

            <DialogFooter>
              <Button variant="outline" onClick={() => setCreateOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" disabled={mutations.createAssignment.isPending}>
                Save Assignment
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <ConfirmDialog
        open={Boolean(deactivateTarget)}
        onOpenChange={(o) => !o && setDeactivateTarget(null)}
        title="Deactivate coordinator assignment?"
        description={`Removing active scope access for ${deactivateTarget?.coordinator.fullName ?? 'this coordinator'} preserves historical review records.`}
        confirmLabel="Deactivate Assignment"
        variant="destructive"
        isPending={mutations.deactivateAssignment.isPending}
        onConfirm={() => {
          if (!deactivateTarget) return;
          mutations.deactivateAssignment.mutate(deactivateTarget.id, {
            onSuccess: () => setDeactivateTarget(null),
          });
        }}
      />
    </div>
  );
}
