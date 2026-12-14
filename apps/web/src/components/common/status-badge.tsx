import { NotificationPriority, SemesterStatus, SubmissionStatus } from '@cms/shared';
import { Badge, type BadgeProps } from '@/components/ui/badge';

const SUBMISSION_BADGE_MAP: Record<
  SubmissionStatus,
  { label: string; variant: BadgeProps['variant'] }
> = {
  [SubmissionStatus.DRAFT]: { label: 'Draft', variant: 'secondary' },
  [SubmissionStatus.SUBMITTED]: {
    label: 'Pending • Waiting for Coordinator Approval',
    variant: 'info',
  },
  [SubmissionStatus.UNDER_REVIEW]: {
    label: 'Under Review • Waiting for Coordinator Approval',
    variant: 'warning',
  },
  [SubmissionStatus.APPROVED]: { label: 'Approved', variant: 'success' },
  [SubmissionStatus.REJECTED]: { label: 'Rejected', variant: 'destructive' },
  [SubmissionStatus.CHANGES_REQUESTED]: { label: 'Changes Requested', variant: 'warning' },
};

export function SubmissionStatusBadge({ status }: { status: SubmissionStatus }) {
  const config = SUBMISSION_BADGE_MAP[status] ?? { label: status, variant: 'outline' };
  return <Badge variant={config.variant}>{config.label}</Badge>;
}

const PRIORITY_BADGE_MAP: Record<NotificationPriority, BadgeProps['variant']> = {
  [NotificationPriority.LOW]: 'secondary',
  [NotificationPriority.NORMAL]: 'outline',
  [NotificationPriority.HIGH]: 'warning',
  [NotificationPriority.CRITICAL]: 'destructive',
};

export function PriorityBadge({ priority }: { priority: NotificationPriority }) {
  return <Badge variant={PRIORITY_BADGE_MAP[priority] ?? 'outline'}>{priority}</Badge>;
}

const SEMESTER_BADGE_MAP: Record<SemesterStatus, BadgeProps['variant']> = {
  [SemesterStatus.UPCOMING]: 'secondary',
  [SemesterStatus.ACTIVE]: 'success',
  [SemesterStatus.CLOSED]: 'warning',
  [SemesterStatus.ARCHIVED]: 'outline',
};

export function SemesterStatusBadge({ status }: { status: SemesterStatus }) {
  return <Badge variant={SEMESTER_BADGE_MAP[status] ?? 'outline'}>{status}</Badge>;
}
