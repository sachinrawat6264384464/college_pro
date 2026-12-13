import {
  Body,
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { RoleCode, SubmissionStatus } from '@cms/shared';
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
import {
  AdminOverrideSubmissionDto,
  ApproveSubmissionDto,
  MandatoryRemarksDecisionDto,
  ReviewQueueQueryDto,
} from './dto/reviews.dto';
import { ReviewsService } from './reviews.service';

@ApiTags('Approval Workflow & Reviews')
@ApiBearerAuth()
@Controller()
export class ReviewsController {
  constructor(private readonly reviewsService: ReviewsService) {}

  @Get('reviews/queue')
  @UseGuards(ScopeGuard)
  @Roles(
    RoleCode.SUPER_ADMIN,
    RoleCode.COLLEGE_ADMIN,
    RoleCode.HOD,
    RoleCode.DEPARTMENT_COORDINATOR,
    RoleCode.AUDITOR,
  )
  @RequirePermissions(PermissionCode.ACHIEVEMENTS_READ)
  @CheckScope({
    accessType: 'READ',
    allowHodRead: true,
    allowCoordinatorRead: true,
    allowFacultyRead: false,
    allowAuditorRead: true,
    allowNarrowedParentList: true,
  })
  @ApiOperation({
    summary: 'List submission review queue scoped by assigned department/branch/year/section',
  })
  async listQueue(
    @CurrentScope() scope: ResolvedAccessScope,
    @Query() query: ReviewQueueQueryDto,
  ) {
    const res = await this.reviewsService.listQueue(scope, query);
    return { success: true, data: res.items, meta: res.meta };
  }

  @Get('reviews/submissions/:id')
  @UseGuards(ScopeGuard)
  @Roles(
    RoleCode.SUPER_ADMIN,
    RoleCode.COLLEGE_ADMIN,
    RoleCode.HOD,
    RoleCode.DEPARTMENT_COORDINATOR,
    RoleCode.AUDITOR,
  )
  @RequirePermissions(PermissionCode.ACHIEVEMENTS_READ)
  @CheckScope({
    accessType: 'READ',
    allowHodRead: true,
    allowCoordinatorRead: true,
    allowFacultyRead: false,
    allowAuditorRead: true,
    paramMap: { submissionId: 'id' },
  })
  @ApiOperation({
    summary: 'Get submission review detail including certificates, duplicate flags, and review timeline',
  })
  async getReviewDetail(
    @CurrentUser() actor: AuthenticatedUser,
    @Param('id', new ParseUUIDPipe()) id: string,
  ) {
    return this.reviewsService.getReviewDetail(actor.institutionId, id);
  }

  @Get('submissions/:id/reviews')
  @UseGuards(ScopeGuard)
  @Roles(
    RoleCode.SUPER_ADMIN,
    RoleCode.COLLEGE_ADMIN,
    RoleCode.HOD,
    RoleCode.DEPARTMENT_COORDINATOR,
    RoleCode.STUDENT,
    RoleCode.AUDITOR,
  )
  @RequirePermissions(PermissionCode.ACHIEVEMENTS_READ)
  @CheckScope({
    accessType: 'READ',
    allowSelfStudent: true,
    allowHodRead: true,
    allowCoordinatorRead: true,
    allowFacultyRead: false,
    allowAuditorRead: true,
    paramMap: { submissionId: 'id' },
  })
  @ApiOperation({ summary: 'Get review decision history and status timeline for a submission' })
  async getSubmissionReviews(
    @CurrentUser() actor: AuthenticatedUser,
    @Param('id', new ParseUUIDPipe()) id: string,
  ) {
    return this.reviewsService.getSubmissionReviews(actor.institutionId, id);
  }

  @Post('submissions/:id/start-review')
  @UseGuards(ScopeGuard)
  @Roles(RoleCode.DEPARTMENT_COORDINATOR)
  @RequirePermissions(PermissionCode.SUBMISSIONS_REVIEW)
  @CheckScope({
    accessType: 'WRITE',
    allowCoordinatorWrite: true,
    paramMap: { submissionId: 'id' },
  })
  @ApiOperation({ summary: 'Transition SUBMITTED achievement to UNDER_REVIEW (Coordinator only)' })
  async startReview(
    @CurrentUser() actor: AuthenticatedUser,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Req() req: Request,
  ) {
    return this.reviewsService.startReview(actor, id, extractRequestClientMeta(req));
  }

  @Post('submissions/:id/approve')
  @UseGuards(ScopeGuard)
  @Roles(RoleCode.DEPARTMENT_COORDINATOR)
  @RequirePermissions(PermissionCode.SUBMISSIONS_REVIEW)
  @CheckScope({
    accessType: 'WRITE',
    allowCoordinatorWrite: true,
    paramMap: { submissionId: 'id' },
  })
  @ApiOperation({ summary: 'Approve a submitted/under-review achievement (Coordinator only)' })
  async approve(
    @CurrentUser() actor: AuthenticatedUser,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() dto: ApproveSubmissionDto,
    @Req() req: Request,
  ) {
    return this.reviewsService.decideByCoordinator(
      actor,
      id,
      SubmissionStatus.APPROVED,
      dto.remarks,
      extractRequestClientMeta(req),
    );
  }

  @Post('submissions/:id/reject')
  @UseGuards(ScopeGuard)
  @Roles(RoleCode.DEPARTMENT_COORDINATOR)
  @RequirePermissions(PermissionCode.SUBMISSIONS_REVIEW)
  @CheckScope({
    accessType: 'WRITE',
    allowCoordinatorWrite: true,
    paramMap: { submissionId: 'id' },
  })
  @ApiOperation({
    summary: 'Reject a submitted/under-review achievement with mandatory remarks (Coordinator only)',
  })
  async reject(
    @CurrentUser() actor: AuthenticatedUser,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() dto: MandatoryRemarksDecisionDto,
    @Req() req: Request,
  ) {
    return this.reviewsService.decideByCoordinator(
      actor,
      id,
      SubmissionStatus.REJECTED,
      dto.remarks,
      extractRequestClientMeta(req),
    );
  }

  @Post('submissions/:id/request-correction')
  @UseGuards(ScopeGuard)
  @Roles(RoleCode.DEPARTMENT_COORDINATOR)
  @RequirePermissions(PermissionCode.SUBMISSIONS_REVIEW)
  @CheckScope({
    accessType: 'WRITE',
    allowCoordinatorWrite: true,
    paramMap: { submissionId: 'id' },
  })
  @ApiOperation({
    summary:
      'Request student corrections with mandatory remarks, allowing resubmission (Coordinator only)',
  })
  async requestCorrection(
    @CurrentUser() actor: AuthenticatedUser,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() dto: MandatoryRemarksDecisionDto,
    @Req() req: Request,
  ) {
    return this.reviewsService.decideByCoordinator(
      actor,
      id,
      SubmissionStatus.CHANGES_REQUESTED,
      dto.remarks,
      extractRequestClientMeta(req),
    );
  }

  @Post('submissions/:id/override')
  @UseGuards(ScopeGuard)
  @Roles(RoleCode.SUPER_ADMIN, RoleCode.COLLEGE_ADMIN)
  @RequirePermissions(PermissionCode.SUBMISSIONS_OVERRIDE)
  @CheckScope({
    accessType: 'WRITE',
    paramMap: { submissionId: 'id' },
  })
  @ApiOperation({
    summary:
      'Administratively override a submission status with mandatory overrideReason and audit logging',
  })
  async adminOverride(
    @CurrentUser() actor: AuthenticatedUser,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() dto: AdminOverrideSubmissionDto,
    @Req() req: Request,
  ) {
    return this.reviewsService.overrideByAdmin(actor, id, dto, extractRequestClientMeta(req));
  }
}
