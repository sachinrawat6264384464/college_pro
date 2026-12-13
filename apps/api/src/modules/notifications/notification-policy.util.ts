import { NotificationPriority, NotificationType } from '@cms/shared';

export interface EffectiveNotificationPreferences {
  inAppEnabled: boolean;
  emailEnabled: boolean;
  announcementEmailEnabled: boolean;
  deadlineRemindersEnabled: boolean;
}

export const DEFAULT_NOTIFICATION_PREFERENCES: EffectiveNotificationPreferences = {
  inAppEnabled: true,
  emailEnabled: true,
  announcementEmailEnabled: true,
  deadlineRemindersEnabled: true,
};

export const MAX_EMAIL_DELIVERY_ATTEMPTS = 5;

const MANDATORY_IN_APP_TYPES = new Set<string>([
  NotificationType.ACHIEVEMENT_APPROVED,
  NotificationType.ACHIEVEMENT_REJECTED,
  NotificationType.ACHIEVEMENT_CHANGES_REQUESTED,
  NotificationType.SYSTEM,
]);

const CRITICAL_WORKFLOW_EMAIL_TYPES = new Set<string>([
  NotificationType.ACHIEVEMENT_APPROVED,
  NotificationType.ACHIEVEMENT_REJECTED,
  NotificationType.ACHIEVEMENT_CHANGES_REQUESTED,
  NotificationType.ACHIEVEMENT_SUBMITTED,
  NotificationType.ACHIEVEMENT_RESUBMITTED,
  NotificationType.SYSTEM,
]);

const IN_APP_ONLY_LOW_NOISE_TYPES = new Set<string>([
  NotificationType.ACHIEVEMENT_UNDER_REVIEW,
  NotificationType.CERTIFICATE_UPLOADED,
  NotificationType.CERTIFICATE_REPLACED,
]);

/**
 * Mandatory decision and system notifications cannot be silenced in-app.
 */
export function isMandatoryInAppNotification(type: NotificationType | string): boolean {
  return MANDATORY_IN_APP_TYPES.has(type);
}

/**
 * Determines whether an event qualifies for email delivery given the user's preferences.
 * Low-priority in-app events (UNDER_REVIEW, certificate draft changes) never spam email.
 * Announcements only email when priority is HIGH or CRITICAL and announcement emails are enabled.
 */
export function shouldSendEmailForEvent(
  type: NotificationType | string,
  priority: NotificationPriority | string,
  preferences: EffectiveNotificationPreferences,
): boolean {
  if (!preferences.emailEnabled) {
    return false;
  }

  if (IN_APP_ONLY_LOW_NOISE_TYPES.has(type)) {
    return false;
  }

  if (type === NotificationType.ANNOUNCEMENT_PUBLISHED) {
    if (!preferences.announcementEmailEnabled) {
      return false;
    }
    return (
      priority === NotificationPriority.HIGH || priority === NotificationPriority.CRITICAL
    );
  }

  if (type === NotificationType.DEADLINE_REMINDER) {
    return preferences.deadlineRemindersEnabled;
  }

  return CRITICAL_WORKFLOW_EMAIL_TYPES.has(type);
}

export function computeEmailRetryBackoffMs(attemptNumber: number): number {
  const safeAttempt = Math.max(1, attemptNumber);
  const delay = 60_000 * Math.pow(2, safeAttempt - 1);
  return Math.min(delay, 3_600_000);
}

export function buildNotificationActionPath(
  type: NotificationType | string,
  entityId?: string | null,
): string | undefined {
  if (!entityId) {
    return undefined;
  }

  if (
    type === NotificationType.ACHIEVEMENT_SUBMITTED ||
    type === NotificationType.ACHIEVEMENT_RESUBMITTED ||
    type === NotificationType.CERTIFICATE_UPLOADED ||
    type === NotificationType.CERTIFICATE_REPLACED
  ) {
    return `/reviews/submissions/${entityId}`;
  }

  if (
    type === NotificationType.ACHIEVEMENT_UNDER_REVIEW ||
    type === NotificationType.ACHIEVEMENT_APPROVED ||
    type === NotificationType.ACHIEVEMENT_REJECTED ||
    type === NotificationType.ACHIEVEMENT_CHANGES_REQUESTED
  ) {
    return `/achievements/submissions/${entityId}`;
  }

  if (type === NotificationType.ANNOUNCEMENT_PUBLISHED) {
    return `/announcements/${entityId}`;
  }

  if (type === NotificationType.DEADLINE_REMINDER) {
    return '/achievements';
  }

  return undefined;
}
