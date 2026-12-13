import { AnnouncementStatus, NotificationPriority, RoleCode } from '@cms/shared';
import { z } from 'zod';

export const announcementFormSchema = z.object({
  title: z.string().trim().min(2, 'Title must be at least 2 characters').max(200),
  content: z.string().trim().min(5, 'Content must be at least 5 characters').max(10000),
  category: z.string().trim().min(2).max(64),
  priority: z.nativeEnum(NotificationPriority),
  departmentId: z.string(),
  targetRoles: z.array(z.nativeEnum(RoleCode)),
  startsAt: z.string().optional(),
  expiresAt: z.string().optional(),
  publishMode: z.enum(['DRAFT', 'NOW', 'SCHEDULE']),
  scheduledFor: z.string().optional(),
});

export type AnnouncementFormValues = z.infer<typeof announcementFormSchema>;

export const deadlineReminderSchema = z.object({
  withinHours: z.coerce.number().int().min(1).max(336),
});

export type DeadlineReminderFormValues = z.infer<typeof deadlineReminderSchema>;

export const ANNOUNCEMENT_STATUS_LABELS: Record<AnnouncementStatus, string> = {
  [AnnouncementStatus.DRAFT]: 'Draft',
  [AnnouncementStatus.SCHEDULED]: 'Scheduled',
  [AnnouncementStatus.PUBLISHED]: 'Published',
  [AnnouncementStatus.ARCHIVED]: 'Archived',
};
