'use client';

import { useState } from 'react';
import {
  CertificateVerificationStatus,
  RoleCode,
  SubmissionStatus,
} from '@cms/shared';
import {
  AlertTriangle,
  Archive,
  Download,
  Eye,
  FileText,
  RefreshCw,
  Trash2,
  Upload,
} from 'lucide-react';
import { ConfirmDialog, ErrorState, LoadingState } from '@/components/common/status-state';
import { Badge, type BadgeProps } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import {
  certificatesApi,
  type SafeCertificateItem,
  type SignedCertificateAccess,
} from '@/features/achievements/api';
import {
  useAchievementMutations,
  useCertificateDuplicatesQuery,
} from '@/features/achievements/hooks';
import { validateCertificateClientFile } from '@/features/achievements/schemas';
import { getFriendlyErrorMessage } from '@/lib/api-error';
import { hasAnyRole, useAuthStore } from '@/stores/auth-store';
import { toast } from '@/stores/toast-store';

const CERT_BADGE_MAP: Record<CertificateVerificationStatus, BadgeProps['variant']> = {
  [CertificateVerificationStatus.PENDING]: 'secondary',
  [CertificateVerificationStatus.VERIFIED]: 'success',
  [CertificateVerificationStatus.FLAGGED_DUPLICATE]: 'warning',
  [CertificateVerificationStatus.REJECTED]: 'destructive',
  [CertificateVerificationStatus.ARCHIVED]: 'outline',
};

