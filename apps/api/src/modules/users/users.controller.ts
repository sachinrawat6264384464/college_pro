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
import {
  AuthenticatedUser,
  CurrentUser,
  RequirePermissions,
  Roles,
} from '../../core/auth/auth-context.interface';
import type { Request } from 'express';
import type { RequestClientMeta } from '../auth/auth.types';
import { PermissionCode } from '../authorization/rbac-policy';
import {
  AdminResetUserPasswordDto,
  AssignUserRolesDto,
  CreateUserDto,
  UpdateUserDto,
  UpdateUserStatusDto,
  UserQueryDto,
} from './dto/users.dto';
import { UsersService } from './users.service';

@ApiTags('Users')
@ApiBearerAuth()
@Controller('users')
export class UsersController {
  constructor(private readonly usersService: UsersService) {}

  @Get()
  @Roles(RoleCode.SUPER_ADMIN, RoleCode.COLLEGE_ADMIN, RoleCode.AUDITOR)
  @RequirePermissions(PermissionCode.USERS_READ)
  @ApiOperation({ summary: 'List institution users with pagination, search, and filters' })
  async list(@CurrentUser() user: AuthenticatedUser, @Query() query: UserQueryDto) {
    const result = await this.usersService.list(user.institutionId, query);
    return {
      success: true,
      data: result.items,
      meta: result.meta,
    };
  }

  @Get(':id')
  @Roles(RoleCode.SUPER_ADMIN, RoleCode.COLLEGE_ADMIN, RoleCode.AUDITOR)
  @RequirePermissions(PermissionCode.USERS_READ)
  @ApiOperation({ summary: 'Get user details by ID' })
  async findOne(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', new ParseUUIDPipe()) id: string,
  ) {
    return this.usersService.findById(user.institutionId, id);
  }

  @Post()
  @Roles(RoleCode.SUPER_ADMIN, RoleCode.COLLEGE_ADMIN)
  @RequirePermissions(PermissionCode.USERS_MANAGE)
  @ApiOperation({ summary: 'Create a new user account with assigned roles' })
  async create(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: CreateUserDto,
    @Req() req: Request,
  ) {
    return this.usersService.create(user, dto, this.extractClientMeta(req));
  }

  @Patch(':id')
  @Roles(RoleCode.SUPER_ADMIN, RoleCode.COLLEGE_ADMIN)
  @RequirePermissions(PermissionCode.USERS_MANAGE)
  @ApiOperation({ summary: 'Update user profile fields' })
  async update(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() dto: UpdateUserDto,
    @Req() req: Request,
  ) {
    return this.usersService.update(user, id, dto, this.extractClientMeta(req));
  }

  @Patch(':id/roles')
  @Roles(RoleCode.SUPER_ADMIN, RoleCode.COLLEGE_ADMIN)
  @RequirePermissions(PermissionCode.USERS_MANAGE)
  @ApiOperation({ summary: 'Replace assigned roles for a user' })
  async assignRoles(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() dto: AssignUserRolesDto,
    @Req() req: Request,
  ) {
    return this.usersService.assignRoles(user, id, dto, this.extractClientMeta(req));
  }

  @Patch(':id/status')
  @Roles(RoleCode.SUPER_ADMIN, RoleCode.COLLEGE_ADMIN)
  @RequirePermissions(PermissionCode.USERS_MANAGE)
  @ApiOperation({ summary: 'Activate or deactivate a user account (revokes active sessions)' })
  async updateStatus(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() dto: UpdateUserStatusDto,
    @Req() req: Request,
  ) {
    return this.usersService.updateStatus(user, id, dto, this.extractClientMeta(req));
  }

  @Post(':id/reset-password')
  @Roles(RoleCode.SUPER_ADMIN, RoleCode.COLLEGE_ADMIN)
  @RequirePermissions(PermissionCode.USERS_MANAGE)
  @ApiOperation({ summary: 'Admin-initiated password reset via email link or temporary password' })
  async resetPassword(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() dto: AdminResetUserPasswordDto,
    @Req() req: Request,
  ) {
    return this.usersService.initiatePasswordReset(user, id, dto, this.extractClientMeta(req));
  }

  @Delete(':id')
  @Roles(RoleCode.SUPER_ADMIN, RoleCode.COLLEGE_ADMIN)
  @RequirePermissions(PermissionCode.USERS_MANAGE)
  @ApiOperation({ summary: 'Soft-delete / archive a user account' })
  async remove(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Req() req: Request,
  ) {
    return this.usersService.softDelete(user, id, this.extractClientMeta(req));
  }

  private extractClientMeta(req: Request): RequestClientMeta {
    const requestIdHeader = req.headers['x-request-id'];
    const userAgentHeader = req.headers['user-agent'];
    return {
      ipAddress: req.ip ?? null,
      userAgent: typeof userAgentHeader === 'string' ? userAgentHeader : null,
      requestId: typeof requestIdHeader === 'string' ? requestIdHeader : null,
    };
  }
}
