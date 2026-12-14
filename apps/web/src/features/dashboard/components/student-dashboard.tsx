'use client';

import Link from 'next/link';
import { Award, CheckCircle2, Clock3, FileEdit, XCircle } from 'lucide-react';
import { StatusBarChart } from '@/components/charts/status-bar-chart';
import { PageHeader } from '@/components/common/page-header';
import { StatCard } from '@/components/common/stat-card';
import { PriorityBadge, SubmissionStatusBadge } from '@/components/common/status-badge';
import { ErrorState, LoadingState } from '@/components/common/status-state';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { useStudentDashboardQuery } from '@/features/dashboard/hooks';
import { getFriendlyErrorMessage } from '@/lib/api-error';

export function StudentDashboard({ userId, fullName }: { userId: string; fullName: string }) {
  const query = useStudentDashboardQuery(userId);

  if (query.isLoading) {
    return <LoadingState rows={6} />;
  }

  if (query.error || !query.data) {
    return (
      <ErrorState
        message={getFriendlyErrorMessage(query.error, 'Unable to load student dashboard.')}
        onRetry={() => void query.refetch()}
      />
    );
  }

  const { studentProfile, mySubmissions, breakdown, activeSemesters, announcements } = query.data;
  const activeEnrollment =
    studentProfile.enrollments.find((enr) => enr.status === 'ACTIVE') ??
    studentProfile.enrollments[0];

  const totalCount =
    breakdown.draft +
    breakdown.submitted +
    breakdown.underReview +
    breakdown.changesRequested +
    breakdown.approved +
    breakdown.rejected;

  const pendingCount = breakdown.submitted + breakdown.underReview;

  const chartData = [
    { name: 'Draft', count: breakdown.draft, fill: '#64748b' },
    { name: 'Submitted', count: breakdown.submitted, fill: '#2463eb' },
    { name: 'Under Review', count: breakdown.underReview, fill: '#d97706' },
    { name: 'Correction', count: breakdown.changesRequested, fill: '#eab308' },
    { name: 'Approved', count: breakdown.approved, fill: '#15803d' },
    { name: 'Rejected', count: breakdown.rejected, fill: '#dc2626' },
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Student Portal"
        title={`Welcome, ${studentProfile.user.fullName || fullName}`}
        description={`Enrollment #${studentProfile.enrollmentNumber}${
          activeEnrollment
            ? ` • ${activeEnrollment.branch.program.department.code} (${activeEnrollment.branch.code}) • ${activeEnrollment.academicYear.label} Sec ${activeEnrollment.section.name}`
            : ''
        }`}
        actions={
          <Button size="sm" asChild>
            <Link href="/submissions">My Achievements</Link>
          </Button>
        }
      />

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-5">
        <StatCard
          label="Total Achievements"
          value={totalCount}
          icon={<Award className="h-4 w-4" />}
        />
        <StatCard
          label="Drafts"
          value={breakdown.draft}
          helper={`${breakdown.changesRequested} need corrections`}
          icon={<FileEdit className="h-4 w-4" />}
        />
        <StatCard
          label="Pending Review"
          value={pendingCount}
          helper="Waiting for coordinator approval"
          icon={<Clock3 className="h-4 w-4" />}
        />
        <StatCard
          label="Approved"
          value={breakdown.approved}
          icon={<CheckCircle2 className="h-4 w-4" />}
        />
        <StatCard
          label="Rejected"
          value={breakdown.rejected}
          icon={<XCircle className="h-4 w-4" />}
        />
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <StatusBarChart
          title="My Achievement Pipeline"
          description="Live status breakdown across all your submitted and draft achievements."
          data={chartData}
          emptyMessage="You have not created any achievement submissions yet."
        />

        <Card className="shadow-sm">
          <CardHeader>
            <CardTitle>Academic Deadlines</CardTitle>
            <CardDescription>Current semester submission deadlines and grace windows</CardDescription>
          </CardHeader>
          <CardContent>
            {activeSemesters.items.length === 0 ? (
              <p className="text-sm text-muted-foreground">No active semester deadlines posted.</p>
            ) : (
              <ul className="divide-y">
                {activeSemesters.items.map((sem) => (
                  <li key={sem.id} className="flex items-center justify-between gap-3 py-2.5 text-sm">
                    <div>
                      <p className="font-medium text-foreground">
                        {sem.name} ({sem.academicYear.label})
                      </p>
                      <p className="text-xs text-muted-foreground">
                        Deadline:{' '}
                        {sem.submissionDeadline
                          ? new Date(sem.submissionDeadline).toLocaleDateString()
                          : 'No deadline set'}
                        {sem.allowLateSubmissions && sem.lateSubmissionUntil
                          ? ` • Late grace until ${new Date(sem.lateSubmissionUntil).toLocaleDateString()}`
                          : ''}
                      </p>
                    </div>
                    <Badge variant={sem.allowLateSubmissions ? 'info' : 'secondary'}>
                      {sem.allowLateSubmissions ? 'Grace Open' : 'On-Time Only'}
                    </Badge>
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <Card className="shadow-sm">
          <CardHeader className="flex flex-row items-center justify-between">
            <div>
              <CardTitle>Recent Submissions</CardTitle>
              <CardDescription>Track coordinator verification status</CardDescription>
            </div>
            <Button variant="outline" size="sm" asChild>
              <Link href="/submissions">View History</Link>
            </Button>
          </CardHeader>
          <CardContent>
            {mySubmissions.items.length === 0 ? (
              <p className="text-sm text-muted-foreground">No submissions created yet.</p>
            ) : (
              <ul className="divide-y">
                {mySubmissions.items.map((sub) => (
                  <li key={sub.id} className="flex items-center justify-between gap-3 py-2.5 text-sm">
                    <div className="min-w-0">
                      <p className="truncate font-medium text-foreground">{sub.eventName}</p>
                      <p className="truncate text-xs text-muted-foreground">
                        {sub.category.name} • v{sub.submissionVersion}
                      </p>
                    </div>
                    <SubmissionStatusBadge status={sub.status} />
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>

        <Card className="shadow-sm">
          <CardHeader className="flex flex-row items-center justify-between">
            <div>
              <CardTitle>Announcements</CardTitle>
              <CardDescription>Institutional and department notices</CardDescription>
            </div>
            <Button variant="outline" size="sm" asChild>
              <Link href="/announcements">All Notices</Link>
            </Button>
          </CardHeader>
          <CardContent>
            {announcements.items.length === 0 ? (
              <p className="text-sm text-muted-foreground">No notices available.</p>
            ) : (
              <ul className="divide-y">
                {announcements.items.map((notice) => (
                  <li key={notice.id} className="flex items-center justify-between gap-3 py-2.5 text-sm">
                    <div className="min-w-0">
                      <p className="truncate font-medium text-foreground">{notice.title}</p>
                      <p className="truncate text-xs text-muted-foreground">
                        {notice.department ? notice.department.code : 'Institution-wide'}
                      </p>
                    </div>
                    <PriorityBadge priority={notice.priority} />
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
