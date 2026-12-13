'use client';

import { useState } from 'react';
import Link from 'next/link';
import { RoleCode } from '@cms/shared';
import { Award, Building2, CheckCircle2, Clock3, GraduationCap, Users } from 'lucide-react';
import { StatusBarChart } from '@/components/charts/status-bar-chart';
import { PageHeader } from '@/components/common/page-header';
import { StatCard } from '@/components/common/stat-card';
import { PriorityBadge, SubmissionStatusBadge } from '@/components/common/status-badge';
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
import { useAdminDashboardQuery, useDepartmentStatisticsQuery } from '@/features/dashboard/hooks';
import { getFriendlyErrorMessage } from '@/lib/api-error';

export function AdminDashboard({
  fullName,
  isSuperAdmin,
}: {
  fullName: string;
  isSuperAdmin: boolean;
}) {
  const overviewQuery = useAdminDashboardQuery();
  const [selectedDepartmentId, setSelectedDepartmentId] = useState<string | undefined>(undefined);

  const departments = overviewQuery.data?.departments.items ?? [];
  const activeDeptId = selectedDepartmentId ?? departments[0]?.id;
  const deptStatsQuery = useDepartmentStatisticsQuery(activeDeptId);

  if (overviewQuery.isLoading) {
    return <LoadingState rows={6} />;
  }

  if (overviewQuery.error || !overviewQuery.data) {
    return (
      <ErrorState
        message={getFriendlyErrorMessage(overviewQuery.error, 'Unable to load institutional overview.')}
        onRetry={() => void overviewQuery.refetch()}
      />
    );
  }

  const {
    usersTotal,
    departments: deptList,
    studentsTotal,
    workload,
    breakdown,
    pendingQueue,
    activeSemesters,
    recentAuditLogs,
    announcements,
  } = overviewQuery.data;

  const totalSubmissions =
    breakdown.submitted +
    breakdown.underReview +
    breakdown.approved +
    breakdown.rejected +
    breakdown.changesRequested;

  const pendingTotal = breakdown.submitted + breakdown.underReview;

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
        eyebrow={isSuperAdmin ? 'Super Admin Workspace' : 'College Admin Workspace'}
        title={`Welcome, ${fullName}`}
        description={
          isSuperAdmin
            ? 'Institution-wide governance, structure, user administration, and compliance monitoring.'
            : 'College operations, student records, coordinator assignments, and approval oversight.'
        }
        actions={
          <>
            <Button variant="outline" size="sm" asChild>
              <Link href="/users">Manage Users</Link>
            </Button>
            <Button size="sm" asChild>
              <Link href="/students">Manage Students</Link>
            </Button>
          </>
        }
      />

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
        <StatCard label="Total Users" value={usersTotal} icon={<Users className="h-4 w-4" />} />
        <StatCard
          label="Enrolled Students"
          value={studentsTotal}
          icon={<GraduationCap className="h-4 w-4" />}
        />
        <StatCard
          label="Departments"
          value={deptList.meta.total}
          icon={<Building2 className="h-4 w-4" />}
        />
        <StatCard
          label="Active Coordinators"
          value={workload.length}
          helper="Distinct coordinators with active scope"
          icon={<Award className="h-4 w-4" />}
        />
        <StatCard
          label="Pending Reviews"
          value={pendingTotal}
          helper={`${breakdown.submitted} submitted • ${breakdown.underReview} under review`}
          icon={<Clock3 className="h-4 w-4" />}
        />
        <StatCard
          label="Approved Achievements"
          value={breakdown.approved}
          helper={`${totalSubmissions} total non-draft submissions`}
          icon={<CheckCircle2 className="h-4 w-4" />}
        />
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <StatusBarChart
          title="Institution Submission Pipeline"
          description="Live server-side counts across workflow states."
          data={chartData}
        />

        <Card className="shadow-sm">
          <CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <CardTitle>Department Statistics</CardTitle>
              <CardDescription>Metrics from `/api/v1/departments/:id/statistics`</CardDescription>
            </div>
            {departments.length > 0 ? (
              <Select value={activeDeptId} onValueChange={setSelectedDepartmentId}>
                <SelectTrigger aria-label="Select department" className="w-full sm:w-[210px]">
                  <SelectValue placeholder="Choose department" />
                </SelectTrigger>
                <SelectContent>
                  {departments.map((dept) => (
                    <SelectItem key={dept.id} value={dept.id}>
                      {dept.code} — {dept.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            ) : null}
          </CardHeader>
          <CardContent>
            {departments.length === 0 ? (
              <p className="text-sm text-muted-foreground">No departments created yet.</p>
            ) : deptStatsQuery.isLoading ? (
              <LoadingState rows={3} className="border-0 p-0 shadow-none" />
            ) : deptStatsQuery.error || !deptStatsQuery.data ? (
              <ErrorState
                message={getFriendlyErrorMessage(deptStatsQuery.error)}
                onRetry={() => void deptStatsQuery.refetch()}
              />
            ) : (
              <dl className="grid grid-cols-2 gap-3 text-sm sm:grid-cols-3">
                <div className="rounded-md border p-3">
                  <dt className="text-xs text-muted-foreground">Programs</dt>
                  <dd className="tabular-nums mt-1 text-lg font-semibold">
                    {deptStatsQuery.data.metrics.programsCount}
                  </dd>
                </div>
                <div className="rounded-md border p-3">
                  <dt className="text-xs text-muted-foreground">Branches</dt>
                  <dd className="tabular-nums mt-1 text-lg font-semibold">
                    {deptStatsQuery.data.metrics.branchesCount}
                  </dd>
                </div>
                <div className="rounded-md border p-3">
                  <dt className="text-xs text-muted-foreground">Active Enrollments</dt>
                  <dd className="tabular-nums mt-1 text-lg font-semibold">
                    {deptStatsQuery.data.metrics.activeEnrollmentsCount}
                  </dd>
                </div>
                <div className="rounded-md border p-3">
                  <dt className="text-xs text-muted-foreground">Coordinators</dt>
                  <dd className="tabular-nums mt-1 text-lg font-semibold">
                    {deptStatsQuery.data.metrics.activeCoordinatorsCount}
                  </dd>
                </div>
                <div className="rounded-md border p-3">
                  <dt className="text-xs text-muted-foreground">Faculty</dt>
                  <dd className="tabular-nums mt-1 text-lg font-semibold">
                    {deptStatsQuery.data.metrics.facultyCount}
                  </dd>
                </div>
              </dl>
            )}
          </CardContent>
        </Card>
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <Card className="shadow-sm">
          <CardHeader className="flex flex-row items-center justify-between">
            <div>
              <CardTitle>Pending Review Queue</CardTitle>
              <CardDescription>Recent submissions awaiting coordinator/admin attention</CardDescription>
            </div>
            <Button variant="outline" size="sm" asChild>
              <Link href="/reviews">Open Queue</Link>
            </Button>
          </CardHeader>
          <CardContent>
            {pendingQueue.items.length === 0 ? (
              <p className="text-sm text-muted-foreground">No pending submissions right now.</p>
            ) : (
              <ul className="divide-y">
                {pendingQueue.items.map((item) => (
                  <li key={item.id} className="flex items-center justify-between gap-3 py-2.5 text-sm">
                    <div className="min-w-0">
                      <p className="truncate font-medium text-foreground">{item.eventName}</p>
                      <p className="truncate text-xs text-muted-foreground">
                        {item.student?.user.fullName ?? 'Student'} • {item.category.name}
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
          <CardHeader className="flex flex-row items-center justify-between">
            <div>
              <CardTitle>Recent Audit Trail</CardTitle>
              <CardDescription>Immutable security & administrative actions</CardDescription>
            </div>
            <Button variant="outline" size="sm" asChild>
              <Link href="/audit">View Logs</Link>
            </Button>
          </CardHeader>
          <CardContent>
            {recentAuditLogs.items.length === 0 ? (
              <p className="text-sm text-muted-foreground">No audit events recorded yet.</p>
            ) : (
              <ul className="divide-y">
                {recentAuditLogs.items.map((log) => (
                  <li key={log.id} className="flex items-center justify-between gap-3 py-2.5 text-sm">
                    <div className="min-w-0">
                      <p className="truncate font-medium text-foreground">{log.action}</p>
                      <p className="truncate text-xs text-muted-foreground">
                        {log.actor?.fullName ?? 'System'} • {log.entityType}
                      </p>
                    </div>
                    <span className="shrink-0 text-xs text-muted-foreground">
                      {new Date(log.createdAt).toLocaleDateString()}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <Card className="shadow-sm">
          <CardHeader>
            <CardTitle>Active Semesters & Deadlines</CardTitle>
            <CardDescription>Open submission windows configured by administration</CardDescription>
          </CardHeader>
          <CardContent>
            {activeSemesters.items.length === 0 ? (
              <p className="text-sm text-muted-foreground">No active semesters configured.</p>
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
                      </p>
                    </div>
                    <Badge variant={sem.allowLateSubmissions ? 'info' : 'secondary'}>
                      {sem.allowLateSubmissions ? 'Grace Enabled' : 'Strict Window'}
                    </Badge>
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>

        <Card className="shadow-sm">
          <CardHeader className="flex flex-row items-center justify-between">
            <div>
              <CardTitle>Recent Announcements</CardTitle>
              <CardDescription>Active notices visible across the institution</CardDescription>
            </div>
            <Button variant="outline" size="sm" asChild>
              <Link href="/announcements">All Notices</Link>
            </Button>
          </CardHeader>
          <CardContent>
            {announcements.items.length === 0 ? (
              <p className="text-sm text-muted-foreground">No published announcements.</p>
            ) : (
              <ul className="divide-y">
                {announcements.items.map((notice) => (
                  <li key={notice.id} className="flex items-center justify-between gap-3 py-2.5 text-sm">
                    <div className="min-w-0">
                      <p className="truncate font-medium text-foreground">{notice.title}</p>
                      <p className="truncate text-xs text-muted-foreground">
                        {notice.department ? notice.department.code : 'Institution-wide'} •{' '}
                        {notice.category}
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

export function isSuperAdminRole(roles: readonly RoleCode[]): boolean {
  return roles.includes(RoleCode.SUPER_ADMIN);
}
