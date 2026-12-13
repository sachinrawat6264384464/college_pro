import {
  Body,
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
  Req,
  UseGuards,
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
import type { ResolvedAccessScope } from '../authorization/authorization.types';
import { CheckScope, CurrentScope } from '../authorization/decorators/scope.decorator';
import { ScopeGuard } from '../authorization/guards/scope.guard';
import { PermissionCode } from '../authorization/rbac-policy';
import { AnnouncementsService } from './announcements.service';
import {
  AnnouncementQueryDto,
  CreateAnnouncementDto,
  PublishAnnouncementDto,
  UpdateAnnouncementDto,
} from './dto/notifications.dto';

@ApiTags('Announcements')
@ApiBearerAuth()
@Controller('announcements')
export class AnnouncementsController {
  constructor(private readonly announcementsService: AnnouncementsService) {}

  @Post()
  @UseGuards(ScopeGuard)
  @Roles(RoleCode.SUPER_ADMIN, RoleCode.COLLEGE_ADMIN, RoleCode.HOD)
  @RequirePermissions(PermissionCode.ANNOUNCEMENTS_MANAGE)
  @CheckScope({ accessType: 'READ', allowHodRead: true, allowCoordinatorRead: false, allowFacultyRead: false })
  @ApiOperation({ summary: 'Create an institutional (Admin) or department-scoped (HOD) announcement' })
  async create(
    @CurrentUser() actor: AuthenticatedUser,
    @CurrentScope() scope: ResolvedAccessScope,
    @Body() dto: CreateAnnouncementDto,
    @Req() req: Request,
  ) {
    return this.announcementsService.create(actor, scope, dto, extractRequestClientMeta(req));
  }

  @Patch(':id')
  @UseGuards(ScopeGuard)
  @Roles(RoleCode.SUPER_ADMIN, RoleCode.COLLEGE_ADMIN, RoleCode.HOD)
  @RequirePermissions(PermissionCode.ANNOUNCEMENTS_MANAGE)
  @CheckScope({ accessType: 'READ', allowHodRead: true, allowCoordinatorRead: false, allowFacultyRead: false })
  @ApiOperation({ summary: 'Edit a DRAFT or SCHEDULED announcement within authorized scope' })
  async update(
    @CurrentUser() actor: AuthenticatedUser,
    @CurrentScope() scope: ResolvedAccessScope,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() dto: UpdateAnnouncementDto,
    @Req() req: Request,
  ) {
    return this.announcementsService.update(actor, scope, id, dto, extractRequestClientMeta(req));
  }

  @Post(':id/publish')
  @UseGuards(ScopeGuard)
  @Roles(RoleCode.SUPER_ADMIN, RoleCode.COLLEGE_ADMIN, RoleCode.HOD)
  @RequirePermissions(PermissionCode.ANNOUNCEMENTS_MANAGE)
  @CheckScope({ accessType: 'READ', allowHodRead: true, allowCoordinatorRead: false, allowFacultyRead: false })
  @ApiOperation({ summary: 'Publish immediately or schedule an announcement' })
  async publish(
    @CurrentUser() actor: AuthenticatedUser,
    @CurrentScope() scope: ResolvedAccessScope,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() dto: PublishAnnouncementDto,
    @Req() req: Request,
  ) {
    return this.announcementsService.publish(actor, scope, id, dto, extractRequestClientMeta(req));
  }

  @Post(':id/archive')
  @UseGuards(ScopeGuard)
  @Roles(RoleCode.SUPER_ADMIN, RoleCode.COLLEGE_ADMIN, RoleCode.HOD)
  @RequirePermissions(PermissionCode.ANNOUNCEMENTS_MANAGE)
  @CheckScope({ accessType: 'READ', allowHodRead: true, allowCoordinatorRead: false, allowFacultyRead: false })
  @ApiOperation({ summary: 'Archive an announcement non-destructively' })
  async archive(
    @CurrentUser() actor: AuthenticatedUser,
    @CurrentScope() scope: ResolvedAccessScope,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Req() req: Request,
  ) {
    return this.announcementsService.archive(actor, scope, id, extractRequestClientMeta(req));
  }

  @Get()
  @UseGuards(ScopeGuard)
  @RequirePermissions(PermissionCode.ANNOUNCEMENTS_READ)
  @CheckScope({
    accessType: 'READ',
    allowSelfStudent: true,
    selfOnlyRoute: true,
    allowHodRead: true,
    allowCoordinatorRead: true,
    allowFacultyRead: true,
    allowAuditorRead: true,
  })
  @ApiOperation({ summary: 'List announcements visible to the authenticated user (or management view)' })
  async list(
    @CurrentUser() actor: AuthenticatedUser,
    @CurrentScope() scope: ResolvedAccessScope,
    @Query() query: AnnouncementQueryDto,
  ) {
    const res = await this.announcementsService.list(actor, scope, query);
    return { success: true, data: res.items, meta: res.meta };
  }

  @Get(':id')
  @UseGuards(ScopeGuard)
  @RequirePermissions(PermissionCode.ANNOUNCEMENTS_READ)
  @CheckScope({
    accessType: 'READ',
    allowSelfStudent: true,
    selfOnlyRoute: true,
    allowHodRead: true,
    allowCoordinatorRead: true,
    allowFacultyRead: true,
    allowAuditorRead: true,
  })
  @ApiOperation({ summary: 'Get announcement detail with server-side audience isolation' })
  async getById(
    @CurrentUser() actor: AuthenticatedUser,
    @CurrentScope() scope: ResolvedAccessScope,
    @Param('id', new ParseUUIDPipe()) id: string,
  ) {
    return this.announcementsService.getById(actor, scope, id);
  }

  @Post(':id/read')
  @UseGuards(ScopeGuard)
  @RequirePermissions(PermissionCode.ANNOUNCEMENTS_READ)
  @CheckScope({
    accessType: 'READ',
    allowSelfStudent: true,
    selfOnlyRoute: true,
    allowHodRead: true,
    allowCoordinatorRead: true,
    allowFacultyRead: true,
    allowAuditorRead: true,
  })
  @ApiOperation({ summary: 'Mark a visible announcement as read by the authenticated user' })
  async markAsRead(
    @CurrentUser() actor: AuthenticatedUser,
    @CurrentScope() scope: ResolvedAccessScope,
    @Param('id', new ParseUUIDPipe()) id: string,
  ) {
    return this.announcementsService.markAsRead(actor, scope, id);
  }
}
