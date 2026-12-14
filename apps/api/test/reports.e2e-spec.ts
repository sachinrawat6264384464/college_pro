import { INestApplication, ValidationPipe, VersioningType } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { Test, TestingModule } from '@nestjs/testing';
import cookieParser from 'cookie-parser';
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { ReportFormat, ReportType, RoleCode, SemesterStatus, SubmissionStatus } from '@cms/shared';
import { AppModule } from '../src/app.module';
import { GlobalExceptionFilter } from '../src/core/filters/http-exception.filter';
import { ResponseInterceptor } from '../src/core/interceptors/response.interceptor';
import { PrismaService } from '../src/core/prisma/prisma.service';

describe('Reports & Exports (e2e)', () => {
  let app!: INestApplication;
  let jwtService!: JwtService;

  const instId = '11111111-1111-4111-8111-111111111111';
  const deptCsId = '22222222-2222-4222-8222-222222222221';
  const deptEceId = '22222222-2222-4222-8222-222222222222';
  const progCsId = '33333333-3333-4333-8333-333333333331';
  const branchCsId = '44444444-4444-4444-8444-444444444441';
  const year2026Id = '55555555-5555-4555-8555-555555555551';
  const secCsAId = '66666666-6666-4666-8666-666666666661';
  const secCsBId = '66666666-6666-4666-8666-666666666662';
  const sem1Id = '77777777-7777-4777-8777-777777777771';
  const catId = '88888888-8888-4888-8888-888888888881';

  const adminId = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1';
  const hodCsId = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa2';
  const coordCsAId = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa3';
  const auditorId = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa4';
  const facultyId = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa5';
  const studentId = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa6';

  const users = [
    { id: adminId, institutionId: instId, email: 'admin@college.edu', fullName: 'Admin', roles: [RoleCode.COLLEGE_ADMIN] },
    { id: hodCsId, institutionId: instId, email: 'hod@college.edu', fullName: 'HOD CSE', roles: [RoleCode.HOD] },
    { id: coordCsAId, institutionId: instId, email: 'coord@college.edu', fullName: 'Coord A', roles: [RoleCode.DEPARTMENT_COORDINATOR] },
    { id: auditorId, institutionId: instId, email: 'auditor@college.edu', fullName: 'Auditor', roles: [RoleCode.AUDITOR] },
    { id: facultyId, institutionId: instId, email: 'faculty@college.edu', fullName: 'Faculty', roles: [RoleCode.FACULTY] },
    { id: studentId, institutionId: instId, email: 'student@college.edu', fullName: 'Student', roles: [RoleCode.STUDENT] },
  ];

  const departments = [
    { id: deptCsId, institutionId: instId, code: 'CSE', name: 'Computer Science', hodUserId: hodCsId, isActive: true, deletedAt: null },
    { id: deptEceId, institutionId: instId, code: 'ECE', name: 'Electronics', hodUserId: null, isActive: true, deletedAt: null },
  ];

  const sections = [
    {
      id: secCsAId,
      institutionId: instId,
      branchId: branchCsId,
      academicYearId: year2026Id,
      name: 'A',
      deletedAt: null,
      branch: { id: branchCsId, code: 'CSE', program: { id: progCsId, departmentId: deptCsId } },
    },
    {
      id: secCsBId,
      institutionId: instId,
      branchId: branchCsId,
      academicYearId: year2026Id,
      name: 'B',
      deletedAt: null,
      branch: { id: branchCsId, code: 'CSE', program: { id: progCsId, departmentId: deptCsId } },
    },
  ];

  const reportJobs: Array<Record<string, unknown>> = [];
  const exportLogs: Array<Record<string, unknown>> = [];
  const auditLogs: Array<Record<string, unknown>> = [];
  const securityEvents: Array<Record<string, unknown>> = [];

  const mockPrisma = {
    $connect: jest.fn(),
    $disconnect: jest.fn(),
    $transaction: jest.fn(),
    userSession: {
      findUnique: jest.fn(async ({ where }: { where: { id: string } }) => {
        const uid = where.id.replace('sess-', '');
        const u = users.find((x) => x.id === uid);
        if (!u) return null;
        return {
          id: where.id,
          userId: u.id,
          revokedAt: null,
          expiresAt: new Date(Date.now() + 60_000),
          user: {
            ...u,
            isActive: true,
            deletedAt: null,
            institution: { id: instId, isActive: true, deletedAt: null },
            userRoles: u.roles.map((code) => ({ role: { code } })),
          },
        };
      }),
    },
    department: {
      findMany: jest.fn(async ({ where }: { where?: { id?: string | { in?: string[] }; hodUserId?: string } }) => {
        return departments.filter((d) => {
          if (where?.hodUserId) return d.hodUserId === where.hodUserId;
          if (typeof where?.id === 'string') return d.id === where.id;
          if (where?.id && typeof where.id === 'object' && where.id.in) return where.id.in.includes(d.id);
          return true;
        });
      }),
      findFirst: jest.fn(async ({ where }: { where: { id?: string } }) =>
        departments.find((d) => d.id === where.id) ?? null,
      ),
    },
    coordinatorAssignment: {
      findMany: jest.fn(async ({ where }: { where?: { coordinatorUserId?: string } }) => {
        if (where?.coordinatorUserId && where.coordinatorUserId !== coordCsAId) return [];
        return [
          {
            id: 'assign-1',
            coordinatorUserId: coordCsAId,
            departmentId: deptCsId,
            branchId: branchCsId,
            academicYearId: year2026Id,
            sectionId: secCsAId,
            coordinator: { fullName: 'Coord A', email: 'coord@college.edu' },
            department: { code: 'CSE' },
            branch: { code: 'CSE' },
            academicYear: { label: '2026-2027' },
            section: { name: 'A' },
          },
        ];
      }),
    },
    facultyProfile: { findMany: jest.fn().mockResolvedValue([]) },
    studentProfile: { findFirst: jest.fn().mockResolvedValue(null) },
    section: {
      findFirst: jest.fn(async ({ where }: { where: { id?: string } }) =>
        sections.find((s) => s.id === where.id) ?? null,
      ),
    },
    studentEnrollment: {
      findMany: jest.fn().mockResolvedValue([
        {
          studentId: 'stu-prof-1',
          branchId: branchCsId,
          academicYearId: year2026Id,
          sectionId: secCsAId,
          student: {
            enrollmentNumber: '2026CSE001',
            user: { fullName: 'Aarav Sharma', email: 'aarav@college.edu' },
          },
          branch: { code: 'CSE', program: { departmentId: deptCsId, department: { code: 'CSE' } } },
          section: { name: 'A' },
          academicYear: { label: '2026-2027' },
        },
      ]),
    },
    achievementSubmission: {
      findMany: jest.fn().mockResolvedValue([
        {
          id: 'sub-1',
          studentId: 'stu-prof-1',
          categoryId: catId,
          semesterId: sem1Id,
          eventName: 'Smart India Hackathon',
          status: SubmissionStatus.APPROVED,
          submittedAt: new Date('2026-10-15T10:00:00.000Z'),
          createdAt: new Date('2026-10-14T10:00:00.000Z'),
          isLate: false,
          category: { name: 'Hackathons', maxPoints: 50 },
          student: { enrollmentNumber: '2026CSE001', user: { fullName: 'Aarav Sharma' } },
          enrollment: {
            branchId: branchCsId,
            academicYearId: year2026Id,
            sectionId: secCsAId,
            section: { name: 'A' },
            branch: { code: 'CSE', program: { departmentId: deptCsId, department: { code: 'CSE' } } },
            academicYear: { label: '2026-2027' },
          },
        },
      ]),
    },
    achievementCategory: {
      findMany: jest.fn().mockResolvedValue([
        { id: catId, code: 'HACK', name: 'Hackathons', maxPoints: 50 },
      ]),
    },
    semester: {
      findMany: jest.fn().mockResolvedValue([
        {
          id: sem1Id,
          number: 1,
          name: 'Odd Sem 2026',
          status: SemesterStatus.ACTIVE,
          submissionDeadline: new Date('2026-12-28T23:59:59.000Z'),
          academicYear: { label: '2026-2027' },
        },
      ]),
    },
    achievementReview: {
      findMany: jest.fn().mockResolvedValue([]),
      groupBy: jest.fn().mockResolvedValue([
        { reviewerId: coordCsAId, newStatus: SubmissionStatus.APPROVED, _count: { id: 1 } },
      ]),
    },
    reportJob: {
      create: jest.fn(async ({ data }: { data: Record<string, unknown> }) => {
        const row = { id: randomUUID(), ...data };
        reportJobs.push(row);
        return row;
      }),
    },
    exportLog: {
      create: jest.fn(async ({ data }: { data: Record<string, unknown> }) => {
        const row = { id: randomUUID(), createdAt: new Date(), ...data };
        exportLogs.push(row);
        return row;
      }),
      findMany: jest.fn(async () => exportLogs),
      count: jest.fn(async () => exportLogs.length),
    },
    auditLog: {
      create: jest.fn(async ({ data }: { data: Record<string, unknown> }) => {
        auditLogs.push(data);
        return { id: randomUUID(), ...data };
      }),
    },
    securityEvent: {
      create: jest.fn(async ({ data }: { data: Record<string, unknown> }) => {
        securityEvents.push(data);
        return { id: randomUUID(), ...data };
      }),
    },
  };

  async function tokenFor(userId: string): Promise<string> {
    return jwtService.signAsync(
      { sub: userId, inst: instId, sid: `sess-${userId}`, type: 'access' },
      { secret: process.env.JWT_ACCESS_SECRET, expiresIn: '15m' },
    );
  }

  beforeAll(async () => {
    mockPrisma.$transaction.mockImplementation(
      async (cb: (tx: typeof mockPrisma) => Promise<unknown>) => cb(mockPrisma),
    );

    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    })
      .overrideProvider(PrismaService)
      .useValue(mockPrisma)
      .compile();

    app = moduleFixture.createNestApplication();
    app.use(cookieParser());
    app.setGlobalPrefix('api');
    app.enableVersioning({ type: VersioningType.URI, defaultVersion: '1' });
    app.useGlobalPipes(
      new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }),
    );
    app.useGlobalFilters(new GlobalExceptionFilter());
    app.useGlobalInterceptors(new ResponseInterceptor());
    await app.init();

    jwtService = app.get(JwtService);
  });

  afterAll(async () => {
    await app?.close();
  });

  beforeEach(() => {
    reportJobs.length = 0;
    exportLogs.length = 0;
    auditLogs.length = 0;
    securityEvents.length = 0;
  });

  it('enforces RBAC on reports read and export (Student & Faculty denied, Auditor read-only)', async () => {
    const [stuToken, facToken, audToken] = await Promise.all([
      tokenFor(studentId),
      tokenFor(facultyId),
      tokenFor(auditorId),
    ]);

    await request(app.getHttpServer())
      .get('/api/v1/reports/departments')
      .set('Authorization', `Bearer ${stuToken}`)
      .expect(403);

    await request(app.getHttpServer())
      .get('/api/v1/reports/students')
      .set('Authorization', `Bearer ${facToken}`)
      .expect(403);

    const audRead = await request(app.getHttpServer())
      .get('/api/v1/reports/departments')
      .set('Authorization', `Bearer ${audToken}`)
      .expect(200);
    expect(audRead.body.data.items).toHaveLength(2);

    await request(app.getHttpServer())
      .post('/api/v1/reports/export')
      .set('Authorization', `Bearer ${audToken}`)
      .send({ reportType: ReportType.DEPARTMENTS, format: ReportFormat.CSV })
      .expect(403);
  });

  it('enforces HOD department scope and Coordinator section scope isolation on report queries & exports', async () => {
    const [hodToken, coordToken] = await Promise.all([
      tokenFor(hodCsId),
      tokenFor(coordCsAId),
    ]);

    // HOD allowed on CSE, denied on ECE
    const hodOk = await request(app.getHttpServer())
      .get(`/api/v1/reports/departments?departmentId=${deptCsId}`)
      .set('Authorization', `Bearer ${hodToken}`)
      .expect(200);
    expect(hodOk.body.data.items[0].departmentCode).toBe('CSE');

    await request(app.getHttpServer())
      .get(`/api/v1/reports/departments?departmentId=${deptEceId}`)
      .set('Authorization', `Bearer ${hodToken}`)
      .expect(403);

    // Coordinator allowed on Section A, denied on unassigned Section B (including on export)
    await request(app.getHttpServer())
      .get(`/api/v1/reports/students?sectionId=${secCsAId}`)
      .set('Authorization', `Bearer ${coordToken}`)
      .expect(200);

    await request(app.getHttpServer())
      .get(`/api/v1/reports/students?sectionId=${secCsBId}`)
      .set('Authorization', `Bearer ${coordToken}`)
      .expect(403);

    await request(app.getHttpServer())
      .post('/api/v1/reports/export')
      .set('Authorization', `Bearer ${coordToken}`)
      .send({
        reportType: ReportType.STUDENTS,
        format: ReportFormat.CSV,
        sectionId: secCsBId,
      })
      .expect(403);
    expect(securityEvents.some((e) => e.eventType === 'AUTHORIZATION_SCOPE_DENIED')).toBe(true);
  });

  it('streams binary CSV, XLSX, and PDF exports cleanly with ReportJob, ExportLog, and AuditLog', async () => {
    const adminToken = await tokenFor(adminId);

    const csvRes = await request(app.getHttpServer())
      .post('/api/v1/reports/export')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ reportType: ReportType.STUDENTS, format: ReportFormat.CSV })
      .expect(200);
    expect(csvRes.headers['content-type']).toContain('text/csv');
    expect(csvRes.headers['content-disposition']).toContain('.csv');
    expect(csvRes.text).toContain('2026CSE001');

    const xlsxRes = await request(app.getHttpServer())
      .post('/api/v1/reports/export')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ reportType: ReportType.CATEGORIES, format: ReportFormat.XLSX })
      .buffer(true)
      .parse((res, cb) => {
        const chunks: Buffer[] = [];
        res.on('data', (chunk: Buffer) => chunks.push(chunk));
        res.on('end', () => cb(null, Buffer.concat(chunks)));
      })
      .expect(200);
    expect(xlsxRes.headers['content-type']).toContain('spreadsheetml.sheet');
    expect((xlsxRes.body as Buffer).subarray(0, 2).toString('utf8')).toBe('PK');

    const pdfRes = await request(app.getHttpServer())
      .post('/api/v1/reports/export')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ reportType: ReportType.DEPARTMENTS, format: ReportFormat.PDF })
      .buffer(true)
      .parse((res, cb) => {
        const chunks: Buffer[] = [];
        res.on('data', (chunk: Buffer) => chunks.push(chunk));
        res.on('end', () => cb(null, Buffer.concat(chunks)));
      })
      .expect(200);
    expect(pdfRes.headers['content-type']).toContain('application/pdf');
    expect((pdfRes.body as Buffer).subarray(0, 5).toString('utf8')).toBe('%PDF-');

    expect(reportJobs).toHaveLength(3);
    expect(exportLogs).toHaveLength(3);
    expect(auditLogs.filter((l) => l.action === 'REPORT_EXPORTED')).toHaveLength(3);
  });
});
