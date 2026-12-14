import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Post,
  Query,
  Req,
  Res,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiProduces, ApiTags } from '@nestjs/swagger';
import { RoleCode } from '@cms/shared';
import type { Request, Response } from 'express';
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
import {
  ExportHistoryQueryDto,
  ExportReportDto,
  ReportFilterQueryDto,
} from './dto/reports.dto';
import { ReportsService } from './reports.service';

const REPORTS_READ_ROLES = [
  RoleCode.SUPER_ADMIN,
  RoleCode.COLLEGE_ADMIN,
  RoleCode.HOD,
  RoleCode.DEPARTMENT_COORDINATOR,
  RoleCode.AUDITOR,
] as const;

const REPORTS_EXPORT_ROLES = [
  RoleCode.SUPER_ADMIN,
  RoleCode.COLLEGE_ADMIN,
  RoleCode.HOD,
  RoleCode.DEPARTMENT_COORDINATOR,
] as const;

@ApiTags('Reports')
@ApiBearerAuth()
@Controller('reports')
@UseGuards(ScopeGuard)
export class ReportsController {
  constructor(private readonly reportsService: ReportsService) {}

  @Get('departments')
  @Roles(...REPORTS_READ_ROLES)
  @RequirePermissions(PermissionCode.REPORTS_READ)
  @CheckScope({
    accessType: 'READ',
    allowHodRead: true,
    allowCoordinatorRead: true,
    allowAuditorRead: true,
    allowFacultyRead: false,
    allowNarrowedParentList: true,
  })
  @ApiOperation({ summary: 'Department-wise achievements & participation summary report' })
  async departments(
    @CurrentScope() scope: ResolvedAccessScope,
    @Query() query: ReportFilterQueryDto,
  ) {
    const res = await this.reportsService.getDepartmentReport(scope, query);
    return { success: true, data: { items: res.items, summary: res.summary }, meta: res.meta };
  }

  @Get('students')
  @Roles(...REPORTS_READ_ROLES)
  @RequirePermissions(PermissionCode.REPORTS_READ)
  @CheckScope({
    accessType: 'READ',
    allowHodRead: true,
    allowCoordinatorRead: true,
    allowAuditorRead: true,
    allowFacultyRead: false,
    allowNarrowedParentList: true,
  })
  @ApiOperation({ summary: 'Student-wise achievement count & approved points report' })
  async students(
    @CurrentScope() scope: ResolvedAccessScope,
    @Query() query: ReportFilterQueryDto,
  ) {
    const res = await this.reportsService.getStudentReport(scope, query);
    return { success: true, data: { items: res.items, summary: res.summary }, meta: res.meta };
  }

  @Get('semesters')
  @Roles(...REPORTS_READ_ROLES)
  @RequirePermissions(PermissionCode.REPORTS_READ)
  @CheckScope({
    accessType: 'READ',
    allowHodRead: true,
    allowCoordinatorRead: true,
    allowAuditorRead: true,
    allowFacultyRead: false,
    allowNarrowedParentList: true,
  })
  @ApiOperation({ summary: 'Semester-wise deadline compliance & submission report' })
  async semesters(
    @CurrentScope() scope: ResolvedAccessScope,
    @Query() query: ReportFilterQueryDto,
  ) {
    const res = await this.reportsService.getSemesterReport(scope, query);
    return { success: true, data: { items: res.items, summary: res.summary }, meta: res.meta };
  }

  @Get('sections')
  @Roles(...REPORTS_READ_ROLES)
  @RequirePermissions(PermissionCode.REPORTS_READ)
  @CheckScope({
    accessType: 'READ',
    allowHodRead: true,
    allowCoordinatorRead: true,
    allowAuditorRead: true,
    allowFacultyRead: false,
    allowNarrowedParentList: true,
  })
  @ApiOperation({ summary: 'Section-wise student participation report' })
  async sections(
    @CurrentScope() scope: ResolvedAccessScope,
    @Query() query: ReportFilterQueryDto,
  ) {
    const res = await this.reportsService.getSectionReport(scope, query);
    return { success: true, data: { items: res.items, summary: res.summary }, meta: res.meta };
  }

  @Get('categories')
  @Roles(...REPORTS_READ_ROLES)
  @RequirePermissions(PermissionCode.REPORTS_READ)
  @CheckScope({
    accessType: 'READ',
    allowHodRead: true,
    allowCoordinatorRead: true,
    allowAuditorRead: true,
    allowFacultyRead: false,
    allowNarrowedParentList: true,
  })
  @ApiOperation({ summary: 'Achievement category breakdown report' })
  async categories(
    @CurrentScope() scope: ResolvedAccessScope,
    @Query() query: ReportFilterQueryDto,
  ) {
    const res = await this.reportsService.getCategoryReport(scope, query);
    return { success: true, data: { items: res.items, summary: res.summary }, meta: res.meta };
  }

