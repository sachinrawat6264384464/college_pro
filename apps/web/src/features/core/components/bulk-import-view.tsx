'use client';

import { useState } from 'react';
import Link from 'next/link';
import { ArrowLeft, CheckCircle2, Download, FileSpreadsheet, ShieldAlert, Upload } from 'lucide-react';
import { FormField } from '@/components/common/form-field';
import { PageHeader } from '@/components/common/page-header';
import { ConfirmDialog } from '@/components/common/status-state';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import type { BulkImportPreviewResult } from '@/features/core/api';
import { useStudentMutations } from '@/features/core/hooks';

const SAMPLE_CSV =
  'enrollmentNumber,fullName,email,admissionYear,branchCode,academicYearLabel,sectionName,semesterNumber,phone,rollNumber,guardianName,guardianPhone\n' +
  '2026CSE101,Aarav Sharma,aarav.sharma@college.edu,2026,CSE,2026-2027,A,1,+91-9876500001,CSE-101,Rajesh Sharma,+91-9876500002\n';

export function BulkImportView() {
  const mutations = useStudentMutations();
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<BulkImportPreviewResult | null>(null);
  const [defaultPassword, setDefaultPassword] = useState('');
  const [sendResetEmails, setSendResetEmails] = useState(false);
  const [confirmOpen, setConfirmOpen] = useState(false);

  const handleDownloadTemplate = () => {
    const blob = new Blob([SAMPLE_CSV], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.setAttribute('download', 'student-bulk-import-template.csv');
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
  };

  const handleRunPreview = async () => {
    if (!selectedFile) return;
    const result = await mutations.previewBulkImport.mutateAsync(selectedFile);
    setPreview(result);
  };

  const handleCommit = async () => {
    if (!selectedFile || !preview?.canCommit) return;
    await mutations.commitBulkImport.mutateAsync({
      file: selectedFile,
      options: {
        defaultPassword: defaultPassword.trim() || undefined,
        sendPasswordResetEmails: sendResetEmails,
      },
    });
    setConfirmOpen(false);
    setPreview(null);
    setSelectedFile(null);
    setDefaultPassword('');
  };

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Transactional Import"
        title="Bulk Student Import"
        description="Validate CSV/XLSX rosters in dry-run mode first. All-or-nothing database commit unlocks only when validation errors equal zero."
        actions={
          <>
            <Button variant="outline" size="sm" onClick={handleDownloadTemplate}>
              <Download className="h-4 w-4" aria-hidden="true" />
              CSV Template
            </Button>
            <Button variant="outline" size="sm" asChild>
              <Link href="/students">
                <ArrowLeft className="h-4 w-4" aria-hidden="true" />
                Back to Students
              </Link>
            </Button>
          </>
        }
      />

      <Card>
        <CardHeader>
          <CardTitle>Step 1 — Upload & Dry-Run Validation</CardTitle>
          <CardDescription>
            Accepted formats: `.csv` or `.xlsx`. Duplicate emails, duplicate enrollment numbers,
            and unknown branch/year/section codes are caught before committing.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
            <Input
              aria-label="Select CSV or XLSX import file"
              type="file"
              accept=".csv,.xlsx"
              onChange={(e) => {
                setSelectedFile(e.target.files?.[0] ?? null);
                setPreview(null);
              }}
              className="max-w-md"
            />
            <Button
              disabled={!selectedFile || mutations.previewBulkImport.isPending}
              onClick={handleRunPreview}
            >
              <FileSpreadsheet className="h-4 w-4" aria-hidden="true" />
              {mutations.previewBulkImport.isPending ? 'Validating...' : 'Run Dry-Run Preview'}
            </Button>
          </div>
        </CardContent>
      </Card>

      {preview ? (
        <>
          <Card>
            <CardHeader>
              <CardTitle>Step 2 — Validation Report</CardTitle>
              <CardDescription>
                {preview.canCommit
                  ? 'Zero errors detected. Ready for all-or-nothing transactional commit.'
                  : 'Resolve the validation errors below in your spreadsheet and re-run preview.'}
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="flex flex-wrap gap-3">
                <Badge variant="outline">Total Rows: {preview.totalRows}</Badge>
                <Badge variant="success">Valid Rows: {preview.validCount}</Badge>
                <Badge variant={preview.errorCount > 0 ? 'destructive' : 'success'}>
                  Errors: {preview.errorCount}
                </Badge>
              </div>

              {preview.errors.length > 0 ? (
                <div className="space-y-2">
                  <div className="flex items-center gap-2 text-sm font-medium text-destructive">
                    <ShieldAlert className="h-4 w-4" aria-hidden="true" />
                    <span>Validation Errors (Commit Blocked)</span>
                  </div>
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead>Row #</TableHead>
                        <TableHead>Field</TableHead>
                        <TableHead>Message</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {preview.errors.map((err, idx) => (
                        <TableRow key={`${err.rowNumber}-${err.field}-${idx}`}>
                          <TableCell className="tabular-nums font-medium">{err.rowNumber}</TableCell>
                          <TableCell>{err.field}</TableCell>
                          <TableCell className="text-destructive">{err.message}</TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </div>
              ) : null}

              {preview.validRows.length > 0 ? (
                <div className="space-y-2">
                  <div className="flex items-center gap-2 text-sm font-medium text-foreground">
                    <CheckCircle2 className="h-4 w-4 text-success" aria-hidden="true" />
                    <span>Validated Student Rows ({preview.validRows.length})</span>
                  </div>
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead>Row</TableHead>
                        <TableHead>Enrollment #</TableHead>
                        <TableHead>Full Name</TableHead>
                        <TableHead>Email</TableHead>
                        <TableHead>Placement</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {preview.validRows.slice(0, 25).map((row) => (
                        <TableRow key={row.rowNumber}>
                          <TableCell className="tabular-nums">{row.rowNumber}</TableCell>
                          <TableCell className="font-medium">{row.enrollmentNumber}</TableCell>
                          <TableCell>{row.fullName}</TableCell>
                          <TableCell>{row.email}</TableCell>
                          <TableCell className="text-xs text-muted-foreground">
                            {row.branchCode} • {row.academicYearLabel} • Sec {row.sectionName} • Sem{' '}
                            {row.semesterNumber}
                          </TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </div>
              ) : null}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Step 3 — Atomic Commit Options</CardTitle>
              <CardDescription>
                Commits all validated students inside a single PostgreSQL transaction.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <FormField
                id="bulk-default-pw"
                label="Optional Shared Initial Password"
                hint="Leave blank to generate unique random passwords per student."
              >
                <Input
                  id="bulk-default-pw"
                  type="password"
                  value={defaultPassword}
                  onChange={(e) => setDefaultPassword(e.target.value)}
                  className="max-w-md"
                />
              </FormField>

              <label className="flex items-center gap-2 text-sm">
                <input
                  type="checkbox"
                  checked={sendResetEmails}
                  onChange={(e) => setSendResetEmails(e.target.checked)}
                />
                <span>Send activation/password-reset emails after commit</span>
              </label>

              <Button
                disabled={!preview.canCommit || preview.errorCount > 0 || mutations.commitBulkImport.isPending}
                onClick={() => setConfirmOpen(true)}
              >
                <Upload className="h-4 w-4" aria-hidden="true" />
                {mutations.commitBulkImport.isPending
                  ? 'Committing...'
                  : `Commit ${preview.validCount} Students`}
              </Button>
            </CardContent>
          </Card>
        </>
      ) : null}

      <ConfirmDialog
        open={confirmOpen}
        onOpenChange={setConfirmOpen}
        title="Commit bulk student import?"
        description={`This will atomically create ${preview?.validCount ?? 0} student user accounts, profiles, and initial enrollments.`}
        confirmLabel="Commit Import"
        isPending={mutations.commitBulkImport.isPending}
        onConfirm={handleCommit}
      />
    </div>
  );
}
