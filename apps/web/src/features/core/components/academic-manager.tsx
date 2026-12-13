'use client';

import { useState } from 'react';
import { RoleCode, SemesterStatus } from '@cms/shared';
import { zodResolver } from '@hookform/resolvers/zod';
import { Building2, CalendarClock, GitBranch, Layers, Lock, Plus, Settings2 } from 'lucide-react';
import { useForm } from 'react-hook-form';
import { FormField } from '@/components/common/form-field';
import { PageHeader } from '@/components/common/page-header';
import { StatCard } from '@/components/common/stat-card';
import { SemesterStatusBadge } from '@/components/common/status-badge';
import { ConfirmDialog } from '@/components/common/status-state';
import { DataTable, type DataTableColumn } from '@/components/data-table/data-table';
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
import type {
  AcademicYearItem,
  BranchItem,
  CampusItem,
  ProgramItem,
  SectionItem,
} from '@/features/core/api';
import {
  useAcademicMutations,
  useAcademicYearsQuery,
  useBranchesQuery,
  useCampusesQuery,
  useDepartmentsQuery,
  useProgramsQuery,
  useSectionsQuery,
  useSemestersQuery,
} from '@/features/core/hooks';
import {
  type CreateAcademicYearFormValues,
  createAcademicYearSchema,
  type CreateBranchFormValues,
  createBranchSchema,
  type CreateCampusFormValues,
  createCampusSchema,
  type CreateProgramFormValues,
  createProgramSchema,
  type CreateSectionFormValues,
  createSectionSchema,
  type CreateSemesterFormValues,
  createSemesterSchema,
  type UpdateSemesterPolicyFormValues,
  updateSemesterPolicySchema,
} from '@/features/core/schemas';
import type { SemesterListItem } from '@/features/dashboard/api';
import { getFriendlyErrorMessage } from '@/lib/api-error';
import { hasAnyRole, useAuthStore } from '@/stores/auth-store';

