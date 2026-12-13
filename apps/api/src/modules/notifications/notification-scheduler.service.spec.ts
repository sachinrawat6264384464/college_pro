import { ConfigService } from '@nestjs/config';
import { AnnouncementsService } from './announcements.service';
import { NotificationDispatcherService } from './notification-dispatcher.service';
import { NotificationOutboxService } from './notification-outbox.service';
import { NotificationSchedulerService } from './notification-scheduler.service';

describe('NotificationSchedulerService', () => {
  let outboxService: { processPendingEmails: jest.Mock };
  let announcementsService: { publishDueScheduledAnnouncements: jest.Mock };
  let dispatcherService: { dispatchDeadlineRemindersForAllInstitutions: jest.Mock };

  beforeEach(() => {
    jest.useFakeTimers();
    outboxService = {
      processPendingEmails: jest.fn().mockResolvedValue({ processed: 0, sent: 0, failed: 0 }),
    };
    announcementsService = {
      publishDueScheduledAnnouncements: jest.fn().mockResolvedValue({
        expiredArchivedCount: 0,
        publishedCount: 0,
        notificationIds: [],
      }),
    };
    dispatcherService = {
      dispatchDeadlineRemindersForAllInstitutions: jest.fn().mockResolvedValue({
        institutionsChecked: 1,
        semestersProcessed: 0,
        notificationsCreated: 0,
        recipientsNotified: 0,
      }),
    };
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  it('automatically starts outbox, scheduled announcement, and deadline reminder timers when enabled using fake clocks', async () => {
    const scheduler = new NotificationSchedulerService(
      new ConfigService({
        NODE_ENV: 'production',
        NOTIFICATION_SCHEDULERS_ENABLED: true,
        OUTBOX_POLL_INTERVAL_MS: 30_000,
        ANNOUNCEMENT_POLL_INTERVAL_MS: 60_000,
        DEADLINE_REMINDER_POLL_INTERVAL_MS: 3_600_000,
        DEADLINE_REMINDER_WINDOW_HOURS: 48,
      }),
      outboxService as unknown as NotificationOutboxService,
      announcementsService as unknown as AnnouncementsService,
      dispatcherService as unknown as NotificationDispatcherService,
    );

    scheduler.onModuleInit();
    expect(scheduler.getSchedulerStatus()).toEqual({
      enabled: true,
      outboxIntervalMs: 30_000,
      announcementIntervalMs: 60_000,
      reminderIntervalMs: 3_600_000,
      reminderWindowHours: 48,
      timersActive: true,
    });

    // Startup catchup at +100ms
    await jest.advanceTimersByTimeAsync(150);
    expect(announcementsService.publishDueScheduledAnnouncements).toHaveBeenCalledTimes(1);
    expect(outboxService.processPendingEmails).toHaveBeenCalledTimes(1);
    expect(dispatcherService.dispatchDeadlineRemindersForAllInstitutions).toHaveBeenCalledWith(
      48,
      expect.any(Date),
    );

    // Advance 60s -> outbox ticks twice more (at 30s, 60s), announcements once more (at 60s)
    await jest.advanceTimersByTimeAsync(60_000);
    expect(outboxService.processPendingEmails).toHaveBeenCalledTimes(3);
    expect(announcementsService.publishDueScheduledAnnouncements).toHaveBeenCalledTimes(2);

    scheduler.onModuleDestroy();
    expect(scheduler.getSchedulerStatus().timersActive).toBe(false);
  });

  it('stays disabled automatically in NODE_ENV=test unless explicitly enabled', () => {
    const scheduler = new NotificationSchedulerService(
      new ConfigService({ NODE_ENV: 'test' }),
      outboxService as unknown as NotificationOutboxService,
      announcementsService as unknown as AnnouncementsService,
      dispatcherService as unknown as NotificationDispatcherService,
    );

    scheduler.onModuleInit();
    expect(scheduler.getSchedulerStatus().enabled).toBe(false);
    expect(scheduler.getSchedulerStatus().timersActive).toBe(false);
  });

  it('prevents overlapping concurrent ticks on the same instance cleanly', async () => {
    let release!: () => void;
    outboxService.processPendingEmails.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          release = () => resolve({ processed: 1, sent: 1, failed: 0 });
        }),
    );

    const scheduler = new NotificationSchedulerService(
      new ConfigService({ NODE_ENV: 'test' }),
      outboxService as unknown as NotificationOutboxService,
      announcementsService as unknown as AnnouncementsService,
      dispatcherService as unknown as NotificationDispatcherService,
    );

    const first = scheduler.runOutboxCycle();
    const overlapping = await scheduler.runOutboxCycle();
    expect(overlapping.skipped).toBe(true);
    release();
    const completed = await first;
    expect(completed.skipped).toBe(false);
    expect(completed.sent).toBe(1);
  });
});

