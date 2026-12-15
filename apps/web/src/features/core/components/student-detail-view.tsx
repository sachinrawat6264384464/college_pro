'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { EnrollmentStatus, RoleCode, StudentStatus } from '@cms/shared';
import { zodResolver } from '@hookform/resolvers/zod';
import {
  ArrowLeft,
  ArrowUpRight,
  Archive,
  Copy,
  Edit3,
  Eye,
  EyeOff,
  KeyRound,
  Mail,
  RefreshCw,
  ShieldAlert,
} from 'lucide-react';
import { useForm } from 'react-hook-form';
import { FormField } from '@/components/common/form-field';
import { PageHeader } from '@/components/common/page-header';
import { ConfirmDialog, ErrorState, LoadingState } from '@/components/common/status-state';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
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
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import {
  useAcademicYearsQuery,
  useBranchesQuery,
  useSectionsQuery,
  useSemestersQuery,
  useStudentDetailQuery,
  useStudentMutations,
} from '@/features/core/hooks';
import {
  type PromoteStudentFormValues,
  promoteStudentSchema,
  type UpdateStudentAdminFormValues,
  updateStudentAdminSchema,
  type UpdateStudentStatusFormValues,
  updateStudentStatusSchema,
} from '@/features/core/schemas';
import { getFriendlyErrorMessage } from '@/lib/api-error';
import { hasAnyRole, useAuthStore } from '@/stores/auth-store';
import { toast } from '@/stores/toast-store';