export function AcademicManager() {
  const actor = useAuthStore((state) => state.user);
  const canManageAcademic = hasAnyRole(actor, [RoleCode.SUPER_ADMIN, RoleCode.COLLEGE_ADMIN]);
  const isSuperAdmin = hasAnyRole(actor, [RoleCode.SUPER_ADMIN]);

  const [semesterModalOpen, setSemesterModalOpen] = useState(false);
  const [policyTarget, setPolicyTarget] = useState<SemesterListItem | null>(null);
  const [closeTarget, setCloseTarget] = useState<SemesterListItem | null>(null);
  const [programModalOpen, setProgramModalOpen] = useState(false);
  const [branchModalOpen, setBranchModalOpen] = useState(false);
  const [sectionModalOpen, setSectionModalOpen] = useState(false);
  const [yearModalOpen, setYearModalOpen] = useState(false);
  const [campusModalOpen, setCampusModalOpen] = useState(false);

  const campusesQuery = useCampusesQuery({ limit: 50 });
  const departmentsQuery = useDepartmentsQuery({ limit: 100 });
  const programsQuery = useProgramsQuery({ limit: 100 });
  const branchesQuery = useBranchesQuery({ limit: 100 });
  const yearsQuery = useAcademicYearsQuery({ limit: 50 });
  const sectionsQuery = useSectionsQuery({ limit: 100 });
  const semestersQuery = useSemestersQuery({ limit: 50 });

  const mutations = useAcademicMutations();

  const semesterForm = useForm<CreateSemesterFormValues>({
    resolver: zodResolver(createSemesterSchema),
    defaultValues: {
      academicYearId: '',
      number: 1,
      name: '',
      startDate: '',
      endDate: '',
      submissionDeadline: '',
      allowLateSubmissions: false,
      lateSubmissionUntil: '',
      status: SemesterStatus.UPCOMING,
    },
  });

  const policyForm = useForm<UpdateSemesterPolicyFormValues>({
    resolver: zodResolver(updateSemesterPolicySchema),
    defaultValues: {
      name: '',
      submissionDeadline: '',
      allowLateSubmissions: false,
      lateSubmissionUntil: '',
      status: SemesterStatus.ACTIVE,
    },
  });

  const programForm = useForm<CreateProgramFormValues>({
    resolver: zodResolver(createProgramSchema),
    defaultValues: { departmentId: '', code: '', name: '', durationYears: 4 },
  });

  const branchForm = useForm<CreateBranchFormValues>({
    resolver: zodResolver(createBranchSchema),
    defaultValues: { programId: '', code: '', name: '' },
  });

  const sectionForm = useForm<CreateSectionFormValues>({
    resolver: zodResolver(createSectionSchema),
    defaultValues: { branchId: '', academicYearId: '', name: '', capacity: 60 },
  });

  const yearForm = useForm<CreateAcademicYearFormValues>({
    resolver: zodResolver(createAcademicYearSchema),
    defaultValues: { label: '', startDate: '', endDate: '', isCurrent: false },
  });

  const campusForm = useForm<CreateCampusFormValues>({
    resolver: zodResolver(createCampusSchema),
    defaultValues: { code: '', name: '', address: '' },
  });

  const openPolicyModal = (sem: SemesterListItem) => {
    setPolicyTarget(sem);
    policyForm.reset({
      name: sem.name,
      submissionDeadline: sem.submissionDeadline ? sem.submissionDeadline.slice(0, 10) : '',
      allowLateSubmissions: sem.allowLateSubmissions,
      lateSubmissionUntil: sem.lateSubmissionUntil ? sem.lateSubmissionUntil.slice(0, 10) : '',
      status: sem.status,
    });
  };

  const semesterColumns: DataTableColumn<SemesterListItem>[] = [
    {
      key: 'name',
      header: 'Semester',
      render: (row) => (
        <div>
          <p className="font-medium text-foreground">
            #{row.number} — {row.name}
          </p>
          <p className="text-xs text-muted-foreground">{row.academicYear.label}</p>
        </div>
      ),
    },
    {
      key: 'dates',
      header: 'Term Window',
      render: (row) => (
        <span className="text-xs text-muted-foreground">
          {new Date(row.startDate).toLocaleDateString()} –{' '}
          {new Date(row.endDate).toLocaleDateString()}
        </span>
      ),
    },
    {
      key: 'deadline',
      header: 'Submission Policy',
      render: (row) => (
        <div className="text-xs">
          <p className="font-medium">
            {row.submissionDeadline
              ? `Due ${new Date(row.submissionDeadline).toLocaleDateString()}`
              : 'No deadline'}
          </p>
          <p className="text-muted-foreground">
            {row.allowLateSubmissions && row.lateSubmissionUntil
              ? `Grace until ${new Date(row.lateSubmissionUntil).toLocaleDateString()}`
              : 'Strict deadline'}
          </p>
        </div>
      ),
    },
    {
      key: 'status',
      header: 'Status',
      render: (row) => <SemesterStatusBadge status={row.status} />,
    },
    ...(canManageAcademic
      ? [
          {
            key: 'actions',
            header: 'Actions',
            render: (row: SemesterListItem) => (
              <div className="flex flex-wrap gap-1.5">
                <Button
                  variant="outline"
                  size="sm"
                  disabled={row.status === SemesterStatus.CLOSED}
                  onClick={() => openPolicyModal(row)}
                >
                  <Settings2 className="h-3.5 w-3.5" aria-hidden="true" />
                  Policy
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  disabled={row.status === SemesterStatus.CLOSED}
                  onClick={() => setCloseTarget(row)}
                >
                  <Lock className="h-3.5 w-3.5" aria-hidden="true" />
                  Close
                </Button>
              </div>
            ),
          } satisfies DataTableColumn<SemesterListItem>,
        ]
      : []),
  ];

  const programColumns: DataTableColumn<ProgramItem>[] = [
    { key: 'code', header: 'Code', render: (r) => <Badge variant="secondary">{r.code}</Badge> },
    { key: 'name', header: 'Program', render: (r) => <span className="font-medium">{r.name}</span> },
    { key: 'department', header: 'Department', render: (r) => `${r.department.code} — ${r.department.name}` },
    { key: 'durationYears', header: 'Duration', render: (r) => `${r.durationYears} yrs` },
  ];

  const branchColumns: DataTableColumn<BranchItem>[] = [
    { key: 'code', header: 'Code', render: (r) => <Badge variant="secondary">{r.code}</Badge> },
    { key: 'name', header: 'Branch', render: (r) => <span className="font-medium">{r.name}</span> },
    { key: 'program', header: 'Program', render: (r) => `${r.program.code} — ${r.program.name}` },
  ];

  const sectionColumns: DataTableColumn<SectionItem>[] = [
    { key: 'name', header: 'Section', render: (r) => <span className="font-medium">Section {r.name}</span> },
    { key: 'branch', header: 'Branch', render: (r) => `${r.branch.code} — ${r.branch.name}` },
    { key: 'academicYear', header: 'Academic Year', render: (r) => r.academicYear.label },
    { key: 'capacity', header: 'Capacity', render: (r) => (r.capacity ? String(r.capacity) : '—') },
  ];

  const yearColumns: DataTableColumn<AcademicYearItem>[] = [
    { key: 'label', header: 'Academic Year', render: (r) => <span className="font-medium">{r.label}</span> },
    {
      key: 'range',
      header: 'Dates',
      render: (r) =>
        `${new Date(r.startDate).toLocaleDateString()} – ${new Date(r.endDate).toLocaleDateString()}`,
    },
    {
      key: 'isCurrent',
      header: 'Current',
      render: (r) =>
        r.isCurrent ? <Badge variant="success">Current Session</Badge> : <Badge variant="outline">Inactive / Past</Badge>,
    },
  ];

  const campusColumns: DataTableColumn<CampusItem>[] = [
    { key: 'code', header: 'Code', render: (r) => <Badge variant="secondary">{r.code}</Badge> },
    { key: 'name', header: 'Campus', render: (r) => <span className="font-medium">{r.name}</span> },
    { key: 'address', header: 'Address', render: (r) => r.address || '—' },
  ];

  const semestersList = semestersQuery.data?.items ?? [];
  const activeSemestersCount = semestersList.filter((s) => s.status === SemesterStatus.ACTIVE).length;

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Curriculum & Calendar"
        title="Academic Structure"
        description="Inspect and manage campuses, programs, branches, academic years, sections, and semester submission deadlines."
        actions={!canManageAcademic ? <Badge variant="outline">Read-Only Access</Badge> : undefined}
      />

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard
          label="Active Semesters"
          value={semestersQuery.isLoading ? '—' : activeSemestersCount}
          helper={`${semestersQuery.data?.meta.total ?? semestersList.length} total terms`}
          icon={<CalendarClock className="h-4 w-4" />}
        />
        <StatCard
          label="Programs & Branches"
          value={
            programsQuery.isLoading || branchesQuery.isLoading
              ? '—'
              : `${programsQuery.data?.meta.total ?? 0} / ${branchesQuery.data?.meta.total ?? 0}`
          }
          helper="Active degree tracks"
          icon={<GitBranch className="h-4 w-4" />}
        />
        <StatCard
          label="Sections"
          value={sectionsQuery.isLoading ? '—' : sectionsQuery.data?.meta.total ?? 0}
          helper="Student cohorts"
          icon={<Layers className="h-4 w-4" />}
        />
        <StatCard
          label="Years & Campuses"
          value={
            yearsQuery.isLoading || campusesQuery.isLoading
              ? '—'
              : `${yearsQuery.data?.meta.total ?? 0} / ${campusesQuery.data?.meta.total ?? 0}`
          }
          helper="Configured sessions & sites"
          icon={<Building2 className="h-4 w-4" />}
        />
      </div>

      <Tabs defaultValue="semesters" className="space-y-4">
        <TabsList className="flex h-auto flex-wrap justify-start gap-1 rounded-xl border bg-card p-1.5 shadow-sm">
          <TabsTrigger value="semesters">Semesters & Deadlines</TabsTrigger>
          <TabsTrigger value="programs">Programs & Branches</TabsTrigger>
          <TabsTrigger value="sections">Sections</TabsTrigger>
          <TabsTrigger value="years">Academic Years</TabsTrigger>
          <TabsTrigger value="campuses">Campuses</TabsTrigger>
        </TabsList>

        <TabsContent value="semesters" className="space-y-4">
          {canManageAcademic ? (
            <div className="flex justify-end">
              <Button size="sm" onClick={() => setSemesterModalOpen(true)}>
                <Plus className="h-4 w-4" aria-hidden="true" />
                Create Semester
              </Button>
            </div>
          ) : null}
          <DataTable
            columns={semesterColumns}
            data={semestersList}
            rowKey={(r) => r.id}
            isLoading={semestersQuery.isLoading}
            errorMessage={
              semestersQuery.error ? getFriendlyErrorMessage(semestersQuery.error) : null
            }
            onRetry={() => void semestersQuery.refetch()}
          />
        </TabsContent>

        <TabsContent value="programs" className="space-y-6">
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="text-base font-semibold">Programs</h2>
              {canManageAcademic ? (
                <Button size="sm" onClick={() => setProgramModalOpen(true)}>
                  <Plus className="h-4 w-4" aria-hidden="true" />
                  Create Program
                </Button>
              ) : null}
            </div>
            <DataTable
              columns={programColumns}
              data={programsQuery.data?.items ?? []}
              rowKey={(r) => r.id}
              isLoading={programsQuery.isLoading}
              errorMessage={
                programsQuery.error ? getFriendlyErrorMessage(programsQuery.error) : null
              }
              onRetry={() => void programsQuery.refetch()}
            />
          </div>

          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="text-base font-semibold">Branches / Specializations</h2>
              {canManageAcademic ? (
                <Button size="sm" onClick={() => setBranchModalOpen(true)}>
                  <Plus className="h-4 w-4" aria-hidden="true" />
                  Create Branch
                </Button>
              ) : null}
            </div>
            <DataTable
              columns={branchColumns}
              data={branchesQuery.data?.items ?? []}
              rowKey={(r) => r.id}
              isLoading={branchesQuery.isLoading}
              errorMessage={
                branchesQuery.error ? getFriendlyErrorMessage(branchesQuery.error) : null
              }
              onRetry={() => void branchesQuery.refetch()}
            />
          </div>
        </TabsContent>

        <TabsContent value="sections" className="space-y-4">
          {canManageAcademic ? (
            <div className="flex justify-end">
              <Button size="sm" onClick={() => setSectionModalOpen(true)}>
                <Plus className="h-4 w-4" aria-hidden="true" />
                Create Section
              </Button>
            </div>
          ) : null}
          <DataTable
            columns={sectionColumns}
            data={sectionsQuery.data?.items ?? []}
            rowKey={(r) => r.id}
            isLoading={sectionsQuery.isLoading}
            errorMessage={
              sectionsQuery.error ? getFriendlyErrorMessage(sectionsQuery.error) : null
            }
            onRetry={() => void sectionsQuery.refetch()}
          />
        </TabsContent>

        <TabsContent value="years" className="space-y-4">
          {canManageAcademic ? (
            <div className="flex justify-end">
              <Button size="sm" onClick={() => setYearModalOpen(true)}>
                <Plus className="h-4 w-4" aria-hidden="true" />
                Create Academic Year
              </Button>
            </div>
          ) : null}
          <DataTable
            columns={yearColumns}
            data={yearsQuery.data?.items ?? []}
            rowKey={(r) => r.id}
            isLoading={yearsQuery.isLoading}
            errorMessage={yearsQuery.error ? getFriendlyErrorMessage(yearsQuery.error) : null}
            onRetry={() => void yearsQuery.refetch()}
          />
        </TabsContent>

        <TabsContent value="campuses" className="space-y-4">
          {isSuperAdmin ? (
            <div className="flex justify-end">
              <Button size="sm" onClick={() => setCampusModalOpen(true)}>
                <Plus className="h-4 w-4" aria-hidden="true" />
                Create Campus
              </Button>
            </div>
          ) : null}
          <DataTable
            columns={campusColumns}
            data={campusesQuery.data?.items ?? []}
            rowKey={(r) => r.id}
            isLoading={campusesQuery.isLoading}
            errorMessage={
              campusesQuery.error ? getFriendlyErrorMessage(campusesQuery.error) : null
            }
            onRetry={() => void campusesQuery.refetch()}
          />
        </TabsContent>
      </Tabs>

      {/* Create Semester Modal */}
      <Dialog open={semesterModalOpen} onOpenChange={setSemesterModalOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Create Semester</DialogTitle>
          </DialogHeader>
          <form
            onSubmit={semesterForm.handleSubmit(async (v) => {
              await mutations.createSemester.mutateAsync({
                ...v,
                submissionDeadline: v.submissionDeadline || undefined,
                lateSubmissionUntil: v.lateSubmissionUntil || undefined,
              });
              semesterForm.reset();
              setSemesterModalOpen(false);
            })}
            className="space-y-3"
          >
            <FormField
              id="sem-year"
              label="Academic Year"
              required
              error={semesterForm.formState.errors.academicYearId?.message}
            >
              <Select
                value={semesterForm.watch('academicYearId')}
                onValueChange={(val) =>
                  semesterForm.setValue('academicYearId', val, { shouldValidate: true })
                }
              >
                <SelectTrigger id="sem-year">
                  <SelectValue placeholder="Select year" />
                </SelectTrigger>
                <SelectContent>
                  {(yearsQuery.data?.items ?? []).map((y) => (
                    <SelectItem key={y.id} value={y.id}>
                      {y.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </FormField>
            <div className="grid grid-cols-2 gap-3">
              <FormField
                id="sem-num"
                label="Semester #"
                required
                error={semesterForm.formState.errors.number?.message}
              >
                <Input id="sem-num" type="number" {...semesterForm.register('number')} />
              </FormField>
              <FormField
                id="sem-name"
                label="Name"
                required
                error={semesterForm.formState.errors.name?.message}
              >
                <Input id="sem-name" placeholder="Semester 1" {...semesterForm.register('name')} />
              </FormField>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <FormField id="sem-start" label="Start Date" required>
                <Input id="sem-start" type="date" {...semesterForm.register('startDate')} />
              </FormField>
              <FormField id="sem-end" label="End Date" required>
                <Input id="sem-end" type="date" {...semesterForm.register('endDate')} />
              </FormField>
            </div>
            <FormField id="sem-deadline" label="Submission Deadline">
              <Input
                id="sem-deadline"
                type="date"
                {...semesterForm.register('submissionDeadline')}
              />
            </FormField>
            <label className="flex items-center gap-2 text-sm">
              <input type="checkbox" {...semesterForm.register('allowLateSubmissions')} />
              <span>Allow late submissions within grace window</span>
            </label>
            <FormField id="sem-late-until" label="Late Submission Until">
              <Input
                id="sem-late-until"
                type="date"
                {...semesterForm.register('lateSubmissionUntil')}
              />
            </FormField>
            <DialogFooter>
              <Button variant="outline" onClick={() => setSemesterModalOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" disabled={mutations.createSemester.isPending}>
                Create Semester
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Update Semester Policy Modal */}
      <Dialog open={Boolean(policyTarget)} onOpenChange={(o) => !o && setPolicyTarget(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Update Semester Policy</DialogTitle>
            <DialogDescription>{policyTarget?.name}</DialogDescription>
          </DialogHeader>
          <form
            onSubmit={policyForm.handleSubmit(async (v) => {
              if (!policyTarget) return;
              await mutations.updateSemesterPolicy.mutateAsync({
                id: policyTarget.id,
                payload: {
                  name: v.name,
                  status: v.status,
                  allowLateSubmissions: v.allowLateSubmissions,
                  submissionDeadline: v.submissionDeadline || null,
                  lateSubmissionUntil: v.lateSubmissionUntil || null,
                },
              });
              setPolicyTarget(null);
            })}
            className="space-y-3"
          >
            <FormField id="pol-name" label="Semester Name" required>
              <Input id="pol-name" {...policyForm.register('name')} />
            </FormField>
            <FormField id="pol-status" label="Status">
              <Select
                value={policyForm.watch('status')}
                onValueChange={(val) => policyForm.setValue('status', val as SemesterStatus)}
              >
                <SelectTrigger id="pol-status">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {Object.values(SemesterStatus).map((st) => (
                    <SelectItem key={st} value={st}>
                      {st}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </FormField>
            <FormField id="pol-deadline" label="Submission Deadline">
              <Input id="pol-deadline" type="date" {...policyForm.register('submissionDeadline')} />
            </FormField>
            <label className="flex items-center gap-2 text-sm">
              <input type="checkbox" {...policyForm.register('allowLateSubmissions')} />
              <span>Allow late submissions</span>
            </label>
            <FormField id="pol-late" label="Late Submission Until">
              <Input id="pol-late" type="date" {...policyForm.register('lateSubmissionUntil')} />
            </FormField>
            <DialogFooter>
              <Button variant="outline" onClick={() => setPolicyTarget(null)}>
                Cancel
              </Button>
              <Button type="submit" disabled={mutations.updateSemesterPolicy.isPending}>
                Save Policy
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <ConfirmDialog
        open={Boolean(closeTarget)}
        onOpenChange={(o) => !o && setCloseTarget(null)}
        title={`Close ${closeTarget?.name ?? 'semester'}?`}
        description="Closing a semester permanently locks new student achievement submissions and late grace entries for that term."
        confirmLabel="Close Semester"
        variant="destructive"
        isPending={mutations.closeSemester.isPending}
        onConfirm={() => {
          if (!closeTarget) return;
          mutations.closeSemester.mutate(closeTarget.id, { onSuccess: () => setCloseTarget(null) });
        }}
      />

      {/* Create Program Modal */}
      <Dialog open={programModalOpen} onOpenChange={setProgramModalOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Create Program</DialogTitle>
          </DialogHeader>
          <form
            onSubmit={programForm.handleSubmit(async (v) => {
              await mutations.createProgram.mutateAsync(v);
              programForm.reset();
              setProgramModalOpen(false);
            })}
            className="space-y-3"
          >
            <FormField id="prog-dept" label="Department" required>
              <Select
                value={programForm.watch('departmentId')}
                onValueChange={(val) =>
                  programForm.setValue('departmentId', val, { shouldValidate: true })
                }
              >
                <SelectTrigger id="prog-dept">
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
            <FormField id="prog-code" label="Code" required>
              <Input id="prog-code" placeholder="BTECH_CSE" {...programForm.register('code')} />
            </FormField>
            <FormField id="prog-name" label="Name" required>
              <Input id="prog-name" {...programForm.register('name')} />
            </FormField>
            <FormField id="prog-dur" label="Duration (Years)" required>
              <Input id="prog-dur" type="number" {...programForm.register('durationYears')} />
            </FormField>
            <DialogFooter>
              <Button variant="outline" onClick={() => setProgramModalOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" disabled={mutations.createProgram.isPending}>
                Create Program
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Create Branch Modal */}
      <Dialog open={branchModalOpen} onOpenChange={setBranchModalOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Create Branch</DialogTitle>
          </DialogHeader>
          <form
            onSubmit={branchForm.handleSubmit(async (v) => {
              await mutations.createBranch.mutateAsync(v);
              branchForm.reset();
              setBranchModalOpen(false);
            })}
            className="space-y-3"
          >
            <FormField id="br-prog" label="Program" required>
              <Select
                value={branchForm.watch('programId')}
                onValueChange={(val) =>
                  branchForm.setValue('programId', val, { shouldValidate: true })
                }
              >
                <SelectTrigger id="br-prog">
                  <SelectValue placeholder="Select program" />
                </SelectTrigger>
                <SelectContent>
                  {(programsQuery.data?.items ?? []).map((p) => (
                    <SelectItem key={p.id} value={p.id}>
                      {p.code} — {p.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </FormField>
            <FormField id="br-code" label="Code" required>
              <Input id="br-code" placeholder="CSE_AI" {...branchForm.register('code')} />
            </FormField>
            <FormField id="br-name" label="Name" required>
              <Input id="br-name" {...branchForm.register('name')} />
            </FormField>
            <DialogFooter>
              <Button variant="outline" onClick={() => setBranchModalOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" disabled={mutations.createBranch.isPending}>
                Create Branch
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Create Section Modal */}
      <Dialog open={sectionModalOpen} onOpenChange={setSectionModalOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Create Section</DialogTitle>
          </DialogHeader>
          <form
            onSubmit={sectionForm.handleSubmit(async (v) => {
              await mutations.createSection.mutateAsync({
                branchId: v.branchId,
                academicYearId: v.academicYearId,
                name: v.name,
                capacity: typeof v.capacity === 'number' ? v.capacity : undefined,
              });
              sectionForm.reset();
              setSectionModalOpen(false);
            })}
            className="space-y-3"
          >
            <FormField id="sec-branch" label="Branch" required>
              <Select
                value={sectionForm.watch('branchId')}
                onValueChange={(val) =>
                  sectionForm.setValue('branchId', val, { shouldValidate: true })
                }
              >
                <SelectTrigger id="sec-branch">
                  <SelectValue placeholder="Select branch" />
                </SelectTrigger>
                <SelectContent>
                  {(branchesQuery.data?.items ?? []).map((b) => (
                    <SelectItem key={b.id} value={b.id}>
                      {b.code} — {b.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </FormField>
            <FormField id="sec-year" label="Academic Year" required>
              <Select
                value={sectionForm.watch('academicYearId')}
                onValueChange={(val) =>
                  sectionForm.setValue('academicYearId', val, { shouldValidate: true })
                }
              >
                <SelectTrigger id="sec-year">
                  <SelectValue placeholder="Select year" />
                </SelectTrigger>
                <SelectContent>
                  {(yearsQuery.data?.items ?? []).map((y) => (
                    <SelectItem key={y.id} value={y.id}>
                      {y.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </FormField>
            <FormField id="sec-name" label="Section Name" required>
              <Input id="sec-name" placeholder="A" {...sectionForm.register('name')} />
            </FormField>
            <FormField id="sec-cap" label="Capacity">
              <Input id="sec-cap" type="number" {...sectionForm.register('capacity')} />
            </FormField>
            <DialogFooter>
              <Button variant="outline" onClick={() => setSectionModalOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" disabled={mutations.createSection.isPending}>
                Create Section
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Create Academic Year Modal */}
      <Dialog open={yearModalOpen} onOpenChange={setYearModalOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Create Academic Year</DialogTitle>
          </DialogHeader>
          <form
            onSubmit={yearForm.handleSubmit(async (v) => {
              await mutations.createAcademicYear.mutateAsync(v);
              yearForm.reset();
              setYearModalOpen(false);
            })}
            className="space-y-3"
          >
            <FormField id="ay-label" label="Label" required>
              <Input id="ay-label" placeholder="2026-2027" {...yearForm.register('label')} />
            </FormField>
            <div className="grid grid-cols-2 gap-3">
              <FormField id="ay-start" label="Start Date" required>
                <Input id="ay-start" type="date" {...yearForm.register('startDate')} />
              </FormField>
              <FormField id="ay-end" label="End Date" required>
                <Input id="ay-end" type="date" {...yearForm.register('endDate')} />
              </FormField>
            </div>
            <label className="flex items-center gap-2 text-sm">
              <input type="checkbox" {...yearForm.register('isCurrent')} />
              <span>Set as current active academic year</span>
            </label>
            <DialogFooter>
              <Button variant="outline" onClick={() => setYearModalOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" disabled={mutations.createAcademicYear.isPending}>
                Create Academic Year
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Create Campus Modal (Super Admin Only) */}
      <Dialog open={campusModalOpen} onOpenChange={setCampusModalOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Create Campus</DialogTitle>
          </DialogHeader>
          <form
            onSubmit={campusForm.handleSubmit(async (v) => {
              await mutations.createCampus.mutateAsync(v);
              campusForm.reset();
              setCampusModalOpen(false);
            })}
            className="space-y-3"
          >
            <FormField id="camp-code" label="Campus Code" required>
              <Input id="camp-code" placeholder="MAIN" {...campusForm.register('code')} />
            </FormField>
            <FormField id="camp-name" label="Campus Name" required>
              <Input id="camp-name" {...campusForm.register('name')} />
            </FormField>
            <FormField id="camp-addr" label="Address">
              <Input id="camp-addr" {...campusForm.register('address')} />
            </FormField>
            <DialogFooter>
              <Button variant="outline" onClick={() => setCampusModalOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" disabled={mutations.createCampus.isPending}>
                Create Campus
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
