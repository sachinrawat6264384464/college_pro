'use client';

import { useMemo, useState } from 'react';
import Link from 'next/link';
import { RoleCode } from '@cms/shared';
import {
  CheckCircle2,
  Copy,
  Eye,
  EyeOff,
  KeyRound,
  Mail,
  RefreshCw,
  Send,
  Users,
} from 'lucide-react';
import { PageHeader } from '@/components/common/page-header';
import { StatCard } from '@/components/common/stat-card';
import { ConfirmDialog } from '@/components/common/status-state';
import { DataTable, type DataTableColumn } from '@/components/data-table/data-table';
import { FilterBar } from '@/components/data-table/filter-bar';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import type { StudentCredentialStatus, StudentRecord } from '@/features/core/api';
import {
  useCoordinatorAssignmentsQuery,
  useSemestersQuery,
  useStudentCredentialsQuery,
  useStudentMutations,
} from '@/features/core/hooks';
import { getFriendlyErrorMessage } from '@/lib/api-error';
import { toast } from '@/stores/toast-store';
import { useAuthStore } from '@/stores/auth-store';

function CredentialStatusBadge({ status }: { status?: StudentCredentialStatus }) {
  switch (status) {
    case 'ACTIVATED':
      return <Badge variant="success">Activated by Student</Badge>;
    case 'EMAILED':
      return <Badge variant="success">Emailed</Badge>;
    case 'GENERATED':
      return <Badge variant="info">Ready to Email</Badge>;
    default:
      return <Badge variant="warning">Pending Issuance</Badge>;
  }
}

