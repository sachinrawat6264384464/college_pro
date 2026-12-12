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
import { PaginationQueryDto } from '../../core/dto/pagination-query.dto';
import { extractRequestClientMeta } from '../../core/http/request-meta.util';
import type { ResolvedAccessScope } from '../authorization/authorization.types';
import { CheckScope, CurrentScope } from '../authorization/decorators/scope.decorator';
import { ScopeGuard } from '../authorization/guards/scope.guard';
import { PermissionCode } from '../authorization/rbac-policy';
import { CoordinatorsService } from './coordinators.service';
import {
  CoordinatorAssignmentQueryDto,
  CreateCoordinatorAssignmentDto,
} from './dto/coordinators.dto';

@ApiTags('Coordinators')
@ApiBearerAuth()
@Controller('coordinators')
export class CoordinatorsController {
  constructor(private readonly coordinatorsService: CoordinatorsService) {}

  @Get('assignments')
  @UseGuards(ScopeGuard)
  @Roles(
    RoleCode.SUPER_ADMIN,
    RoleCode.COLLEGE_ADMIN,
    RoleCode.HOD,
    RoleCode.DEPARTMENT_COORDINATOR,
    RoleCode.AUDITOR,
  )
  @RequirePermissions(PermissionCode.COORDINATORS_READ)
  @CheckScope({
    accessType: 'READ',
    allowHodRead: true,
    allowCoordinatorRead: true,
    allowNarrowedParentList: true,
  })
  @ApiOperation({ summary: 'List coordinator assignments (scoped for HOD and Coordinator)' })
  async listAssignments(
    @CurrentUser() user: AuthenticatedUser,
    @CurrentScope() scope: ResolvedAccessScope,
    @Query() query: CoordinatorAssignmentQueryDto,
  ) {
    const res = await this.coordinatorsService.listAssignments(user, scope, query);
    return { success: true, data: res.items, meta: res.meta };
  }

  @Post('assignments')
  @Roles(RoleCode.SUPER_ADMIN, RoleCode.COLLEGE_ADMIN)
  @RequirePermissions(PermissionCode.COORDINATORS_MANAGE)
  @ApiOperation({ summary: 'Assign a coordinator to a department/branch/year/section scope' })
  async createAssignment(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: CreateCoordinatorAssignmentDto,
    @Req() req: Request,
  ) {
    return this.coordinatorsService.createAssignment(user, dto, extractRequestClientMeta(req));
  }

  @Patch('assignments/:id/deactivate')
  @Roles(RoleCode.SUPER_ADMIN, RoleCode.COLLEGE_ADMIN)
  @RequirePermissions(PermissionCode.COORDINATORS_MANAGE)
  @ApiOperation({ summary: 'Deactivate a coordinator assignment while preserving history' })
  async deactivateAssignment(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Req() req: Request,
  ) {
    return this.coordinatorsService.deactivateAssignment(user, id, extractRequestClientMeta(req));
  }

  @Get('my-students')
  @UseGuards(ScopeGuard)
  @Roles(RoleCode.DEPARTMENT_COORDINATOR)
  @RequirePermissions(PermissionCode.STUDENTS_READ)
  @CheckScope({
    accessType: 'READ',
    allowCoordinatorRead: true,
    allowHodRead: false,
    allowFacultyRead: false,
  })
  @ApiOperation({ summary: 'List active students strictly within the coordinator assigned scope' })
  async myStudents(
    @CurrentScope() scope: ResolvedAccessScope,
    @Query() query: PaginationQueryDto,
  ) {
    const res = await this.coordinatorsService.getMyAssignedStudents(scope, query);
    return { success: true, data: res.items, meta: res.meta };
  }

  @Get('workload')
  @UseGuards(ScopeGuard)
  @Roles(RoleCode.SUPER_ADMIN, RoleCode.COLLEGE_ADMIN, RoleCode.HOD, RoleCode.AUDITOR)
  @RequirePermissions(PermissionCode.COORDINATORS_READ)
  @CheckScope({
    accessType: 'READ',
    allowHodRead: true,
    allowCoordinatorRead: false,
  })
  @ApiOperation({ summary: 'Coordinator workload & review activity summary' })
  async workload(
    @CurrentUser() user: AuthenticatedUser,
    @CurrentScope() scope: ResolvedAccessScope,
    @Query('departmentId') departmentId?: string,
  ) {
    return this.coordinatorsService.getWorkloadReport(user, scope, departmentId);
  }
}
