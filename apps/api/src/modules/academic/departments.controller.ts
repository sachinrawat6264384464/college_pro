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
import { CheckScope } from '../authorization/decorators/scope.decorator';
import { ScopeGuard } from '../authorization/guards/scope.guard';
import { PermissionCode } from '../authorization/rbac-policy';
import { AcademicService } from './academic.service';
import {
  AssignHodDto,
  CreateDepartmentDto,
  DepartmentQueryDto,
  UpdateDepartmentDto,
} from './dto/academic.dto';

@ApiTags('Departments')
@ApiBearerAuth()
@Controller('departments')
export class DepartmentsController {
  constructor(private readonly academicService: AcademicService) {}

  @Get()
  @RequirePermissions(PermissionCode.ACADEMIC_READ)
  @ApiOperation({ summary: 'List departments in institution with pagination and filtering' })
  async list(@CurrentUser() user: AuthenticatedUser, @Query() query: DepartmentQueryDto) {
    const result = await this.academicService.listDepartments(user.institutionId, query);
    return { success: true, data: result.items, meta: result.meta };
  }

  @Get(':id')
  @UseGuards(ScopeGuard)
  @RequirePermissions(PermissionCode.ACADEMIC_READ)
  @CheckScope({
    accessType: 'READ',
    allowHodRead: true,
    allowCoordinatorRead: true,
    allowNarrowedParentList: true,
    allowFacultyRead: true,
    paramMap: { departmentId: 'id' },
  })
  @ApiOperation({ summary: 'Get department details (scoped for HOD/Coordinator/Faculty)' })
  async findOne(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', new ParseUUIDPipe()) id: string,
  ) {
    return this.academicService.getDepartmentById(user.institutionId, id);
  }

  @Get(':id/statistics')
  @UseGuards(ScopeGuard)
  @Roles(
    RoleCode.SUPER_ADMIN,
    RoleCode.COLLEGE_ADMIN,
    RoleCode.HOD,
    RoleCode.AUDITOR,
  )
  @RequirePermissions(PermissionCode.ACADEMIC_READ)
  @CheckScope({
    accessType: 'READ',
    allowHodRead: true,
    allowCoordinatorRead: false,
    allowFacultyRead: false,
    paramMap: { departmentId: 'id' },
  })
  @ApiOperation({ summary: 'Get live department metrics (Admin, assigned HOD, Auditor)' })
  async statistics(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', new ParseUUIDPipe()) id: string,
  ) {
    return this.academicService.getDepartmentStatistics(user.institutionId, id);
  }

  @Post()
  @Roles(RoleCode.SUPER_ADMIN, RoleCode.COLLEGE_ADMIN)
  @RequirePermissions(PermissionCode.ACADEMIC_MANAGE)
  @ApiOperation({ summary: 'Create a department' })
  async create(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: CreateDepartmentDto,
    @Req() req: Request,
  ) {
    return this.academicService.createDepartment(user, dto, extractRequestClientMeta(req));
  }

  @Patch(':id')
  @Roles(RoleCode.SUPER_ADMIN, RoleCode.COLLEGE_ADMIN)
  @RequirePermissions(PermissionCode.ACADEMIC_MANAGE)
  @ApiOperation({ summary: 'Update department details' })
  async update(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() dto: UpdateDepartmentDto,
    @Req() req: Request,
  ) {
    return this.academicService.updateDepartment(user, id, dto, extractRequestClientMeta(req));
  }

  @Patch(':id/hod')
  @Roles(RoleCode.SUPER_ADMIN, RoleCode.COLLEGE_ADMIN)
  @RequirePermissions(PermissionCode.ACADEMIC_MANAGE)
  @ApiOperation({ summary: 'Assign or unassign Department HOD' })
  async assignHod(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() dto: AssignHodDto,
    @Req() req: Request,
  ) {
    return this.academicService.assignHod(user, id, dto, extractRequestClientMeta(req));
  }
}