export function StudentDetailView({ studentId }: { studentId: string }) {
  const router = useRouter();
  const actor = useAuthStore((state) => state.user);
  const canManage = hasAnyRole(actor, [RoleCode.ADMIN, RoleCode.DEPARTMENT_COORDINATOR]);

  const studentQuery = useStudentDetailQuery(studentId);
  const mutations = useStudentMutations(studentId);
  const branchesQuery = useBranchesQuery({ limit: 100 });
  const yearsQuery = useAcademicYearsQuery({ limit: 50 });
  const sectionsQuery = useSectionsQuery({ limit: 100 });
  const semestersQuery = useSemestersQuery({ limit: 50 });

  const [editOpen, setEditOpen] = useState(false);
  const [promoteOpen, setPromoteOpen] = useState(false);
  const [statusOpen, setStatusOpen] = useState(false);
  const [archiveOpen, setArchiveOpen] = useState(false);
  const [showIssuedPassword, setShowIssuedPassword] = useState(false);
  const [resetCredOpen, setResetCredOpen] = useState(false);

  const editForm = useForm<UpdateStudentAdminFormValues>({
    resolver: zodResolver(updateStudentAdminSchema),
  });

  const promoteForm = useForm<PromoteStudentFormValues>({
    resolver: zodResolver(promoteStudentSchema),
    defaultValues: {
      branchId: '',
      academicYearId: '',
      sectionId: '',
      semesterId: '',
      previousEnrollmentOutcome: EnrollmentStatus.PROMOTED,
    },
  });

  const statusForm = useForm<UpdateStudentStatusFormValues>({
    resolver: zodResolver(updateStudentStatusSchema),
    defaultValues: { status: StudentStatus.ACTIVE, reason: '' },
  });

  if (studentQuery.isLoading) {
    return <LoadingState rows={6} />;
  }

  if (studentQuery.error || !studentQuery.data) {
    return (
      <ErrorState
        message={getFriendlyErrorMessage(studentQuery.error, 'Student record unavailable.')}
        onRetry={() => void studentQuery.refetch()}
      />
    );
  }

  const student = studentQuery.data;

  const openEdit = () => {
    editForm.reset({
      fullName: student.user.fullName,
      phone: student.user.phone ?? '',
      rollNumber: student.rollNumber ?? '',
      guardianName: student.guardianName ?? '',
      guardianPhone: student.guardianPhone ?? '',
      address: student.address ?? '',
    });
    setEditOpen(true);
  };

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow={`Batch ${student.admissionYear} • ${student.status}`}
        title={`${student.user.fullName} (${student.enrollmentNumber})`}
        description={student.user.email}
        actions={
          <>
            <Button variant="outline" size="sm" asChild>
              <Link href="/students">
                <ArrowLeft className="h-4 w-4" aria-hidden="true" />
                Back
              </Link>
            </Button>
            {canManage ? (
              <>
                <Button variant="outline" size="sm" onClick={openEdit}>
                  <Edit3 className="h-4 w-4" aria-hidden="true" />
                  Edit Profile
                </Button>
                <Button variant="outline" size="sm" onClick={() => setPromoteOpen(true)}>
                  <ArrowUpRight className="h-4 w-4" aria-hidden="true" />
                  Promote / Enroll
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => {
                    statusForm.reset({ status: student.status, reason: '' });
                    setStatusOpen(true);
                  }}
                >
                  <ShieldAlert className="h-4 w-4" aria-hidden="true" />
                  Change Status
                </Button>
                <Button variant="destructive" size="sm" onClick={() => setArchiveOpen(true)}>
                  <Archive className="h-4 w-4" aria-hidden="true" />
                  Archive
                </Button>
              </>
            ) : (
              <Badge variant="outline">Read-Only View</Badge>
            )}
          </>
        }
      />

      <Card>
        <CardHeader>
          <CardTitle>Student Metadata</CardTitle>
          <CardDescription>Verified identity and guardian contact fields</CardDescription>
        </CardHeader>
        <CardContent>
          <dl className="grid gap-4 text-sm sm:grid-cols-3">
            <div>
              <dt className="text-xs text-muted-foreground">Enrollment Number</dt>
              <dd className="font-medium">{student.enrollmentNumber}</dd>
            </div>
            <div>
              <dt className="text-xs text-muted-foreground">Roll Number</dt>
              <dd className="font-medium">{student.rollNumber || '—'}</dd>
            </div>
            <div>
              <dt className="text-xs text-muted-foreground">Phone</dt>
              <dd className="font-medium">{student.user.phone || '—'}</dd>
            </div>
            <div>
              <dt className="text-xs text-muted-foreground">Guardian Name</dt>
              <dd className="font-medium">{student.guardianName || '—'}</dd>
            </div>
            <div>
              <dt className="text-xs text-muted-foreground">Guardian Phone</dt>
              <dd className="font-medium">{student.guardianPhone || '—'}</dd>
            </div>
            <div>
              <dt className="text-xs text-muted-foreground">Address</dt>
              <dd className="font-medium">{student.address || '—'}</dd>
            </div>
            </dl>
          </CardContent>
        </Card>

        {canManage ? (
          <Card>
            <CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <CardTitle className="flex items-center gap-2">
                  <KeyRound className="h-4 w-4 text-primary" aria-hidden="true" />
                  Portal Login Credentials
                </CardTitle>
                <CardDescription>
                  Student signs in using Enrollment Number as Username (or registered email) and issued password.
                </CardDescription>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={mutations.issueCredentials.isPending}
                  onClick={() => {
                    if (student.issuedPassword) {
                      setResetCredOpen(true);
                    } else {
                      void mutations.issueCredentials.mutateAsync({
                        studentIds: [student.id],
                        regenerateAll: true,
                      });
                    }
                  }}
                >
                  <RefreshCw className="h-4 w-4" aria-hidden="true" />
                  {student.issuedPassword ? 'Reset Password' : 'Assign Username & Password'}
                </Button>
                <Button
                  type="button"
                  size="sm"
                  disabled={!student.issuedPassword || mutations.sendCredentialEmails.isPending}
                  onClick={() =>
                    void mutations.sendCredentialEmails.mutateAsync({
                      studentIds: [student.id],
                    })
                  }
                >
                  <Mail className="h-4 w-4" aria-hidden="true" />
                  {mutations.sendCredentialEmails.isPending ? 'Sending...' : 'Send to Student Email'}
                </Button>
              </div>
            </CardHeader>
            <CardContent>
              <dl className="grid gap-4 text-sm sm:grid-cols-3">
                <div>
                  <dt className="text-xs text-muted-foreground">Login Username (Enrollment #)</dt>
                  <dd className="mt-1 flex items-center gap-2 font-mono font-semibold text-foreground">
                    <span>{student.loginUsername ?? student.enrollmentNumber}</span>
                    <button
                      type="button"
                      aria-label="Copy username"
                      onClick={() => {
                        void navigator.clipboard?.writeText(
                          student.loginUsername ?? student.enrollmentNumber,
                        );
                        toast.success('Username copied');
                      }}
                      className="text-muted-foreground hover:text-foreground"
                    >
                      <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                    </button>
                  </dd>
                </div>
                <div>
                  <dt className="text-xs text-muted-foreground">Temporary Password</dt>
                  <dd className="mt-1 flex items-center gap-2">
                    {student.credentialStatus === 'ACTIVATED' ? (
                      <Badge variant="success">Changed by Student</Badge>
                    ) : student.issuedPassword ? (
                      <>
                        <span className="rounded bg-muted px-2 py-0.5 font-mono text-xs font-semibold">
                          {showIssuedPassword ? student.issuedPassword : '••••••••••••'}
                        </span>
                        <button
                          type="button"
                          aria-label={showIssuedPassword ? 'Hide password' : 'Show password'}
                          onClick={() => setShowIssuedPassword((v) => !v)}
                          className="text-muted-foreground hover:text-foreground"
                        >
                          {showIssuedPassword ? (
                            <EyeOff className="h-3.5 w-3.5" aria-hidden="true" />
                          ) : (
                            <Eye className="h-3.5 w-3.5" aria-hidden="true" />
                          )}
                        </button>
                        <button
                          type="button"
                          aria-label="Copy temporary password"
                          onClick={() => {
                            void navigator.clipboard?.writeText(student.issuedPassword ?? '');
                            toast.success('Temporary password copied');
                          }}
                          className="text-muted-foreground hover:text-foreground"
                        >
                          <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                        </button>
                      </>
                    ) : (
                      <Badge variant="warning">Not Assigned Yet</Badge>
                    )}
                  </dd>
                </div>
                <div>
                  <dt className="text-xs text-muted-foreground">Delivery Status</dt>
                  <dd className="mt-1 flex flex-col gap-1">
                    <div>
                      <Badge
                        variant={
                          student.credentialStatus === 'EMAILED' ||
                          student.credentialStatus === 'ACTIVATED'
                            ? 'success'
                            : student.credentialStatus === 'GENERATED'
                              ? 'info'
                              : 'secondary'
                        }
                      >
                        {student.credentialStatus ?? 'PENDING'}
                      </Badge>
                    </div>
                    <span className="text-xs text-muted-foreground">
                      {student.credentialsSentAt
                        ? `Emailed: ${new Date(student.credentialsSentAt).toLocaleString()}`
                        : student.credentialsIssuedAt
                          ? `Issued: ${new Date(student.credentialsIssuedAt).toLocaleString()}`
                          : 'Click Assign Username & Password to generate'}
                    </span>
                  </dd>
                </div>
              </dl>
            </CardContent>
          </Card>
        ) : null}

        <ConfirmDialog
          open={resetCredOpen}
          onOpenChange={setResetCredOpen}
          title="Regenerate student login password?"
          description={`This will generate a new temporary password for ${student.user.fullName} (${student.enrollmentNumber}) and revoke active sessions until they sign in again.`}
          confirmLabel="Generate New Password"
          onConfirm={async () => {
            await mutations.issueCredentials.mutateAsync({
              studentIds: [student.id],
              regenerateAll: true,
            });
            setResetCredOpen(false);
            setShowIssuedPassword(true);
          }}
        />

      <Card>
        <CardHeader>
          <CardTitle>Academic Enrollment History</CardTitle>
          <CardDescription>
            Non-destructive progression history preserving every academic term and section.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Department & Branch</TableHead>
                <TableHead>Academic Year</TableHead>
                <TableHead>Section</TableHead>
                <TableHead>Semester</TableHead>
                <TableHead>Outcome / Status</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {student.enrollments.map((enr) => (
                <TableRow key={enr.id}>
                  <TableCell>
                    {enr.branch.program.department.code} / {enr.branch.code}
                  </TableCell>
                  <TableCell>{enr.academicYear.label}</TableCell>
                  <TableCell>Section {enr.section.name}</TableCell>
                  <TableCell>{enr.semester ? `#${enr.semester.number} (${enr.semester.name})` : '—'}</TableCell>
                  <TableCell>
                    <Badge variant={enr.status === EnrollmentStatus.ACTIVE ? 'success' : 'secondary'}>
                      {enr.status}
                    </Badge>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Status Change Timeline</CardTitle>
          <CardDescription>Audited student lifecycle transitions</CardDescription>
        </CardHeader>
        <CardContent>
          {!student.statusHistory || student.statusHistory.length === 0 ? (
            <p className="text-sm text-muted-foreground">No status changes recorded.</p>
          ) : (
            <ul className="divide-y">
              {student.statusHistory.map((item) => (
                <li key={item.id} className="flex items-center justify-between gap-3 py-2.5 text-sm">
                  <div>
                    <p className="font-medium">
                      {item.previousStatus ? `${item.previousStatus} → ` : 'Initial → '}
                      {item.newStatus}
                    </p>
                    <p className="text-xs text-muted-foreground">{item.reason || 'No reason noted'}</p>
                  </div>
                  <span className="text-xs text-muted-foreground">
                    {new Date(item.createdAt).toLocaleString()}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>

      {/* Edit Student Modal */}
      <Dialog open={editOpen} onOpenChange={setEditOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Edit Student Details</DialogTitle>
          </DialogHeader>
          <form
            onSubmit={editForm.handleSubmit(async (v) => {
              await mutations.updateStudent.mutateAsync({ id: student.id, payload: v });
              setEditOpen(false);
            })}
            className="space-y-3"
          >
            <FormField id="ed-name" label="Full Name" required>
              <Input id="ed-name" {...editForm.register('fullName')} />
            </FormField>
            <FormField id="ed-phone" label="Phone">
              <Input id="ed-phone" {...editForm.register('phone')} />
            </FormField>
            <FormField id="ed-roll" label="Roll Number">
              <Input id="ed-roll" {...editForm.register('rollNumber')} />
            </FormField>
            <FormField id="ed-gname" label="Guardian Name">
              <Input id="ed-gname" {...editForm.register('guardianName')} />
            </FormField>
            <FormField id="ed-gphone" label="Guardian Phone">
              <Input id="ed-gphone" {...editForm.register('guardianPhone')} />
            </FormField>
            <DialogFooter>
              <Button variant="outline" onClick={() => setEditOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" disabled={mutations.updateStudent.isPending}>
                Save Changes
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Promote Enrollment Modal */}
      <Dialog open={promoteOpen} onOpenChange={setPromoteOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Promote / Create New Enrollment</DialogTitle>
            <DialogDescription>
              Closes the current active enrollment cleanly while adding the new term enrollment.
            </DialogDescription>
          </DialogHeader>
          <form
            onSubmit={promoteForm.handleSubmit(async (v) => {
              await mutations.promoteEnrollment.mutateAsync({ id: student.id, payload: v });
              setPromoteOpen(false);
            })}
            className="space-y-3"
          >
            <FormField id="pr-branch" label="Branch" required>
              <Select
                value={promoteForm.watch('branchId')}
                onValueChange={(v) => promoteForm.setValue('branchId', v, { shouldValidate: true })}
              >
                <SelectTrigger id="pr-branch">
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
            <FormField id="pr-ay" label="Academic Year" required>
              <Select
                value={promoteForm.watch('academicYearId')}
                onValueChange={(v) =>
                  promoteForm.setValue('academicYearId', v, { shouldValidate: true })
                }
              >
                <SelectTrigger id="pr-ay">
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
            <FormField id="pr-sec" label="Section" required>
              <Select
                value={promoteForm.watch('sectionId')}
                onValueChange={(v) =>
                  promoteForm.setValue('sectionId', v, { shouldValidate: true })
                }
              >
                <SelectTrigger id="pr-sec">
                  <SelectValue placeholder="Select section" />
                </SelectTrigger>
                <SelectContent>
                  {(sectionsQuery.data?.items ?? []).map((s) => (
                    <SelectItem key={s.id} value={s.id}>
                      Section {s.name} ({s.branch.code})
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </FormField>
            <FormField id="pr-sem" label="Semester" required>
              <Select
                value={promoteForm.watch('semesterId')}
                onValueChange={(v) =>
                  promoteForm.setValue('semesterId', v, { shouldValidate: true })
                }
              >
                <SelectTrigger id="pr-sem">
                  <SelectValue placeholder="Select semester" />
                </SelectTrigger>
                <SelectContent>
                  {(semestersQuery.data?.items ?? []).map((s) => (
                    <SelectItem key={s.id} value={s.id}>
                      #{s.number} — {s.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </FormField>
            <FormField id="pr-outcome" label="Previous Enrollment Outcome">
              <Select
                value={promoteForm.watch('previousEnrollmentOutcome')}
                onValueChange={(v) =>
                  promoteForm.setValue('previousEnrollmentOutcome', v as EnrollmentStatus)
                }
              >
                <SelectTrigger id="pr-outcome">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {[
                    EnrollmentStatus.PROMOTED,
                    EnrollmentStatus.COMPLETED,
                    EnrollmentStatus.TRANSFERRED,
                    EnrollmentStatus.DETAINED,
                  ].map((st) => (
                    <SelectItem key={st} value={st}>
                      {st}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </FormField>
            <DialogFooter>
              <Button variant="outline" onClick={() => setPromoteOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" disabled={mutations.promoteEnrollment.isPending}>
                Update Enrollment
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Update Status Modal */}
      <Dialog open={statusOpen} onOpenChange={setStatusOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Update Student Status</DialogTitle>
          </DialogHeader>
          <form
            onSubmit={statusForm.handleSubmit(async (v) => {
              await mutations.updateStatus.mutateAsync({ id: student.id, payload: v });
              setStatusOpen(false);
            })}
            className="space-y-3"
          >
            <FormField id="st-status" label="Status" required>
              <Select
                value={statusForm.watch('status')}
                onValueChange={(v) => statusForm.setValue('status', v as StudentStatus)}
              >
                <SelectTrigger id="st-status">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {Object.values(StudentStatus).map((st) => (
                    <SelectItem key={st} value={st}>
                      {st}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </FormField>
            <FormField id="st-reason" label="Audit Reason">
              <Input id="st-reason" {...statusForm.register('reason')} />
            </FormField>
            <DialogFooter>
              <Button variant="outline" onClick={() => setStatusOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" disabled={mutations.updateStatus.isPending}>
                Save Status
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <ConfirmDialog
        open={archiveOpen}
        onOpenChange={setArchiveOpen}
        title="Archive student record?"
        description="Soft-archiving marks the student ARCHIVED and disables login while retaining historical submissions and certificates."
        confirmLabel="Archive Student"
        variant="destructive"
        isPending={mutations.archiveStudent.isPending}
        onConfirm={() => {
          mutations.archiveStudent.mutate(student.id, {
            onSuccess: () => {
              setArchiveOpen(false);
              router.replace('/students');
            },
          });
        }}
      />
    </div>
  );
}
