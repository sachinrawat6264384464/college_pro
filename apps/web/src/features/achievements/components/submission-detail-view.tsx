'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { AchievementLevel, RoleCode, SemesterStatus, SubmissionStatus } from '@cms/shared';
import { zodResolver } from '@hookform/resolvers/zod';
import { AlertCircle, ArrowLeft, Clock3, Edit3, Send, Trash2 } from 'lucide-react';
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
import { Textarea } from '@/components/ui/textarea';
import { CertificateManagerCard } from '@/features/achievements/components/certificate-manager-card';
import {
  useAchievementMutations,
  useCategoriesQuery,
  useSubmissionDetailQuery,
} from '@/features/achievements/hooks';
import { type SubmissionFormValues, submissionFormSchema } from '@/features/achievements/schemas';
import { getFriendlyErrorMessage } from '@/lib/api-error';
import { useAuthStore } from '@/stores/auth-store';

export function SubmissionDetailView({ submissionId }: { submissionId: string }) {
  const router = useRouter();
  const actor = useAuthStore((state) => state.user);
  const query = useSubmissionDetailQuery(submissionId);
  const categoriesQuery = useCategoriesQuery({ isActive: true, limit: 50 });
  const mutations = useAchievementMutations(submissionId);

  const [editOpen, setEditOpen] = useState(false);
  const [submitConfirmOpen, setSubmitConfirmOpen] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);

  const form = useForm<SubmissionFormValues>({
    resolver: zodResolver(submissionFormSchema),
  });

  if (query.isLoading) {
    return <LoadingState rows={6} />;
  }

  if (query.error || !query.data) {
    return (
      <ErrorState
        message={getFriendlyErrorMessage(query.error, 'Achievement submission unavailable.')}
        onRetry={() => void query.refetch()}
      />
    );
  }

  const sub = query.data;
  const isStudentRole = actor?.roles.includes(RoleCode.STUDENT) ?? false;
  const isStudentOwner = isStudentRole && sub.student.user.id === actor?.id;
  const isEditable =
    isStudentOwner &&
    (sub.status === SubmissionStatus.DRAFT || sub.status === SubmissionStatus.CHANGES_REQUESTED);
  const isSemesterClosed =
    sub.semester.status === SemesterStatus.CLOSED || sub.semester.status === SemesterStatus.ARCHIVED;

  const activeCertCount = sub.certificates.filter((c) => !c.archivedAt).length;
  const missingRequiredCert = sub.category.requiresCertificate && activeCertCount === 0;

  const openEdit = () => {
    form.reset({
      categoryId: sub.category.id,
      eventName: sub.eventName,
      organizerName: sub.organizerName,
      level: sub.level,
      achievementDate: sub.achievementDate.slice(0, 10),
      positionOrAward: sub.positionOrAward ?? '',
      description: sub.description ?? '',
    });
    setEditOpen(true);
  };

  const latestReview = sub.reviews[0];
  const backHref = isStudentRole ? '/submissions' : '/submissions/directory';

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow={`${sub.category.name} • Version ${sub.submissionVersion}`}
        title={sub.eventName}
        description={`${sub.organizerName} • ${sub.student.user.fullName} (${sub.student.enrollmentNumber})`}
        actions={
          <>
            <Button variant="outline" size="sm" asChild>
              <Link href={backHref}>
                <ArrowLeft className="h-4 w-4" aria-hidden="true" />
                Back
              </Link>
            </Button>
            {isEditable ? (
              <>
                <Button variant="outline" size="sm" onClick={openEdit}>
                  <Edit3 className="h-4 w-4" aria-hidden="true" />
                  Edit Details
                </Button>
                <Button
                  size="sm"
                  disabled={missingRequiredCert || isSemesterClosed || mutations.submitSubmission.isPending}
                  onClick={() => setSubmitConfirmOpen(true)}
                >
                  <Send className="h-4 w-4" aria-hidden="true" />
                  {sub.status === SubmissionStatus.CHANGES_REQUESTED ? 'Resubmit' : 'Submit'}
                </Button>
                {sub.status === SubmissionStatus.DRAFT ? (
                  <Button
                    variant="destructive"
                    size="sm"
                    onClick={() => setDeleteOpen(true)}
                  >
                    <Trash2 className="h-4 w-4" aria-hidden="true" />
                    Delete Draft
                  </Button>
                ) : null}
              </>
            ) : null}
          </>
        }
      />

      {sub.status === SubmissionStatus.SUBMITTED ||
      sub.status === SubmissionStatus.UNDER_REVIEW ? (
        <div
          role="status"
          className="flex items-start gap-3 rounded-lg border border-info/40 bg-info/10 p-4 text-sm"
        >
          <Clock3 className="mt-0.5 h-5 w-5 shrink-0 text-info" aria-hidden="true" />
          <div className="space-y-1">
            <p className="font-semibold text-foreground">
              Pending — Waiting for Coordinator Approval
            </p>
            <p className="text-muted-foreground">
              {sub.status === SubmissionStatus.SUBMITTED
                ? 'Your achievement event has been submitted and is currently pending coordinator review and approval.'
                : 'A department coordinator is currently reviewing your submission. You will be notified once a decision is finalized.'}
            </p>
          </div>
        </div>
      ) : null}

      {sub.status === SubmissionStatus.CHANGES_REQUESTED && latestReview?.remarks ? (
        <div
          role="status"
          className="flex items-start gap-3 rounded-lg border border-warning/40 bg-warning/10 p-4 text-sm"
        >
          <AlertCircle className="mt-0.5 h-5 w-5 shrink-0 text-warning" aria-hidden="true" />
          <div className="space-y-1">
            <p className="font-semibold text-foreground">
              Changes Requested by {latestReview.reviewer.fullName}
            </p>
            <p className="text-foreground">{latestReview.remarks}</p>
            <p className="text-xs text-muted-foreground">
              Update your details or replace/upload certificates below, then click Resubmit.
            </p>
          </div>
        </div>
      ) : null}

      {isEditable && missingRequiredCert ? (
        <div className="rounded-md border border-info/30 bg-info/10 p-3 text-xs text-foreground">
          This category requires at least one certificate upload before submission. Upload a PDF,
          JPG, or PNG certificate below to enable Submit.
        </div>
      ) : null}

      <div className="grid gap-6 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <CardHeader>
            <CardTitle>Submission Overview</CardTitle>
            <CardDescription>Verified event metadata and academic context</CardDescription>
          </CardHeader>
          <CardContent className="space-y-4 text-sm">
            <div className="flex flex-wrap items-center gap-2">
              <SubmissionStatusBadge status={sub.status} />
              <Badge variant="outline">{sub.level}</Badge>
              {sub.isLate ? <Badge variant="warning">Late Submission</Badge> : null}
              <SemesterStatusBadge status={sub.semester.status} />
            </div>

            <dl className="grid gap-4 sm:grid-cols-2">
              <div>
                <dt className="text-xs text-muted-foreground">Achievement Date</dt>
                <dd className="font-medium">{new Date(sub.achievementDate).toLocaleDateString()}</dd>
              </div>
              <div>
                <dt className="text-xs text-muted-foreground">Position / Award</dt>
                <dd className="font-medium">{sub.positionOrAward || '—'}</dd>
              </div>
              <div>
                <dt className="text-xs text-muted-foreground">Department & Section</dt>
                <dd className="font-medium">
                  {sub.enrollment.branch.program.department.code} / {sub.enrollment.branch.code} •{' '}
                  {sub.enrollment.academicYear.label} • Sec {sub.enrollment.section.name}
                </dd>
              </div>
              <div>
                <dt className="text-xs text-muted-foreground">Semester & Deadline</dt>
                <dd className="font-medium">
                  {sub.semester.name}{' '}
                  {sub.semester.submissionDeadline
                    ? `(Due ${new Date(sub.semester.submissionDeadline).toLocaleDateString()})`
                    : ''}
                </dd>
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
            <CardDescription>Immutable submission audit trail</CardDescription>
          </CardHeader>
          <CardContent>
            {sub.statusHistory.length === 0 ? (
              <p className="text-sm text-muted-foreground">No status transitions yet.</p>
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
        isStudentOwner={isStudentOwner}
      />

      {sub.reviews.length > 0 ? (
        <Card>
          <CardHeader>
            <CardTitle>Review History & Remarks</CardTitle>
            <CardDescription>Coordinator decisions and administrative overrides</CardDescription>
          </CardHeader>
          <CardContent>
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
          </CardContent>
        </Card>
      ) : null}

      {/* Edit Modal */}
      <Dialog open={editOpen} onOpenChange={setEditOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Edit Submission Details</DialogTitle>
          </DialogHeader>
          <form
            onSubmit={form.handleSubmit(async (v) => {
              await mutations.updateSubmission.mutateAsync({
                id: sub.id,
                payload: {
                  categoryId: v.categoryId,
                  eventName: v.eventName,
                  organizerName: v.organizerName,
                  level: v.level,
                  achievementDate: v.achievementDate,
                  positionOrAward: v.positionOrAward || undefined,
                  description: v.description || undefined,
                },
              });
              setEditOpen(false);
            })}
            className="space-y-3"
          >
            <FormField id="ed-sub-cat" label="Category" required>
              <Select
                value={form.watch('categoryId')}
                onValueChange={(val) => form.setValue('categoryId', val, { shouldValidate: true })}
              >
                <SelectTrigger id="ed-sub-cat">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {(categoriesQuery.data?.items ?? []).map((c) => (
                    <SelectItem key={c.id} value={c.id}>
                      {c.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </FormField>
            <FormField id="ed-sub-ev" label="Event Name" required>
              <Input id="ed-sub-ev" {...form.register('eventName')} />
            </FormField>
            <FormField id="ed-sub-org" label="Organizer Name" required>
              <Input id="ed-sub-org" {...form.register('organizerName')} />
            </FormField>
            <div className="grid grid-cols-2 gap-3">
              <FormField id="ed-sub-lvl" label="Level" required>
                <Select
                  value={form.watch('level')}
                  onValueChange={(val) => form.setValue('level', val as AchievementLevel)}
                >
                  <SelectTrigger id="ed-sub-lvl">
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
              <FormField id="ed-sub-date" label="Date" required>
                <Input id="ed-sub-date" type="date" {...form.register('achievementDate')} />
              </FormField>
            </div>
            <FormField id="ed-sub-award" label="Position / Award">
              <Input id="ed-sub-award" {...form.register('positionOrAward')} />
            </FormField>
            <FormField id="ed-sub-desc" label="Description">
              <Textarea id="ed-sub-desc" {...form.register('description')} />
            </FormField>
            <DialogFooter>
              <Button variant="outline" onClick={() => setEditOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" disabled={mutations.updateSubmission.isPending}>
                Save Changes
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <ConfirmDialog
        open={submitConfirmOpen}
        onOpenChange={setSubmitConfirmOpen}
        title={
          sub.status === SubmissionStatus.CHANGES_REQUESTED
            ? 'Resubmit achievement for review?'
            : 'Submit achievement for review?'
        }
        description="Once submitted, editing locks until reviewed by your Department Coordinator."
        confirmLabel={
          sub.status === SubmissionStatus.CHANGES_REQUESTED ? 'Resubmit Now' : 'Submit Now'
        }
        isPending={mutations.submitSubmission.isPending}
        onConfirm={() => {
          mutations.submitSubmission.mutate(sub.id, {
            onSuccess: () => setSubmitConfirmOpen(false),
          });
        }}
      />

      <ConfirmDialog
        open={deleteOpen}
        onOpenChange={setDeleteOpen}
        title="Delete draft submission?"
        description="This removes your unsubmitted draft. Submitted achievements cannot be deleted."
        confirmLabel="Delete Draft"
        variant="destructive"
        isPending={mutations.deleteSubmission.isPending}
        onConfirm={() => {
          mutations.deleteSubmission.mutate(sub.id, {
            onSuccess: () => {
              setDeleteOpen(false);
              router.replace('/submissions');
            },
          });
        }}
      />
    </div>
  );
}
