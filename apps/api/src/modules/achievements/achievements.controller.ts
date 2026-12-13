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
import { AchievementsService } from './achievements.service';
import {
  AchievementCatalogQueryDto,
  CategoryQueryDto,
  CreateAchievementCatalogDto,
  CreateAchievementCategoryDto,
  CreateSubmissionDto,
  SubmissionQueryDto,
  UpdateAchievementCategoryDto,
  UpdateSubmissionDto,
} from './dto/achievements.dto';

@ApiTags('Achievements')
@ApiBearerAuth()
@Controller()
export class AchievementsController {
  constructor(private readonly achievementsService: AchievementsService) {}

  // ============================================================================
  // ACHIEVEMENT CATEGORIES
  // ============================================================================

  @Get('achievement-categories')
  @RequirePermissions(PermissionCode.ACADEMIC_READ)
  @ApiOperation({ summary: 'List achievement categories' })
  async listCategories(
    @CurrentUser() user: AuthenticatedUser,
    @Query() query: CategoryQueryDto,
  ) {
    const res = await this.achievementsService.listCategories(user.institutionId, query);
    return { success: true, data: res.items, meta: res.meta };
  }

  @Post('achievement-categories')
  @Roles(RoleCode.SUPER_ADMIN, RoleCode.COLLEGE_ADMIN)
  @RequirePermissions(PermissionCode.ACADEMIC_MANAGE)
  @ApiOperation({ summary: 'Create an achievement category' })
  async createCategory(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: CreateAchievementCategoryDto,
    @Req() req: Request,
  ) {
    return this.achievementsService.createCategory(user, dto, extractRequestClientMeta(req));
  }

  @Patch('achievement-categories/:id')
  @Roles(RoleCode.SUPER_ADMIN, RoleCode.COLLEGE_ADMIN)
  @RequirePermissions(PermissionCode.ACADEMIC_MANAGE)
  @ApiOperation({ summary: 'Update an achievement category' })
  async updateCategory(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() dto: UpdateAchievementCategoryDto,
    @Req() req: Request,
  ) {
    return this.achievementsService.updateCategory(user, id, dto, extractRequestClientMeta(req));
  }

  @Delete('achievement-categories/:id')
  @Roles(RoleCode.SUPER_ADMIN, RoleCode.COLLEGE_ADMIN)
  @RequirePermissions(PermissionCode.ACADEMIC_MANAGE)
  @ApiOperation({ summary: 'Archive an achievement category' })
  async archiveCategory(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Req() req: Request,
  ) {
    return this.achievementsService.archiveCategory(user, id, extractRequestClientMeta(req));
  }

  // ============================================================================
  // ACHIEVEMENTS CATALOG
  // ============================================================================

  @Get('achievements')
  @RequirePermissions(PermissionCode.ACHIEVEMENTS_READ)
  @ApiOperation({ summary: 'List institutional achievement catalog events' })
  async listAchievements(
    @CurrentUser() user: AuthenticatedUser,
    @Query() query: AchievementCatalogQueryDto,
  ) {
    const res = await this.achievementsService.listAchievements(user.institutionId, query);
    return { success: true, data: res.items, meta: res.meta };
  }

  @Post('achievements')
  @Roles(RoleCode.SUPER_ADMIN, RoleCode.COLLEGE_ADMIN)
  @RequirePermissions(PermissionCode.ACADEMIC_MANAGE)
  @ApiOperation({ summary: 'Create an institutional achievement catalog event' })
  async createAchievement(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: CreateAchievementCatalogDto,
    @Req() req: Request,
  ) {
    return this.achievementsService.createAchievement(user, dto, extractRequestClientMeta(req));
  }

  // ============================================================================
  // ACHIEVEMENT SUBMISSIONS
  // ============================================================================

  @Get('submissions/my')
  @UseGuards(ScopeGuard)
  @Roles(RoleCode.STUDENT)
  @RequirePermissions(PermissionCode.ACHIEVEMENTS_READ)
  @CheckScope({ accessType: 'READ', allowSelfStudent: true, selfOnlyRoute: true })
  @ApiOperation({ summary: 'List authenticated student own achievement submissions' })
  async listMySubmissions(
    @CurrentUser() user: AuthenticatedUser,
    @Query() query: SubmissionQueryDto,
  ) {
    const res = await this.achievementsService.listMySubmissions(user, query);
    return { success: true, data: res.items, meta: res.meta };
  }

