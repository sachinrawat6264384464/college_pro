import { Global, Module } from '@nestjs/common';
import { AuthorizationModule } from '../authorization/authorization.module';
import { AnnouncementsController } from './announcements.controller';
import { AnnouncementsService } from './announcements.service';
import { NotificationDispatcherService } from './notification-dispatcher.service';
import { NotificationOutboxService } from './notification-outbox.service';
import { NotificationSchedulerService } from './notification-scheduler.service';
import { NotificationsController } from './notifications.controller';
import { NotificationsService } from './notifications.service';

@Global()
@Module({
  imports: [AuthorizationModule],
  controllers: [NotificationsController, AnnouncementsController],
  providers: [
    NotificationOutboxService,
    NotificationDispatcherService,
    NotificationSchedulerService,
    NotificationsService,
    AnnouncementsService,
  ],
  exports: [
    NotificationDispatcherService,
    NotificationOutboxService,
    NotificationSchedulerService,
  ],
})
export class NotificationsModule {}
