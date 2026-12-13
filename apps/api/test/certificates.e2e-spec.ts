import { BadGatewayException, INestApplication, ValidationPipe, VersioningType } from '@nestjs/common';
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

const PDF_BYTES = Buffer.from('%PDF-1.7\n1 0 obj\n<< /Type /Catalog >>\nendobj\n');
const PNG_BYTES = Buffer.from([
  0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d,
]);

describe('CertificatesModule (e2e)', () => {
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
    [adminUserId, { id: adminUserId, email: 'admin@college.edu', fullName: 'Admin', roles: [RoleCode.COLLEGE_ADMIN] }],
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

  let submissions: SubmissionRow[] = [];
  let certificates: CertificateRow[] = [];
  const auditEvents: Array<Record<string, unknown>> = [];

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
      (input) =>
        `https://api.cloudinary.com/v1_1/demo/${input.resourceType}/download?public_id=${encodeURIComponent(input.publicId)}&expires_at=${input.expiresAtUnix}&attachment=${input.attachment}&signature=signed-mock`,
    ),
  };

  function hydrateSubmission(sub: SubmissionRow) {
    const student = studentProfiles.find((s) => s.id === sub.studentId);
    const enrollment = enrollments.find((e) => e.id === sub.enrollmentId);
    const category = categories.find((c) => c.id === sub.categoryId);
    const semester = semesters.find((s) => s.id === sub.semesterId);
    const activeCerts = certificates.filter((c) => c.submissionId === sub.id && c.deletedAt === null);
    return {
      ...sub,
      student,
      enrollment,
      category,
      semester,
      achievement: null,
      certificates: activeCerts,
      reviews: [],
      statusHistory: [],
      _count: { certificates: activeCerts.length, reviews: 0 },
    };
  }

  function applySelect(row: Record<string, unknown>, select?: Record<string, unknown>): Record<string, unknown> {
    if (!select) return { ...row };
    const out: Record<string, unknown> = {};
    for (const [key, val] of Object.entries(select)) {
      if (val === true) {
        out[key] = row[key];
      } else if (val && typeof val === 'object' && row[key] && typeof row[key] === 'object') {
        const nestedSelect = (val as { select?: Record<string, unknown> }).select;
        out[key] = nestedSelect
          ? applySelect(row[key] as Record<string, unknown>, nestedSelect)
          : row[key];
      }
    }
    return out;
  }

  function hydrateCertificate(cert: CertificateRow) {
    const submission = submissions.find((s) => s.id === cert.submissionId);
    return {
      ...cert,
      submission: submission ? hydrateSubmission(submission) : undefined,
    };
  }

  const mockPrisma: {
    $connect: jest.Mock;
    $disconnect: jest.Mock;
    $transaction: jest.Mock;
    [key: string]: unknown;
  } = {
    $connect: jest.fn(),
    $disconnect: jest.fn(),
    $transaction: jest.fn(
      async <T>(cb: (tx: typeof mockPrisma) => Promise<T>): Promise<T> => cb(mockPrisma),
    ),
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
    user: {
      findFirst: jest.fn(async ({ where }: { where: { id?: string } }) => {
        const u = where.id ? users.get(where.id) : undefined;
        if (!u) return null;
        return {
          id: u.id,
          institutionId: instId,
          email: u.email,
          isActive: true,
          deletedAt: null,
          userRoles: u.roles.map((r) => ({ role: { code: r } })),
        };
      }),
      findMany: jest.fn().mockResolvedValue([]),
    },
    department: {
      findMany: jest.fn(async ({ where }: { where: { hodUserId?: string } }) => {
        if (where.hodUserId === hodCsUserId) return [{ id: deptCsId }];
        return [];
      }),
    },
    coordinatorAssignment: {
      findMany: jest.fn(async ({ where }: { where: { coordinatorUserId?: string } }) => {
        if (where.coordinatorUserId === coordCsAUserId) {
          return [{ id: 'assign-1', departmentId: deptCsId, branchId: branchCsId, academicYearId: year2026Id, sectionId: secCsAId }];
        }
        return [];
      }),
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
    },
    achievementStatusHistory: {
      create: jest.fn(async ({ data }: { data: Record<string, unknown> }) => ({ id: randomUUID(), ...data })),
    },
    certificate: {
      count: jest.fn(async ({ where }: { where: Record<string, unknown> }) => {
        return certificates.filter((c) => {
          if (where.submissionId && c.submissionId !== where.submissionId) return false;
          if (where.institutionId && c.institutionId !== where.institutionId) return false;
          if (where.sha256Hash && c.sha256Hash !== where.sha256Hash) return false;
          if (where.deletedAt === null && c.deletedAt !== null) return false;
          if (where.archivedAt === null && c.archivedAt !== null) return false;
          if (where.id && typeof where.id === 'object' && 'not' in where.id) {
            if (c.id === (where.id as { not: string }).not) return false;
          }
          return true;
        }).length;
      }),
      findMany: jest.fn(async ({ where, select }: { where: Record<string, unknown>; select?: Record<string, unknown> }) => {
        return certificates
          .filter((c) => {
            if (where.submissionId && c.submissionId !== where.submissionId) return false;
            if (where.institutionId && c.institutionId !== where.institutionId) return false;
            if (where.sha256Hash && c.sha256Hash !== where.sha256Hash) return false;
            if (where.deletedAt === null && c.deletedAt !== null) return false;
            if (where.archivedAt === null && c.archivedAt !== null) return false;
            if (where.id && typeof where.id === 'object' && 'not' in where.id) {
              if (c.id === (where.id as { not: string }).not) return false;
            }
            return true;
          })
          .map((c) => applySelect(hydrateCertificate(c) as unknown as Record<string, unknown>, select));
      }),
      findFirst: jest.fn(async ({ where, select }: { where: { id?: string; institutionId?: string }; select?: Record<string, unknown> }) => {
        const cert = certificates.find(
          (c) => c.id === where.id && (!where.institutionId || c.institutionId === where.institutionId) && c.deletedAt === null,
        );
        return cert
          ? applySelect(hydrateCertificate(cert) as unknown as Record<string, unknown>, select)
          : null;
      }),
      create: jest.fn(async ({ data, select }: { data: Record<string, unknown>; select?: Record<string, unknown> }) => {
        const now = new Date();
        const row: CertificateRow = {
          id: randomUUID(),
          institutionId: data.institutionId as string,
          submissionId: data.submissionId as string,
          uploadedBy: data.uploadedBy as string,
          storageProvider: (data.storageProvider as string) ?? 'CLOUDINARY',
          storagePublicId: data.storagePublicId as string,
          resourceType: data.resourceType as string,
          deliveryType: (data.deliveryType as string) ?? 'authenticated',
          originalFilename: data.originalFilename as string,
          mimeType: data.mimeType as string,
          byteSize: data.byteSize as number,
          sha256Hash: data.sha256Hash as string,
          verificationStatus: data.verificationStatus as CertificateVerificationStatus,
          duplicateWarning: Boolean(data.duplicateWarning),
          verifiedBy: null,
          verifiedAt: null,
          archivedAt: null,
          createdAt: now,
          updatedAt: now,
          deletedAt: null,
        };
        certificates.push(row);
        return applySelect(row as unknown as Record<string, unknown>, select);
      }),
      update: jest.fn(async ({ where, data, select }: { where: { id: string }; data: Record<string, unknown>; select?: Record<string, unknown> }) => {
        const row = certificates.find((c) => c.id === where.id);
        if (!row) throw new Error('Cert not found');
        Object.assign(row, data, { updatedAt: new Date() });
        return applySelect(row as unknown as Record<string, unknown>, select);
      }),
    },
    auditLog: {
      create: jest.fn(async ({ data }: { data: Record<string, unknown> }) => {
        auditEvents.push(data);
        return { id: randomUUID(), ...data };
      }),
    },
    securityEvent: {
      create: jest.fn(async ({ data }: { data: Record<string, unknown> }) => ({ id: randomUUID(), ...data })),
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
      {
        sub: user.id,
        inst: instId,
        sid: `sid-${user.id}`,
        email: user.email,
        type: 'access',
      },
      {
        secret: process.env.JWT_ACCESS_SECRET,
        expiresIn: '15m',
      },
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
    auditEvents.length = 0;
    jest.clearAllMocks();
  });

  it('rejects magic-byte/MIME spoofing (400) and handles Cloudinary failure gracefully (502)', async () => {
    const stuAToken = await tokenFor(stuAUserId);
    const subRes = await request(app.getHttpServer())
      .post('/api/v1/submissions')
      .set('Authorization', `Bearer ${stuAToken}`)
      .send({
        categoryId: catCertReqId,
        enrollmentId: enrAId,
        eventName: 'Cyber Security CTF',
        organizerName: 'IIT',
        achievementDate: '2026-10-01',
      })
      .expect(201);
    const subId = subRes.body.data.id as string;

    // 1. Disguised executable claiming application/pdf -> 400
    await request(app.getHttpServer())
      .post(`/api/v1/submissions/${subId}/certificates`)
      .set('Authorization', `Bearer ${stuAToken}`)
      .attach('file', Buffer.from('MZ\x90\x00\x03\x00\x00\x00'), {
        filename: 'payload.pdf',
        contentType: 'application/pdf',
      })
      .expect(400);

    // 2. PNG magic bytes claiming application/pdf -> 400
    await request(app.getHttpServer())
      .post(`/api/v1/submissions/${subId}/certificates`)
      .set('Authorization', `Bearer ${stuAToken}`)
      .attach('file', PNG_BYTES, {
        filename: 'mismatch.pdf',
        contentType: 'application/pdf',
      })
      .expect(400);

    // 3. Cloudinary outage -> 502 with zero DB records written
    (mockStorage.upload as jest.Mock).mockRejectedValueOnce(new BadGatewayException('Cloudinary down'));
    await request(app.getHttpServer())
      .post(`/api/v1/submissions/${subId}/certificates`)
      .set('Authorization', `Bearer ${stuAToken}`)
      .attach('file', PDF_BYTES, {
        filename: 'valid.pdf',
        contentType: 'application/pdf',
      })
      .expect(502);

    expect(certificates).toHaveLength(0);
  });

  it('enforces upload -> duplicate SHA-256 warning -> signed download -> anti-IDOR & RBAC/Scope isolation', async () => {
    const stuAToken = await tokenFor(stuAUserId);
    const stuBToken = await tokenFor(stuBUserId);
    const stuMechToken = await tokenFor(stuMechUserId);
    const coordToken = await tokenFor(coordCsAUserId);
    const hodToken = await tokenFor(hodCsUserId);
    const facultyToken = await tokenFor(facultyCsUserId);
    const adminToken = await tokenFor(adminUserId);

    // Student A and Student B create submissions
    const subARes = await request(app.getHttpServer())
      .post('/api/v1/submissions')
      .set('Authorization', `Bearer ${stuAToken}`)
      .send({
        categoryId: catCertReqId,
        enrollmentId: enrAId,
        eventName: 'Team Hackathon',
        organizerName: 'ACM',
        achievementDate: '2026-10-10',
      })
      .expect(201);
    const subAId = subARes.body.data.id as string;

    const subBRes = await request(app.getHttpServer())
      .post('/api/v1/submissions')
      .set('Authorization', `Bearer ${stuBToken}`)
      .send({
        categoryId: catCertReqId,
        enrollmentId: enrBId,
        eventName: 'Team Hackathon',
        organizerName: 'ACM',
        achievementDate: '2026-10-10',
      })
      .expect(201);
    const subBId = subBRes.body.data.id as string;

    // Student A cannot submit without a certificate because requiresCertificate=true (400)
    await request(app.getHttpServer())
      .post(`/api/v1/submissions/${subAId}/submit`)
      .set('Authorization', `Bearer ${stuAToken}`)
      .expect(400);

    // Student A uploads PDF certificate (no duplicate yet)
    const uploadA = await request(app.getHttpServer())
      .post(`/api/v1/submissions/${subAId}/certificates`)
      .set('Authorization', `Bearer ${stuAToken}`)
      .attach('file', PDF_BYTES, {
        filename: 'team-cert.pdf',
        contentType: 'application/pdf',
      })
      .expect(201);
    const certAId = uploadA.body.data.id as string;
    expect(uploadA.body.data.duplicateWarning).toBe(false);
    expect(uploadA.body.data.storagePublicId).toBeUndefined();

    // Student B uploads identical bytes -> succeeds (201) with duplicateWarning: true
    const uploadB = await request(app.getHttpServer())
      .post(`/api/v1/submissions/${subBId}/certificates`)
      .set('Authorization', `Bearer ${stuBToken}`)
      .attach('file', PDF_BYTES, {
        filename: 'teammate-cert.pdf',
        contentType: 'application/pdf',
      })
      .expect(201);
    const certBId = uploadB.body.data.id as string;
    expect(uploadB.body.data.duplicateWarning).toBe(true);
    expect(uploadB.body.data.verificationStatus).toBe(CertificateVerificationStatus.FLAGGED_DUPLICATE);

    // Student A can now submit the achievement (201)
    await request(app.getHttpServer())
      .post(`/api/v1/submissions/${subAId}/submit`)
      .set('Authorization', `Bearer ${stuAToken}`)
      .expect(201);

    // Student A cannot delete or replace after submission is SUBMITTED (400)
    await request(app.getHttpServer())
      .delete(`/api/v1/certificates/${certAId}`)
      .set('Authorization', `Bearer ${stuAToken}`)
      .expect(400);

    // Anti-IDOR: Student B / Student Mech cannot access or download Student A certificate (403)
    await request(app.getHttpServer())
      .get(`/api/v1/certificates/${certAId}`)
      .set('Authorization', `Bearer ${stuBToken}`)
      .expect(403);
    await request(app.getHttpServer())
      .get(`/api/v1/certificates/${certAId}/download`)
      .set('Authorization', `Bearer ${stuMechToken}`)
      .expect(403);
    await request(app.getHttpServer())
      .post(`/api/v1/submissions/${subAId}/certificates`)
      .set('Authorization', `Bearer ${stuBToken}`)
      .attach('file', PNG_BYTES, { filename: 'intrude.png', contentType: 'image/png' })
      .expect(403);

    // Student CANNOT inspect duplicate matches endpoint (403)
    await request(app.getHttpServer())
      .get(`/api/v1/certificates/${certBId}/duplicates`)
      .set('Authorization', `Bearer ${stuBToken}`)
      .expect(403);

    // Faculty CANNOT access private student certificates (403)
    await request(app.getHttpServer())
      .get(`/api/v1/certificates/${certAId}`)
      .set('Authorization', `Bearer ${facultyToken}`)
      .expect(403);

    // Coordinator Section A can access & get signed download URL for Cert A (200), denied Cert B in Section B (403)
    const dlCoord = await request(app.getHttpServer())
      .get(`/api/v1/certificates/${certAId}/download?mode=download`)
      .set('Authorization', `Bearer ${coordToken}`)
      .expect(200);
    expect(dlCoord.body.data.url).toContain('signature=signed-mock');
    expect(dlCoord.body.data.url).toContain('attachment=true');

    await request(app.getHttpServer())
      .get(`/api/v1/certificates/${certBId}`)
      .set('Authorization', `Bearer ${coordToken}`)
      .expect(403);

    // Coordinator A inspects duplicates on Cert A and sees masked student identity for out-of-scope Section B match
    const dupCoord = await request(app.getHttpServer())
      .get(`/api/v1/certificates/${certAId}/duplicates`)
      .set('Authorization', `Bearer ${coordToken}`)
      .expect(200);
    expect(dupCoord.body.data.matchCount).toBe(1);
    expect(dupCoord.body.data.matches[0].student).toBeNull();

    // HOD CS can view both Cert A & Cert B and inspect full duplicate details in CS
    const dupHod = await request(app.getHttpServer())
      .get(`/api/v1/certificates/${certAId}/duplicates`)
      .set('Authorization', `Bearer ${hodToken}`)
      .expect(200);
    expect(dupHod.body.data.matches[0].student.enrollmentNumber).toBe('2026CSE002');

    // Admin can archive Cert A non-destructively (201) without deleting historical link
    const archived = await request(app.getHttpServer())
      .post(`/api/v1/certificates/${certAId}/archive`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ reason: 'Audit verification completed' })
      .expect(201);
    expect(archived.body.data.verificationStatus).toBe(CertificateVerificationStatus.ARCHIVED);

    // Student B can replace draft certificate on Sub B cleanly
    const replaced = await request(app.getHttpServer())
      .post(`/api/v1/certificates/${certBId}/replace`)
      .set('Authorization', `Bearer ${stuBToken}`)
      .attach('file', PNG_BYTES, { filename: 'fixed.png', contentType: 'image/png' })
      .expect(201);
    expect(replaced.body.data.replacedCertificateId).toBe(certBId);
    expect(replaced.body.data.mimeType).toBe('image/png');
    expect(mockStorage.delete).toHaveBeenCalledTimes(1); // Purged old unsubmitted draft asset
  });
});
