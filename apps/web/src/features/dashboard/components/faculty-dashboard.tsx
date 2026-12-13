'use client';

import Link from 'next/link';
import { CalendarRange, FileCheck2, GraduationCap, Megaphone } from 'lucide-react';
import { PageHeader } from '@/components/common/page-header';
import { StatCard } from '@/components/common/stat-card';
import { PriorityBadge, SubmissionStatusBadge } from '@/components/common/status-badge';
import { ErrorState, LoadingState } from '@/components/common/status-state';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { useFacultyDashboardQuery } from '@/features/dashboard/hooks';
import { getFriendlyErrorMessage } from '@/lib/api-error';

export function FacultyDashboard({ userId, fullName }: { userId: string; fullName: string }) {
  const query = useFacultyDashboardQuery(userId);

  if (query.isLoading) {
    return <LoadingState rows={5} />;
  }

  if (query.error || !query.data) {
    return (
      <ErrorState
        message={getFriendlyErrorMessage(query.error, 'Unable to load faculty workspace.')}
        onRetry={() => void query.refetch()}
      />
    );
  }

  const { students, submissions, activeSemesters, announcements } = query.data;

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Faculty Workspace • Read-Only"
        title={`Welcome, ${fullName}`}
        description="Read-only access to authorized student records, academic sessions, achievements, and institutional notices."
        actions={<Badge variant="outline">Read-Only Access</Badge>}
      />

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard
          label="Accessible Students"
          value={students.meta.total}
          icon={<GraduationCap className="h-4 w-4" />}
        />
        <StatCard
          label="Student Submissions"
          value={submissions.meta.total}
          icon={<FileCheck2 className="h-4 w-4" />}
        />
        <StatCard
          label="Active Semesters"
          value={activeSemesters.meta.total}
          icon={<CalendarRange className="h-4 w-4" />}
        />
        <StatCard
          label="Visible Notices"
          value={announcements.meta.total}
          icon={<Megaphone className="h-4 w-4" />}
        />
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <Card className="shadow-sm">
          <CardHeader className="flex flex-row items-center justify-between">
            <div>
              <CardTitle>Authorized Students</CardTitle>
              <CardDescription>Read-only student directory within authorized scope</CardDescription>
            </div>
            <Button variant="outline" size="sm" asChild>
              <Link href="/students">Browse Students</Link>
            </Button>
          </CardHeader>
          <CardContent>
            {students.items.length === 0 ? (
              <p className="text-sm text-muted-foreground">No authorized student records found.</p>
            ) : (
              <ul className="divide-y">
                {students.items.map((student) => (
                  <li key={student.id} className="flex items-center justify-between gap-3 py-2.5 text-sm">
                    <div className="min-w-0">
                      <p className="truncate font-medium text-foreground">{student.user.fullName}</p>
                      <p className="truncate text-xs text-muted-foreground">
                        {student.enrollmentNumber} • {student.user.email}
                      </p>
                    </div>
                    <Badge variant="secondary">{student.status}</Badge>
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>

        <Card className="shadow-sm">
          <CardHeader className="flex flex-row items-center justify-between">
            <div>
              <CardTitle>Recent Student Submissions</CardTitle>
              <CardDescription>Read-only overview of submitted achievements</CardDescription>
            </div>
            <Button variant="outline" size="sm" asChild>
              <Link href="/submissions/directory">View All</Link>
            </Button>
          </CardHeader>
          <CardContent>
            {submissions.items.length === 0 ? (
              <p className="text-sm text-muted-foreground">No submissions visible.</p>
            ) : (
              <ul className="divide-y">
                {submissions.items.map((sub) => (
                  <li key={sub.id} className="flex items-center justify-between gap-3 py-2.5 text-sm">
                    <div className="min-w-0">
                      <p className="truncate font-medium text-foreground">{sub.eventName}</p>
                      <p className="truncate text-xs text-muted-foreground">
                        {sub.student?.user.fullName ?? 'Student'} • {sub.category.name}
                      </p>
                    </div>
                    <SubmissionStatusBadge status={sub.status} />
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>
      </div>

      <Card className="shadow-sm">
        <CardHeader>
          <CardTitle>Relevant Announcements</CardTitle>
          <CardDescription>Institutional and department notices</CardDescription>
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
  );
}
