'use client';

import { useState } from 'react';
import Link from 'next/link';
import { CheckCircle2, ClipboardCheck, Clock3, GraduationCap, UserPlus } from 'lucide-react';
import { StatusBarChart } from '@/components/charts/status-bar-chart';
import { PageHeader } from '@/components/common/page-header';
import { StatCard } from '@/components/common/stat-card';
import { SubmissionStatusBadge } from '@/components/common/status-badge';
import { ErrorState, LoadingState } from '@/components/common/status-state';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { useCoordinatorDashboardQuery } from '@/features/dashboard/hooks';
import { getFriendlyErrorMessage } from '@/lib/api-error';

export function CoordinatorDashboard({ userId, fullName }: { userId: string; fullName: string }) {
  const [semesterFilter, setSemesterFilter] = useState('ALL');
  const query = useCoordinatorDashboardQuery(
    userId,
    true,
    semesterFilter !== 'ALL' ? semesterFilter : undefined,
  );

  if (query.isLoading) {
    return <LoadingState rows={6} />;
  }

  if (query.error || !query.data) {
    return (
      <ErrorState
        message={getFriendlyErrorMessage(query.error, 'Unable to load coordinator dashboard.')}
        onRetry={() => void query.refetch()}
      />
    );
  }

  const { assignments, myStudents, queue, breakdown, activeSemesters, announcements } = query.data;

  const assignmentItems = Array.isArray(assignments?.items) ? assignments.items : [];
  const activeSemesterItems = Array.isArray(activeSemesters?.items) ? activeSemesters.items : [];
  const queueItems = Array.isArray(queue?.items) ? queue.items : [];
  const myStudentItems = Array.isArray(myStudents?.items) ? myStudents.items : [];
  const announcementItems = Array.isArray(announcements?.items) ? announcements.items : [];

  const assignedYearIds = new Set(
    assignmentItems.map((a) => a.academicYear?.id).filter((id): id is string => Boolean(id)),
  );
  const relevantSemesters =
    assignedYearIds.size > 0
      ? activeSemesterItems.filter((s) => assignedYearIds.has(s.academicYear.id))
      : activeSemesterItems;

  const chartData = [
    { name: 'Submitted', count: breakdown.submitted, fill: '#2463eb' },
    { name: 'Under Review', count: breakdown.underReview, fill: '#d97706' },
    { name: 'Changes Req', count: breakdown.changesRequested, fill: '#eab308' },
    { name: 'Approved', count: breakdown.approved, fill: '#15803d' },
    { name: 'Rejected', count: breakdown.rejected, fill: '#dc2626' },
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Department Coordinator Workspace"
        title={`Welcome, ${fullName}`}
        description="Review student achievement submissions, verify certificates, and manage your assigned sections."
        actions={
          <>
            <Button variant="outline" size="sm" asChild>
              <Link href="/students">
                <UserPlus className="h-4 w-4" aria-hidden="true" />
                Manage / Add Students
              </Link>
            </Button>
            <Button size="sm" asChild>
              <Link href="/reviews">Review Pending Queue</Link>
            </Button>
          </>
        }
      />

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard
          label="Assigned Students"
          value={myStudents?.meta?.total ?? myStudentItems.length}
          helper="Strictly within assigned scope"
          icon={<GraduationCap className="h-4 w-4" />}
        />
        <StatCard
          label="Pending Queue"
          value={queue?.meta?.total ?? queueItems.length}
          helper={`${breakdown.submitted} awaiting start • ${breakdown.underReview} active`}
          icon={<ClipboardCheck className="h-4 w-4" />}
        />
        <StatCard
          label="Changes Requested"
          value={breakdown.changesRequested}
          icon={<Clock3 className="h-4 w-4" />}
        />
        <StatCard
          label="Approved in Scope"
          value={breakdown.approved}
          icon={<CheckCircle2 className="h-4 w-4" />}
        />
      </div>

      <Card className="shadow-sm">
        <CardHeader>
          <CardTitle>My Assigned Scope</CardTitle>
          <CardDescription>Active department, branch, academic year, and section allocations</CardDescription>
        </CardHeader>
        <CardContent>
          {assignmentItems.length === 0 ? (
            <p className="text-sm text-muted-foreground">
              No active coordinator assignments found for your account.
            </p>
          ) : (
            <div className="flex flex-wrap gap-2">
              {assignmentItems.map((item) => (
                <Badge key={item.id} variant="secondary">
                  {item.department.code}
                  {item.branch ? ` / ${item.branch.code}` : ''}
                  {item.academicYear ? ` / ${item.academicYear.label}` : ''}
                  {item.section ? ` / Sec ${item.section.name}` : ' / All Sections'}
                </Badge>
              ))}
            </div>
          )}
        </CardContent>
      </Card>

      <div className="grid gap-6 lg:grid-cols-2">
        <StatusBarChart
          title="Scoped Submission Breakdown"
          description="Live status counts across students within your assigned cohorts."
          data={chartData}
        />

        <Card className="shadow-sm">
          <CardHeader className="flex flex-row items-center justify-between">
            <div>
              <CardTitle>Submissions Ready for Review</CardTitle>
              <CardDescription>Click through to review certificates and record decisions</CardDescription>
            </div>
            <Button variant="outline" size="sm" asChild>
              <Link href="/reviews">All Pending</Link>
            </Button>
          </CardHeader>
          <CardContent>
            {queueItems.length === 0 ? (
              <p className="text-sm text-muted-foreground">No pending submissions in your assigned queue.</p>
            ) : (
              <ul className="divide-y">
                {queueItems.map((item) => (
                  <li key={item.id} className="flex items-center justify-between gap-3 py-2.5 text-sm">
                    <div className="min-w-0">
                      <p className="truncate font-medium text-foreground">{item.eventName}</p>
                      <p className="truncate text-xs text-muted-foreground">
                        {item.student?.user.fullName ?? 'Student'} ({item.student?.enrollmentNumber ?? '—'}) • Sem{' '}
                        {item.semester.number}
                      </p>
                    </div>
                    <div className="flex shrink-0 items-center gap-2">
                      {item.isLate ? <Badge variant="warning">Late</Badge> : null}
                      <SubmissionStatusBadge status={item.status} />
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <Card className="shadow-sm">
          <CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <CardTitle>Assigned Students Preview</CardTitle>
              <CardDescription>Students under your active section allocations</CardDescription>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <Select value={semesterFilter} onValueChange={setSemesterFilter}>
                <SelectTrigger aria-label="Filter assigned students by semester" className="w-[180px]">
                  <SelectValue placeholder="All Semesters" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="ALL">All Semesters</SelectItem>
                  {relevantSemesters.map((sem) => (
                    <SelectItem key={sem.id} value={sem.id}>
                      Sem {sem.number} — {sem.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <Button variant="outline" size="sm" asChild>
                <Link href="/students">View Directory</Link>
              </Button>
            </div>
          </CardHeader>
          <CardContent>
            {myStudentItems.length === 0 ? (
              <p className="text-sm text-muted-foreground">No assigned students found.</p>
            ) : (
              <ul className="divide-y">
                {myStudentItems.map((enrollment) => {
                  const stu = enrollment.student;
                  return (
                    <li key={enrollment.id} className="flex items-center justify-between gap-3 py-2.5 text-sm">
                      <div className="min-w-0">
                        <Link
                          href={`/students/${stu.id}`}
                          className="block truncate font-medium text-foreground hover:underline"
                        >
                          {stu.user.fullName}
                        </Link>
                        <p className="truncate text-xs text-muted-foreground">
                          {stu.enrollmentNumber} • {enrollment.academicYear.label} • {enrollment.branch.code} Sec{' '}
                          {enrollment.section.name} •{' '}
                          {enrollment.semester ? `Sem ${enrollment.semester.number}` : 'No Sem'} • {stu.user.email}
                        </p>
                      </div>
                      <Badge variant="outline">{stu.status}</Badge>
                    </li>
                  );
                })}
              </ul>
            )}
          </CardContent>
        </Card>

        <Card className="shadow-sm">
          <CardHeader>
            <CardTitle>Recent Announcements</CardTitle>
            <CardDescription>Notices relevant to your department and institution</CardDescription>
          </CardHeader>
          <CardContent>
            {announcementItems.length === 0 ? (
              <p className="text-sm text-muted-foreground">No published announcements.</p>
            ) : (
              <ul className="divide-y">
                {announcementItems.map((notice) => (
                  <li key={notice.id} className="flex items-center justify-between gap-3 py-2.5 text-sm">
                    <p className="truncate font-medium text-foreground">{notice.title}</p>
                    <Badge variant="secondary">{notice.category}</Badge>
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
