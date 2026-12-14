import { UnprocessableEntityException } from '@nestjs/common';
import { RoleCode } from '@cms/shared';
import type { AuthenticatedUser } from '../../core/auth/auth-context.interface';
import type { PrismaService } from '../../core/prisma/prisma.service';
import type { AuditService } from '../audit/audit.service';
import type { MailService } from '../mail/mail.service';
import { BulkImportService } from './bulk-import.service';

describe('BulkImportService', () => {
  const mockPrisma = {
    branch: { findMany: jest.fn() },
    academicYear: { findMany: jest.fn() },
    section: { findMany: jest.fn() },
    semester: { findMany: jest.fn() },
    user: { findMany: jest.fn(), createMany: jest.fn() },
    studentProfile: { findMany: jest.fn(), createMany: jest.fn() },
    role: { findUnique: jest.fn() },
    userRole: { createMany: jest.fn() },
    studentEnrollment: { createMany: jest.fn() },
    studentStatusHistory: { createMany: jest.fn() },
    passwordResetToken: { createMany: jest.fn() },
    $transaction: jest.fn(),
  };

  const mockAudit = { record: jest.fn().mockResolvedValue({ id: 'audit-1' }) };
  const mockMail = { sendPasswordResetEmail: jest.fn().mockResolvedValue({ delivered: true }) };
  let service: BulkImportService;

  const admin: AuthenticatedUser = {
    userId: 'coord-1',
    institutionId: 'inst-1',
    email: 'coordinator@college.edu',
    roles: [RoleCode.DEPARTMENT_COORDINATOR],
  };

  beforeEach(() => {
    jest.clearAllMocks();
    mockPrisma.branch.findMany.mockResolvedValue([{ id: 'br-cs', code: 'CSE' }]);
    mockPrisma.academicYear.findMany.mockResolvedValue([{ id: 'ay-26', label: '2026-2027' }]);
    mockPrisma.section.findMany.mockResolvedValue([
      { id: 'sec-a', branchId: 'br-cs', academicYearId: 'ay-26', name: 'A' },
    ]);
    mockPrisma.semester.findMany.mockResolvedValue([
      { id: 'sem-1', academicYearId: 'ay-26', number: 1 },
    ]);
    mockPrisma.user.findMany.mockResolvedValue([{ email: 'existing@college.edu' }]);
    mockPrisma.studentProfile.findMany.mockResolvedValue([{ enrollmentNumber: '2026CSE000' }]);
    mockPrisma.role.findUnique.mockResolvedValue({ id: 'role-stu' });
    mockPrisma.$transaction.mockImplementation(
      async (cb: (tx: typeof mockPrisma) => Promise<unknown>) => cb(mockPrisma),
    );

    service = new BulkImportService(
      mockPrisma as unknown as PrismaService,
      mockAudit as unknown as AuditService,
      mockMail as unknown as MailService,
    );
  });

  it('dry-run preview flags in-file duplicates, DB duplicates, and unknown branch codes', async () => {
    const csv = [
      'enrollmentNumber,fullName,email,admissionYear,branchCode,academicYearLabel,sectionName,semesterNumber',
      '2026CSE001,Aarav Mehta,aarav@college.edu,2026,CSE,2026-2027,A,1',
      '2026CSE001,Duplicate Enrollment,dup@college.edu,2026,CSE,2026-2027,A,1',
      '2026CSE002,Existing DB,existing@college.edu,2026,UNKNOWN_BR,2026-2027,A,1',
    ].join('\n');

    const preview = await service.preview('inst-1', Buffer.from(csv, 'utf8'), 'students.csv');

    expect(preview.totalRows).toBe(3);
    expect(preview.validCount).toBe(1);
    expect(preview.canCommit).toBe(false);
    expect(preview.errorCount).toBeGreaterThanOrEqual(3);
    expect(mockPrisma.$transaction).not.toHaveBeenCalled();
  });

  it('aborts commit all-or-nothing with 422 when any row fails validation', async () => {
    const csv = [
      'enrollmentNumber,fullName,email,admissionYear,branchCode,academicYearLabel,sectionName,semesterNumber',
      '2026CSE001,Valid Row,valid@college.edu,2026,CSE,2026-2027,A,1',
      '2026CSE000,Existing Enrollment,new@college.edu,2026,CSE,2026-2027,A,1',
    ].join('\n');

    await expect(
      service.commit(admin, Buffer.from(csv, 'utf8'), 'students.csv', {}, {}),
    ).rejects.toThrow(UnprocessableEntityException);

    expect(mockPrisma.$transaction).not.toHaveBeenCalled();
    expect(mockPrisma.user.createMany).not.toHaveBeenCalled();
  });

  it('commits all valid rows atomically inside one transaction when errorCount is zero', async () => {
    const csv = [
      'enrollmentNumber,fullName,email,admissionYear,branchCode,academicYearLabel,sectionName,semesterNumber',
      '2026CSE010,Aarav Mehta,aarav10@college.edu,2026,CSE,2026-2027,A,1',
      '2026CSE011,Riya Sharma,riya11@college.edu,2026,CSE,2026-2027,A,1',
    ].join('\n');

    mockPrisma.user.createMany.mockResolvedValue({ count: 2 });
    mockPrisma.userRole.createMany.mockResolvedValue({ count: 2 });
    mockPrisma.studentProfile.createMany.mockResolvedValue({ count: 2 });
    mockPrisma.studentEnrollment.createMany.mockResolvedValue({ count: 2 });
    mockPrisma.studentStatusHistory.createMany.mockResolvedValue({ count: 2 });

    const result = await service.commit(
      admin,
      Buffer.from(csv, 'utf8'),
      'students.csv',
      { defaultPassword: 'Init@Password1' },
      {},
    );

    expect(result.importedCount).toBe(2);
    expect(mockPrisma.$transaction).toHaveBeenCalledTimes(1);
    expect(mockPrisma.user.createMany).toHaveBeenCalledTimes(1);
    expect(mockPrisma.studentEnrollment.createMany).toHaveBeenCalledTimes(1);
    expect(mockAudit.record).toHaveBeenCalledWith(
      expect.objectContaining({
        action: 'STUDENTS_BULK_IMPORTED',
        afterState: { filename: 'students.csv', importedCount: 2 },
      }),
      mockPrisma,
    );
  });
});
