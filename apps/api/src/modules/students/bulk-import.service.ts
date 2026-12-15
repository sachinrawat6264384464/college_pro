import {
  BadRequestException,
  Injectable,
  UnprocessableEntityException,
} from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { EnrollmentStatus, RoleCode, StudentStatus } from '@cms/shared';
import type { AuthenticatedUser } from '../../core/auth/auth-context.interface';
import { PrismaService } from '../../core/prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import type { RequestClientMeta } from '../auth/auth.types';
import {
  generateOpaqueToken,
  hashPassword,
  sha256Hex,
} from '../auth/utils/auth-crypto.util';
import { MailService } from '../mail/mail.service';
import type { ResolvedAccessScope } from '../authorization/authorization.types';
import { parseBulkStudentFile } from './bulk-import.parser';
import {
  encryptIssuedPassword,
  generateReadableTempPassword,
} from './credential-crypto.util';
import type { BulkImportCommitOptionsDto } from './dto/students.dto';

export interface BulkImportRowError {
  rowNumber: number;
  field: string;
  message: string;
}

export interface ValidatedBulkStudentRow {
  rowNumber: number;
  enrollmentNumber: string;
  fullName: string;
  email: string;
  admissionYear: number;
  branchId: string;
  branchCode: string;
  academicYearId: string;
  academicYearLabel: string;
  sectionId: string;
  sectionName: string;
  semesterId: string;
  semesterNumber: number;
  phone: string | null;
  rollNumber: string | null;
  guardianName: string | null;
  guardianPhone: string | null;
}

export interface BulkImportPreviewResult {
  totalRows: number;
  validCount: number;
  errorCount: number;
  canCommit: boolean;
  errors: BulkImportRowError[];
  validRows: ValidatedBulkStudentRow[];
}

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

