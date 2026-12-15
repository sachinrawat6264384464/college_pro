'use client';

import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { RoleCode, StudentStatus } from '@cms/shared';
import { zodResolver } from '@hookform/resolvers/zod';
import { KeyRound, Plus, Upload } from 'lucide-react';
import { useForm } from 'react-hook-form';
import { FormField } from '@/components/common/form-field';
import { PageHeader } from '@/components/common/page-header';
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
import type { StudentRecord } from '@/features/core/api';
import {
  useAcademicYearsQuery,
  useBranchesQuery,
  useCoordinatorAssignmentsQuery,
  useDepartmentsQuery,
  useSectionsQuery,
  useSemestersQuery,
  useStudentMutations,
  useStudentsQuery,
} from '@/features/core/hooks';
import { type CreateStudentFormValues, createStudentSchema } from '@/features/core/schemas';
import { getFriendlyErrorMessage } from '@/lib/api-error';
import { hasAnyRole, useAuthStore } from '@/stores/auth-store';

export function StudentsManager() {
  const actor = useAuthStore((state) => state.user);
  const isAdmin = hasAnyRole(actor, [RoleCode.ADMIN]);
  const isCoordinatorOnly =
    !isAdmin && hasAnyRole(actor, [RoleCode.DEPARTMENT_COORDINATOR]);
  const canManage = hasAnyRole(actor, [RoleCode.ADMIN, RoleCode.DEPARTMENT_COORDINATOR]);

  const [page, setPage] = useState(1);
  const [limit, setLimit] = useState(10);
  const [search, setSearch] = useState('');
  const [departmentFilter, setDepartmentFilter] = useState('ALL');
  const [branchFilter, setBranchFilter] = useState('ALL');
  const [semesterFilter, setSemesterFilter] = useState('ALL');
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [sortBy, setSortBy] = useState<'createdAt' | 'enrollmentNumber' | 'admissionYear'>(
    'createdAt',
  );
  const [sortOrder, setSortOrder] = useState<'asc' | 'desc'>('desc');
  const [createOpen, setCreateOpen] = useState(false);

  const studentsQuery = useStudentsQuery({
    page,
    limit,
    search: search.trim() || undefined,
    departmentId: departmentFilter !== 'ALL' ? departmentFilter : undefined,
    branchId: branchFilter !== 'ALL' ? branchFilter : undefined,
    semesterId: semesterFilter !== 'ALL' ? semesterFilter : undefined,
    status: statusFilter !== 'ALL' ? (statusFilter as StudentStatus) : undefined,
    sortBy,
    sortOrder,
  });

  const departmentsQuery = useDepartmentsQuery({ limit: 100 });
  const branchesQuery = useBranchesQuery({ limit: 100 });
  const yearsQuery = useAcademicYearsQuery({ limit: 50 });
  const sectionsQuery = useSectionsQuery({ limit: 100 });
  const semestersQuery = useSemestersQuery({ limit: 50 });
  const myAssignmentsQuery = useCoordinatorAssignmentsQuery(
    { isActive: true, limit: 20 },
    isCoordinatorOnly,
  );
  const mutations = useStudentMutations();

  const myAssignments = useMemo(
    () => (Array.isArray(myAssignmentsQuery.data?.items) ? myAssignmentsQuery.data.items : []),
    [myAssignmentsQuery.data],
  );
  const assignedBranchIds = useMemo(
    () => new Set(myAssignments.map((a) => a.branch?.id).filter((id): id is string => Boolean(id))),
    [myAssignments],
  );
  const assignedYearIds = useMemo(
    () =>
      new Set(
        myAssignments.map((a) => a.academicYear?.id).filter((id): id is string => Boolean(id)),
      ),
    [myAssignments],
  );
  const assignedSectionIds = useMemo(
    () => new Set(myAssignments.map((a) => a.section?.id).filter((id): id is string => Boolean(id))),
    [myAssignments],
  );

  const createForm = useForm<CreateStudentFormValues>({
    resolver: zodResolver(createStudentSchema),
    defaultValues: {
      email: '',
      fullName: '',
      phone: '',
      password: '',
      enrollmentNumber: '',
      rollNumber: '',
      admissionYear: new Date().getFullYear(),
      branchId: '',
      academicYearId: '',
      sectionId: '',
      semesterId: '',
      guardianName: '',
      guardianPhone: '',
    },
  });

  const watchBranch = createForm.watch('branchId');
  const watchYear = createForm.watch('academicYearId');

  const scopedBranches = useMemo(() => {
    const all = Array.isArray(branchesQuery.data?.items) ? branchesQuery.data.items : [];
    if (!isCoordinatorOnly || assignedBranchIds.size === 0) return all;
    return all.filter((b) => assignedBranchIds.has(b.id));
  }, [assignedBranchIds, branchesQuery.data, isCoordinatorOnly]);

  const scopedYears = useMemo(() => {
    const all = Array.isArray(yearsQuery.data?.items) ? yearsQuery.data.items : [];
    if (!isCoordinatorOnly || assignedYearIds.size === 0) return all;
    return all.filter((y) => assignedYearIds.has(y.id));
  }, [assignedYearIds, isCoordinatorOnly, yearsQuery.data]);

  const availableSections = (
    Array.isArray(sectionsQuery.data?.items) ? sectionsQuery.data.items : []
  ).filter(
    (s) =>
      (!watchBranch || s.branch.id === watchBranch) &&
      (!watchYear || s.academicYear.id === watchYear) &&
      (!isCoordinatorOnly || assignedSectionIds.size === 0 || assignedSectionIds.has(s.id)),
  );
  const availableSemesters = (
    Array.isArray(semestersQuery.data?.items) ? semestersQuery.data.items : []
  ).filter(
    (s) =>
      (!watchYear || s.academicYear.id === watchYear) &&
      (!isCoordinatorOnly || assignedYearIds.size === 0 || assignedYearIds.has(s.academicYear.id)),
  );

  // Auto-preselect Coordinator's assigned branch, year, and section when Add Student opens
  useEffect(() => {
    if (!createOpen || !isCoordinatorOnly || myAssignments.length === 0) return;
    const primary = myAssignments[0];
    if (!primary) return;
    if (!createForm.getValues('branchId') && primary.branch?.id) {
      createForm.setValue('branchId', primary.branch.id, { shouldValidate: true });
    }
    if (!createForm.getValues('academicYearId') && primary.academicYear?.id) {
      createForm.setValue('academicYearId', primary.academicYear.id, { shouldValidate: true });
    }
    if (!createForm.getValues('sectionId') && primary.section?.id) {
      createForm.setValue('sectionId', primary.section.id, { shouldValidate: true });
    }
  }, [createForm, createOpen, isCoordinatorOnly, myAssignments]);

  const handleCreate = async (values: CreateStudentFormValues) => {
    await mutations.createStudent.mutateAsync({
      ...values,
      phone: values.phone || undefined,
      rollNumber: values.rollNumber || undefined,
      guardianName: values.guardianName || undefined,
      guardianPhone: values.guardianPhone || undefined,
    });
    createForm.reset();
    setCreateOpen(false);
  };

  const columns: DataTableColumn<StudentRecord>[] = [
    {
      key: 'enrollmentNumber',
      header: 'Enrollment #',
      sortable: true,
      render: (r) => (
        <Link href={`/students/${r.id}`} className="font-semibold text-primary hover:underline">
          {r.enrollmentNumber}
        </Link>
      ),
    },
    {
      key: 'student',
      header: 'Student',
      render: (r) => (
        <div>
          <p className="font-medium text-foreground">{r.user.fullName}</p>
          <p className="text-xs text-muted-foreground">{r.user.email}</p>
        </div>
      ),
    },
    {
      key: 'enrollment',
      header: 'Active Enrollment',
      render: (r) => {
        const active = r.enrollments.find((e) => e.status === 'ACTIVE') ?? r.enrollments[0];
        if (!active) return <span className="text-xs text-muted-foreground">None</span>;
        return (
          <div className="text-xs">
            <p className="font-medium text-foreground">
              {active.branch.program.department.code} • {active.branch.code}
            </p>
            <p className="text-muted-foreground">
              {active.academicYear.label} • Sec {active.section.name}
            </p>
          </div>
        );
      },
    },
    {
      key: 'semester',
      header: 'Semester',
      render: (r) => {
        const active = r.enrollments.find((e) => e.status === 'ACTIVE') ?? r.enrollments[0];
        if (!active?.semester) return <span className="text-xs text-muted-foreground">—</span>;
        return (
          <Badge variant="outline" className="font-medium">
            Sem {active.semester.number} — {active.semester.name}
          </Badge>
        );
      },
    },
    {
      key: 'admissionYear',
      header: 'Batch',
      sortable: true,
      render: (r) => <span className="tabular-nums">{r.admissionYear}</span>,
    },
    {
      key: 'status',
      header: 'Status',
      render: (r) => (
        <Badge variant={r.status === StudentStatus.ACTIVE ? 'success' : 'secondary'}>
          {r.status}
        </Badge>
      ),
    },
    {
      key: 'actions',
      header: 'Profile',
      render: (r) => (
        <Button variant="outline" size="sm" asChild>
          <Link href={`/students/${r.id}`}>View Details</Link>
        </Button>
      ),
    },
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Student Registry"
        title="Students"
        description={
          canManage
            ? 'Manage institutional student profiles, enrollment progression, status history, and dry-run bulk imports.'
            : 'Scoped student directory. Results are filtered server-side by your assigned department/section permissions.'
        }
        actions={
          canManage ? (
            <>
              <Button variant="outline" size="sm" asChild>
                <Link href="/students/credentials">
                  <KeyRound className="h-4 w-4" aria-hidden="true" />
                  Credentials &amp; Email
                </Link>
              </Button>
              <Button variant="outline" size="sm" asChild>
                <Link href="/students/bulk-import">
                  <Upload className="h-4 w-4" aria-hidden="true" />
                  Bulk Import
                </Link>
              </Button>
              <Button size="sm" onClick={() => setCreateOpen(true)}>
                <Plus className="h-4 w-4" aria-hidden="true" />
                Add Student
              </Button>
            </>
          ) : (
            <Badge variant="outline">Scoped Read-Only</Badge>
          )
        }
      />

      <FilterBar
        searchValue={search}
        onSearchChange={(val) => {
          setSearch(val);
          setPage(1);
        }}
        searchPlaceholder="Search name, email, or enrollment #..."
        hasActiveFilters={Boolean(
          search ||
            departmentFilter !== 'ALL' ||
            branchFilter !== 'ALL' ||
            semesterFilter !== 'ALL' ||
            statusFilter !== 'ALL',
        )}
        onResetFilters={() => {
          setSearch('');
          setDepartmentFilter('ALL');
          setBranchFilter('ALL');
          setSemesterFilter('ALL');
          setStatusFilter('ALL');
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
          <SelectTrigger aria-label="Filter by department" className="w-[180px]">
            <SelectValue placeholder="All departments" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="ALL">All Departments</SelectItem>
            {(Array.isArray(departmentsQuery.data?.items) ? departmentsQuery.data.items : []).map(
              (d) => (
                <SelectItem key={d.id} value={d.id}>
                  {d.code} — {d.name}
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
          <SelectTrigger aria-label="Filter by branch" className="w-[170px]">
            <SelectValue placeholder="All branches" />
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
          <SelectTrigger aria-label="Filter by semester" className="w-[190px]">
            <SelectValue placeholder="All semesters" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="ALL">All Semesters</SelectItem>
            {availableSemesters.map((s) => (
              <SelectItem key={s.id} value={s.id}>
                Sem {s.number} — {s.name}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>

        <Select
          value={statusFilter}
          onValueChange={(v) => {
            setStatusFilter(v);
            setPage(1);
          }}
        >
          <SelectTrigger aria-label="Filter by status" className="w-[150px]">
            <SelectValue placeholder="All statuses" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="ALL">All Statuses</SelectItem>
            {Object.values(StudentStatus).map((st) => (
              <SelectItem key={st} value={st}>
                {st}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </FilterBar>

      <DataTable
        columns={columns}
        data={studentsQuery.data?.items ?? []}
        rowKey={(r) => r.id}
        isLoading={studentsQuery.isLoading}
        errorMessage={studentsQuery.error ? getFriendlyErrorMessage(studentsQuery.error) : null}
        onRetry={() => void studentsQuery.refetch()}
        sortBy={sortBy}
        sortOrder={sortOrder}
        onSortChange={(k, order) => {
          setSortBy(k as 'createdAt' | 'enrollmentNumber' | 'admissionYear');
          setSortOrder(order);
          setPage(1);
        }}
        pagination={studentsQuery.data?.meta}
        onPageChange={setPage}
        onLimitChange={(l) => {
          setLimit(l);
          setPage(1);
        }}
      />

      {/* Create Student Modal */}
      <Dialog open={createOpen} onOpenChange={setCreateOpen}>
        <DialogContent className="max-h-[90vh] max-w-2xl overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Create Student Profile & Enrollment</DialogTitle>
            <DialogDescription>
              Atomically creates the student user account, student profile, and initial academic enrollment.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={createForm.handleSubmit(handleCreate)} className="space-y-3">
            <div className="grid gap-3 sm:grid-cols-2">
              <FormField
                id="stu-name"
                label="Full Name"
                required
                error={createForm.formState.errors.fullName?.message}
              >
                <Input id="stu-name" {...createForm.register('fullName')} />
              </FormField>
              <FormField
                id="stu-email"
                label="Student Username (Email)"
                required
                error={createForm.formState.errors.email?.message}
              >
                <Input
                  id="stu-email"
                  type="email"
                  placeholder="student.name@college.edu"
                  {...createForm.register('email')}
                />
              </FormField>
              <FormField
                id="stu-enr"
                label="Enrollment Number"
                required
                error={createForm.formState.errors.enrollmentNumber?.message}
              >
                <Input
                  id="stu-enr"
                  placeholder="2026IT1001"
                  {...createForm.register('enrollmentNumber')}
                />
              </FormField>
              <FormField
                id="stu-year"
                label="Admission Year"
                required
                error={createForm.formState.errors.admissionYear?.message}
              >
                <Input id="stu-year" type="number" {...createForm.register('admissionYear')} />
              </FormField>
              <FormField
                id="stu-pass"
                label="Student Login Password"
                required
                error={createForm.formState.errors.password?.message}
              >
                <Input id="stu-pass" type="password" {...createForm.register('password')} />
              </FormField>
              <FormField id="stu-phone" label="Phone">
                <Input id="stu-phone" {...createForm.register('phone')} />
              </FormField>
              <FormField
                id="stu-branch"
                label="Branch"
                required
                error={createForm.formState.errors.branchId?.message}
              >
                <Select
                  value={watchBranch}
                  onValueChange={(v) => {
                    createForm.setValue('branchId', v, { shouldValidate: true });
                    createForm.setValue('sectionId', '');
                  }}
                >
                  <SelectTrigger id="stu-branch">
                    <SelectValue placeholder="Select branch" />
                  </SelectTrigger>
                  <SelectContent>
                    {scopedBranches.map((b) => (
                      <SelectItem key={b.id} value={b.id}>
                        {b.code} — {b.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </FormField>
              <FormField
                id="stu-ay"
                label="Academic Year"
                required
                error={createForm.formState.errors.academicYearId?.message}
              >
                <Select
                  value={watchYear}
                  onValueChange={(v) => {
                    createForm.setValue('academicYearId', v, { shouldValidate: true });
                    createForm.setValue('sectionId', '');
                    createForm.setValue('semesterId', '');
                  }}
                >
                  <SelectTrigger id="stu-ay">
                    <SelectValue placeholder="Select academic year" />
                  </SelectTrigger>
                  <SelectContent>
                    {scopedYears.map((y) => (
                      <SelectItem key={y.id} value={y.id}>
                        {y.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </FormField>
              <FormField
                id="stu-sec"
                label="Section"
                required
                error={createForm.formState.errors.sectionId?.message}
              >
                <Select
                  value={createForm.watch('sectionId')}
                  onValueChange={(v) =>
                    createForm.setValue('sectionId', v, { shouldValidate: true })
                  }
                >
                  <SelectTrigger id="stu-sec">
                    <SelectValue placeholder="Select section" />
                  </SelectTrigger>
                  <SelectContent>
                    {availableSections.map((s) => (
                      <SelectItem key={s.id} value={s.id}>
                        Section {s.name} ({s.branch.code})
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </FormField>
              <FormField
                id="stu-sem"
                label="Semester"
                required
                error={createForm.formState.errors.semesterId?.message}
              >
                <Select
                  value={createForm.watch('semesterId')}
                  onValueChange={(v) =>
                    createForm.setValue('semesterId', v, { shouldValidate: true })
                  }
                >
                  <SelectTrigger id="stu-sem">
                    <SelectValue placeholder="Select semester" />
                  </SelectTrigger>
                  <SelectContent>
                    {availableSemesters.map((s) => (
                      <SelectItem key={s.id} value={s.id}>
                        #{s.number} — {s.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </FormField>
            </div>
            <DialogFooter>
              <Button variant="outline" onClick={() => setCreateOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" disabled={mutations.createStudent.isPending}>
                {mutations.createStudent.isPending ? 'Creating...' : 'Create Student'}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