function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function CertificateManagerCard({
  submissionId,
  submissionStatus,
  certificates,
  isStudentOwner,
}: {
  submissionId: string;
  submissionStatus: SubmissionStatus;
  certificates: SafeCertificateItem[];
  isStudentOwner: boolean;
}) {
  const actor = useAuthStore((state) => state.user);
  const canViewCertificates = actor
    ? hasAnyRole(actor, [
        RoleCode.SUPER_ADMIN,
        RoleCode.COLLEGE_ADMIN,
        RoleCode.HOD,
        RoleCode.DEPARTMENT_COORDINATOR,
        RoleCode.STUDENT,
        RoleCode.AUDITOR,
      ])
    : false;
  const canInspectDuplicates = actor
    ? hasAnyRole(actor, [
        RoleCode.SUPER_ADMIN,
        RoleCode.COLLEGE_ADMIN,
        RoleCode.HOD,
        RoleCode.DEPARTMENT_COORDINATOR,
        RoleCode.AUDITOR,
      ])
    : false;
  const canAdminArchive = actor
    ? hasAnyRole(actor, [RoleCode.SUPER_ADMIN, RoleCode.COLLEGE_ADMIN])
    : false;

  const isEditableState =
    isStudentOwner &&
    (submissionStatus === SubmissionStatus.DRAFT ||
      submissionStatus === SubmissionStatus.CHANGES_REQUESTED);

  const mutations = useAchievementMutations(submissionId);
  const [clientFileError, setClientFileError] = useState<string | null>(null);
  const [previewAccess, setPreviewAccess] = useState<SignedCertificateAccess | null>(null);
  const [duplicateCertId, setDuplicateCertId] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<SafeCertificateItem | null>(null);
  const [archiveTarget, setArchiveTarget] = useState<SafeCertificateItem | null>(null);
  const [loadingCertId, setLoadingCertId] = useState<string | null>(null);

  const duplicatesQuery = useCertificateDuplicatesQuery(duplicateCertId);

  if (!canViewCertificates) {
    return (
      <Card>
        <CardHeader>
          <CardTitle>Certificates</CardTitle>
          <CardDescription>
            Certificate files and download links are restricted to student owners, coordinators,
            HODs, administrators, and auditors.
          </CardDescription>
        </CardHeader>
      </Card>
    );
  }

  const handleUploadFile = async (file: File | undefined) => {
    setClientFileError(null);
    if (!file) return;
    const validationError = validateCertificateClientFile(file);
    if (validationError) {
      setClientFileError(validationError);
      return;
    }
    await mutations.uploadCertificate.mutateAsync({ subId: submissionId, file });
  };

  const handleReplaceFile = async (certificateId: string, file: File | undefined) => {
    setClientFileError(null);
    if (!file) return;
    const validationError = validateCertificateClientFile(file);
    if (validationError) {
      setClientFileError(validationError);
      return;
    }
    await mutations.replaceCertificate.mutateAsync({ certificateId, file });
  };

  const handleAuthorizedAccess = async (
    certificateId: string,
    mode: 'preview' | 'download',
  ) => {
    setLoadingCertId(certificateId);
    try {
      const access = await certificatesApi.getSignedAccessUrl(certificateId, mode);
      if (mode === 'preview') {
        setPreviewAccess(access);
      } else {
        window.open(access.url, '_blank', 'noopener,noreferrer');
      }
    } catch (error) {
      toast.error('Unable to authorize certificate access', getFriendlyErrorMessage(error));
    } finally {
      setLoadingCertId(null);
    }
  };

  return (
    <Card>
      <CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <CardTitle>Certificates & Supporting Proofs</CardTitle>
          <CardDescription>
            Verified PDF, JPG, or PNG files (max 5 MB). Accessed via short-lived signed delivery
            URLs without exposing internal storage keys.
          </CardDescription>
        </div>
        {isEditableState ? (
          <label className="inline-flex cursor-pointer items-center gap-2 rounded-md bg-primary px-3 py-2 text-xs font-medium text-primary-foreground shadow-sm hover:bg-primary/90">
            <Upload className="h-3.5 w-3.5" aria-hidden="true" />
            <span>
              {mutations.uploadCertificate.isPending ? 'Uploading...' : 'Upload Certificate'}
            </span>
            <Input
              aria-label="Upload certificate file"
              type="file"
              accept=".pdf,.jpg,.jpeg,.png"
              className="sr-only"
              disabled={mutations.uploadCertificate.isPending}
              onChange={(e) => {
                const file = e.target.files?.[0];
                void handleUploadFile(file);
                e.currentTarget.value = '';
              }}
            />
          </label>
        ) : null}
      </CardHeader>

      <CardContent className="space-y-4">
        {clientFileError ? (
          <div
            role="alert"
            className="rounded-md border border-destructive/30 bg-destructive/10 p-3 text-xs font-medium text-destructive"
          >
            {clientFileError}
          </div>
        ) : null}

        {certificates.length === 0 ? (
          <p className="text-sm text-muted-foreground">No certificates uploaded yet.</p>
        ) : (
          <div className="divide-y rounded-md border">
            {certificates.map((cert) => {
              const isArchived = Boolean(cert.archivedAt);
              return (
                <div
                  key={cert.id}
                  className="flex flex-col gap-3 p-3.5 sm:flex-row sm:items-center sm:justify-between"
                >
                  <div className="flex min-w-0 items-start gap-3">
                    <div className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-md bg-secondary text-primary">
                      <FileText className="h-4 w-4" aria-hidden="true" />
                    </div>
                    <div className="min-w-0 space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <p className="truncate text-sm font-medium text-foreground">
                          {cert.originalFilename}
                        </p>
                        <Badge variant={CERT_BADGE_MAP[cert.verificationStatus] ?? 'outline'}>
                          {cert.verificationStatus}
                        </Badge>
                        {cert.duplicateWarning ? (
                          <Badge variant="warning" className="gap-1">
                            <AlertTriangle className="h-3 w-3" aria-hidden="true" />
                            Duplicate SHA-256 Warning
                          </Badge>
                        ) : null}
                      </div>
                      <p className="text-xs text-muted-foreground">
                        {cert.mimeType} • {formatFileSize(cert.byteSize)} • SHA-256{' '}
                        <code className="rounded bg-muted px-1 py-0.5 text-[11px]">
                          {cert.sha256Hash.slice(0, 12)}...
                        </code>
                      </p>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5">
                    {!isArchived ? (
                      <>
                        <Button
                          variant="outline"
                          size="sm"
                          disabled={loadingCertId === cert.id}
                          onClick={() => void handleAuthorizedAccess(cert.id, 'preview')}
                        >
                          <Eye className="h-3.5 w-3.5" aria-hidden="true" />
                          Preview
                        </Button>
                        <Button
                          variant="outline"
                          size="sm"
                          disabled={loadingCertId === cert.id}
                          onClick={() => void handleAuthorizedAccess(cert.id, 'download')}
                        >
                          <Download className="h-3.5 w-3.5" aria-hidden="true" />
                          Download
                        </Button>
                      </>
                    ) : null}

                    {canInspectDuplicates && cert.duplicateWarning && !isArchived ? (
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() => setDuplicateCertId(cert.id)}
                      >
                        <AlertTriangle className="h-3.5 w-3.5 text-warning" aria-hidden="true" />
                        Inspect Matches
                      </Button>
                    ) : null}

                    {isEditableState && !isArchived ? (
                      <>
                        <label className="inline-flex cursor-pointer items-center gap-1 rounded-md border bg-card px-2.5 py-1.5 text-xs font-medium hover:bg-accent">
                          <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>Replace</span>
                          <Input
                            aria-label={`Replace certificate ${cert.originalFilename}`}
                            type="file"
                            accept=".pdf,.jpg,.jpeg,.png"
                            className="sr-only"
                            disabled={mutations.replaceCertificate.isPending}
                            onChange={(e) => {
                              const file = e.target.files?.[0];
                              void handleReplaceFile(cert.id, file);
                              e.currentTarget.value = '';
                            }}
                          />
                        </label>
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => setDeleteTarget(cert)}
                          aria-label={`Delete ${cert.originalFilename}`}
                        >
                          <Trash2 className="h-3.5 w-3.5 text-destructive" aria-hidden="true" />
                        </Button>
                      </>
                    ) : null}

                    {canAdminArchive && !isArchived ? (
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => setArchiveTarget(cert)}
                        aria-label={`Archive ${cert.originalFilename}`}
                      >
                        <Archive className="h-3.5 w-3.5" aria-hidden="true" />
                      </Button>
                    ) : null}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </CardContent>

      {/* Signed Preview Dialog */}
      <Dialog open={Boolean(previewAccess)} onOpenChange={(o) => !o && setPreviewAccess(null)}>
        <DialogContent className="max-w-3xl">
          <DialogHeader>
            <DialogTitle>{previewAccess?.originalFilename}</DialogTitle>
            <DialogDescription>
              Short-lived signed preview URL (expires in {previewAccess?.expiresInSeconds ?? 120}s).
            </DialogDescription>
          </DialogHeader>
          {previewAccess ? (
            <div className="space-y-3">
              {previewAccess.mimeType === 'application/pdf' ? (
                <iframe
                  title={`Certificate preview: ${previewAccess.originalFilename}`}
                  src={previewAccess.url}
                  className="h-[65vh] w-full rounded-md border bg-muted"
                />
              ) : (
                <img
                  src={previewAccess.url}
                  alt={`Certificate preview: ${previewAccess.originalFilename}`}
                  className="max-h-[65vh] w-full rounded-md border object-contain"
                />
              )}
            </div>
          ) : null}
        </DialogContent>
      </Dialog>

      {/* Duplicate SHA-256 Inspection Modal (Reviewers/Admins/Auditor only) */}
      <Dialog open={Boolean(duplicateCertId)} onOpenChange={(o) => !o && setDuplicateCertId(null)}>
        <DialogContent className="max-w-2xl">
          <DialogHeader>
            <DialogTitle>Duplicate SHA-256 Matches</DialogTitle>
            <DialogDescription>
              Other submissions sharing the exact cryptographic file digest. Shared team
              certificates remain permitted with reviewer verification.
            </DialogDescription>
          </DialogHeader>
          {duplicatesQuery.isLoading ? (
            <LoadingState rows={3} className="border-0 p-0 shadow-none" />
          ) : duplicatesQuery.error ? (
            <ErrorState message={getFriendlyErrorMessage(duplicatesQuery.error)} />
          ) : duplicatesQuery.data ? (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Event</TableHead>
                  <TableHead>Student</TableHead>
                  <TableHead>File</TableHead>
                  <TableHead>Status</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {duplicatesQuery.data.matches.map((match) => (
                  <TableRow key={match.id}>
                    <TableCell className="font-medium">{match.submission.eventName}</TableCell>
                    <TableCell>
                      {match.submission.student
                        ? `${match.submission.student.user.fullName} (${match.submission.student.enrollmentNumber})`
                        : 'Masked (Outside scope)'}
                    </TableCell>
                    <TableCell className="text-xs">{match.originalFilename}</TableCell>
                    <TableCell>
                      <Badge variant="outline">{match.submission.status}</Badge>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          ) : null}
        </DialogContent>
      </Dialog>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        onOpenChange={(o) => !o && setDeleteTarget(null)}
        title="Remove certificate?"
        description={`Remove "${deleteTarget?.originalFilename ?? ''}" from this editable submission?`}
        confirmLabel="Remove Certificate"
        variant="destructive"
        isPending={mutations.deleteCertificate.isPending}
        onConfirm={() => {
          if (!deleteTarget) return;
          mutations.deleteCertificate.mutate(deleteTarget.id, {
            onSuccess: () => setDeleteTarget(null),
          });
        }}
      />

      <ConfirmDialog
        open={Boolean(archiveTarget)}
        onOpenChange={(o) => !o && setArchiveTarget(null)}
        title="Archive certificate?"
        description="Archiving preserves verification history while preventing active file preview."
        confirmLabel="Archive"
        variant="destructive"
        isPending={mutations.archiveCertificate.isPending}
        onConfirm={() => {
          if (!archiveTarget) return;
          mutations.archiveCertificate.mutate(
            { certificateId: archiveTarget.id },
            { onSuccess: () => setArchiveTarget(null) },
          );
        }}
      />
    </Card>
  );
}
