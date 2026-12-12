import { Controller, Get, Param, ParseUUIDPipe, Query, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { RoleCode } from '@cms/shared';
import {
  AuthenticatedUser,
  CurrentUser,
  RequirePermissions,
  Roles,
} from '../../core/auth/auth-context.interface';
import { RolesGuard } from '../authorization/guards/roles.guard';
import { PermissionCode } from '../authorization/rbac-policy';
import { AuditService } from './audit.service';
import { AuditLogQueryDto, SecurityEventQueryDto } from './dto/audit-log-query.dto';

@ApiTags('Audit')
@ApiBearerAuth()
@Controller()
@UseGuards(RolesGuard)
@Roles(RoleCode.SUPER_ADMIN, RoleCode.COLLEGE_ADMIN, RoleCode.AUDITOR)
@RequirePermissions(PermissionCode.AUDIT_READ)
export class AuditController {
  constructor(private readonly auditService: AuditService) {}

  @Get('audit-logs')
  @ApiOperation({ summary: 'List immutable audit logs for the caller institution (read-only)' })
  async listAuditLogs(
    @CurrentUser() user: AuthenticatedUser,
    @Query() query: AuditLogQueryDto,
  ) {
    const result = await this.auditService.findAuditLogs(user.institutionId, query);
    return {
      success: true,
      data: result.items,
      meta: result.meta,
    };
  }

  @Get('audit-logs/:id')
  @ApiOperation({ summary: 'Retrieve a single audit log entry by ID (read-only)' })
  async getAuditLog(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', new ParseUUIDPipe()) id: string,
  ) {
    return this.auditService.findAuditLogById(user.institutionId, id);
  }

  @Get('security-events')
  @ApiOperation({ summary: 'List security events for the caller institution (read-only)' })
  async listSecurityEvents(
    @CurrentUser() user: AuthenticatedUser,
    @Query() query: SecurityEventQueryDto,
  ) {
    const result = await this.auditService.findSecurityEvents(user.institutionId, query);
    return {
      success: true,
      data: result.items,
      meta: result.meta,
    };
  }
}
