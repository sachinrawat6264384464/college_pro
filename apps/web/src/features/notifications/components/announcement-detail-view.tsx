'use client';

import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { AnnouncementStatus, RoleCode } from '@cms/shared';
import { Archive, ArrowLeft, CheckCircle2, Send } from 'lucide-react';
import { PageHeader } from '@/components/common/page-header';
import { PriorityBadge } from '@/components/common/status-badge';
import { ConfirmDialog, ErrorState, LoadingState } from '@/components/common/status-state';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader } from '@/components/ui/card';
import {
  useAnnouncementDetailQuery,
  useAnnouncementMutations,
} from '@/features/notifications/hooks';
import { getFriendlyErrorMessage } from '@/lib/api-error';
import { formatRoleLabel } from '@/lib/navigation';
import { hasAnyRole, useAuthStore } from '@/stores/auth-store';

export function AnnouncementDetailView({ announcementId }: { announcementId: string }) {
  const actor = useAuthStore((state) => state.user);
  const canManage = hasAnyRole(actor, [
    RoleCode.SUPER_ADMIN,
    RoleCode.COLLEGE_ADMIN,
    RoleCode.HOD,
  ]);
  const query = useAnnouncementDetailQuery(announcementId);
  const mutations = useAnnouncementMutations(announcementId);
  const [archiveOpen, setArchiveOpen] = useState(false);
  const markedReadForIdRef = useRef<string | null>(null);

  const announcement = query.data;
  const markReadMutate = mutations.markRead.mutate;
  useEffect(() => {
    if (
      announcement &&
      !announcement.isRead &&
      announcement.status === AnnouncementStatus.PUBLISHED &&
      markedReadForIdRef.current !== announcement.id
    ) {
      markedReadForIdRef.current = announcement.id;
      markReadMutate(announcement.id);
    }
  }, [announcement, markReadMutate]);

  if (query.isLoading) {
    return <LoadingState rows={5} />;
  }

  if (query.error || !announcement) {
    return (
      <ErrorState
        message={getFriendlyErrorMessage(query.error, 'Announcement unavailable.')}
        onRetry={() => void query.refetch()}
      />
    );
  }

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow={`${announcement.category} • ${announcement.department ? announcement.department.name : 'Institution-Wide'}`}
        title={announcement.title}
        description={
          announcement.publishedAt
            ? `Published ${new Date(announcement.publishedAt).toLocaleString()}`
            : `Created ${new Date(announcement.createdAt).toLocaleString()}`
        }
        actions={
          <>
            <Button variant="outline" size="sm" asChild>
              <Link href="/announcements">
                <ArrowLeft className="h-4 w-4" aria-hidden="true" />
                Back to Announcements
              </Link>
            </Button>
            {canManage &&
            (announcement.status === AnnouncementStatus.DRAFT ||
              announcement.status === AnnouncementStatus.SCHEDULED) ? (
              <Button
                size="sm"
                disabled={mutations.publishAnnouncement.isPending}
                onClick={() => mutations.publishAnnouncement.mutate({ id: announcement.id })}
              >
                <Send className="h-4 w-4" aria-hidden="true" />
                Publish Now
              </Button>
            ) : null}
            {canManage && announcement.status !== AnnouncementStatus.ARCHIVED ? (
              <Button variant="destructive" size="sm" onClick={() => setArchiveOpen(true)}>
                <Archive className="h-4 w-4" aria-hidden="true" />
                Archive
              </Button>
            ) : null}
          </>
        }
      />

      <Card>
        <CardHeader>
          <div className="flex flex-wrap items-center gap-2">
            <PriorityBadge priority={announcement.priority} />
            <Badge variant="outline">{announcement.status}</Badge>
            {announcement.isRead ? (
              <Badge variant="success" className="gap-1">
                <CheckCircle2 className="h-3 w-3" aria-hidden="true" />
                Read
              </Badge>
            ) : null}
            {announcement.targetRoles.length > 0 ? (
              announcement.targetRoles.map((role) => (
                <Badge key={role} variant="secondary">
                  {formatRoleLabel(role)}
                </Badge>
              ))
            ) : (
              <Badge variant="secondary">All Institutional Roles</Badge>
            )}
          </div>
          {announcement.createdByUser ? (
            <CardDescription className="pt-2">
              Posted by {announcement.createdByUser.fullName} ({announcement.createdByUser.email})
            </CardDescription>
          ) : null}
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="whitespace-pre-wrap text-sm leading-relaxed text-foreground">
            {announcement.content}
          </div>

          {announcement.startsAt || announcement.expiresAt ? (
            <div className="border-t pt-3 text-xs text-muted-foreground">
              {announcement.startsAt
                ? `Visible from ${new Date(announcement.startsAt).toLocaleString()} `
                : ''}
              {announcement.expiresAt
                ? `• Expires ${new Date(announcement.expiresAt).toLocaleString()}`
                : ''}
            </div>
          ) : null}
        </CardContent>
      </Card>

      <ConfirmDialog
        open={archiveOpen}
        onOpenChange={setArchiveOpen}
        title="Archive announcement?"
        description="Archived notices are removed from active feeds."
        confirmLabel="Archive"
        variant="destructive"
        isPending={mutations.archiveAnnouncement.isPending}
        onConfirm={() => {
          mutations.archiveAnnouncement.mutate(announcement.id, {
            onSuccess: () => setArchiveOpen(false),
          });
        }}
      />
    </div>
  );
}