export function StudentCredentialsManager() {
  const actor = useAuthStore((state) => state.user);
  const isCoordinatorOnly =
    Boolean(actor?.roles.includes(RoleCode.DEPARTMENT_COORDINATOR)) &&
    !actor?.roles.includes(RoleCode.ADMIN);

  const [page, setPage] = useState(1);
  const [limit, setLimit] = useState(10);
  const [search, setSearch] = useState('');
  const [semesterFilter, setSemesterFilter] = useState('ALL');
  const [statusFilter, setStatusFilter] = useState<'ALL' | StudentCredentialStatus>('ALL');
  const [revealedIds, setRevealedIds] = useState<Set<string>>(() => new Set());
  const [confirmRegenerateOpen, setConfirmRegenerateOpen] = useState(false);
  const [confirmSendAllOpen, setConfirmSendAllOpen] = useState(false);

  const activeSemesterId = semesterFilter !== 'ALL' ? semesterFilter : undefined;

  const credentialsQuery = useStudentCredentialsQuery({
    page,
    limit,
    search: search.trim() || undefined,
    semesterId: activeSemesterId,
    credentialStatus: statusFilter !== 'ALL' ? statusFilter : undefined,
    sortOrder: 'asc',
  });
  const semestersQuery = useSemestersQuery({ limit: 50 });
  const assignmentsQuery = useCoordinatorAssignmentsQuery(
    { isActive: true, limit: 20 },
    isCoordinatorOnly,
  );
  const mutations = useStudentMutations();

  const myAssignments = useMemo(
    () => (Array.isArray(assignmentsQuery.data?.items) ? assignmentsQuery.data.items : []),
    [assignmentsQuery.data],
  );

  const assignedYearIds = useMemo(
    () =>
      new Set(
        myAssignments.map((a) => a.academicYear?.id).filter((id): id is string => Boolean(id)),
      ),
    [myAssignments],
  );

  const availableSemesters = useMemo(() => {
    const all = Array.isArray(semestersQuery.data?.items) ? semestersQuery.data.items : [];
    if (!isCoordinatorOnly || assignedYearIds.size === 0) return all;
    return all.filter((s) => assignedYearIds.has(s.academicYear.id));
  }, [assignedYearIds, isCoordinatorOnly, semestersQuery.data]);

  const toggleReveal = (id: string) => {
    setRevealedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const summary = credentialsQuery.data?.summary ?? {
    totalInScope: 0,
    pendingCount: 0,
    readyToEmailCount: 0,
    emailedCount: 0,
    activatedCount: 0,
  };
  const sendableCount = summary.readyToEmailCount + summary.emailedCount;

  const columns: DataTableColumn<StudentRecord>[] = [
    {
      key: 'username',
      header: 'Username (Enrollment #)',
      render: (r) => {
        const username = r.loginUsername ?? r.enrollmentNumber;
        return (
          <div className="flex items-center gap-1.5">
            <Link
              href={`/students/${r.id}`}
              className="font-mono font-semibold text-primary hover:underline"
            >
              {username}
            </Link>
            <button
              type="button"
              aria-label={`Copy username ${username}`}
              onClick={() => {
                void navigator.clipboard?.writeText(username);
                toast.success('Username copied');
              }}
              className="text-muted-foreground hover:text-foreground"
            >
              <Copy className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          </div>
        );
      },
    },
    {
      key: 'student',
      header: 'Student & Email',
      render: (r) => (
        <div>
          <p className="font-medium text-foreground">{r.user.fullName}</p>
          <p className="text-xs text-muted-foreground">{r.user.email}</p>
        </div>
      ),
    },
    {
      key: 'cohort',
      header: 'Class & Semester',
      render: (r) => {
        const active = r.enrollments.find((e) => e.status === 'ACTIVE') ?? r.enrollments[0];
        if (!active) return <span className="text-xs text-muted-foreground">—</span>;
        return (
          <span className="text-xs text-foreground">
            {active.academicYear.label} • {active.branch.code} Sec {active.section.name} •{' '}
            {active.semester ? `Sem ${active.semester.number}` : 'No Sem'}
          </span>
        );
      },
    },
    {
      key: 'issuedPassword',
      header: 'Temporary Password',
      render: (r) => {
        if (r.credentialStatus === 'ACTIVATED') {
          return <span className="text-xs text-muted-foreground">Changed by student</span>;
        }
        if (!r.issuedPassword) {
          return <span className="text-xs text-muted-foreground">Not generated yet</span>;
        }
        const revealed = revealedIds.has(r.id);
        return (
          <div className="flex items-center gap-1.5">
            <span className="rounded bg-muted px-2 py-0.5 font-mono text-xs font-semibold">
              {revealed ? r.issuedPassword : '••••••••••••'}
            </span>
            <button
              type="button"
              aria-label={revealed ? 'Hide password' : 'Show password'}
              onClick={() => toggleReveal(r.id)}
              className="text-muted-foreground hover:text-foreground"
            >
              {revealed ? (
                <EyeOff className="h-3.5 w-3.5" aria-hidden="true" />
              ) : (
                <Eye className="h-3.5 w-3.5" aria-hidden="true" />
              )}
            </button>
            <button
              type="button"
              aria-label={`Copy password for ${r.enrollmentNumber}`}
              onClick={() => {
                void navigator.clipboard?.writeText(r.issuedPassword ?? '');
                toast.success('Password copied');
              }}
              className="text-muted-foreground hover:text-foreground"
            >
              <Copy className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          </div>
        );
      },
    },
    {
      key: 'status',
      header: 'Status',
      render: (r) => (
        <div className="space-y-0.5">
          <CredentialStatusBadge status={r.credentialStatus} />
          {r.credentialsSentAt ? (
            <p className="text-[11px] text-muted-foreground">
              Sent {new Date(r.credentialsSentAt).toLocaleDateString()}
            </p>
          ) : null}
        </div>
      ),
    },
    {
      key: 'actions',
      header: 'Actions',
      render: (r) => (
        <div className="flex flex-wrap items-center gap-1.5">
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={mutations.issueCredentials.isPending}
            onClick={() =>
              void mutations.issueCredentials.mutateAsync({
                studentIds: [r.id],
                regenerateAll: true,
              })
            }
          >
            <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
            {r.issuedPassword ? 'Reset' : 'Issue'}
          </Button>
          <Button
            type="button"
            size="sm"
            disabled={!r.issuedPassword || mutations.sendCredentialEmails.isPending}
            onClick={() =>
              void mutations.sendCredentialEmails.mutateAsync({
                studentIds: [r.id],
              })
            }
          >
            <Mail className="h-3.5 w-3.5" aria-hidden="true" />
            Email
          </Button>
          <Button variant="ghost" size="sm" asChild>
            <Link href={`/students/${r.id}`}>View Details</Link>
          </Button>
        </div>
      ),
    },
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Class Access Provisioning"
        title="Student Credentials & Email Dispatch"
        description="Assign Enrollment Number usernames and secure temporary passwords for your assigned class, inspect them in View Details, and email portal instructions in one click."
        actions={
          <>
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={mutations.issueCredentials.isPending || summary.totalInScope === 0}
              onClick={() =>
                void mutations.issueCredentials.mutateAsync({
                  semesterId: activeSemesterId,
                  onlyMissing: true,
                })
              }
            >
              <KeyRound className="h-4 w-4" aria-hidden="true" />
              {mutations.issueCredentials.isPending
                ? 'Assigning...'
                : `Assign Username & Password (${summary.pendingCount} Pending)`}
            </Button>
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={mutations.issueCredentials.isPending || summary.totalInScope === 0}
              onClick={() => setConfirmRegenerateOpen(true)}
            >
              <RefreshCw className="h-4 w-4" aria-hidden="true" />
              Regenerate All
            </Button>
            <Button
              type="button"
              size="sm"
              disabled={mutations.sendCredentialEmails.isPending || sendableCount === 0}
              onClick={() => setConfirmSendAllOpen(true)}
            >
              <Send className="h-4 w-4" aria-hidden="true" />
              {mutations.sendCredentialEmails.isPending
                ? 'Sending Emails...'
                : `Send to Student Email (${sendableCount})`}
            </Button>
          </>
        }
      />

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard
          label="Students in Scope"
          value={summary.totalInScope}
          icon={<Users className="h-4 w-4" />}
        />
        <StatCard
          label="Pending Issuance"
          value={summary.pendingCount}
          icon={<KeyRound className="h-4 w-4" />}
        />
        <StatCard
          label="Ready to Email"
          value={summary.readyToEmailCount}
          icon={<Mail className="h-4 w-4" />}
        />
        <StatCard
          label="Emailed / Activated"
          value={summary.emailedCount + summary.activatedCount}
          icon={<CheckCircle2 className="h-4 w-4" />}
        />
      </div>

      <FilterBar
        searchValue={search}
        onSearchChange={(val) => {
          setSearch(val);
          setPage(1);
        }}
        searchPlaceholder="Search enrollment #, name, or email..."
        hasActiveFilters={Boolean(search || semesterFilter !== 'ALL' || statusFilter !== 'ALL')}
        onResetFilters={() => {
          setSearch('');
          setSemesterFilter('ALL');
          setStatusFilter('ALL');
          setPage(1);
        }}
      >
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
            {availableSemesters.map((sem) => (
              <SelectItem key={sem.id} value={sem.id}>
                Sem {sem.number} — {sem.name}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>

        <Select
          value={statusFilter}
          onValueChange={(v) => {
            setStatusFilter(v as 'ALL' | StudentCredentialStatus);
            setPage(1);
          }}
        >
          <SelectTrigger aria-label="Filter by credential status" className="w-[190px]">
            <SelectValue placeholder="All statuses" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="ALL">All Statuses</SelectItem>
            <SelectItem value="PENDING">Pending Issuance</SelectItem>
            <SelectItem value="GENERATED">Ready to Email</SelectItem>
            <SelectItem value="EMAILED">Emailed</SelectItem>
            <SelectItem value="ACTIVATED">Activated by Student</SelectItem>
          </SelectContent>
        </Select>
      </FilterBar>

      <DataTable
        columns={columns}
        data={credentialsQuery.data?.items ?? []}
        rowKey={(r) => r.id}
        isLoading={credentialsQuery.isLoading}
        errorMessage={
          credentialsQuery.error
            ? getFriendlyErrorMessage(
                credentialsQuery.error,
                'Unable to load student credentials.',
              )
            : null
        }
        onRetry={() => void credentialsQuery.refetch()}
        pagination={credentialsQuery.data?.meta}
        onPageChange={setPage}
        onLimitChange={(next) => {
          setLimit(next);
          setPage(1);
        }}
        emptyTitle="No students in scope"
        emptyDescription="Import or add students in your assigned class first, then assign and email their credentials."
      />

      <ConfirmDialog
        open={confirmRegenerateOpen}
        onOpenChange={setConfirmRegenerateOpen}
        title="Regenerate passwords for all students in scope?"
        description={`This assigns fresh temporary passwords for all ${summary.totalInScope} active student(s) in the current scope and revokes any existing sessions.`}
        confirmLabel="Regenerate All Passwords"
        onConfirm={async () => {
          await mutations.issueCredentials.mutateAsync({
            semesterId: activeSemesterId,
            onlyMissing: false,
            regenerateAll: true,
          });
          setConfirmRegenerateOpen(false);
        }}
      />

      <ConfirmDialog
        open={confirmSendAllOpen}
        onOpenChange={setConfirmSendAllOpen}
        title="Send login credentials to all ready students?"
        description={`An onboarding email containing the Portal URL, Enrollment Number username, temporary password, and step-by-step instructions will be sent to ${sendableCount} active student(s) in your assigned class.`}
        confirmLabel="Send Emails Now"
        onConfirm={async () => {
          await mutations.sendCredentialEmails.mutateAsync({
            semesterId: activeSemesterId,
            onlyUnsent: false,
          });
          setConfirmSendAllOpen(false);
        }}
      />
    </div>
  );
}
