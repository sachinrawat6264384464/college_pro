import { NotificationPriority, NotificationType } from '@cms/shared';
import {
  buildNotificationActionPath,
  computeEmailRetryBackoffMs,
  DEFAULT_NOTIFICATION_PREFERENCES,
  isMandatoryInAppNotification,
  shouldSendEmailForEvent,
} from './notification-policy.util';

describe('notification-policy.util', () => {
  it('treats decision and system notifications as mandatory in-app events', () => {
    expect(isMandatoryInAppNotification(NotificationType.ACHIEVEMENT_APPROVED)).toBe(true);
    expect(isMandatoryInAppNotification(NotificationType.ACHIEVEMENT_REJECTED)).toBe(true);
    expect(isMandatoryInAppNotification(NotificationType.ACHIEVEMENT_CHANGES_REQUESTED)).toBe(true);
    expect(isMandatoryInAppNotification(NotificationType.SYSTEM)).toBe(true);

    expect(isMandatoryInAppNotification(NotificationType.ACHIEVEMENT_SUBMITTED)).toBe(false);
    expect(isMandatoryInAppNotification(NotificationType.ANNOUNCEMENT_PUBLISHED)).toBe(false);
  });

  it('controls email dispatch by criticality and user preferences', () => {
    expect(
      shouldSendEmailForEvent(
        NotificationType.ACHIEVEMENT_APPROVED,
        NotificationPriority.HIGH,
        DEFAULT_NOTIFICATION_PREFERENCES,
      ),
    ).toBe(true);

    expect(
      shouldSendEmailForEvent(
        NotificationType.ACHIEVEMENT_APPROVED,
        NotificationPriority.HIGH,
        { ...DEFAULT_NOTIFICATION_PREFERENCES, emailEnabled: false },
      ),
    ).toBe(false);

    // Low-priority in-app-only events never send email
    expect(
      shouldSendEmailForEvent(
        NotificationType.ACHIEVEMENT_UNDER_REVIEW,
        NotificationPriority.LOW,
        DEFAULT_NOTIFICATION_PREFERENCES,
      ),
    ).toBe(false);
    expect(
      shouldSendEmailForEvent(
        NotificationType.CERTIFICATE_UPLOADED,
        NotificationPriority.HIGH,
        DEFAULT_NOTIFICATION_PREFERENCES,
      ),
    ).toBe(false);

    // Announcements email only for HIGH/CRITICAL when announcementEmailEnabled is true
    expect(
      shouldSendEmailForEvent(
        NotificationType.ANNOUNCEMENT_PUBLISHED,
        NotificationPriority.NORMAL,
        DEFAULT_NOTIFICATION_PREFERENCES,
      ),
    ).toBe(false);
    expect(
      shouldSendEmailForEvent(
        NotificationType.ANNOUNCEMENT_PUBLISHED,
        NotificationPriority.HIGH,
        DEFAULT_NOTIFICATION_PREFERENCES,
      ),
    ).toBe(true);
    expect(
      shouldSendEmailForEvent(
        NotificationType.ANNOUNCEMENT_PUBLISHED,
        NotificationPriority.CRITICAL,
        { ...DEFAULT_NOTIFICATION_PREFERENCES, announcementEmailEnabled: false },
      ),
    ).toBe(false);

    // Deadline reminders respect deadlineRemindersEnabled
    expect(
      shouldSendEmailForEvent(
        NotificationType.DEADLINE_REMINDER,
        NotificationPriority.HIGH,
        { ...DEFAULT_NOTIFICATION_PREFERENCES, deadlineRemindersEnabled: false },
      ),
    ).toBe(false);
  });

  it('computes capped exponential retry backoff and safe action URLs', () => {
    expect(computeEmailRetryBackoffMs(1)).toBe(60_000);
    expect(computeEmailRetryBackoffMs(2)).toBe(120_000);
    expect(computeEmailRetryBackoffMs(10)).toBe(3_600_000);

    expect(buildNotificationActionPath(NotificationType.ACHIEVEMENT_SUBMITTED, 'sub-1')).toBe(
      '/reviews/submissions/sub-1',
    );
    expect(buildNotificationActionPath(NotificationType.ACHIEVEMENT_APPROVED, 'sub-1')).toBe(
      '/achievements/submissions/sub-1',
    );
    expect(buildNotificationActionPath(NotificationType.ANNOUNCEMENT_PUBLISHED, 'ann-1')).toBe(
      '/announcements/ann-1',
    );
  });
});