@Injectable()
export class BulkImportService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly auditService: AuditService,
    private readonly mailService: MailService,
  ) {}

  async preview(
    institutionId: string,
    fileBuffer: Buffer,
    filename: string,
    scope?: ResolvedAccessScope,
  ): Promise<BulkImportPreviewResult> {
    const parsedRows = await parseBulkStudentFile(fileBuffer, filename);

    const [branches, academicYears, sections, semesters, existingUsers, existingProfiles] =
      await Promise.all([
        this.prisma.branch.findMany({
          where: { institutionId, deletedAt: null },
          select: {
            id: true,
            code: true,
            program: { select: { departmentId: true } },
          },
        }),
        this.prisma.academicYear.findMany({
          where: { institutionId, deletedAt: null },
          select: { id: true, label: true },
        }),
        this.prisma.section.findMany({
          where: { institutionId, deletedAt: null },
          select: { id: true, branchId: true, academicYearId: true, name: true },
        }),
        this.prisma.semester.findMany({
          where: { institutionId, deletedAt: null },
          select: { id: true, academicYearId: true, number: true },
        }),
        this.prisma.user.findMany({
          where: { institutionId },
          select: { email: true },
        }),
        this.prisma.studentProfile.findMany({
          where: { institutionId },
          select: { enrollmentNumber: true },
        }),
      ]);

    const branchMap = new Map(branches.map((b) => [b.code.toUpperCase(), b]));
    const yearMap = new Map(academicYears.map((y) => [y.label.toUpperCase(), y]));
    const sectionMap = new Map(
      sections.map((s) => [`${s.branchId}:${s.academicYearId}:${s.name.toUpperCase()}`, s]),
    );
    const semesterMap = new Map(semesters.map((s) => [`${s.academicYearId}:${s.number}`, s]));
    const dbEmails = new Set(existingUsers.map((u) => u.email.toLowerCase()));
    const dbEnrollments = new Set(existingProfiles.map((p) => p.enrollmentNumber.toUpperCase()));

    const seenEmails = new Set<string>();
    const seenEnrollments = new Set<string>();
    const errors: BulkImportRowError[] = [];
    const validRows: ValidatedBulkStudentRow[] = [];

    for (const row of parsedRows) {
      const rowErrors: BulkImportRowError[] = [];
      const enrollmentNumber = row.enrollmentNumber.trim().toUpperCase();
      const email = row.email.trim().toLowerCase();
      const fullName = row.fullName.trim();
      const admissionYear = Number.parseInt(row.admissionYear, 10);
      const branchCode = row.branchCode.trim().toUpperCase();
      const academicYearLabel = row.academicYearLabel.trim().toUpperCase();
      const sectionName = row.sectionName.trim().toUpperCase();
      const semesterNumber = Number.parseInt(row.semesterNumber, 10);

      if (enrollmentNumber.length < 3) {
        rowErrors.push({
          rowNumber: row.rowNumber,
          field: 'enrollmentNumber',
          message: 'Enrollment number must be at least 3 characters',
        });
      } else if (seenEnrollments.has(enrollmentNumber)) {
        rowErrors.push({
          rowNumber: row.rowNumber,
          field: 'enrollmentNumber',
          message: `Duplicate enrollmentNumber "${enrollmentNumber}" inside file`,
        });
      } else if (dbEnrollments.has(enrollmentNumber)) {
        rowErrors.push({
          rowNumber: row.rowNumber,
          field: 'enrollmentNumber',
          message: `Enrollment number "${enrollmentNumber}" already exists in database`,
        });
      }

      if (fullName.length < 2) {
        rowErrors.push({
          rowNumber: row.rowNumber,
          field: 'fullName',
          message: 'Full name is required',
        });
      }

      if (!EMAIL_REGEX.test(email)) {
        rowErrors.push({
          rowNumber: row.rowNumber,
          field: 'email',
          message: `Invalid email "${row.email}"`,
        });
      } else if (seenEmails.has(email)) {
        rowErrors.push({
          rowNumber: row.rowNumber,
          field: 'email',
          message: `Duplicate email "${email}" inside file`,
        });
      } else if (dbEmails.has(email)) {
        rowErrors.push({
          rowNumber: row.rowNumber,
          field: 'email',
          message: `Email "${email}" already exists in database`,
        });
      }

      if (!Number.isInteger(admissionYear) || admissionYear < 1980 || admissionYear > 2100) {
        rowErrors.push({
          rowNumber: row.rowNumber,
          field: 'admissionYear',
          message: `Invalid admissionYear "${row.admissionYear}"`,
        });
      }

      const branch = branchMap.get(branchCode);
      if (!branch) {
        rowErrors.push({
          rowNumber: row.rowNumber,
          field: 'branchCode',
          message: `Unknown branchCode "${row.branchCode}"`,
        });
      }

      const year = yearMap.get(academicYearLabel);
      if (!year) {
        rowErrors.push({
          rowNumber: row.rowNumber,
          field: 'academicYearLabel',
          message: `Unknown academicYear "${row.academicYearLabel}"`,
        });
      }

      const section =
        branch && year
          ? sectionMap.get(`${branch.id}:${year.id}:${sectionName}`)
          : undefined;
      if (branch && year && !section) {
        rowErrors.push({
          rowNumber: row.rowNumber,
          field: 'sectionName',
          message: `Section "${row.sectionName}" does not exist for branch "${branchCode}" and year "${academicYearLabel}"`,
        });
      }

      const semester =
        year && Number.isInteger(semesterNumber)
          ? semesterMap.get(`${year.id}:${semesterNumber}`)
          : undefined;
      if (year && !semester) {
        rowErrors.push({
          rowNumber: row.rowNumber,
          field: 'semesterNumber',
          message: `Semester #${row.semesterNumber} does not exist for academic year "${academicYearLabel}"`,
        });
      }

      if (scope && !scope.isGlobalWrite && branch && year && section) {
        const deptId = (branch as { program?: { departmentId: string } }).program?.departmentId;
        const inScope = scope.coordinatorAssignments.some((rule) => {
          if (deptId && rule.departmentId !== deptId) return false;
          if (rule.branchId && rule.branchId !== branch.id) return false;
          if (rule.academicYearId && rule.academicYearId !== year.id) return false;
          if (rule.sectionId && rule.sectionId !== section.id) return false;
          return true;
        });
        if (!inScope) {
          rowErrors.push({
            rowNumber: row.rowNumber,
            field: 'branchCode',
            message: `Target "${academicYearLabel} / ${branchCode} / Sec ${sectionName}" is outside your assigned coordinator class scope`,
          });
        }
      }

      if (enrollmentNumber.length >= 3) seenEnrollments.add(enrollmentNumber);
      if (EMAIL_REGEX.test(email)) seenEmails.add(email);

      if (rowErrors.length > 0) {
        errors.push(...rowErrors);
      } else if (branch && year && section && semester) {
        validRows.push({
          rowNumber: row.rowNumber,
          enrollmentNumber,
          fullName,
          email,
          admissionYear,
          branchId: branch.id,
          branchCode,
          academicYearId: year.id,
          academicYearLabel,
          sectionId: section.id,
          sectionName,
          semesterId: semester.id,
          semesterNumber,
          phone: row.phone.trim() || null,
          rollNumber: row.rollNumber.trim() || null,
          guardianName: row.guardianName.trim() || null,
          guardianPhone: row.guardianPhone.trim() || null,
        });
      }
    }

    return {
      totalRows: parsedRows.length,
      validCount: validRows.length,
      errorCount: errors.length,
      canCommit: errors.length === 0,
      errors,
      validRows,
    };
  }

  /**
   * ADR-011: All-or-nothing transactional commit.
   * Aborts with 422 if any row fails validation; commits 0 records on error.
   */
  async commit(
    actor: AuthenticatedUser,
    fileBuffer: Buffer,
    filename: string,
    options: BulkImportCommitOptionsDto,
    meta: RequestClientMeta,
    scope?: ResolvedAccessScope,
  ) {
    const preview = await this.preview(actor.institutionId, fileBuffer, filename, scope);

    if (!preview.canCommit || preview.errorCount > 0) {
      throw new UnprocessableEntityException({
        message: 'Bulk import aborted: all validation errors must be resolved before commit',
        totalRows: preview.totalRows,
        errorCount: preview.errorCount,
        errors: preview.errors,
      });
    }

    const studentRole = await this.prisma.role.findUnique({
      where: { code: RoleCode.STUDENT },
      select: { id: true },
    });
    if (!studentRole) {
      throw new BadRequestException('System STUDENT role is not seeded');
    }

    // Hash credentials outside the DB transaction so Argon2id CPU work never holds Postgres locks
    const issuedAt = new Date();
    const sharedHash = options.defaultPassword
      ? await hashPassword(options.defaultPassword)
      : null;

    const preparedRows = await Promise.all(
      preview.validRows.map(async (row) => {
        const plainPassword = options.defaultPassword ?? generateReadableTempPassword();
        const passwordHash = sharedHash ?? (await hashPassword(plainPassword));
        const issuedPasswordEnc = encryptIssuedPassword(plainPassword);
        const rawResetToken = options.sendPasswordResetEmails ? generateOpaqueToken(32) : null;
        return {
          userId: randomUUID(),
          profileId: randomUUID(),
          row,
          passwordHash,
          issuedPasswordEnc,
          rawResetToken,
          resetTokenHash: rawResetToken ? sha256Hex(rawResetToken) : null,
        };
      }),
    );

    const resetExpiry = new Date(Date.now() + 24 * 60 * 60 * 1000);

    const importedCount = await this.prisma.$transaction(
      async (tx) => {
        await tx.user.createMany({
          data: preparedRows.map((item) => ({
            id: item.userId,
            institutionId: actor.institutionId,
            email: item.row.email,
            passwordHash: item.passwordHash,
            fullName: item.row.fullName,
            phone: item.row.phone,
            isActive: true,
          })),
        });

        await tx.userRole.createMany({
          data: preparedRows.map((item) => ({
            userId: item.userId,
            roleId: studentRole.id,
            assignedBy: actor.userId,
          })),
        });

        await tx.studentProfile.createMany({
          data: preparedRows.map((item) => ({
            id: item.profileId,
            institutionId: actor.institutionId,
            userId: item.userId,
            enrollmentNumber: item.row.enrollmentNumber,
            rollNumber: item.row.rollNumber,
            admissionYear: item.row.admissionYear,
            guardianName: item.row.guardianName,
            guardianPhone: item.row.guardianPhone,
            status: StudentStatus.ACTIVE,
            issuedPasswordEnc: item.issuedPasswordEnc,
            credentialsIssuedAt: issuedAt,
          })),
        });

        await tx.studentEnrollment.createMany({
          data: preparedRows.map((item) => ({
            studentId: item.profileId,
            branchId: item.row.branchId,
            academicYearId: item.row.academicYearId,
            sectionId: item.row.sectionId,
            semesterId: item.row.semesterId,
            status: EnrollmentStatus.ACTIVE,
          })),
        });

        await tx.studentStatusHistory.createMany({
          data: preparedRows.map((item) => ({
            studentId: item.profileId,
            previousStatus: null,
            newStatus: StudentStatus.ACTIVE,
            reason: `Bulk imported from ${filename}`,
            changedBy: actor.userId,
          })),
        });

        const resetTokens = preparedRows
          .filter((item) => item.resetTokenHash !== null)
          .map((item) => ({
            userId: item.userId,
            tokenHash: item.resetTokenHash as string,
            expiresAt: resetExpiry,
          }));
        if (resetTokens.length > 0) {
          await tx.passwordResetToken.createMany({ data: resetTokens });
        }

        await this.auditService.record(
          {
            institutionId: actor.institutionId,
            actorId: actor.userId,
            action: 'STUDENTS_BULK_IMPORTED',
            entityType: 'StudentProfile',
            afterState: {
              filename,
              importedCount: preparedRows.length,
            },
            ...meta,
          },
          tx,
        );

        return preparedRows.length;
      },
      { maxWait: 10_000, timeout: 30_000 },
    );

    if (options.sendPasswordResetEmails) {
      await Promise.all(
        preparedRows.map((item) =>
          item.rawResetToken
            ? this.mailService.sendPasswordResetEmail({
                to: item.row.email,
                recipientName: item.row.fullName,
                resetToken: item.rawResetToken,
                expiresInMinutes: 24 * 60,
              })
            : Promise.resolve(),
        ),
      );
    }

    return {
      importedCount,
      filename,
      activationEmailsSent: Boolean(options.sendPasswordResetEmails),
    };
  }
}
