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
import { AcademicService } from './academic.service';
import {
  AcademicListQueryDto,
  BranchQueryDto,
  CreateAcademicYearDto,
  CreateBranchDto,
  CreateCampusDto,
  CreateProgramDto,
  CreateSectionDto,
  CreateSemesterDto,
  ProgramQueryDto,
  SectionQueryDto,
  SemesterQueryDto,
  UpdateAcademicYearDto,
  UpdateBranchDto,
  UpdateCampusDto,
  UpdateProgramDto,
  UpdateSectionDto,
  UpdateSemesterPolicyDto,
} from './dto/academic.dto';

@ApiTags('Academic Structure')
@ApiBearerAuth()
@Controller()
export class AcademicController {
  constructor(private readonly academicService: AcademicService) {}

  @Get('campuses')
  @RequirePermissions(PermissionCode.ACADEMIC_READ)
  @ApiOperation({ summary: 'List institution campuses' })
  async listCampuses(@CurrentUser() user: AuthenticatedUser, @Query() query: AcademicListQueryDto) {
    const res = await this.academicService.listCampuses(user.institutionId, query);
    return { success: true, data: res.items, meta: res.meta };
  }

  @Post('campuses')
  @Roles(RoleCode.SUPER_ADMIN)
  @RequirePermissions(PermissionCode.INSTITUTION_MANAGE)
  @ApiOperation({ summary: 'Create a campus (Super Admin only)' })
  async createCampus(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: CreateCampusDto,
    @Req() req: Request,
  ) {
    return this.academicService.createCampus(user, dto, extractRequestClientMeta(req));
  }

  @Patch('campuses/:id')
  @Roles(RoleCode.SUPER_ADMIN)
  @RequirePermissions(PermissionCode.INSTITUTION_MANAGE)
  @ApiOperation({ summary: 'Update a campus (Super Admin only)' })
  async updateCampus(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() dto: UpdateCampusDto,
    @Req() req: Request,
  ) {
    return this.academicService.updateCampus(user, id, dto, extractRequestClientMeta(req));
  }

  @Delete('campuses/:id')
  @Roles(RoleCode.SUPER_ADMIN)
  @RequirePermissions(PermissionCode.INSTITUTION_MANAGE)
  @ApiOperation({ summary: 'Soft-archive a campus without active departments (Super Admin only)' })
  async archiveCampus(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Req() req: Request,
  ) {
    return this.academicService.archiveCampus(user, id, extractRequestClientMeta(req));
  }

  @Get('programs')
  @RequirePermissions(PermissionCode.ACADEMIC_READ)
  @ApiOperation({ summary: 'List programs' })
  async listPrograms(@CurrentUser() user: AuthenticatedUser, @Query() query: ProgramQueryDto) {
    const res = await this.academicService.listPrograms(user.institutionId, query);
    return { success: true, data: res.items, meta: res.meta };
  }

  @Post('programs')
  @Roles(RoleCode.SUPER_ADMIN, RoleCode.COLLEGE_ADMIN)
  @RequirePermissions(PermissionCode.ACADEMIC_MANAGE)
  @ApiOperation({ summary: 'Create a program under a department' })
  async createProgram(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: CreateProgramDto,
    @Req() req: Request,
  ) {
    return this.academicService.createProgram(user, dto, extractRequestClientMeta(req));
  }

  @Patch('programs/:id')
  @Roles(RoleCode.SUPER_ADMIN, RoleCode.COLLEGE_ADMIN)
  @RequirePermissions(PermissionCode.ACADEMIC_MANAGE)
  @ApiOperation({ summary: 'Update a program' })
  async updateProgram(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() dto: UpdateProgramDto,
    @Req() req: Request,
  ) {
    return this.academicService.updateProgram(user, id, dto, extractRequestClientMeta(req));
  }

