import {
  Injectable,
  Logger,
  OnModuleDestroy,
  OnModuleInit,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { AnnouncementsService } from './announcements.service';
import { NotificationDispatcherService } from './notification-dispatcher.service';
import { NotificationOutboxService } from './notification-outbox.service';

@Injectable()
export class NotificationSchedulerService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(NotificationSchedulerService.name);
  private readonly enabled: boolean;
  private readonly outboxIntervalMs: number;
  private readonly announcementIntervalMs: number;
  private readonly reminderIntervalMs: number;
  private readonly reminderWindowHours: number;

  private outboxTimer?: NodeJS.Timeout;
  private announcementTimer?: NodeJS.Timeout;
  private reminderTimer?: NodeJS.Timeout;

  private outboxBusy = false;
  private announcementsBusy = false;
  private remindersBusy = false;

  constructor(
    private readonly configService: ConfigService,
    private readonly outboxService: NotificationOutboxService,
    private readonly announcementsService: AnnouncementsService,
    private readonly dispatcherService: NotificationDispatcherService,
  ) {
    const nodeEnv = this.configService.get<string>('NODE_ENV', 'development');
    const rawExplicit = this.configService.get<boolean | string | undefined>(
      'NOTIFICATION_SCHEDULERS_ENABLED',
    );
    const explicitEnabled =
      typeof rawExplicit === 'boolean'
        ? rawExplicit
        : typeof rawExplicit === 'string' && ['true', '1'].includes(rawExplicit.trim().toLowerCase())
          ? true
          : typeof rawExplicit === 'string' &&
              ['false', '0'].includes(rawExplicit.trim().toLowerCase())
            ? false
            : undefined;
    const isJestRuntime = process.env.JEST_WORKER_ID !== undefined;
    this.enabled =
      explicitEnabled !== undefined
        ? explicitEnabled
        : nodeEnv !== 'test' && !isJestRuntime;
    this.outboxIntervalMs = this.configService.get<number>('OUTBOX_POLL_INTERVAL_MS', 30_000);
    this.announcementIntervalMs = this.configService.get<number>(
      'ANNOUNCEMENT_POLL_INTERVAL_MS',
      60_000,
    );
    this.reminderIntervalMs = this.configService.get<number>(
      'DEADLINE_REMINDER_POLL_INTERVAL_MS',
      3_600_000,
    );
    this.reminderWindowHours = this.configService.get<number>(
      'DEADLINE_REMINDER_WINDOW_HOURS',
      72,
    );
  }

  onModuleInit(): void {
    if (!this.enabled) {
      return;
    }

    this.outboxTimer = setInterval(() => {
      void this.runOutboxCycle();
    }, this.outboxIntervalMs);
    this.outboxTimer.unref();

    this.announcementTimer = setInterval(() => {
      void this.runScheduledAnnouncementsCycle();
    }, this.announcementIntervalMs);
    this.announcementTimer.unref();

    this.reminderTimer = setInterval(() => {
      void this.runDeadlineRemindersCycle();
    }, this.reminderIntervalMs);
    this.reminderTimer.unref();

    // Catch up any pending jobs immediately after application restart without blocking startup
    const startupCatchup = setTimeout(() => {
      void this.runStartupCatchup();
    }, 100);
    startupCatchup.unref();

    this.logger.log(
      `Notification schedulers started (outbox=${this.outboxIntervalMs}ms, announcements=${this.announcementIntervalMs}ms, reminders=${this.reminderIntervalMs}ms, reminderWindow=${this.reminderWindowHours}h)`,
    );
  }

  onModuleDestroy(): void {
    if (this.outboxTimer) {
      clearInterval(this.outboxTimer);
      this.outboxTimer = undefined;
    }
    if (this.announcementTimer) {
      clearInterval(this.announcementTimer);
      this.announcementTimer = undefined;
    }
    if (this.reminderTimer) {
      clearInterval(this.reminderTimer);
      this.reminderTimer = undefined;
    }
  }

  getSchedulerStatus() {
    return {
      enabled: this.enabled,
      outboxIntervalMs: this.outboxIntervalMs,
      announcementIntervalMs: this.announcementIntervalMs,
      reminderIntervalMs: this.reminderIntervalMs,
      reminderWindowHours: this.reminderWindowHours,
      timersActive: Boolean(this.outboxTimer && this.announcementTimer && this.reminderTimer),
    };
  }

  async runStartupCatchup(now: Date = new Date()): Promise<void> {
    await this.runScheduledAnnouncementsCycle(now);
    await this.runOutboxCycle(now);
    await this.runDeadlineRemindersCycle(now);
  }

  async runOutboxCycle(now: Date = new Date()) {
    if (this.outboxBusy) {
      return { skipped: true, processed: 0, sent: 0, failed: 0 };
    }
    this.outboxBusy = true;
    try {
      const summary = await this.outboxService.processPendingEmails(undefined, 50, now);
      return { skipped: false, ...summary };
    } catch (error) {
      this.logger.error(
        `Outbox retry scheduler error: ${error instanceof Error ? error.message : 'Unknown error'}`,
      );
      return { skipped: false, processed: 0, sent: 0, failed: 0 };
    } finally {
      this.outboxBusy = false;
    }
  }

  async runScheduledAnnouncementsCycle(now: Date = new Date()) {
    if (this.announcementsBusy) {
      return {
        skipped: true,
        expiredArchivedCount: 0,
        publishedCount: 0,
        notificationIds: [] as string[],
      };
    }
    this.announcementsBusy = true;
    try {
      const summary = await this.announcementsService.publishDueScheduledAnnouncements(now, 50);
      return { skipped: false, ...summary };
    } catch (error) {
      this.logger.error(
        `Scheduled announcement publisher error: ${error instanceof Error ? error.message : 'Unknown error'}`,
      );
      return {
        skipped: false,
        expiredArchivedCount: 0,
        publishedCount: 0,
        notificationIds: [] as string[],
      };
    } finally {
      this.announcementsBusy = false;
    }
  }

  async runDeadlineRemindersCycle(now: Date = new Date()) {
    if (this.remindersBusy) {
      return {
        skipped: true,
        institutionsChecked: 0,
        semestersProcessed: 0,
        notificationsCreated: 0,
        recipientsNotified: 0,
      };
    }
    this.remindersBusy = true;
    try {
      const summary = await this.dispatcherService.dispatchDeadlineRemindersForAllInstitutions(
        this.reminderWindowHours,
        now,
      );
      return { skipped: false, ...summary };
    } catch (error) {
      this.logger.error(
        `Deadline reminder scheduler error: ${error instanceof Error ? error.message : 'Unknown error'}`,
      );
      return {
        skipped: false,
        institutionsChecked: 0,
        semestersProcessed: 0,
        notificationsCreated: 0,
        recipientsNotified: 0,
      };
    } finally {
      this.remindersBusy = false;
    }
  }
}

