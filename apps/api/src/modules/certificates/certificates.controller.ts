import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
  Req,
  UploadedFile,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import {
  ApiBearerAuth,
  ApiBody,
  ApiConsumes,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import { RoleCode } from '@cms/shared';
import type { Request } from 'express';
import { memoryStorage } from 'multer';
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
import type { UploadedCertificateFile } from './certificate-validation.util';
import { CertificatesService } from './certificates.service';
import { ArchiveCertificateDto, CertificateAccessQueryDto } from './dto/certificates.dto';

const MAX_MULTER_CEILING_BYTES = 20 * 1024 * 1024;

@ApiTags('Certificates')
@ApiBearerAuth()
@Controller()
export class CertificatesController {
  constructor(private readonly certificatesService: CertificatesService) {}

  @Post('submissions/:submissionId/certificates')
  @UseGuards(ScopeGuard)
  @Roles(RoleCode.STUDENT)
  @RequirePermissions(PermissionCode.CERTIFICATES_UPLOAD)
  @CheckScope({
    accessType: 'WRITE',
    allowSelfStudent: true,
    paramMap: { submissionId: 'submissionId' },
  })
  @UseInterceptors(
    FileInterceptor('file', {
      storage: memoryStorage(),
      limits: {
        files: 1,
        fileSize: MAX_MULTER_CEILING_BYTES,
      },
    }),
  )
  @ApiConsumes('multipart/form-data')
  @ApiBody({
    schema: {
      type: 'object',
      required: ['file'],
      properties: {
        file: { type: 'string', format: 'binary' },
      },
    },
  })
  @ApiOperation({ summary: 'Upload a PDF/JPG/PNG certificate for an editable submission' })
  async uploadForSubmission(
    @CurrentUser() actor: AuthenticatedUser,
    @Param('submissionId', new ParseUUIDPipe()) submissionId: string,
    @UploadedFile() file: UploadedCertificateFile | undefined,
    @Req() req: Request,
  ) {
    return this.certificatesService.uploadForSubmission(
      actor,
      submissionId,
      file,
      extractRequestClientMeta(req),
    );
  }

  @Get('submissions/:submissionId/certificates')
  @UseGuards(ScopeGuard)
  @Roles(
    RoleCode.SUPER_ADMIN,
    RoleCode.COLLEGE_ADMIN,
    RoleCode.HOD,
    RoleCode.DEPARTMENT_COORDINATOR,
    RoleCode.STUDENT,
    RoleCode.AUDITOR,
  )
  @RequirePermissions(PermissionCode.CERTIFICATES_READ)
  @CheckScope({
    accessType: 'READ',
    allowSelfStudent: true,
    allowHodRead: true,
    allowCoordinatorRead: true,
    allowFacultyRead: false,
    allowAuditorRead: true,
    paramMap: { submissionId: 'submissionId' },
  })
  @ApiOperation({ summary: 'List certificate metadata linked to an authorized submission' })
  async listBySubmission(
    @CurrentUser() actor: AuthenticatedUser,
    @Param('submissionId', new ParseUUIDPipe()) submissionId: string,
  ) {
    return this.certificatesService.listBySubmission(actor.institutionId, submissionId);
  }

  @Get('certificates/:id')
  @UseGuards(ScopeGuard)
  @Roles(
    RoleCode.SUPER_ADMIN,
    RoleCode.COLLEGE_ADMIN,
    RoleCode.HOD,
    RoleCode.DEPARTMENT_COORDINATOR,
    RoleCode.STUDENT,
    RoleCode.AUDITOR,
  )
  @RequirePermissions(PermissionCode.CERTIFICATES_READ)
  @CheckScope({
    accessType: 'READ',
    allowSelfStudent: true,
    allowHodRead: true,
    allowCoordinatorRead: true,
    allowFacultyRead: false,
    allowAuditorRead: true,
    paramMap: { certificateId: 'id' },
  })
  @ApiOperation({ summary: 'Get sanitized certificate metadata by ID' })
  async getById(
    @CurrentUser() actor: AuthenticatedUser,
    @Param('id', new ParseUUIDPipe()) id: string,
  ) {
    return this.certificatesService.getById(actor.institutionId, id);
  }

  @Get('certificates/:id/download')
  @UseGuards(ScopeGuard)
  @Roles(
    RoleCode.SUPER_ADMIN,
    RoleCode.COLLEGE_ADMIN,
    RoleCode.HOD,
    RoleCode.DEPARTMENT_COORDINATOR,
    RoleCode.STUDENT,
    RoleCode.AUDITOR,
  )
  @RequirePermissions(PermissionCode.CERTIFICATES_READ)
  @CheckScope({
    accessType: 'READ',
    allowSelfStudent: true,
    allowHodRead: true,
    allowCoordinatorRead: true,
    allowFacultyRead: false,
    allowAuditorRead: true,
    paramMap: { certificateId: 'id' },
  })
  @ApiOperation({ summary: 'Generate a short-lived signed Cloudinary access URL for authorized preview/download' })
  async getSignedDownloadUrl(
    @CurrentUser() actor: AuthenticatedUser,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Query() query: CertificateAccessQueryDto,
    @Req() req: Request,
  ) {
    return this.certificatesService.createSignedAccessUrl(
      actor,
      id,
      query.mode,
      extractRequestClientMeta(req),
    );
  }

  @Get('certificates/:id/duplicates')
  @UseGuards(ScopeGuard)
  @Roles(
    RoleCode.SUPER_ADMIN,
    RoleCode.COLLEGE_ADMIN,
    RoleCode.HOD,
    RoleCode.DEPARTMENT_COORDINATOR,
    RoleCode.AUDITOR,
  )
  @RequirePermissions(PermissionCode.CERTIFICATES_READ)
  @CheckScope({
    accessType: 'READ',
    allowHodRead: true,
    allowCoordinatorRead: true,
    allowFacultyRead: false,
    allowAuditorRead: true,
    paramMap: { certificateId: 'id' },
  })
  @ApiOperation({ summary: 'Inspect SHA-256 duplicate certificate matches within institution (reviewers/admins only)' })
  async getDuplicateMatches(
    @CurrentScope() scope: ResolvedAccessScope,
    @Param('id', new ParseUUIDPipe()) id: string,
  ) {
    return this.certificatesService.getDuplicateMatches(scope, id);
  }

  @Post('certificates/:id/replace')
  @UseGuards(ScopeGuard)
  @Roles(RoleCode.STUDENT)
  @RequirePermissions(PermissionCode.CERTIFICATES_UPLOAD)
  @CheckScope({
    accessType: 'WRITE',
    allowSelfStudent: true,
    paramMap: { certificateId: 'id' },
  })
  @UseInterceptors(
    FileInterceptor('file', {
      storage: memoryStorage(),
      limits: {
        files: 1,
        fileSize: MAX_MULTER_CEILING_BYTES,
      },
    }),
  )
  @ApiConsumes('multipart/form-data')
  @ApiBody({
    schema: {
      type: 'object',
      required: ['file'],
      properties: {
        file: { type: 'string', format: 'binary' },
      },
    },
  })
  @ApiOperation({ summary: 'Replace an editable submission certificate while archiving the prior certificate record' })
  async replaceCertificate(
    @CurrentUser() actor: AuthenticatedUser,
    @Param('id', new ParseUUIDPipe()) id: string,
    @UploadedFile() file: UploadedCertificateFile | undefined,
    @Req() req: Request,
  ) {
    return this.certificatesService.replaceCertificate(
      actor,
      id,
      file,
      extractRequestClientMeta(req),
    );
  }

  @Delete('certificates/:id')
  @UseGuards(ScopeGuard)
  @Roles(RoleCode.STUDENT)
  @RequirePermissions(PermissionCode.CERTIFICATES_UPLOAD)
  @CheckScope({
    accessType: 'WRITE',
    allowSelfStudent: true,
    paramMap: { certificateId: 'id' },
  })
  @ApiOperation({ summary: 'Soft-delete an editable student certificate without breaking submitted history' })
  async deleteDraftCertificate(
    @CurrentUser() actor: AuthenticatedUser,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Req() req: Request,
  ) {
    return this.certificatesService.deleteDraftCertificate(
      actor,
      id,
      extractRequestClientMeta(req),
    );
  }

  @Post('certificates/:id/archive')
  @UseGuards(ScopeGuard)
  @Roles(RoleCode.SUPER_ADMIN, RoleCode.COLLEGE_ADMIN)
  @RequirePermissions(PermissionCode.SUBMISSIONS_OVERRIDE)
  @CheckScope({
    accessType: 'WRITE',
    paramMap: { certificateId: 'id' },
  })
  @ApiOperation({ summary: 'Administratively archive a certificate record without deleting history' })
  async archiveCertificate(
    @CurrentUser() actor: AuthenticatedUser,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() dto: ArchiveCertificateDto,
    @Req() req: Request,
  ) {
    return this.certificatesService.archiveCertificate(
      actor,
      id,
      dto,
      extractRequestClientMeta(req),
    );
  }
}