  @Delete('programs/:id')
  @Roles(RoleCode.SUPER_ADMIN, RoleCode.COLLEGE_ADMIN)
  @RequirePermissions(PermissionCode.ACADEMIC_MANAGE)
  @ApiOperation({ summary: 'Soft-archive a program without active branches' })
  async archiveProgram(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Req() req: Request,
  ) {
    return this.academicService.archiveProgram(user, id, extractRequestClientMeta(req));
  }

  @Get('branches')
  @RequirePermissions(PermissionCode.ACADEMIC_READ)
  @ApiOperation({ summary: 'List branches / specializations' })
  async listBranches(@CurrentUser() user: AuthenticatedUser, @Query() query: BranchQueryDto) {
    const res = await this.academicService.listBranches(user.institutionId, query);
    return { success: true, data: res.items, meta: res.meta };
  }

  @Post('branches')
  @Roles(RoleCode.SUPER_ADMIN, RoleCode.COLLEGE_ADMIN)
  @RequirePermissions(PermissionCode.ACADEMIC_MANAGE)
  @ApiOperation({ summary: 'Create a branch under a program' })
  async createBranch(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: CreateBranchDto,
    @Req() req: Request,
  ) {
    return this.academicService.createBranch(user, dto, extractRequestClientMeta(req));
  }

  @Patch('branches/:id')
  @Roles(RoleCode.SUPER_ADMIN, RoleCode.COLLEGE_ADMIN)
  @RequirePermissions(PermissionCode.ACADEMIC_MANAGE)
  @ApiOperation({ summary: 'Update a branch' })
  async updateBranch(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() dto: UpdateBranchDto,
    @Req() req: Request,
  ) {
    return this.academicService.updateBranch(user, id, dto, extractRequestClientMeta(req));
  }

  @Delete('branches/:id')
  @Roles(RoleCode.SUPER_ADMIN, RoleCode.COLLEGE_ADMIN)
  @RequirePermissions(PermissionCode.ACADEMIC_MANAGE)
  @ApiOperation({ summary: 'Soft-archive a branch without dependent sections or enrollments' })
  async archiveBranch(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Req() req: Request,
  ) {
    return this.academicService.archiveBranch(user, id, extractRequestClientMeta(req));
  }

  @Get('academic-years')
  @RequirePermissions(PermissionCode.ACADEMIC_READ)
  @ApiOperation({ summary: 'List academic years' })
  async listAcademicYears(
    @CurrentUser() user: AuthenticatedUser,
    @Query() query: AcademicListQueryDto,
  ) {
    const res = await this.academicService.listAcademicYears(user.institutionId, query);
    return { success: true, data: res.items, meta: res.meta };
  }

  @Post('academic-years')
  @Roles(RoleCode.SUPER_ADMIN, RoleCode.COLLEGE_ADMIN)
  @RequirePermissions(PermissionCode.ACADEMIC_MANAGE)
  @ApiOperation({ summary: 'Create an academic year' })
  async createAcademicYear(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: CreateAcademicYearDto,
    @Req() req: Request,
  ) {
    return this.academicService.createAcademicYear(user, dto, extractRequestClientMeta(req));
  }

  @Patch('academic-years/:id')
  @Roles(RoleCode.SUPER_ADMIN, RoleCode.COLLEGE_ADMIN)
  @RequirePermissions(PermissionCode.ACADEMIC_MANAGE)
  @ApiOperation({ summary: 'Update an academic year' })
  async updateAcademicYear(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() dto: UpdateAcademicYearDto,
    @Req() req: Request,
  ) {
    return this.academicService.updateAcademicYear(user, id, dto, extractRequestClientMeta(req));
  }

  @Delete('academic-years/:id')
  @Roles(RoleCode.SUPER_ADMIN, RoleCode.COLLEGE_ADMIN)
  @RequirePermissions(PermissionCode.ACADEMIC_MANAGE)
  @ApiOperation({ summary: 'Soft-archive a non-current academic year without dependent records' })
  async archiveAcademicYear(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Req() req: Request,
  ) {
    return this.academicService.archiveAcademicYear(user, id, extractRequestClientMeta(req));
  }

