import { INestApplication, ValidationPipe, VersioningType } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { Test, TestingModule } from '@nestjs/testing';
import cookieParser from 'cookie-parser';
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import {
  AchievementLevel,
  CertificateVerificationStatus,
  RoleCode,
  SemesterStatus,
  SubmissionStatus,
} from '@cms/shared';
import { AppModule } from '../src/app.module';
import { GlobalExceptionFilter } from '../src/core/filters/http-exception.filter';
import { ResponseInterceptor } from '../src/core/interceptors/response.interceptor';
import { PrismaService } from '../src/core/prisma/prisma.service';
import { CertificateStorageService } from '../src/modules/certificates/certificate-storage.service';

const PDF_BYTES = Buffer.from('%PDF-1.7\n%ReviewTestPDF\n');

describe('ReviewsModule / Approval Workflow (e2e)', () => {
  let app!: INestApplication;
  let jwtService!: JwtService;

  const instId = '11111111-1111-4111-8111-111111111111';
  const deptCsId = '22222222-2222-4222-8222-222222222222';
  const deptMechId = '33333333-3333-4333-8333-333333333333';
  const branchCsId = '44444444-4444-4444-8444-444444444444';
  const branchMechId = '55555555-5555-4555-8555-555555555555';
  const year2026Id = '66666666-6666-4666-8666-666666666666';
  const secCsAId = '77777777-7777-4777-8777-777777777777';
  const secCsBId = '88888888-8888-4888-8888-888888888888';
  const secMechAId = '99999999-9999-4999-8999-999999999999';
  const semActiveId = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
  const catCertReqId = 'c2c2c2c2-c2c2-42c2-82c2-c2c2c2c2c2c2';

  const adminUserId = '10101010-1010-4010-8010-101010101010';
  const hodCsUserId = '20202020-2020-4020-8020-202020202020';
  const coordCsAUserId = '30303030-3030-4030-8030-303030303030';
  const facultyCsUserId = '40404040-4040-4040-8040-404040404040';
  const stuAUserId = '50505050-5050-4050-8050-505050505050';
  const stuBUserId = '60606060-6060-4060-8060-606060606060';
  const stuMechUserId = '70707070-7070-4070-8070-707070707070';

  const stuAProfId = '51515151-5151-4151-8151-515151515151';
  const stuBProfId = '61616161-6161-4161-8161-616161616161';
  const stuMechProfId = '71717171-7171-4171-8171-717171717171';

  const enrAId = 'e1e1e1e1-e1e1-41e1-81e1-e1e1e1e1e1e1';
  const enrBId = 'e4e4e4e4-e4e4-44e4-84e4-e4e4e4e4e4e4';
  const enrMechId = 'e5e5e5e5-e5e5-45e5-85e5-e5e5e5e5e5e5';

  const users = new Map<string, { id: string; email: string; fullName: string; roles: RoleCode[] }>([
    [adminUserId, { id: adminUserId, email: 'admin@college.edu', fullName: 'College Admin', roles: [RoleCode.COLLEGE_ADMIN] }],
    [hodCsUserId, { id: hodCsUserId, email: 'hod.cs@college.edu', fullName: 'HOD CS', roles: [RoleCode.HOD] }],
    [coordCsAUserId, { id: coordCsAUserId, email: 'coord.csa@college.edu', fullName: 'Coord A', roles: [RoleCode.DEPARTMENT_COORDINATOR] }],
    [facultyCsUserId, { id: facultyCsUserId, email: 'fac.cs@college.edu', fullName: 'Faculty CS', roles: [RoleCode.FACULTY] }],
    [stuAUserId, { id: stuAUserId, email: 'stua@college.edu', fullName: 'Student A', roles: [RoleCode.STUDENT] }],
    [stuBUserId, { id: stuBUserId, email: 'stub@college.edu', fullName: 'Student B', roles: [RoleCode.STUDENT] }],
    [stuMechUserId, { id: stuMechUserId, email: 'stumech@college.edu', fullName: 'Student Mech', roles: [RoleCode.STUDENT] }],
  ]);

  const branches = [
    {
      id: branchCsId,
      institutionId: instId,
      code: 'CSE',
      name: 'CSE',
      program: { id: 'prog-cs', code: 'BTECH', name: 'B.Tech', departmentId: deptCsId, department: { id: deptCsId, code: 'CSE', name: 'CS' } },
    },
    {
      id: branchMechId,
      institutionId: instId,
      code: 'MECH',
      name: 'MECH',
      program: { id: 'prog-mech', code: 'BTECH_M', name: 'B.Tech M', departmentId: deptMechId, department: { id: deptMechId, code: 'MECH', name: 'Mech' } },
    },
  ];

  const sections = [
    { id: secCsAId, institutionId: instId, branchId: branchCsId, academicYearId: year2026Id, name: 'A', deletedAt: null, branch: branches[0] },
    { id: secCsBId, institutionId: instId, branchId: branchCsId, academicYearId: year2026Id, name: 'B', deletedAt: null, branch: branches[0] },
    { id: secMechAId, institutionId: instId, branchId: branchMechId, academicYearId: year2026Id, name: 'A', deletedAt: null, branch: branches[1] },
  ];

  const semesters = [
    {
      id: semActiveId,
      institutionId: instId,
      number: 1,
      name: 'Sem 1 Active',
      status: SemesterStatus.ACTIVE,
      closedAt: null,
      submissionDeadline: new Date(Date.now() + 86_400_000),
      allowLateSubmissions: false,
      lateSubmissionUntil: null,
    },
  ];

  const enrollments = [
    { id: enrAId, studentId: stuAProfId, branchId: branchCsId, academicYearId: year2026Id, sectionId: secCsAId, semesterId: semActiveId, status: 'ACTIVE', enrolledAt: new Date(), deletedAt: null, branch: branches[0], academicYear: { id: year2026Id, label: '2026-27' }, section: sections[0], semester: semesters[0] },
    { id: enrBId, studentId: stuBProfId, branchId: branchCsId, academicYearId: year2026Id, sectionId: secCsBId, semesterId: semActiveId, status: 'ACTIVE', enrolledAt: new Date(), deletedAt: null, branch: branches[0], academicYear: { id: year2026Id, label: '2026-27' }, section: sections[1], semester: semesters[0] },
    { id: enrMechId, studentId: stuMechProfId, branchId: branchMechId, academicYearId: year2026Id, sectionId: secMechAId, semesterId: semActiveId, status: 'ACTIVE', enrolledAt: new Date(), deletedAt: null, branch: branches[1], academicYear: { id: year2026Id, label: '2026-27' }, section: sections[2], semester: semesters[0] },
  ];

  const studentProfiles = [
    { id: stuAProfId, institutionId: instId, userId: stuAUserId, enrollmentNumber: '2026CSE001', deletedAt: null, user: users.get(stuAUserId), enrollments: [enrollments[0]] },
    { id: stuBProfId, institutionId: instId, userId: stuBUserId, enrollmentNumber: '2026CSE002', deletedAt: null, user: users.get(stuBUserId), enrollments: [enrollments[1]] },
    { id: stuMechProfId, institutionId: instId, userId: stuMechUserId, enrollmentNumber: '2026MECH001', deletedAt: null, user: users.get(stuMechUserId), enrollments: [enrollments[2]] },
  ];

  const categories = [
    {
      id: catCertReqId,
      institutionId: instId,
      code: 'HACKATHON',
      name: 'Hackathons',
      description: null,
      requiresCertificate: true,
      maxPoints: 50,
      isActive: true,
      deletedAt: null,
    },
  ];

  interface SubmissionRow {
    id: string;
    institutionId: string;
    studentId: string;
    enrollmentId: string;
    semesterId: string;
    categoryId: string;
    achievementId: string | null;
    eventName: string;
    organizerName: string;
    level: AchievementLevel;
    achievementDate: Date;
    positionOrAward: string | null;
    description: string | null;
    status: SubmissionStatus;
    isLate: boolean;
    submissionVersion: number;
    submittedAt: Date | null;
    lastReviewedAt: Date | null;
    createdAt: Date;
    deletedAt: Date | null;
  }

  interface CertificateRow {
    id: string;
    institutionId: string;
    submissionId: string;
    uploadedBy: string;
    storageProvider: string;
    storagePublicId: string;
    resourceType: string;
    deliveryType: string;
    originalFilename: string;
    mimeType: string;
    byteSize: number;
    sha256Hash: string;
    verificationStatus: CertificateVerificationStatus;
    duplicateWarning: boolean;
    verifiedBy: string | null;
    verifiedAt: Date | null;
    archivedAt: Date | null;
    createdAt: Date;
    updatedAt: Date;
    deletedAt: Date | null;
  }

  interface ReviewRow {
    id: string;
    submissionId: string;
    reviewerId: string;
    previousStatus: SubmissionStatus;
    newStatus: SubmissionStatus;
    remarks: string | null;
    isAdminOverride: boolean;
    overrideReason: string | null;
    reviewedAt: Date;
  }

  interface HistoryRow {
    id: string;
    submissionId: string;
    previousStatus: SubmissionStatus | null;
    newStatus: SubmissionStatus;
    changedBy: string;
    reason: string | null;
    createdAt: Date;
  }

  let submissions: SubmissionRow[] = [];
  let certificates: CertificateRow[] = [];
  let reviews: ReviewRow[] = [];
  let statusHistory: HistoryRow[] = [];
  const auditLogs: Array<Record<string, unknown>> = [];

  const mockStorage: CertificateStorageService = {
    isConfigured: jest.fn(() => true),
    upload: jest.fn(async (input) => ({
      publicId: `${input.folder}/${input.publicId}.${input.extension}`,
      resourceType: input.resourceType,
      deliveryType: 'authenticated' as const,
      bytes: input.buffer.length,
    })),
    delete: jest.fn(async () => undefined),
    createSignedAccessUrl: jest.fn(
      (input) => `https://api.cloudinary.com/v1_1/demo/${input.resourceType}/download?signature=signed`,
    ),
  };

  function matchesEnrollmentFilter(enr: (typeof enrollments)[number], filter: Record<string, unknown>): boolean {
    if (filter.sectionId && enr.sectionId !== filter.sectionId) return false;
    if (filter.branchId && enr.branchId !== filter.branchId) return false;
    if (filter.academicYearId && enr.academicYearId !== filter.academicYearId) return false;
    if (filter.studentId && enr.studentId !== filter.studentId) return false;
    if (filter.branch && typeof filter.branch === 'object') {
      const prog = (filter.branch as { program?: { departmentId?: unknown } }).program;
      if (prog?.departmentId) {
        if (!enr.branch) return false;
        if (typeof prog.departmentId === 'string' && enr.branch.program.departmentId !== prog.departmentId) return false;
        if (typeof prog.departmentId === 'object' && 'in' in prog.departmentId) {
          if (!(prog.departmentId as { in: string[] }).in.includes(enr.branch.program.departmentId)) return false;
        }
      }
    }
    if (Array.isArray(filter.OR)) {
      return filter.OR.some((sub) => matchesEnrollmentFilter(enr, sub as Record<string, unknown>));
    }
    if (Array.isArray(filter.AND)) {
      return filter.AND.every((sub) => matchesEnrollmentFilter(enr, sub as Record<string, unknown>));
    }
    return true;
  }

  function hydrateSubmission(sub: SubmissionRow) {
    const student = studentProfiles.find((s) => s.id === sub.studentId);
    const enrollment = enrollments.find((e) => e.id === sub.enrollmentId);
    const category = categories.find((c) => c.id === sub.categoryId);
    const semester = semesters.find((s) => s.id === sub.semesterId);
    const certs = certificates.filter((c) => c.submissionId === sub.id && c.deletedAt === null);
    const subReviews = reviews
      .filter((r) => r.submissionId === sub.id)
      .map((r) => ({ ...r, reviewer: users.get(r.reviewerId) }));
    const subHist = statusHistory
      .filter((h) => h.submissionId === sub.id)
      .map((h) => ({ ...h, changedByUser: users.get(h.changedBy) }));

    return {
      ...sub,
      student,
      enrollment,
      category,
      semester,
      achievement: null,
      certificates: certs,
      reviews: subReviews,
      statusHistory: subHist,
      _count: { certificates: certs.length, reviews: subReviews.length },
    };
  }

  function matchesSubmissionWhere(sub: SubmissionRow, where: Record<string, unknown>): boolean {
    if (where.institutionId && sub.institutionId !== where.institutionId) return false;
    if (where.deletedAt === null && sub.deletedAt !== null) return false;
    if (where.status) {
      if (typeof where.status === 'string' && sub.status !== where.status) return false;
      if (typeof where.status === 'object' && 'in' in where.status) {
        if (!(where.status as { in: SubmissionStatus[] }).in.includes(sub.status)) return false;
      }
    }
    if (where.submissionVersion !== undefined && sub.submissionVersion !== where.submissionVersion) return false;
    if (where.enrollment) {
      const enr = enrollments.find((e) => e.id === sub.enrollmentId);
      if (!enr || !matchesEnrollmentFilter(enr, where.enrollment as Record<string, unknown>)) return false;
    }
    if (where.certificates && typeof where.certificates === 'object') {
      const someFilter = (where.certificates as { some?: { duplicateWarning?: boolean } }).some;
      if (someFilter?.duplicateWarning === true) {
        const hasDup = certificates.some(
          (c) => c.submissionId === sub.id && c.deletedAt === null && c.archivedAt === null && c.duplicateWarning,
        );
        if (!hasDup) return false;
      }
    }
    return true;
  }

  const mockPrisma: {
    $connect: jest.Mock;
    $disconnect: jest.Mock;
    $transaction: jest.Mock;
    [key: string]: unknown;
  } = {
    $connect: jest.fn(),
    $disconnect: jest.fn(),
    $transaction: jest.fn(async <T>(cb: (tx: typeof mockPrisma) => Promise<T>): Promise<T> => cb(mockPrisma)),
    userSession: {
      findUnique: jest.fn(async ({ where }: { where: { id: string } }) => {
        const user = users.get(where.id.replace('sid-', ''));
        if (!user) return null;
        return {
          id: where.id,
          userId: user.id,
          revokedAt: null,
          expiresAt: new Date(Date.now() + 3600_000),
          user: {
            ...user,
            institutionId: instId,
            isActive: true,
            deletedAt: null,
            institution: { id: instId, isActive: true, deletedAt: null },
            userRoles: user.roles.map((r) => ({ role: { code: r } })),
          },
        };
      }),
    },
    department: {
      findMany: jest.fn(async ({ where }: { where: { hodUserId?: string } }) =>
        where.hodUserId === hodCsUserId ? [{ id: deptCsId }] : [],
      ),
    },
    coordinatorAssignment: {
      findMany: jest.fn(async ({ where }: { where: { coordinatorUserId?: string } }) =>
        where.coordinatorUserId === coordCsAUserId
          ? [{ id: 'assign-1', departmentId: deptCsId, branchId: branchCsId, academicYearId: year2026Id, sectionId: secCsAId }]
          : [],
      ),
    },
    facultyProfile: {
      findMany: jest.fn(async ({ where }: { where: { userId?: string } }) =>
        where.userId === facultyCsUserId ? [{ departmentId: deptCsId }] : [],
      ),
    },
    section: {
      findFirst: jest.fn(async ({ where }: { where: { id: string } }) =>
        sections.find((s) => s.id === where.id) ?? null,
      ),
    },
    studentProfile: {
      findFirst: jest.fn(async ({ where }: { where: { id?: string; userId?: string } }) =>
        studentProfiles.find((s) => (where.id ? s.id === where.id : s.userId === where.userId)) ?? null,
      ),
    },
    studentEnrollment: {
      findFirst: jest.fn(async ({ where }: { where: { id?: string; studentId?: string } }) =>
        enrollments.find((e) => (where.id ? e.id === where.id : e.studentId === where.studentId)) ?? null,
      ),
    },
    achievementCategory: {
      findFirst: jest.fn(async ({ where }: { where: { id?: string } }) =>
        categories.find((c) => c.id === where.id && c.deletedAt === null) ?? null,
      ),
    },
    achievementSubmission: {
      findFirst: jest.fn(async ({ where }: { where: { id?: string; institutionId?: string } }) => {
        const found = submissions.find(
          (s) => s.id === where.id && (!where.institutionId || s.institutionId === where.institutionId) && s.deletedAt === null,
        );
        return found ? hydrateSubmission(found) : null;
      }),
      findMany: jest.fn(async ({ where }: { where: Record<string, unknown> }) =>
        submissions.filter((s) => matchesSubmissionWhere(s, where)).map(hydrateSubmission),
      ),
      count: jest.fn(async ({ where }: { where: Record<string, unknown> }) =>
        submissions.filter((s) => matchesSubmissionWhere(s, where)).length,
      ),
      create: jest.fn(async ({ data }: { data: Record<string, unknown> }) => {
        const row: SubmissionRow = {
          id: randomUUID(),
          institutionId: data.institutionId as string,
          studentId: data.studentId as string,
          enrollmentId: data.enrollmentId as string,
          semesterId: data.semesterId as string,
          categoryId: data.categoryId as string,
          achievementId: null,
          eventName: data.eventName as string,
          organizerName: data.organizerName as string,
          level: (data.level as AchievementLevel) ?? AchievementLevel.COLLEGE,
          achievementDate: data.achievementDate as Date,
          positionOrAward: null,
          description: null,
          status: (data.status as SubmissionStatus) ?? SubmissionStatus.DRAFT,
          isLate: Boolean(data.isLate),
          submissionVersion: (data.submissionVersion as number) ?? 1,
          submittedAt: (data.submittedAt as Date | null) ?? null,
          lastReviewedAt: null,
          createdAt: new Date(),
          deletedAt: null,
        };
        submissions.push(row);
        return row;
      }),
      update: jest.fn(async ({ where, data }: { where: { id: string }; data: Record<string, unknown> }) => {
        const row = submissions.find((s) => s.id === where.id);
        if (!row) throw new Error('Not found');
        Object.assign(row, data);
        return row;
      }),
      updateMany: jest.fn(async ({ where, data }: { where: Record<string, unknown>; data: Record<string, unknown> }) => {
        const matched = submissions.filter((s) => s.id === where.id && matchesSubmissionWhere(s, where));
        for (const row of matched) {
          Object.assign(row, data);
        }
        return { count: matched.length };
      }),
    },
    achievementReview: {
      create: jest.fn(async ({ data }: { data: Record<string, unknown> }) => {
        const row: ReviewRow = {
          id: randomUUID(),
          submissionId: data.submissionId as string,
          reviewerId: data.reviewerId as string,
          previousStatus: data.previousStatus as SubmissionStatus,
          newStatus: data.newStatus as SubmissionStatus,
          remarks: (data.remarks as string | null) ?? null,
          isAdminOverride: Boolean(data.isAdminOverride),
          overrideReason: (data.overrideReason as string | null) ?? null,
          reviewedAt: (data.reviewedAt as Date) ?? new Date(),
        };
        reviews.push(row);
        return row;
      }),
    },
    achievementStatusHistory: {
      create: jest.fn(async ({ data }: { data: Record<string, unknown> }) => {
        const row: HistoryRow = {
          id: randomUUID(),
          submissionId: data.submissionId as string,
          previousStatus: (data.previousStatus as SubmissionStatus | null) ?? null,
          newStatus: data.newStatus as SubmissionStatus,
          changedBy: data.changedBy as string,
          reason: (data.reason as string | null) ?? null,
          createdAt: new Date(),
        };
        statusHistory.push(row);
        return row;
      }),
    },
    certificate: {
      count: jest.fn(async ({ where }: { where: Record<string, unknown> }) =>
        certificates.filter((c) => {
          if (where.submissionId && c.submissionId !== where.submissionId) return false;
          if (where.institutionId && c.institutionId !== where.institutionId) return false;
          if (where.sha256Hash && c.sha256Hash !== where.sha256Hash) return false;
          if (where.deletedAt === null && c.deletedAt !== null) return false;
          if (where.archivedAt === null && c.archivedAt !== null) return false;
          return true;
        }).length,
      ),
      create: jest.fn(async ({ data }: { data: Record<string, unknown> }) => {
        const row: CertificateRow = {
          id: randomUUID(),
          institutionId: data.institutionId as string,
          submissionId: data.submissionId as string,
          uploadedBy: data.uploadedBy as string,
          storageProvider: 'CLOUDINARY',
          storagePublicId: data.storagePublicId as string,
          resourceType: data.resourceType as string,
          deliveryType: 'authenticated',
          originalFilename: data.originalFilename as string,
          mimeType: data.mimeType as string,
          byteSize: data.byteSize as number,
          sha256Hash: data.sha256Hash as string,
          verificationStatus: data.verificationStatus as CertificateVerificationStatus,
          duplicateWarning: Boolean(data.duplicateWarning),
          verifiedBy: null,
          verifiedAt: null,
          archivedAt: null,
          createdAt: new Date(),
          updatedAt: new Date(),
          deletedAt: null,
        };
        certificates.push(row);
        return row;
      }),
      updateMany: jest.fn(async ({ where, data }: { where: Record<string, unknown>; data: Record<string, unknown> }) => {
        let count = 0;
        for (const c of certificates) {
          if (where.submissionId && c.submissionId !== where.submissionId) continue;
          if (where.institutionId && c.institutionId !== where.institutionId) continue;
          if (where.deletedAt === null && c.deletedAt !== null) continue;
          if (where.archivedAt === null && c.archivedAt !== null) continue;
          if (where.duplicateWarning !== undefined && c.duplicateWarning !== where.duplicateWarning) continue;
          Object.assign(c, data, { updatedAt: new Date() });
          count += 1;
        }
        return { count };
      }),
    },
    auditLog: {
      create: jest.fn(async ({ data }: { data: Record<string, unknown> }) => {
        auditLogs.push(data);
        return { id: randomUUID(), ...data };
      }),
    },
    securityEvent: {
      create: jest.fn(async ({ data }: { data: Record<string, unknown> }) => ({ id: randomUUID(), ...data })),
    },
    user: {
      findMany: jest.fn().mockResolvedValue([]),
    },
    notification: {
      create: jest.fn().mockResolvedValue({ id: 'notif-1' }),
      createMany: jest.fn().mockResolvedValue({ count: 0 }),
    },
    notificationRecipient: {
      createMany: jest.fn().mockResolvedValue({ count: 0 }),
    },
    notificationLog: {
      create: jest.fn().mockResolvedValue({ id: 'nlog-1' }),
      createMany: jest.fn().mockResolvedValue({ count: 0 }),
      findMany: jest.fn().mockResolvedValue([]),
    },
  };

  async function tokenFor(userId: string) {
    const user = users.get(userId)!;
    return jwtService.signAsync(
      { sub: user.id, inst: instId, sid: `sid-${user.id}`, email: user.email, type: 'access' },
      { secret: process.env.JWT_ACCESS_SECRET, expiresIn: '15m' },
    );
  }

  beforeAll(async () => {
    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    })
      .overrideProvider(PrismaService)
      .useValue(mockPrisma)
      .overrideProvider(CertificateStorageService)
      .useValue(mockStorage)
      .compile();

    app = moduleFixture.createNestApplication();
    app.use(cookieParser());
    app.setGlobalPrefix('api');
    app.enableVersioning({ type: VersioningType.URI, defaultVersion: '1' });
    app.useGlobalPipes(new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }));
    app.useGlobalFilters(new GlobalExceptionFilter());
    app.useGlobalInterceptors(new ResponseInterceptor());
    await app.init();

    jwtService = moduleFixture.get<JwtService>(JwtService);
  });

  afterAll(async () => {
    await app.close();
  });

  beforeEach(() => {
    submissions = [];
    certificates = [];
    reviews = [];
    statusHistory = [];
    auditLogs.length = 0;
    jest.clearAllMocks();
  });

  it('runs end-to-end Coordinator review -> CHANGES_REQUESTED -> resubmission v2 -> approval -> Admin override & duplicate visibility', async () => {
    const stuAToken = await tokenFor(stuAUserId);
    const stuBToken = await tokenFor(stuBUserId);
    const coordToken = await tokenFor(coordCsAUserId);
    const adminToken = await tokenFor(adminUserId);

    // Student B creates a submission with same PDF first so Student A triggers duplicate warning
    const subBRes = await request(app.getHttpServer())
      .post('/api/v1/submissions')
      .set('Authorization', `Bearer ${stuBToken}`)
      .send({
        categoryId: catCertReqId,
        enrollmentId: enrBId,
        eventName: 'Team Nat Hackathon',
        organizerName: 'ACM',
        achievementDate: '2026-10-10',
      })
      .expect(201);

    await request(app.getHttpServer())
      .post(`/api/v1/submissions/${subBRes.body.data.id}/certificates`)
      .set('Authorization', `Bearer ${stuBToken}`)
      .attach('file', PDF_BYTES, { filename: 'b.pdf', contentType: 'application/pdf' })
      .expect(201);

    // Student A creates, uploads duplicate PDF, and submits (v1)
    const subARes = await request(app.getHttpServer())
      .post('/api/v1/submissions')
      .set('Authorization', `Bearer ${stuAToken}`)
      .send({
        categoryId: catCertReqId,
        enrollmentId: enrAId,
        eventName: 'Team Nat Hackathon',
        organizerName: 'ACM',
        achievementDate: '2026-10-10',
      })
      .expect(201);
    const subAId = subARes.body.data.id as string;

    await request(app.getHttpServer())
      .post(`/api/v1/submissions/${subAId}/certificates`)
      .set('Authorization', `Bearer ${stuAToken}`)
      .attach('file', PDF_BYTES, { filename: 'a.pdf', contentType: 'application/pdf' })
      .expect(201);

    await request(app.getHttpServer())
      .post(`/api/v1/submissions/${subAId}/submit`)
      .set('Authorization', `Bearer ${stuAToken}`)
      .expect(201);

    // Coordinator queue shows ONLY Section A submission with duplicate warning metadata
    const queueRes = await request(app.getHttpServer())
      .get('/api/v1/reviews/queue?hasDuplicateWarning=true')
      .set('Authorization', `Bearer ${coordToken}`)
      .expect(200);
    expect(queueRes.body.data).toHaveLength(1);
    expect(queueRes.body.data[0].id).toBe(subAId);
    expect(queueRes.body.data[0].hasDuplicateWarning).toBe(true);
    expect(queueRes.body.data[0].duplicateCertificateCount).toBe(1);

    // Start review -> UNDER_REVIEW
    const started = await request(app.getHttpServer())
      .post(`/api/v1/submissions/${subAId}/start-review`)
      .set('Authorization', `Bearer ${coordToken}`)
      .expect(201);
    expect(started.body.data.status).toBe(SubmissionStatus.UNDER_REVIEW);

    // Request correction without remarks fails (400), with remarks succeeds (CHANGES_REQUESTED)
    await request(app.getHttpServer())
      .post(`/api/v1/submissions/${subAId}/request-correction`)
      .set('Authorization', `Bearer ${coordToken}`)
      .send({ remarks: '' })
      .expect(400);

    const corrected = await request(app.getHttpServer())
      .post(`/api/v1/submissions/${subAId}/request-correction`)
      .set('Authorization', `Bearer ${coordToken}`)
      .send({ remarks: 'Add organizer stamp page' })
      .expect(201);
    expect(corrected.body.data.status).toBe(SubmissionStatus.CHANGES_REQUESTED);

    // Student edits and resubmits -> version 2, SUBMITTED
    await request(app.getHttpServer())
      .patch(`/api/v1/submissions/${subAId}`)
      .set('Authorization', `Bearer ${stuAToken}`)
      .send({ positionOrAward: '2nd Prize' })
      .expect(200);
    const resubmitted = await request(app.getHttpServer())
      .post(`/api/v1/submissions/${subAId}/submit`)
      .set('Authorization', `Bearer ${stuAToken}`)
      .expect(201);
    expect(resubmitted.body.data.submissionVersion).toBe(2);

    // Coordinator approves -> APPROVED; duplicate decision -> 409 Conflict
    const approved = await request(app.getHttpServer())
      .post(`/api/v1/submissions/${subAId}/approve`)
      .set('Authorization', `Bearer ${coordToken}`)
      .send({ remarks: 'Verified with team' })
      .expect(201);
    expect(approved.body.data.status).toBe(SubmissionStatus.APPROVED);
    expect(approved.body.data.certificates[0].verificationStatus).toBe(
      CertificateVerificationStatus.VERIFIED,
    );

    await request(app.getHttpServer())
      .post(`/api/v1/submissions/${subAId}/reject`)
      .set('Authorization', `Bearer ${coordToken}`)
      .send({ remarks: 'Cannot change after approval' })
      .expect(409);

    // Coordinator CANNOT override (403); Admin override requires overrideReason (400 if short)
    await request(app.getHttpServer())
      .post(`/api/v1/submissions/${subAId}/override`)
      .set('Authorization', `Bearer ${coordToken}`)
      .send({ decision: 'REJECTED', overrideReason: 'Unauthorized', remarks: 'No' })
      .expect(403);

    await request(app.getHttpServer())
      .post(`/api/v1/submissions/${subAId}/override`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ decision: 'REJECTED', overrideReason: 'no', remarks: 'bad' })
      .expect(400);

    const overridden = await request(app.getHttpServer())
      .post(`/api/v1/submissions/${subAId}/override`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        decision: 'REJECTED',
        overrideReason: 'External audit found invalid organizer letter',
        remarks: 'Revoked by College Admin audit',
      })
      .expect(201);
    expect(overridden.body.data.status).toBe(SubmissionStatus.REJECTED);
    expect(overridden.body.data.reviews).toHaveLength(3);
    expect(overridden.body.data.reviews.some((r: { isAdminOverride: boolean }) => r.isAdminOverride)).toBe(true);
    expect(auditLogs.some((a) => a.action === 'SUBMISSION_ADMIN_OVERRIDDEN')).toBe(true);
  });

  it('enforces HOD read-only, Student self-review prevention, Faculty block, and cross-section/department isolation', async () => {
    const stuAToken = await tokenFor(stuAUserId);
    const stuBToken = await tokenFor(stuBUserId);
    const stuMechToken = await tokenFor(stuMechUserId);
    const coordToken = await tokenFor(coordCsAUserId);
    const hodToken = await tokenFor(hodCsUserId);
    const facultyToken = await tokenFor(facultyCsUserId);

    const subARes = await request(app.getHttpServer())
      .post('/api/v1/submissions')
      .set('Authorization', `Bearer ${stuAToken}`)
      .send({
        categoryId: catCertReqId,
        enrollmentId: enrAId,
        eventName: 'Sec A Event',
        organizerName: 'IEEE',
        achievementDate: '2026-10-01',
      })
      .expect(201);
    const subAId = subARes.body.data.id as string;
    await request(app.getHttpServer())
      .post(`/api/v1/submissions/${subAId}/certificates`)
      .set('Authorization', `Bearer ${stuAToken}`)
      .attach('file', PDF_BYTES, { filename: 'a.pdf', contentType: 'application/pdf' })
      .expect(201);
    await request(app.getHttpServer())
      .post(`/api/v1/submissions/${subAId}/submit`)
      .set('Authorization', `Bearer ${stuAToken}`)
      .expect(201);

    const subBRes = await request(app.getHttpServer())
      .post('/api/v1/submissions')
      .set('Authorization', `Bearer ${stuBToken}`)
      .send({
        categoryId: catCertReqId,
        enrollmentId: enrBId,
        eventName: 'Sec B Event',
        organizerName: 'IEEE',
        achievementDate: '2026-10-01',
      })
      .expect(201);
    const subBId = subBRes.body.data.id as string;
    await request(app.getHttpServer())
      .post(`/api/v1/submissions/${subBId}/certificates`)
      .set('Authorization', `Bearer ${stuBToken}`)
      .attach('file', PDF_BYTES, { filename: 'b.pdf', contentType: 'application/pdf' })
      .expect(201);
    await request(app.getHttpServer())
      .post(`/api/v1/submissions/${subBId}/submit`)
      .set('Authorization', `Bearer ${stuBToken}`)
      .expect(201);

    const subMechRes = await request(app.getHttpServer())
      .post('/api/v1/submissions')
      .set('Authorization', `Bearer ${stuMechToken}`)
      .send({
        categoryId: catCertReqId,
        enrollmentId: enrMechId,
        eventName: 'Mech Event',
        organizerName: 'ASME',
        achievementDate: '2026-10-01',
      })
      .expect(201);
    const subMechId = subMechRes.body.data.id as string;

    // Student cannot self-review or read review queue (403)
    await request(app.getHttpServer())
      .get('/api/v1/reviews/queue')
      .set('Authorization', `Bearer ${stuAToken}`)
      .expect(403);
    await request(app.getHttpServer())
      .post(`/api/v1/submissions/${subAId}/approve`)
      .set('Authorization', `Bearer ${stuAToken}`)
      .expect(403);

    // Faculty cannot access review queue or approve (403)
    await request(app.getHttpServer())
      .get('/api/v1/reviews/queue')
      .set('Authorization', `Bearer ${facultyToken}`)
      .expect(403);
    await request(app.getHttpServer())
      .post(`/api/v1/submissions/${subAId}/approve`)
      .set('Authorization', `Bearer ${facultyToken}`)
      .expect(403);

    // Coordinator A cannot view/approve Section B or Mech submissions (403)
    await request(app.getHttpServer())
      .get(`/api/v1/reviews/submissions/${subBId}`)
      .set('Authorization', `Bearer ${coordToken}`)
      .expect(403);
    await request(app.getHttpServer())
      .post(`/api/v1/submissions/${subBId}/approve`)
      .set('Authorization', `Bearer ${coordToken}`)
      .expect(403);
    await request(app.getHttpServer())
      .post(`/api/v1/submissions/${subMechId}/approve`)
      .set('Authorization', `Bearer ${coordToken}`)
      .expect(403);

    // HOD CS reads CS queue (2 submissions) & detail (200), denied Mech (403), denied write review (403)
    const hodQueue = await request(app.getHttpServer())
      .get('/api/v1/reviews/queue')
      .set('Authorization', `Bearer ${hodToken}`)
      .expect(200);
    expect(hodQueue.body.data).toHaveLength(2);

    await request(app.getHttpServer())
      .get(`/api/v1/reviews/submissions/${subMechId}`)
      .set('Authorization', `Bearer ${hodToken}`)
      .expect(403);
    await request(app.getHttpServer())
      .post(`/api/v1/submissions/${subAId}/approve`)
      .set('Authorization', `Bearer ${hodToken}`)
      .expect(403);
    await request(app.getHttpServer())
      .post(`/api/v1/submissions/${subAId}/override`)
      .set('Authorization', `Bearer ${hodToken}`)
      .send({ decision: 'APPROVED', overrideReason: 'HOD attempt' })
      .expect(403);
  });
});
