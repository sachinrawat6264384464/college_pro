'use client';

import { useState } from 'react';
import Link from 'next/link';
import { RoleCode, SubmissionStatus } from '@cms/shared';
import { zodResolver } from '@hookform/resolvers/zod';
import {
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  MessageSquareWarning,
  PlayCircle,
  ShieldAlert,
  XCircle,
} from 'lucide-react';
import { useForm } from 'react-hook-form';
import { FormField } from '@/components/common/form-field';
import { PageHeader } from '@/components/common/page-header';
import { SemesterStatusBadge, SubmissionStatusBadge } from '@/components/common/status-badge';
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
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Textarea } from '@/components/ui/textarea';
import { CertificateManagerCard } from '@/features/achievements/components/certificate-manager-card';
import { useReviewDetailQuery, useReviewMutations } from '@/features/reviews/hooks';
import {
  type AdminOverrideFormValues,
  adminOverrideSchema,
  type ApproveSubmissionFormValues,
  approveSubmissionSchema,
  type MandatoryRemarksFormValues,
  mandatoryRemarksSchema,
  OVERRIDE_DECISIONS,
} from '@/features/reviews/schemas';
import { getFriendlyErrorMessage } from '@/lib/api-error';
import { hasAnyRole, useAuthStore } from '@/stores/auth-store';