  @Get('submissions')
  @UseGuards(ScopeGuard)
  @Roles(
    RoleCode.SUPER_ADMIN,
    RoleCode.COLLEGE_ADMIN,
    RoleCode.HOD,
    RoleCode.DEPARTMENT_COORDINATOR,
    RoleCode.FACULTY,
    RoleCode.AUDITOR,
  )
  @RequirePermissions(PermissionCode.ACHIEVEMENTS_READ)
  @CheckScope({
    accessType: 'READ',
    allowHodRead: true,
    allowCoordinatorRead: true,
    allowFacultyRead: true,
    allowNarrowedParentList: true,
  })
  @ApiOperation({ summary: 'List achievement submissions within authorized institutional/department/section scope' })
  async listSubmissions(
    @CurrentScope() scope: ResolvedAccessScope,
    @Query() query: SubmissionQueryDto,
  ) {
    const res = await this.achievementsService.listSubmissions(scope, query);
    return { success: true, data: res.items, meta: res.meta };
  }

  @Post('submissions')
  @UseGuards(ScopeGuard)
  @Roles(RoleCode.STUDENT)
  @RequirePermissions(PermissionCode.ACHIEVEMENTS_SUBMIT)
  @CheckScope({ accessType: 'WRITE', allowSelfStudent: true, selfOnlyRoute: true })
  @ApiOperation({ summary: 'Create a student achievement submission (DRAFT or direct submit)' })
  async createSubmission(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: CreateSubmissionDto,
    @Req() req: Request,
  ) {
    return this.achievementsService.createSubmission(user, dto, extractRequestClientMeta(req));
  }

  @Get('submissions/:id')
  @UseGuards(ScopeGuard)
  @RequirePermissions(PermissionCode.ACHIEVEMENTS_READ)
  @CheckScope({
    accessType: 'READ',
    allowSelfStudent: true,
    allowHodRead: true,
    allowCoordinatorRead: true,
    allowFacultyRead: true,
    paramMap: { submissionId: 'id' },
  })
  @ApiOperation({ summary: 'Get achievement submission details, certificates metadata, and timeline' })
  async getSubmission(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', new ParseUUIDPipe()) id: string,
  ) {
    return this.achievementsService.getSubmissionById(user.institutionId, id);
  }

  @Get('submissions/:id/history')
  @UseGuards(ScopeGuard)
  @RequirePermissions(PermissionCode.ACHIEVEMENTS_READ)
  @CheckScope({
    accessType: 'READ',
    allowSelfStudent: true,
    allowHodRead: true,
    allowCoordinatorRead: true,
    allowFacultyRead: true,
    paramMap: { submissionId: 'id' },
  })
  @ApiOperation({ summary: 'Get complete status and review history for a submission' })
  async getSubmissionHistory(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', new ParseUUIDPipe()) id: string,
  ) {
    return this.achievementsService.getSubmissionHistory(user.institutionId, id);
  }

  @Patch('submissions/:id')
  @UseGuards(ScopeGuard)
  @Roles(RoleCode.STUDENT)
  @RequirePermissions(PermissionCode.ACHIEVEMENTS_SUBMIT)
  @CheckScope({
    accessType: 'WRITE',
    allowSelfStudent: true,
    paramMap: { submissionId: 'id' },
  })
  @ApiOperation({ summary: 'Update own DRAFT or CHANGES_REQUESTED submission' })
  async updateSubmission(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() dto: UpdateSubmissionDto,
    @Req() req: Request,
  ) {
    return this.achievementsService.updateSubmission(user, id, dto, extractRequestClientMeta(req));
  }

  @Post('submissions/:id/submit')
  @UseGuards(ScopeGuard)
  @Roles(RoleCode.STUDENT)
  @RequirePermissions(PermissionCode.ACHIEVEMENTS_SUBMIT)
  @CheckScope({
    accessType: 'WRITE',
    allowSelfStudent: true,
    paramMap: { submissionId: 'id' },
  })
  @ApiOperation({ summary: 'Submit or resubmit a DRAFT / CHANGES_REQUESTED achievement' })
  async submitSubmission(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Req() req: Request,
  ) {
    return this.achievementsService.submitSubmission(user, id, extractRequestClientMeta(req));
  }

  @Delete('submissions/:id')
  @UseGuards(ScopeGuard)
  @Roles(RoleCode.STUDENT)
  @RequirePermissions(PermissionCode.ACHIEVEMENTS_SUBMIT)
  @CheckScope({
    accessType: 'WRITE',
    allowSelfStudent: true,
    paramMap: { submissionId: 'id' },
  })
  @ApiOperation({ summary: 'Soft-delete own DRAFT submission' })
  async deleteDraftSubmission(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Req() req: Request,
  ) {
    return this.achievementsService.deleteDraftSubmission(
      user,
      id,
      extractRequestClientMeta(req),
    );
  }
}
