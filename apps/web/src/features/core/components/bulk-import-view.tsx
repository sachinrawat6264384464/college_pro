'use client';

import { useMemo, useState } from 'react';
import Link from 'next/link';
import { RoleCode } from '@cms/shared';
import { ArrowLeft, CheckCircle2, Download, FileSpreadsheet, ShieldAlert, Upload } from 'lucide-react';
import { FormField } from '@/components/common/form-field';
import { PageHeader } from '@/components/common/page-header';
import { ConfirmDialog } from '@/components/common/status-state';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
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
import type { BulkImportPreviewResult } from '@/features/core/api';
import {
  useAcademicYearsQuery,
  useBranchesQuery,
  useCoordinatorAssignmentsQuery,
  useSemestersQuery,
  useStudentMutations,
} from '@/features/core/hooks';
import { hasAnyRole, useAuthStore } from '@/stores/auth-store';

export function BulkImportView() {
  const actor = useAuthStore((state) => state.user);
  const isAdmin = hasAnyRole(actor, [RoleCode.ADMIN]);
  const isCoordinatorOnly =
    !isAdmin && hasAnyRole(actor, [RoleCode.DEPARTMENT_COORDINATOR]);

  const mutations = useStudentMutations();
  const branchesQuery = useBranchesQuery({ limit: 100 });
  const yearsQuery = useAcademicYearsQuery({ limit: 50 });
  const semestersQuery = useSemestersQuery({ limit: 50 });
  const assignmentsQuery = useCoordinatorAssignmentsQuery(
    { isActive: true, limit: 20 },
    isCoordinatorOnly,
  );

  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<BulkImportPreviewResult | null>(null);
  const [defaultPassword, setDefaultPassword] = useState('');
  const [sendResetEmails, setSendResetEmails] = useState(false);
  const [confirmOpen, setConfirmOpen] = useState(false);

  const [templateYearLabel, setTemplateYearLabel] = useState('2nd Year');
  const [templateBranchCode, setTemplateBranchCode] = useState('IT1');
  const [templateSemesterNum, setTemplateSemesterNum] = useState('3');

  const myAssignments = useMemo(
    () => (Array.isArray(assignmentsQuery.data?.items) ? assignmentsQuery.data.items : []),
    [assignmentsQuery.data],
  );
  const assignedBranchCodes = useMemo(
    () => new Set(myAssignments.map((a) => a.branch?.code).filter((c): c is string => Boolean(c))),
    [myAssignments],
  );
  const assignedYearLabels = useMemo(
    () =>
      new Set(
        myAssignments.map((a) => a.academicYear?.label).filter((l): l is string => Boolean(l)),
      ),
    [myAssignments],
  );

  const availableBranches = useMemo(() => {
    const all = Array.isArray(branchesQuery.data?.items) ? branchesQuery.data.items : [];
    if (!isCoordinatorOnly || assignedBranchCodes.size === 0) return all;
    return all.filter((b) => assignedBranchCodes.has(b.code));
  }, [assignedBranchCodes, branchesQuery.data, isCoordinatorOnly]);

  const availableYears = useMemo(() => {
    const all = Array.isArray(yearsQuery.data?.items) ? yearsQuery.data.items : [];
    if (!isCoordinatorOnly || assignedYearLabels.size === 0) return all;
    return all.filter((y) => assignedYearLabels.has(y.label));
  }, [assignedYearLabels, isCoordinatorOnly, yearsQuery.data]);

  const availableSemesters = useMemo(() => {
    const all = Array.isArray(semestersQuery.data?.items) ? semestersQuery.data.items : [];
    return all.filter((s) => s.academicYear.label === templateYearLabel);
  }, [semestersQuery.data, templateYearLabel]);

  const activeBranchCode =
    isCoordinatorOnly && assignedBranchCodes.size > 0
      ? (availableBranches[0]?.code ?? templateBranchCode)
      : templateBranchCode;
  const activeYearLabel =
    isCoordinatorOnly && assignedYearLabels.size > 0
      ? (availableYears[0]?.label ?? templateYearLabel)
      : templateYearLabel;

  const handleDownloadTemplate = () => {
    const csvContent =
      'enrollmentNumber,fullName,email,admissionYear,branchCode,academicYearLabel,sectionName,semesterNumber,phone,rollNumber,guardianName,guardianPhone\n' +
      `2026${activeBranchCode}101,Riya Verma,riya.verma@college.edu,2026,${activeBranchCode},${activeYearLabel},A,${templateSemesterNum},+91-9876500001,${activeBranchCode}-101,Rajesh Verma,+91-9876500002\n`;
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.setAttribute('download', `students-${activeBranchCode}-sem${templateSemesterNum}.csv`);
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
            Accepted formats: `.csv` or `.xlsx`. Target the exact Academic Year (`2nd Year` / `3rd Year` / `4th Year`), Branch (`IT1` / `IT2` / `DS`), and Semester (`3`–`8`) in your sheet.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="grid gap-3 rounded-lg border bg-muted/30 p-3 sm:grid-cols-3">
            <FormField id="tpl-year" label="Template Year">
              <Select
                value={activeYearLabel}
                onValueChange={(v) => {
                  setTemplateYearLabel(v);
                  const firstSem = (semestersQuery.data?.items ?? []).find(
                    (s) => s.academicYear.label === v,
                  );
                  if (firstSem) setTemplateSemesterNum(String(firstSem.number));
                }}
                disabled={isCoordinatorOnly && availableYears.length <= 1}
              >
                <SelectTrigger id="tpl-year">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {(availableYears.length > 0
                    ? availableYears.map((y) => y.label)
                    : ['2nd Year', '3rd Year', '4th Year']
                  ).map((lbl) => (
                    <SelectItem key={lbl} value={lbl}>
                      {lbl}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </FormField>

            <FormField id="tpl-branch" label="Template Branch">
              <Select
                value={activeBranchCode}
                onValueChange={setTemplateBranchCode}
                disabled={isCoordinatorOnly && availableBranches.length <= 1}
              >
                <SelectTrigger id="tpl-branch">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {(availableBranches.length > 0
                    ? availableBranches.map((b) => b.code)
                    : ['IT1', 'IT2', 'DS']
                  ).map((code) => (
                    <SelectItem key={code} value={code}>
                      {code}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </FormField>

            <FormField id="tpl-sem" label="Template Semester">
              <Select value={templateSemesterNum} onValueChange={setTemplateSemesterNum}>
                <SelectTrigger id="tpl-sem">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {(availableSemesters.length > 0
                    ? availableSemesters
                    : [
                        { id: '3', number: 3, name: 'Semester 3' },
                        { id: '4', number: 4, name: 'Semester 4' },
                        { id: '5', number: 5, name: 'Semester 5' },
                        { id: '6', number: 6, name: 'Semester 6' },
                        { id: '7', number: 7, name: 'Semester 7' },
                        { id: '8', number: 8, name: 'Semester 8' },
                      ]
                  ).map((s) => (
                    <SelectItem key={s.id} value={String(s.number)}>
                      Sem {s.number} — {s.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </FormField>
          </div>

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
                        <TableHead>Year &amp; Branch</TableHead>
                        <TableHead>Semester</TableHead>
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
                            {row.academicYearLabel} • {row.branchCode} • Sec {row.sectionName}
                          </TableCell>
                          <TableCell>
                            <Badge variant="outline">Sem {row.semesterNumber}</Badge>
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
