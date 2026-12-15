import {
  BadRequestException,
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
  UploadedFile,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { ApiBearerAuth, ApiConsumes, ApiOperation, ApiTags } from '@nestjs/swagger';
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
import { BulkImportService } from './bulk-import.service';
import {
  BulkImportCommitOptionsDto,
  CreateStudentDto,
  IssueStudentCredentialsDto,
  PromoteStudentEnrollmentDto,
  SendStudentCredentialsEmailDto,
  StudentCredentialsQueryDto,
  StudentQueryDto,
  UpdateStudentAdminDto,
  UpdateStudentSelfContactDto,
  UpdateStudentStatusDto,
} from './dto/students.dto';
import { StudentsService } from './students.service';

const MAX_IMPORT_BYTES = 5 * 1024 * 1024;

@ApiTags('Students')
@ApiBearerAuth()
@Controller('students')
export class StudentsController {
  constructor(
    private readonly studentsService: StudentsService,
    private readonly bulkImportService: BulkImportService,
  ) {}

  @Get('me')
  @UseGuards(ScopeGuard)
  @Roles(RoleCode.STUDENT)
  @RequirePermissions(PermissionCode.STUDENTS_READ)
  @CheckScope({ accessType: 'READ', allowSelfStudent: true, selfOnlyRoute: true })
  @ApiOperation({ summary: 'Get authenticated student own profile and enrollment history' })
  async getMe(@CurrentUser() user: AuthenticatedUser) {
    return this.studentsService.getSelfProfile(user);
  }

  @Patch('me')
  @UseGuards(ScopeGuard)
  @Roles(RoleCode.STUDENT)
  @RequirePermissions(PermissionCode.STUDENTS_SELF_UPDATE)
  @CheckScope({ accessType: 'WRITE', allowSelfStudent: true, selfOnlyRoute: true })
  @ApiOperation({ summary: 'Update permitted contact info (phone, avatarUrl) for current student' })
  async updateMyContact(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: UpdateStudentSelfContactDto,
    @Req() req: Request,
  ) {
    return this.studentsService.updateSelfContact(user, dto, extractRequestClientMeta(req));
  }

  @Post('bulk-import/preview')
  @UseGuards(ScopeGuard)
  @Roles(RoleCode.ADMIN, RoleCode.DEPARTMENT_COORDINATOR)
  @RequirePermissions(PermissionCode.STUDENTS_MANAGE)
  @CheckScope({ accessType: 'WRITE', allowCoordinatorWrite: true })
  @ApiConsumes('multipart/form-data')
  @UseInterceptors(
    FileInterceptor('file', {
      limits: { fileSize: MAX_IMPORT_BYTES },
    }),
  )
  @ApiOperation({ summary: 'Dry-run validation preview for CSV/XLSX bulk student import' })
  async bulkImportPreview(
    @CurrentUser() user: AuthenticatedUser,
    @CurrentScope() scope: ResolvedAccessScope,
    @UploadedFile() file?: Express.Multer.File,
  ) {
    if (!file) {
      throw new BadRequestException('Import file is required');
    }
    return this.bulkImportService.preview(user.institutionId, file.buffer, file.originalname, scope);
  }

  @Post('bulk-import/commit')
  @UseGuards(ScopeGuard)
  @Roles(RoleCode.ADMIN, RoleCode.DEPARTMENT_COORDINATOR)
  @RequirePermissions(PermissionCode.STUDENTS_MANAGE)
  @CheckScope({ accessType: 'WRITE', allowCoordinatorWrite: true })
  @ApiConsumes('multipart/form-data')
  @UseInterceptors(
    FileInterceptor('file', {
      limits: { fileSize: MAX_IMPORT_BYTES },
    }),
  )
  @ApiOperation({ summary: 'All-or-nothing transactional commit for CSV/XLSX bulk student import' })
  async bulkImportCommit(
    @CurrentUser() user: AuthenticatedUser,
    @CurrentScope() scope: ResolvedAccessScope,
    @Body() options: BulkImportCommitOptionsDto,
    @Req() req: Request,
    @UploadedFile() file?: Express.Multer.File,
  ) {
    if (!file) {
      throw new BadRequestException('Import file is required');
    }
    return this.bulkImportService.commit(
      user,
      file.buffer,
      file.originalname,
      options,
      extractRequestClientMeta(req),
      scope,
    );
  }

  @Get()
  @UseGuards(ScopeGuard)
  @Roles(RoleCode.ADMIN, RoleCode.DEPARTMENT_COORDINATOR)
  @RequirePermissions(PermissionCode.STUDENTS_READ)
  @CheckScope({
    accessType: 'READ',
    allowHodRead: true,
    allowCoordinatorRead: true,
    allowFacultyRead: true,
    allowNarrowedParentList: true,
  })
  @ApiOperation({ summary: 'List students with server-side pagination, filtering, and scope isolation' })
  async list(@CurrentScope() scope: ResolvedAccessScope, @Query() query: StudentQueryDto) {
    const res = await this.studentsService.list(scope, query);
    return { success: true, data: res.items, meta: res.meta };
  }

  @Get('credentials')
  @UseGuards(ScopeGuard)
  @Roles(RoleCode.ADMIN, RoleCode.DEPARTMENT_COORDINATOR)
  @RequirePermissions(PermissionCode.STUDENTS_MANAGE)
  @CheckScope({
    accessType: 'READ',
    allowHodRead: true,
    allowCoordinatorRead: true,
    allowNarrowedParentList: true,
  })
  @ApiOperation({ summary: 'List scoped student login credentials and issuance status' })
  async listCredentials(
    @CurrentScope() scope: ResolvedAccessScope,
    @Query() query: StudentCredentialsQueryDto,
  ) {
    const res = await this.studentsService.listCredentials(scope, query);
    return {
      success: true,
      data: { items: res.items, summary: res.summary },
      meta: res.meta,
    };
  }

  @Post('credentials/issue-bulk')
  @UseGuards(ScopeGuard)
  @Roles(RoleCode.ADMIN, RoleCode.DEPARTMENT_COORDINATOR)
  @RequirePermissions(PermissionCode.STUDENTS_MANAGE)
  @CheckScope({ accessType: 'WRITE', allowCoordinatorWrite: true })
  @ApiOperation({
    summary: 'Generate enrollment-based usernames and encrypted temporary passwords for scoped students',
  })
  async issueCredentials(
    @CurrentUser() user: AuthenticatedUser,
    @CurrentScope() scope: ResolvedAccessScope,
    @Body() dto: IssueStudentCredentialsDto,
    @Req() req: Request,
  ) {
    return this.studentsService.issueCredentials(user, scope, dto, extractRequestClientMeta(req));
  }

  @Post('credentials/send-emails')
  @UseGuards(ScopeGuard)
  @Roles(RoleCode.ADMIN, RoleCode.DEPARTMENT_COORDINATOR)
  @RequirePermissions(PermissionCode.STUDENTS_MANAGE)
  @CheckScope({ accessType: 'WRITE', allowCoordinatorWrite: true })
  @ApiOperation({
    summary: 'Email onboarding username, password, and portal instructions to scoped students in one click',
  })
  async sendCredentialEmails(
    @CurrentUser() user: AuthenticatedUser,
    @CurrentScope() scope: ResolvedAccessScope,
    @Body() dto: SendStudentCredentialsEmailDto,
    @Req() req: Request,
  ) {
    return this.studentsService.sendCredentialEmails(
      user,
      scope,
      dto,
      extractRequestClientMeta(req),
    );
  }

  @Get(':id')
  @UseGuards(ScopeGuard)
  @RequirePermissions(PermissionCode.STUDENTS_READ)
  @CheckScope({
    accessType: 'READ',
    allowSelfStudent: true,
    allowHodRead: true,
    allowCoordinatorRead: true,
    allowFacultyRead: true,
    paramMap: { studentId: 'id' },
  })
  @ApiOperation({ summary: 'Get student profile and enrollment history by ID' })
  async findOne(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', new ParseUUIDPipe()) id: string,
  ) {
    const canViewCredentials =
      user.roles.includes(RoleCode.ADMIN) || user.roles.includes(RoleCode.DEPARTMENT_COORDINATOR);
    return this.studentsService.findById(user.institutionId, id, canViewCredentials);
  }

  @Post()
  @UseGuards(ScopeGuard)
  @Roles(RoleCode.ADMIN, RoleCode.DEPARTMENT_COORDINATOR)
  @RequirePermissions(PermissionCode.STUDENTS_MANAGE)
  @CheckScope({ accessType: 'WRITE', allowCoordinatorWrite: true })
  @ApiOperation({ summary: 'Create a student account, profile, and initial enrollment' })
  async create(
    @CurrentUser() user: AuthenticatedUser,
    @CurrentScope() scope: ResolvedAccessScope,
    @Body() dto: CreateStudentDto,
    @Req() req: Request,
  ) {
    return this.studentsService.create(user, dto, extractRequestClientMeta(req), scope);
  }

  @Patch(':id')
  @UseGuards(ScopeGuard)
  @Roles(RoleCode.ADMIN, RoleCode.DEPARTMENT_COORDINATOR)
  @RequirePermissions(PermissionCode.STUDENTS_MANAGE)
  @CheckScope({
    accessType: 'WRITE',
    allowCoordinatorWrite: true,
    paramMap: { studentId: 'id' },
  })
  @ApiOperation({ summary: 'Admin or scoped coordinator update of student profile details' })
  async update(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() dto: UpdateStudentAdminDto,
    @Req() req: Request,
  ) {
    return this.studentsService.updateAdmin(user, id, dto, extractRequestClientMeta(req));
  }

  @Post(':id/enrollments')
  @UseGuards(ScopeGuard)
  @Roles(RoleCode.ADMIN, RoleCode.DEPARTMENT_COORDINATOR)
  @RequirePermissions(PermissionCode.STUDENTS_MANAGE)
  @CheckScope({
    accessType: 'WRITE',
    allowCoordinatorWrite: true,
    paramMap: { studentId: 'id' },
  })
  @ApiOperation({ summary: 'Promote/enroll student into next semester/year while preserving history' })
  async promoteEnrollment(
    @CurrentUser() user: AuthenticatedUser,
    @CurrentScope() scope: ResolvedAccessScope,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() dto: PromoteStudentEnrollmentDto,
    @Req() req: Request,
  ) {
    return this.studentsService.promoteEnrollment(
      user,
      id,
      dto,
      extractRequestClientMeta(req),
      scope,
    );
  }

  @Patch(':id/status')
  @UseGuards(ScopeGuard)
  @Roles(RoleCode.ADMIN, RoleCode.DEPARTMENT_COORDINATOR)
  @RequirePermissions(PermissionCode.STUDENTS_MANAGE)
  @CheckScope({
    accessType: 'WRITE',
    allowCoordinatorWrite: true,
    paramMap: { studentId: 'id' },
  })
  @ApiOperation({ summary: 'Update student lifecycle status (ACTIVE/GRADUATED/SUSPENDED/DROPPED/ARCHIVED)' })
  async updateStatus(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() dto: UpdateStudentStatusDto,
    @Req() req: Request,
  ) {
    return this.studentsService.updateStatus(user, id, dto, extractRequestClientMeta(req));
  }

  @Delete(':id')
  @UseGuards(ScopeGuard)
  @Roles(RoleCode.ADMIN, RoleCode.DEPARTMENT_COORDINATOR)
  @RequirePermissions(PermissionCode.STUDENTS_MANAGE)
  @CheckScope({
    accessType: 'WRITE',
    allowCoordinatorWrite: true,
    paramMap: { studentId: 'id' },
  })
  @ApiOperation({ summary: 'Soft-delete / archive student profile and deactivate account' })
  async archive(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Req() req: Request,
  ) {
    return this.studentsService.archiveStudent(user, id, extractRequestClientMeta(req));
  }
}
