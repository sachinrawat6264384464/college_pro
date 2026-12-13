'use client';

import Link from 'next/link';
import { Building2, FileCheck2, ShieldAlert, ShieldCheck, Users } from 'lucide-react';
import { StatusBarChart } from '@/components/charts/status-bar-chart';
import { PageHeader } from '@/components/common/page-header';
import { StatCard } from '@/components/common/stat-card';
import { ErrorState, LoadingState } from '@/components/common/status-state';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { useAuditorDashboardQuery } from '@/features/dashboard/hooks';
import { getFriendlyErrorMessage } from '@/lib/api-error';

export function AuditorDashboard({ userId, fullName }: { userId: string; fullName: string }) {
  const query = useAuditorDashboardQuery(userId);

  if (query.isLoading) {
    return <LoadingState rows={6} />;
  }

  if (query.error || !query.data) {
    return (
      <ErrorState
        message={getFriendlyErrorMessage(query.error, 'Unable to load compliance audit view.')}
        onRetry={() => void query.refetch()}
      />
    );
  }

  const {
    usersTotal,
    departmentsTotal,
    studentsTotal,
    workload,
    breakdown,
    auditLogs,
    securityEvents,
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
        eyebrow="Compliance Auditor • Read-Only"
        title={`Audit Oversight — ${fullName}`}
        description="Read-only verification of institutional records, approval workflows, immutable audit logs, and security events."
        actions={
          <Button variant="outline" size="sm" asChild>
            <Link href="/audit">Inspect Full Audit Log</Link>
          </Button>
        }
      />

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard label="Institutional Users" value={usersTotal} icon={<Users className="h-4 w-4" />} />
        <StatCard
          label="Departments / Students"
          value={`${departmentsTotal} / ${studentsTotal}`}
          icon={<Building2 className="h-4 w-4" />}
        />
        <StatCard
          label="Audit Log Entries"
          value={auditLogs.meta.total}
          icon={<ShieldCheck className="h-4 w-4" />}
        />
        <StatCard
          label="Security Events"
          value={securityEvents.meta.total}
          icon={<ShieldAlert className="h-4 w-4" />}
        />
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <StatusBarChart
          title="Workflow Decision Distribution"
          description="Audited non-draft submission states across the institution."
          data={chartData}
        />

        <Card className="shadow-sm">
          <CardHeader className="flex flex-row items-center justify-between">
            <div>
              <CardTitle>Coordinator Review Activity</CardTitle>
              <CardDescription>Verified review counts by assigned coordinator</CardDescription>
            </div>
            <FileCheck2 className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
          </CardHeader>
          <CardContent>
            {workload.length === 0 ? (
              <p className="text-sm text-muted-foreground">No coordinator workload entries recorded.</p>
            ) : (
              <ul className="divide-y">
                {workload.map((entry) => (
                  <li
                    key={entry.coordinator.id}
                    className="flex items-center justify-between gap-3 py-2.5 text-sm"
                  >
                    <div className="min-w-0">
                      <p className="truncate font-medium text-foreground">
                        {entry.coordinator.fullName}
                      </p>
                      <p className="truncate text-xs text-muted-foreground">
                        {entry.departments.join(', ')} • {entry.activeAssignmentsCount} scope(s)
                      </p>
                    </div>
                    <Badge variant="secondary" className="tabular-nums">
                      {entry.reviewsCompletedCount} decisions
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
          <CardHeader>
            <CardTitle>Recent Audit Logs</CardTitle>
            <CardDescription>Immutable administrative & workflow records</CardDescription>
          </CardHeader>
          <CardContent>
            {auditLogs.items.length === 0 ? (
              <p className="text-sm text-muted-foreground">No audit entries available.</p>
            ) : (
              <ul className="divide-y">
                {auditLogs.items.map((log) => (
                  <li key={log.id} className="flex items-center justify-between gap-3 py-2.5 text-sm">
                    <div className="min-w-0">
                      <p className="truncate font-medium text-foreground">{log.action}</p>
                      <p className="truncate text-xs text-muted-foreground">
                        {log.actor?.email ?? 'System'} • {log.entityType}
                      </p>
                    </div>
                    <span className="shrink-0 text-xs text-muted-foreground">
                      {new Date(log.createdAt).toLocaleString()}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>

        <Card className="shadow-sm">
          <CardHeader>
            <CardTitle>Recent Security Events</CardTitle>
            <CardDescription>Token reuse, lockouts, and authorization anomalies</CardDescription>
          </CardHeader>
          <CardContent>
            {securityEvents.items.length === 0 ? (
              <p className="text-sm text-muted-foreground">No security events recorded.</p>
            ) : (
              <ul className="divide-y">
                {securityEvents.items.map((ev) => (
                  <li key={ev.id} className="flex items-center justify-between gap-3 py-2.5 text-sm">
                    <div className="min-w-0">
                      <p className="truncate font-medium text-foreground">{ev.eventType}</p>
                      <p className="truncate text-xs text-muted-foreground">
                        IP: {ev.ipAddress ?? '—'} • {new Date(ev.createdAt).toLocaleString()}
                      </p>
                    </div>
                    <Badge variant={ev.severity === 'HIGH' ? 'destructive' : 'warning'}>
                      {ev.severity}
                    </Badge>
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