  @Get('sections')
  @RequirePermissions(PermissionCode.ACADEMIC_READ)
  @ApiOperation({ summary: 'List sections' })
  async listSections(@CurrentUser() user: AuthenticatedUser, @Query() query: SectionQueryDto) {
    const res = await this.academicService.listSections(user.institutionId, query);
    return { success: true, data: res.items, meta: res.meta };
  }

  @Post('sections')
  @Roles(RoleCode.SUPER_ADMIN, RoleCode.COLLEGE_ADMIN)
  @RequirePermissions(PermissionCode.ACADEMIC_MANAGE)
  @ApiOperation({ summary: 'Create a section for a branch and academic year' })
  async createSection(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: CreateSectionDto,
    @Req() req: Request,
  ) {
    return this.academicService.createSection(user, dto, extractRequestClientMeta(req));
  }

  @Patch('sections/:id')
  @Roles(RoleCode.SUPER_ADMIN, RoleCode.COLLEGE_ADMIN)
  @RequirePermissions(PermissionCode.ACADEMIC_MANAGE)
  @ApiOperation({ summary: 'Update a section' })
  async updateSection(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() dto: UpdateSectionDto,
    @Req() req: Request,
  ) {
    return this.academicService.updateSection(user, id, dto, extractRequestClientMeta(req));
  }

  @Delete('sections/:id')
  @Roles(RoleCode.SUPER_ADMIN, RoleCode.COLLEGE_ADMIN)
  @RequirePermissions(PermissionCode.ACADEMIC_MANAGE)
  @ApiOperation({ summary: 'Soft-archive a section without dependent enrollments or assignments' })
  async archiveSection(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Req() req: Request,
  ) {
    return this.academicService.archiveSection(user, id, extractRequestClientMeta(req));
  }

  @Get('semesters')
  @RequirePermissions(PermissionCode.ACADEMIC_READ)
  @ApiOperation({ summary: 'List semesters and submission deadlines' })
  async listSemesters(@CurrentUser() user: AuthenticatedUser, @Query() query: SemesterQueryDto) {
    const res = await this.academicService.listSemesters(user.institutionId, query);
    return { success: true, data: res.items, meta: res.meta };
  }

  @Post('semesters')
  @Roles(RoleCode.SUPER_ADMIN, RoleCode.COLLEGE_ADMIN)
  @RequirePermissions(PermissionCode.ACADEMIC_MANAGE)
  @ApiOperation({ summary: 'Create a semester with deadline and late submission policy' })
  async createSemester(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: CreateSemesterDto,
    @Req() req: Request,
  ) {
    return this.academicService.createSemester(user, dto, extractRequestClientMeta(req));
  }

  @Patch('semesters/:id/policy')
  @Roles(RoleCode.SUPER_ADMIN, RoleCode.COLLEGE_ADMIN)
  @RequirePermissions(PermissionCode.ACADEMIC_MANAGE)
  @ApiOperation({ summary: 'Update semester deadlines and late submission policy' })
  async updateSemesterPolicy(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() dto: UpdateSemesterPolicyDto,
    @Req() req: Request,
  ) {
    return this.academicService.updateSemesterPolicy(user, id, dto, extractRequestClientMeta(req));
  }

  @Patch('semesters/:id/close')
  @Roles(RoleCode.SUPER_ADMIN, RoleCode.COLLEGE_ADMIN)
  @RequirePermissions(PermissionCode.ACADEMIC_MANAGE)
  @ApiOperation({ summary: 'Close a semester (blocks subsequent achievement submissions)' })
  async closeSemester(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Req() req: Request,
  ) {
    return this.academicService.closeSemester(user, id, extractRequestClientMeta(req));
  }
}