export function ReviewDetailView({ submissionId }: { submissionId: string }) {
  const actor = useAuthStore((state) => state.user);
  const isCoordinator = actor?.roles.includes(RoleCode.DEPARTMENT_COORDINATOR) ?? false;
  const isAdmin = hasAnyRole(actor, [RoleCode.SUPER_ADMIN, RoleCode.COLLEGE_ADMIN]);

  const query = useReviewDetailQuery(submissionId);
  const mutations = useReviewMutations(submissionId);

  const [approveOpen, setApproveOpen] = useState(false);
  const [rejectOpen, setRejectOpen] = useState(false);
  const [correctionOpen, setCorrectionOpen] = useState(false);
  const [overrideOpen, setOverrideOpen] = useState(false);
  const [pendingOverrideValues, setPendingOverrideValues] =
    useState<AdminOverrideFormValues | null>(null);

  const approveForm = useForm<ApproveSubmissionFormValues>({
    resolver: zodResolver(approveSubmissionSchema),
    defaultValues: { remarks: '' },
  });

  const rejectForm = useForm<MandatoryRemarksFormValues>({
    resolver: zodResolver(mandatoryRemarksSchema),
    defaultValues: { remarks: '' },
  });

  const correctionForm = useForm<MandatoryRemarksFormValues>({
    resolver: zodResolver(mandatoryRemarksSchema),
    defaultValues: { remarks: '' },
  });

  const overrideForm = useForm<AdminOverrideFormValues>({
    resolver: zodResolver(adminOverrideSchema),
    defaultValues: {
      decision: SubmissionStatus.APPROVED,
      overrideReason: '',
      remarks: '',
    },
  });

  if (query.isLoading) {
    return <LoadingState rows={6} />;
  }

  if (query.error || !query.data) {
    return (
      <ErrorState
        message={getFriendlyErrorMessage(query.error, 'Submission review details unavailable.')}
        onRetry={() => void query.refetch()}
      />
    );
  }

  const sub = query.data;
  const coordinatorCanDecide =
    isCoordinator &&
    sub.student.user.id !== actor?.id &&
    (sub.status === SubmissionStatus.SUBMITTED || sub.status === SubmissionStatus.UNDER_REVIEW);

  const availableOverrideDecisions = OVERRIDE_DECISIONS.filter((d) => d !== sub.status);
  const canAdminOverride = isAdmin && sub.status !== SubmissionStatus.DRAFT;

  const openOverride = () => {
    overrideForm.reset({
      decision: availableOverrideDecisions[0] ?? SubmissionStatus.APPROVED,
      overrideReason: '',
      remarks: '',
    });
    setOverrideOpen(true);
  };

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow={`Approval Review • Version ${sub.submissionVersion}`}
        title={sub.eventName}
        description={`${sub.student.user.fullName} (${sub.student.enrollmentNumber}) • ${sub.enrollment.branch.program.department.code} / ${sub.enrollment.branch.code} • Sec ${sub.enrollment.section.name}`}
        actions={
          <>
            <Button variant="outline" size="sm" asChild>
              <Link href="/reviews">
                <ArrowLeft className="h-4 w-4" aria-hidden="true" />
                Back to Queue
              </Link>
            </Button>

            {coordinatorCanDecide ? (
              <>
                {sub.status === SubmissionStatus.SUBMITTED ? (
                  <Button
                    variant="outline"
                    size="sm"
                    disabled={mutations.startReview.isPending}
                    onClick={() => mutations.startReview.mutate()}
                  >
                    <PlayCircle className="h-4 w-4" aria-hidden="true" />
                    Start Review
                  </Button>
                ) : null}
                <Button size="sm" onClick={() => setApproveOpen(true)}>
                  <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
                  Approve
                </Button>
                <Button variant="outline" size="sm" onClick={() => setCorrectionOpen(true)}>
                  <MessageSquareWarning className="h-4 w-4" aria-hidden="true" />
                  Request Correction
                </Button>
                <Button variant="destructive" size="sm" onClick={() => setRejectOpen(true)}>
                  <XCircle className="h-4 w-4" aria-hidden="true" />
                  Reject
                </Button>
              </>
            ) : null}

            {canAdminOverride ? (
              <Button variant="outline" size="sm" onClick={openOverride}>
                <ShieldAlert className="h-4 w-4 text-warning" aria-hidden="true" />
                Admin Override
              </Button>
            ) : null}

            {!isCoordinator && !isAdmin ? (
              <Badge variant="outline">Read-Only Monitoring</Badge>
            ) : null}
          </>
        }
      />

      {sub.duplicateSummary.hasDuplicateWarning ? (
        <div
          role="status"
          className="flex items-start gap-3 rounded-lg border border-warning/40 bg-warning/10 p-4 text-sm"
        >
          <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-warning" aria-hidden="true" />
          <div className="space-y-1">
            <p className="font-semibold text-foreground">
              Duplicate SHA-256 Certificate Alert ({sub.duplicateSummary.flaggedCertificateCount}{' '}
              flagged)
            </p>
            <p className="text-xs text-muted-foreground">
              This file hash matches another upload in the institution. Use{' '}
              <strong>Inspect Matches</strong> on the certificate card below to verify whether
              this is a valid shared team certificate or an unauthorized reuse.
            </p>
          </div>
        </div>
      ) : null}

      <div className="grid gap-6 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <CardHeader>
            <CardTitle>Student & Achievement Context</CardTitle>
            <CardDescription>Verified academic enrollment and submitted metadata</CardDescription>
          </CardHeader>
          <CardContent className="space-y-4 text-sm">
            <div className="flex flex-wrap items-center gap-2">
              <SubmissionStatusBadge status={sub.status} />
              <Badge variant="outline">{sub.level}</Badge>
              <Badge variant="secondary">{sub.category.name}</Badge>
              {sub.isLate ? <Badge variant="warning">Late Submission</Badge> : null}
              <SemesterStatusBadge status={sub.semester.status} />
            </div>

            <dl className="grid gap-4 sm:grid-cols-2">
              <div>
                <dt className="text-xs text-muted-foreground">Student</dt>
                <dd className="font-medium">
                  {sub.student.user.fullName} ({sub.student.enrollmentNumber})
                </dd>
              </div>
              <div>
                <dt className="text-xs text-muted-foreground">Academic Cohort</dt>
                <dd className="font-medium">
                  {sub.enrollment.branch.program.department.name} / {sub.enrollment.branch.code} •{' '}
                  {sub.enrollment.academicYear.label} (Sec {sub.enrollment.section.name})
                </dd>
              </div>
              <div>
                <dt className="text-xs text-muted-foreground">Organizer & Event Date</dt>
                <dd className="font-medium">
                  {sub.organizerName} • {new Date(sub.achievementDate).toLocaleDateString()}
                </dd>
              </div>
              <div>
                <dt className="text-xs text-muted-foreground">Position / Award</dt>
                <dd className="font-medium">{sub.positionOrAward || '—'}</dd>
              </div>
            </dl>

            {sub.description ? (
              <div>
                <p className="text-xs text-muted-foreground">Description</p>
                <p className="mt-1 whitespace-pre-wrap text-foreground">{sub.description}</p>
              </div>
            ) : null}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Status Timeline</CardTitle>
            <CardDescription>Complete immutable transition log</CardDescription>
          </CardHeader>
          <CardContent>
            {sub.statusHistory.length === 0 ? (
              <p className="text-sm text-muted-foreground">No status transitions recorded.</p>
            ) : (
              <ul className="space-y-3 text-xs">
                {sub.statusHistory.map((item) => (
                  <li key={item.id} className="border-l-2 border-primary/30 pl-3">
                    <p className="font-semibold text-foreground">
                      {item.previousStatus ? `${item.previousStatus} → ` : ''}
                      {item.newStatus}
                    </p>
                    {item.reason ? <p className="text-muted-foreground">{item.reason}</p> : null}
                    <p className="mt-0.5 text-muted-foreground">
                      {item.changedByUser?.fullName ?? 'System'} •{' '}
                      {new Date(item.createdAt).toLocaleString()}
                    </p>
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>
      </div>

      <CertificateManagerCard
        submissionId={sub.id}
        submissionStatus={sub.status}
        certificates={sub.certificates}
        isStudentOwner={false}
      />

      <Card>
        <CardHeader>
          <CardTitle>Review History</CardTitle>
          <CardDescription>Decisions, reviewer remarks, and administrative overrides</CardDescription>
        </CardHeader>
        <CardContent>
          {sub.reviews.length === 0 ? (
            <p className="text-sm text-muted-foreground">No review decisions recorded yet.</p>
          ) : (
            <ul className="divide-y">
              {sub.reviews.map((rev) => (
                <li key={rev.id} className="space-y-1 py-3 text-sm">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <span className="font-medium text-foreground">{rev.reviewer.fullName}</span>
                      <SubmissionStatusBadge status={rev.newStatus} />
                      {rev.isAdminOverride ? <Badge variant="warning">Admin Override</Badge> : null}
                    </div>
                    <span className="text-xs text-muted-foreground">
                      {new Date(rev.reviewedAt).toLocaleString()}
                    </span>
                  </div>
                  {rev.remarks ? <p className="text-foreground">{rev.remarks}</p> : null}
                  {rev.overrideReason ? (
                    <p className="text-xs text-muted-foreground">
                      Override Reason: {rev.overrideReason}
                    </p>
                  ) : null}
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>

      {/* Approve Dialog */}
      <Dialog open={approveOpen} onOpenChange={setApproveOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Approve Submission</DialogTitle>
            <DialogDescription>
              Approving verifies attached active certificates and notifies the student.
            </DialogDescription>
          </DialogHeader>
          <form
            onSubmit={approveForm.handleSubmit(async (v) => {
              await mutations.approve.mutateAsync(v.remarks);
              approveForm.reset();
              setApproveOpen(false);
            })}
            className="space-y-3"
          >
            <FormField
              id="app-remarks"
              label="Optional Review Remarks"
              error={approveForm.formState.errors.remarks?.message}
            >
              <Textarea id="app-remarks" {...approveForm.register('remarks')} />
            </FormField>
            <DialogFooter>
              <Button variant="outline" onClick={() => setApproveOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" disabled={mutations.approve.isPending}>
                {mutations.approve.isPending ? 'Approving...' : 'Confirm Approval'}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Request Correction Dialog */}
      <Dialog open={correctionOpen} onOpenChange={setCorrectionOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Request Correction</DialogTitle>
            <DialogDescription>
              Provide clear remarks (at least 3 characters) explaining what the student must update.
            </DialogDescription>
          </DialogHeader>
          <form
            onSubmit={correctionForm.handleSubmit(async (v) => {
              await mutations.requestCorrection.mutateAsync(v.remarks);
              correctionForm.reset();
              setCorrectionOpen(false);
            })}
            className="space-y-3"
          >
            <FormField
              id="corr-remarks"
              label="Required Correction Remarks"
              required
              error={correctionForm.formState.errors.remarks?.message}
            >
              <Textarea
                id="corr-remarks"
                aria-invalid={Boolean(correctionForm.formState.errors.remarks)}
                {...correctionForm.register('remarks')}
              />
            </FormField>
            <DialogFooter>
              <Button variant="outline" onClick={() => setCorrectionOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" disabled={mutations.requestCorrection.isPending}>
                {mutations.requestCorrection.isPending ? 'Sending...' : 'Send Correction Request'}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Reject Dialog */}
      <Dialog open={rejectOpen} onOpenChange={setRejectOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Reject Submission</DialogTitle>
            <DialogDescription>
              Provide a mandatory reason (at least 3 characters). Attached certificates will be
              marked REJECTED.
            </DialogDescription>
          </DialogHeader>
          <form
            onSubmit={rejectForm.handleSubmit(async (v) => {
              await mutations.reject.mutateAsync(v.remarks);
              rejectForm.reset();
              setRejectOpen(false);
            })}
            className="space-y-3"
          >
            <FormField
              id="rej-remarks"
              label="Mandatory Rejection Reason"
              required
              error={rejectForm.formState.errors.remarks?.message}
            >
              <Textarea
                id="rej-remarks"
                aria-invalid={Boolean(rejectForm.formState.errors.remarks)}
                {...rejectForm.register('remarks')}
              />
            </FormField>
            <DialogFooter>
              <Button variant="outline" onClick={() => setRejectOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" variant="destructive" disabled={mutations.reject.isPending}>
                {mutations.reject.isPending ? 'Rejecting...' : 'Confirm Rejection'}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Admin Override Modal */}
      <Dialog open={overrideOpen} onOpenChange={setOverrideOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Administrative Override</DialogTitle>
            <DialogDescription>
              Overrides are recorded in `AchievementReview`, `AchievementStatusHistory`, and the
              immutable `AuditLog`.
            </DialogDescription>
          </DialogHeader>
          <form
            onSubmit={overrideForm.handleSubmit((values) => {
              setPendingOverrideValues(values);
            })}
            className="space-y-3"
          >
            <FormField id="ov-dec" label="Target Decision" required>
              <Select
                value={overrideForm.watch('decision')}
                onValueChange={(val) =>
                  overrideForm.setValue('decision', val as AdminOverrideFormValues['decision'])
                }
              >
                <SelectTrigger id="ov-dec">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {availableOverrideDecisions.map((dec) => (
                    <SelectItem key={dec} value={dec}>
                      {dec}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </FormField>

            <FormField
              id="ov-reason"
              label="Mandatory Override Reason"
              required
              hint="Minimum 5 characters explaining administrative justification."
              error={overrideForm.formState.errors.overrideReason?.message}
            >
              <Textarea
                id="ov-reason"
                aria-invalid={Boolean(overrideForm.formState.errors.overrideReason)}
                {...overrideForm.register('overrideReason')}
              />
            </FormField>

            <FormField
              id="ov-remarks"
              label="Remarks"
              required={
                overrideForm.watch('decision') === SubmissionStatus.REJECTED ||
                overrideForm.watch('decision') === SubmissionStatus.CHANGES_REQUESTED
              }
              error={overrideForm.formState.errors.remarks?.message}
            >
              <Textarea
                id="ov-remarks"
                aria-invalid={Boolean(overrideForm.formState.errors.remarks)}
                {...overrideForm.register('remarks')}
              />
            </FormField>

            <DialogFooter>
              <Button variant="outline" onClick={() => setOverrideOpen(false)}>
                Cancel
              </Button>
              <Button type="submit">Review & Confirm Override</Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <ConfirmDialog
        open={Boolean(pendingOverrideValues)}
        onOpenChange={(o) => !o && setPendingOverrideValues(null)}
        title={`Execute Admin Override → ${pendingOverrideValues?.decision ?? ''}?`}
        description="This immediately overrides the workflow state and logs your justification permanently in the institutional audit trail."
        confirmLabel="Execute Override"
        variant="destructive"
        isPending={mutations.override.isPending}
        onConfirm={() => {
          if (!pendingOverrideValues) return;
          mutations.override.mutate(pendingOverrideValues, {
            onSuccess: () => {
              setPendingOverrideValues(null);
              setOverrideOpen(false);
            },
          });
        }}
      />
    </div>
  );
}
