'use client';

import Link from 'next/link';
import { Building2, CheckCircle2, Clock3, GraduationCap, UserCog } from 'lucide-react';
import { StatusBarChart } from '@/components/charts/status-bar-chart';
import { PageHeader } from '@/components/common/page-header';
import { StatCard } from '@/components/common/stat-card';
import { PriorityBadge, SubmissionStatusBadge } from '@/components/common/status-badge';
import { ErrorState, LoadingState } from '@/components/common/status-state';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { useHodDashboardQuery } from '@/features/dashboard/hooks';
import { getFriendlyErrorMessage } from '@/lib/api-error';

export function HodDashboard({ userId, fullName }: { userId: string; fullName: string }) {
  const query = useHodDashboardQuery(userId);

  if (query.isLoading) {
    return <LoadingState rows={6} />;
  }

  if (query.error || !query.data) {
    return (
      <ErrorState
        message={getFriendlyErrorMessage(query.error, 'Unable to load department dashboard.')}
        onRetry={() => void query.refetch()}
      />
    );
  }

  const {
    assignedDepartment,
    departmentStats,
    students,
    workload,
    breakdown,
    pendingQueue,
    announcements,
  } = query.data;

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
        eyebrow="Head of Department • Read-Only Oversight"
        title={
          assignedDepartment
            ? `${assignedDepartment.name} (${assignedDepartment.code})`
            : `Department Overview — ${fullName}`
        }
        description="Monitor assigned department students, achievement review activity, coordinator workload, and publish department announcements."
        actions={
          <>
            <Badge variant="outline">Review Monitoring: Read-Only</Badge>
            <Button size="sm" asChild>
              <Link href="/announcements">Department Notices</Link>
            </Button>
          </>
        }
      />

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard
          label="Department Students"
          value={departmentStats?.metrics.activeEnrollmentsCount ?? students.meta.total}
          helper="Active branch enrollments"
          icon={<GraduationCap className="h-4 w-4" />}
        />
        <StatCard
          label="Active Coordinators"
          value={departmentStats?.metrics.activeCoordinatorsCount ?? workload.length}
          helper={`${departmentStats?.metrics.facultyCount ?? 0} faculty profiles`}
          icon={<UserCog className="h-4 w-4" />}
        />
        <StatCard
          label="Pending Department Reviews"
          value={breakdown.submitted + breakdown.underReview}
          helper={`${breakdown.changesRequested} awaiting correction`}
          icon={<Clock3 className="h-4 w-4" />}
        />
        <StatCard
          label="Approved Achievements"
          value={breakdown.approved}
          helper={`${departmentStats?.metrics.programsCount ?? 0} programs • ${departmentStats?.metrics.branchesCount ?? 0} branches`}
          icon={<CheckCircle2 className="h-4 w-4" />}
        />
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <StatusBarChart
          title="Department Achievement Status Breakdown"
          description="Scoped metrics across assigned department enrollments."
          data={chartData}
        />

        <Card className="shadow-sm">
          <CardHeader className="flex flex-row items-center justify-between">
            <div>
              <CardTitle>Coordinator Activity</CardTitle>
              <CardDescription>Active scope assignments and completed review decisions</CardDescription>
            </div>
            <Building2 className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
          </CardHeader>
          <CardContent>
            {workload.length === 0 ? (
              <p className="text-sm text-muted-foreground">No coordinators assigned to this department yet.</p>
            ) : (
              <ul className="divide-y">
                {workload.map((item) => (
                  <li key={item.coordinator.id} className="flex items-center justify-between gap-3 py-2.5 text-sm">
                    <div className="min-w-0">
                      <p className="truncate font-medium text-foreground">{item.coordinator.fullName}</p>
                      <p className="truncate text-xs text-muted-foreground">
                        {item.activeAssignmentsCount} active scope(s) • {item.departments.join(', ')}
                      </p>
                    </div>
                    <Badge variant="secondary" className="tabular-nums">
                      {item.reviewsCompletedCount} reviews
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
              <CardTitle>Department Submissions Queue</CardTitle>
              <CardDescription>Read-only monitoring of student certificate reviews</CardDescription>
            </div>
            <Button variant="outline" size="sm" asChild>
              <Link href="/reviews">Inspect Queue</Link>
            </Button>
          </CardHeader>
          <CardContent>
            {pendingQueue.items.length === 0 ? (
              <p className="text-sm text-muted-foreground">No department submissions in review queue.</p>
            ) : (
              <ul className="divide-y">
                {pendingQueue.items.map((item) => (
                  <li key={item.id} className="flex items-center justify-between gap-3 py-2.5 text-sm">
                    <div className="min-w-0">
                      <p className="truncate font-medium text-foreground">{item.eventName}</p>
                      <p className="truncate text-xs text-muted-foreground">
                        {item.student?.user.fullName ?? 'Student'} ({item.student?.enrollmentNumber ?? '—'})
                      </p>
                    </div>
                    <SubmissionStatusBadge status={item.status} />
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>

        <Card className="shadow-sm">
          <CardHeader>
            <CardTitle>Department Announcements</CardTitle>
            <CardDescription>Recent institution and department notices</CardDescription>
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
