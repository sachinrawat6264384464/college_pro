import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
  Req,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { RoleCode } from '@cms/shared';
import type { Request } from 'express';
import {
  AuthenticatedUser,
  CurrentUser,
  RequirePermissions,
  Roles,
} from '../../core/auth/auth-context.interface';
import { extractRequestClientMeta } from '../../core/http/request-meta.util';
import { PermissionCode } from '../authorization/rbac-policy';
import {
  DispatchDeadlineRemindersDto,
  NotificationsQueryDto,
  UpdateNotificationPreferencesDto,
} from './dto/notifications.dto';
import { NotificationsService } from './notifications.service';

@ApiTags('Notifications & Preferences')
@ApiBearerAuth()
@Controller()
export class NotificationsController {
  constructor(private readonly notificationsService: NotificationsService) {}

  @Get('notifications')
  @ApiOperation({ summary: 'List authenticated user notifications with pagination and filters' })
  async listMyNotifications(
    @CurrentUser() actor: AuthenticatedUser,
    @Query() query: NotificationsQueryDto,
  ) {
    const res = await this.notificationsService.listMyNotifications(actor, query);
    return { success: true, data: res.items, meta: res.meta };
  }

  @Get('notifications/unread-count')
  @ApiOperation({ summary: 'Get unread notification count for authenticated user' })
  async getUnreadCount(@CurrentUser() actor: AuthenticatedUser) {
    return this.notificationsService.getUnreadCount(actor);
  }

  @Patch('notifications/read-all')
  @ApiOperation({ summary: 'Mark all unread notifications as read for authenticated user' })
  async markAllAsRead(@CurrentUser() actor: AuthenticatedUser) {
    return this.notificationsService.markAllAsRead(actor);
  }

  @Patch('notifications/:id/read')
  @ApiOperation({ summary: 'Mark a single own notification as read' })
  async markAsRead(
    @CurrentUser() actor: AuthenticatedUser,
    @Param('id', new ParseUUIDPipe()) id: string,
  ) {
    return this.notificationsService.markAsRead(actor, id);
  }

  @Delete('notifications/:id')
  @ApiOperation({ summary: 'Soft-delete or archive a single own notification' })
  async deleteMyNotification(
    @CurrentUser() actor: AuthenticatedUser,
    @Param('id', new ParseUUIDPipe()) id: string,
  ) {
    return this.notificationsService.deleteMyNotification(actor, id);
  }

  @Get('notification-preferences/me')
  @ApiOperation({ summary: 'Get authenticated user notification preferences' })
  async getMyPreferences(@CurrentUser() actor: AuthenticatedUser) {
    return this.notificationsService.getMyPreferences(actor);
  }

  @Patch('notification-preferences/me')
  @ApiOperation({ summary: 'Update authenticated user own notification preferences' })
  async updateMyPreferences(
    @CurrentUser() actor: AuthenticatedUser,
    @Body() dto: UpdateNotificationPreferencesDto,
    @Req() req: Request,
  ) {
    return this.notificationsService.updateMyPreferences(actor, dto, extractRequestClientMeta(req));
  }

  @Post('notifications/deadline-reminders')
  @Roles(RoleCode.SUPER_ADMIN, RoleCode.COLLEGE_ADMIN)
  @RequirePermissions(PermissionCode.ACADEMIC_MANAGE)
  @ApiOperation({ summary: 'Dispatch upcoming semester submission deadline reminders idempotently' })
  async dispatchDeadlineReminders(
    @CurrentUser() actor: AuthenticatedUser,
    @Body() dto: DispatchDeadlineRemindersDto,
  ) {
    return this.notificationsService.dispatchDeadlineReminders(actor, dto.withinHours);
  }
}