  @Get('pending-submissions')
  @Roles(...REPORTS_READ_ROLES)
  @RequirePermissions(PermissionCode.REPORTS_READ)
  @CheckScope({
    accessType: 'READ',
    allowHodRead: true,
    allowCoordinatorRead: true,
    allowAuditorRead: true,
    allowFacultyRead: false,
    allowNarrowedParentList: true,
  })
  @ApiOperation({ summary: 'Pending submissions backlog & aging report' })
  async pendingSubmissions(
    @CurrentScope() scope: ResolvedAccessScope,
    @Query() query: ReportFilterQueryDto,
  ) {
    const res = await this.reportsService.getPendingSubmissionsReport(scope, query);
    return { success: true, data: { items: res.items, summary: res.summary }, meta: res.meta };
  }

  @Get('approvals')
  @Roles(...REPORTS_READ_ROLES)
  @RequirePermissions(PermissionCode.REPORTS_READ)
  @CheckScope({
    accessType: 'READ',
    allowHodRead: true,
    allowCoordinatorRead: true,
    allowAuditorRead: true,
    allowFacultyRead: false,
    allowNarrowedParentList: true,
  })
  @ApiOperation({ summary: 'Approval decisions & override history report' })
  async approvals(
    @CurrentScope() scope: ResolvedAccessScope,
    @Query() query: ReportFilterQueryDto,
  ) {
    const res = await this.reportsService.getApprovalReport(scope, query);
    return { success: true, data: { items: res.items, summary: res.summary }, meta: res.meta };
  }

  @Get('coordinators')
  @Roles(...REPORTS_READ_ROLES)
  @RequirePermissions(PermissionCode.REPORTS_READ)
  @CheckScope({
    accessType: 'READ',
    allowHodRead: true,
    allowCoordinatorRead: true,
    allowAuditorRead: true,
    allowFacultyRead: false,
    allowNarrowedParentList: true,
  })
  @ApiOperation({ summary: 'Coordinator workload & review activity report' })
  async coordinators(
    @CurrentScope() scope: ResolvedAccessScope,
    @Query() query: ReportFilterQueryDto,
  ) {
    const res = await this.reportsService.getCoordinatorActivityReport(scope, query);
    return { success: true, data: { items: res.items, summary: res.summary }, meta: res.meta };
  }

  @Get('history')
  @Roles(...REPORTS_READ_ROLES)
  @RequirePermissions(PermissionCode.REPORTS_READ)
  @CheckScope({
    accessType: 'READ',
    allowHodRead: true,
    allowCoordinatorRead: true,
    allowAuditorRead: true,
    allowFacultyRead: false,
  })
  @ApiOperation({ summary: 'List authorized report export history logs' })
  async history(
    @CurrentUser() actor: AuthenticatedUser,
    @CurrentScope() scope: ResolvedAccessScope,
    @Query() query: ExportHistoryQueryDto,
  ) {
    const res = await this.reportsService.getExportHistory(actor, scope, query);
    return { success: true, data: res.items, meta: res.meta };
  }

  @Post('export')
  @HttpCode(HttpStatus.OK)
  @Roles(...REPORTS_EXPORT_ROLES)
  @RequirePermissions(PermissionCode.REPORTS_EXPORT)
  @CheckScope({
    accessType: 'READ',
    allowHodRead: true,
    allowCoordinatorRead: true,
    allowAuditorRead: false,
    allowFacultyRead: false,
    allowNarrowedParentList: true,
  })
  @ApiProduces(
    'text/csv',
    'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    'application/pdf',
  )
  @ApiOperation({ summary: 'Export scoped report in CSV, XLSX, or PDF format with AuditLog & ExportLog persistence' })
  async exportReport(
    @CurrentUser() actor: AuthenticatedUser,
    @CurrentScope() scope: ResolvedAccessScope,
    @Body() dto: ExportReportDto,
    @Req() req: Request,
    @Res() res: Response,
  ): Promise<void> {
    const result = await this.reportsService.exportReport(
      actor,
      scope,
      dto,
      extractRequestClientMeta(req),
    );

    res.setHeader('Content-Type', result.mimeType);
    res.setHeader('Content-Disposition', `attachment; filename="${result.filename}"`);
    res.setHeader('X-Report-Job-Id', result.reportJobId);
    res.setHeader('X-Export-Log-Id', result.exportLogId);
    res.setHeader('X-Export-Row-Count', String(result.rowCount));
    res.setHeader('Cache-Control', 'no-store');
    res.status(HttpStatus.OK).send(result.buffer);
  }
}
