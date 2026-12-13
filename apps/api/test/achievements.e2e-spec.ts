import { INestApplication, ValidationPipe, VersioningType } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { Test, TestingModule } from '@nestjs/testing';
import cookieParser from 'cookie-parser';
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { AchievementLevel, RoleCode, SemesterStatus, SubmissionStatus } from '@cms/shared';
import { AppModule } from '../src/app.module';
import { GlobalExceptionFilter } from '../src/core/filters/http-exception.filter';
import { ResponseInterceptor } from '../src/core/interceptors/response.interceptor';
import { PrismaService } from '../src/core/prisma/prisma.service';

describe('AchievementsModule (e2e)', () => {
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
  const semGraceId = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
  const semClosedId = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';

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
  const enrAGraceId = 'e2e2e2e2-e2e2-42e2-82e2-e2e2e2e2e2e2';
  const enrAClosedId = 'e3e3e3e3-e3e3-43e3-83e3-e3e3e3e3e3e3';
  const enrBId = 'e4e4e4e4-e4e4-44e4-84e4-e4e4e4e4e4e4';
  const enrMechId = 'e5e5e5e5-e5e5-45e5-85e5-e5e5e5e5e5e5';
  const catNoCertId = 'c1c1c1c1-c1c1-41c1-81c1-c1c1c1c1c1c1';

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
    {
      id: semGraceId,
      institutionId: instId,
      number: 2,
      name: 'Sem 2 Grace',
      status: SemesterStatus.ACTIVE,
      closedAt: null,
      submissionDeadline: new Date(Date.now() - 3600_000),
      allowLateSubmissions: true,
      lateSubmissionUntil: new Date(Date.now() + 86_400_000),
    },
    {
      id: semClosedId,
      institutionId: instId,
      number: 3,
      name: 'Sem 3 Closed',
      status: SemesterStatus.CLOSED,
      closedAt: new Date(Date.now() - 86_400_000),
      submissionDeadline: null,
      allowLateSubmissions: false,
      lateSubmissionUntil: null,
    },
  ];

  const enrollments = [
    { id: enrAId, studentId: stuAProfId, branchId: branchCsId, academicYearId: year2026Id, sectionId: secCsAId, semesterId: semActiveId, status: 'ACTIVE', enrolledAt: new Date(), deletedAt: null, branch: branches[0], academicYear: { id: year2026Id, label: '2026-27' }, section: sections[0], semester: semesters[0] },
    { id: enrAGraceId, studentId: stuAProfId, branchId: branchCsId, academicYearId: year2026Id, sectionId: secCsAId, semesterId: semGraceId, status: 'ACTIVE', enrolledAt: new Date(), deletedAt: null, branch: branches[0], academicYear: { id: year2026Id, label: '2026-27' }, section: sections[0], semester: semesters[1] },
    { id: enrAClosedId, studentId: stuAProfId, branchId: branchCsId, academicYearId: year2026Id, sectionId: secCsAId, semesterId: semClosedId, status: 'COMPLETED', enrolledAt: new Date(), deletedAt: null, branch: branches[0], academicYear: { id: year2026Id, label: '2026-27' }, section: sections[0], semester: semesters[2] },
    { id: enrBId, studentId: stuBProfId, branchId: branchCsId, academicYearId: year2026Id, sectionId: secCsBId, semesterId: semActiveId, status: 'ACTIVE', enrolledAt: new Date(), deletedAt: null, branch: branches[0], academicYear: { id: year2026Id, label: '2026-27' }, section: sections[1], semester: semesters[0] },
    { id: enrMechId, studentId: stuMechProfId, branchId: branchMechId, academicYearId: year2026Id, sectionId: secMechAId, semesterId: semActiveId, status: 'ACTIVE', enrolledAt: new Date(), deletedAt: null, branch: branches[1], academicYear: { id: year2026Id, label: '2026-27' }, section: sections[2], semester: semesters[0] },
  ];

  const studentProfiles = [
    { id: stuAProfId, institutionId: instId, userId: stuAUserId, enrollmentNumber: '2026CSE001', deletedAt: null, user: users.get(stuAUserId), enrollments: [enrollments[0]] },
    { id: stuBProfId, institutionId: instId, userId: stuBUserId, enrollmentNumber: '2026CSE002', deletedAt: null, user: users.get(stuBUserId), enrollments: [enrollments[3]] },
    { id: stuMechProfId, institutionId: instId, userId: stuMechUserId, enrollmentNumber: '2026MECH001', deletedAt: null, user: users.get(stuMechUserId), enrollments: [enrollments[4]] },
  ];

  interface CategoryRow {
    id: string;
    institutionId: string;
    code: string;
    name: string;
    description: string | null;
    requiresCertificate: boolean;
    maxPoints: number | null;
    isActive: boolean;
    deletedAt: Date | null;
  }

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

  let categories: CategoryRow[] = [];
  let submissions: SubmissionRow[] = [];
  let statusHistory: Array<Record<string, unknown>> = [];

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
    const history = statusHistory.filter((h) => h.submissionId === sub.id);
    return {
      ...sub,
      student,
      enrollment,
      category,
      semester,
      achievement: null,
      certificates: [],
      reviews: [],
      statusHistory: history,
      _count: { certificates: 0, reviews: 0 },
    };
  }

  const mockPrisma = {
    $connect: jest.fn(),
    $disconnect: jest.fn(),
    $transaction: jest.fn(),
    userSession: {
      findUnique: jest.fn(async ({ where }: { where: { id: string } }) => {
        const user = users.get(where.id.replace('sess-', ''));
        if (!user) return null;
        return {
          id: where.id,
          userId: user.id,
          revokedAt: null,
          expiresAt: new Date(Date.now() + 60_000),
          user: {
            ...user,
            institutionId: instId,
            isActive: true,
            deletedAt: null,
            institution: { id: instId, isActive: true, deletedAt: null },
            userRoles: user.roles.map((code) => ({ role: { code } })),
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
      findMany: jest.fn(async ({ where }: { where: { userId: string } }) =>
        where.userId === facultyCsUserId ? [{ departmentId: deptCsId }] : [],
      ),
    },
    section: {
      findFirst: jest.fn(async ({ where }: { where: { id: string } }) =>
        sections.find((s) => s.id === where.id) ?? null,
      ),
    },
    studentProfile: {
      findFirst: jest.fn(async ({ where }: { where: { userId?: string; id?: string } }) =>
        studentProfiles.find((s) => (!where.userId || s.userId === where.userId) && (!where.id || s.id === where.id)) ?? null,
      ),
    },
    studentEnrollment: {
      findFirst: jest.fn(async ({ where }: { where: { id?: string; studentId?: string; status?: string } }) =>
        enrollments.find(
          (e) =>
            (!where.id || e.id === where.id) &&
            (!where.studentId || e.studentId === where.studentId) &&
            (!where.status || e.status === where.status),
        ) ?? null,
      ),
    },
    achievementCategory: {
      findMany: jest.fn(async () => categories.filter((c) => c.deletedAt === null)),
      count: jest.fn(async () => categories.filter((c) => c.deletedAt === null).length),
      findFirst: jest.fn(async ({ where }: { where: { id?: string; code?: string; isActive?: boolean } }) =>
        categories.find(
          (c) =>
            c.deletedAt === null &&
            (!where.id || c.id === where.id) &&
            (!where.code || c.code === where.code) &&
            (where.isActive === undefined || c.isActive === where.isActive),
        ) ?? null,
      ),
      create: jest.fn(async ({ data }: { data: Omit<CategoryRow, 'id' | 'deletedAt'> }) => {
        const row: CategoryRow = { id: randomUUID(), ...data, deletedAt: null };
        categories.push(row);
        return row;
      }),
    },
    achievement: {
      findFirst: jest.fn().mockResolvedValue(null),
      findMany: jest.fn().mockResolvedValue([]),
      count: jest.fn().mockResolvedValue(0),
    },
    achievementSubmission: {
      findFirst: jest.fn(async ({ where }: { where: { id?: string } }) => {
        const found = submissions.find((s) => s.deletedAt === null && (!where.id || s.id === where.id));
        return found ? hydrateSubmission(found) : null;
      }),
      findMany: jest.fn(async ({ where }: { where: { studentId?: string; enrollment?: Record<string, unknown> } }) => {
        return submissions
          .filter((s) => {
            if (s.deletedAt !== null) return false;
            if (where.studentId && s.studentId !== where.studentId) return false;
            if (where.enrollment) {
              const enr = enrollments.find((e) => e.id === s.enrollmentId);
              if (!enr || !matchesEnrollmentFilter(enr, where.enrollment)) return false;
            }
            return true;
          })
          .map(hydrateSubmission);
      }),
      count: jest.fn(async ({ where }: { where: { studentId?: string; enrollment?: Record<string, unknown> } }) => {
        return submissions.filter((s) => {
          if (s.deletedAt !== null) return false;
          if (where.studentId && s.studentId !== where.studentId) return false;
          if (where.enrollment) {
            const enr = enrollments.find((e) => e.id === s.enrollmentId);
            if (!enr || !matchesEnrollmentFilter(enr, where.enrollment)) return false;
          }
          return true;
        }).length;
      }),
      create: jest.fn(async ({ data }: { data: Record<string, unknown> }) => {
        const id = randomUUID();
        const row: SubmissionRow = {
          id,
          institutionId: data.institutionId as string,
          studentId: data.studentId as string,
          enrollmentId: data.enrollmentId as string,
          semesterId: data.semesterId as string,
          categoryId: data.categoryId as string,
          achievementId: (data.achievementId as string | null) ?? null,
          eventName: data.eventName as string,
          organizerName: data.organizerName as string,
          level: data.level as AchievementLevel,
          achievementDate: data.achievementDate as Date,
          positionOrAward: (data.positionOrAward as string | null) ?? null,
          description: (data.description as string | null) ?? null,
          status: data.status as SubmissionStatus,
          isLate: Boolean(data.isLate),
          submissionVersion: 1,
          submittedAt: (data.submittedAt as Date | null) ?? null,
          lastReviewedAt: null,
          createdAt: new Date(),
          deletedAt: null,
        };
        submissions.push(row);
        const histCreate = (data.statusHistory as { create?: Array<Record<string, unknown>> })?.create ?? [];
        for (const h of histCreate) {
          statusHistory.push({ id: randomUUID(), submissionId: id, ...h, createdAt: new Date() });
        }
        return row;
      }),
      update: jest.fn(async ({ where, data }: { where: { id: string }; data: Partial<SubmissionRow> }) => {
        const found = submissions.find((s) => s.id === where.id);
        if (found) Object.assign(found, data);
        return found;
      }),
    },
    achievementStatusHistory: {
      create: jest.fn(async ({ data }: { data: Record<string, unknown> }) => {
        const item = { id: randomUUID(), ...data, createdAt: new Date() };
        statusHistory.push(item);
        return item;
      }),
    },
    certificate: {
      count: jest.fn().mockResolvedValue(0),
    },
    auditLog: {
      create: jest.fn().mockResolvedValue({ id: 'audit-1' }),
    },
    securityEvent: {
      create: jest.fn().mockResolvedValue({ id: 'sec-1' }),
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
    categories = [
      {
        id: catNoCertId,
        institutionId: instId,
        code: 'WORKSHOP',
        name: 'Workshops',
        description: null,
        requiresCertificate: false,
        maxPoints: 10,
        isActive: true,
        deletedAt: null,
      },
    ];
    submissions = [];
    statusHistory = [];
  });

  it('allows Admin category creation and denies Student/Coordinator from creating categories (403)', async () => {
    const adminToken = await tokenFor(adminUserId);
    const stuToken = await tokenFor(stuAUserId);
    const coordToken = await tokenFor(coordCsAUserId);

    await request(app.getHttpServer())
      .post('/api/v1/achievement-categories')
      .set('Authorization', `Bearer ${stuToken}`)
      .send({ code: 'SPORTS', name: 'Sports' })
      .expect(403);

    await request(app.getHttpServer())
      .post('/api/v1/achievement-categories')
      .set('Authorization', `Bearer ${coordToken}`)
      .send({ code: 'SPORTS', name: 'Sports' })
      .expect(403);

    const created = await request(app.getHttpServer())
      .post('/api/v1/achievement-categories')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ code: 'SPORTS', name: 'Sports', requiresCertificate: true, maxPoints: 20 })
      .expect(201);

    expect(created.body.data.code).toBe('SPORTS');
  });

  it('handles student draft/edit/submit, late grace flag, closed-semester block, and immutability after submit', async () => {
    const stuAToken = await tokenFor(stuAUserId);

    // 1. Create DRAFT on active semester
    const draftRes = await request(app.getHttpServer())
      .post('/api/v1/submissions')
      .set('Authorization', `Bearer ${stuAToken}`)
      .send({
        categoryId: catNoCertId,
        enrollmentId: enrAId,
        eventName: 'Cloud Workshop',
        organizerName: 'ACM',
        level: AchievementLevel.COLLEGE,
        achievementDate: '2026-10-01',
      })
      .expect(201);
    const subId = draftRes.body.data.id as string;
    expect(draftRes.body.data.status).toBe(SubmissionStatus.DRAFT);

    // 2. Edit draft (200) -> Submit (201/200)
    await request(app.getHttpServer())
      .patch(`/api/v1/submissions/${subId}`)
      .set('Authorization', `Bearer ${stuAToken}`)
      .send({ positionOrAward: 'Participant' })
      .expect(200);

    const submitRes = await request(app.getHttpServer())
      .post(`/api/v1/submissions/${subId}/submit`)
      .set('Authorization', `Bearer ${stuAToken}`)
      .expect(201);
    expect(submitRes.body.data.status).toBe(SubmissionStatus.SUBMITTED);
    expect(submitRes.body.data.isLate).toBe(false);

    // 3. Cannot edit or delete after SUBMITTED
    await request(app.getHttpServer())
      .patch(`/api/v1/submissions/${subId}`)
      .set('Authorization', `Bearer ${stuAToken}`)
      .send({ eventName: 'Tampered' })
      .expect(400);

    await request(app.getHttpServer())
      .delete(`/api/v1/submissions/${subId}`)
      .set('Authorization', `Bearer ${stuAToken}`)
      .expect(400);

    // 4. Grace period submission -> isLate = true
    const graceRes = await request(app.getHttpServer())
      .post('/api/v1/submissions')
      .set('Authorization', `Bearer ${stuAToken}`)
      .send({
        categoryId: catNoCertId,
        enrollmentId: enrAGraceId,
        eventName: 'Late Seminar',
        organizerName: 'CSI',
        achievementDate: '2026-10-05',
        submitNow: true,
      })
      .expect(201);
    expect(graceRes.body.data.status).toBe(SubmissionStatus.SUBMITTED);
    expect(graceRes.body.data.isLate).toBe(true);

    // 5. Closed semester -> blocked (400)
    await request(app.getHttpServer())
      .post('/api/v1/submissions')
      .set('Authorization', `Bearer ${stuAToken}`)
      .send({
        categoryId: catNoCertId,
        enrollmentId: enrAClosedId,
        eventName: 'Closed Sem Event',
        organizerName: 'IEEE',
        achievementDate: '2026-09-01',
        submitNow: true,
      })
      .expect(400);
  });

  it('enforces anti-IDOR for Students and cross-section/cross-department isolation for Coordinator, HOD, and Faculty', async () => {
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
        categoryId: catNoCertId,
        enrollmentId: enrAId,
        eventName: 'Event A',
        organizerName: 'Org A',
        achievementDate: '2026-10-01',
      })
      .expect(201);
    const subAId = subARes.body.data.id as string;

    const subBRes = await request(app.getHttpServer())
      .post('/api/v1/submissions')
      .set('Authorization', `Bearer ${stuBToken}`)
      .send({
        categoryId: catNoCertId,
        enrollmentId: enrBId,
        eventName: 'Event B',
        organizerName: 'Org B',
        achievementDate: '2026-10-01',
      })
      .expect(201);
    const subBId = subBRes.body.data.id as string;

    const subMechRes = await request(app.getHttpServer())
      .post('/api/v1/submissions')
      .set('Authorization', `Bearer ${stuMechToken}`)
      .send({
        categoryId: catNoCertId,
        enrollmentId: enrMechId,
        eventName: 'Event Mech',
        organizerName: 'Org Mech',
        achievementDate: '2026-10-01',
      })
      .expect(201);
    const subMechId = subMechRes.body.data.id as string;

    // Student B cannot access/edit/delete Student A's submission (403)
    await request(app.getHttpServer())
      .get(`/api/v1/submissions/${subAId}`)
      .set('Authorization', `Bearer ${stuBToken}`)
      .expect(403);
    await request(app.getHttpServer())
      .patch(`/api/v1/submissions/${subAId}`)
      .set('Authorization', `Bearer ${stuBToken}`)
      .send({ eventName: 'Hijacked' })
      .expect(403);

    // Coordinator (Section A only): sees only Event A in list; 403 on Section B or Mech submission
    const coordList = await request(app.getHttpServer())
      .get('/api/v1/submissions')
      .set('Authorization', `Bearer ${coordToken}`)
      .expect(200);
    expect(coordList.body.data).toHaveLength(1);
    expect(coordList.body.data[0].id).toBe(subAId);

    await request(app.getHttpServer())
      .get(`/api/v1/submissions/${subBId}`)
      .set('Authorization', `Bearer ${coordToken}`)
      .expect(403);
    await request(app.getHttpServer())
      .get(`/api/v1/submissions?sectionId=${secCsBId}`)
      .set('Authorization', `Bearer ${coordToken}`)
      .expect(403);

    // HOD CS sees CS submissions (A + B) and is denied Mech submission (403)
    const hodList = await request(app.getHttpServer())
      .get('/api/v1/submissions')
      .set('Authorization', `Bearer ${hodToken}`)
      .expect(200);
    expect(hodList.body.data).toHaveLength(2);

    await request(app.getHttpServer())
      .get(`/api/v1/submissions/${subMechId}`)
      .set('Authorization', `Bearer ${hodToken}`)
      .expect(403);

    // Faculty CS sees CS (200), denied Mech (403), denied creating submission (403)
    await request(app.getHttpServer())
      .get(`/api/v1/submissions/${subAId}`)
      .set('Authorization', `Bearer ${facultyToken}`)
      .expect(200);
    await request(app.getHttpServer())
      .get(`/api/v1/submissions/${subMechId}`)
      .set('Authorization', `Bearer ${facultyToken}`)
      .expect(403);
    await request(app.getHttpServer())
      .post('/api/v1/submissions')
      .set('Authorization', `Bearer ${facultyToken}`)
      .send({
        categoryId: catNoCertId,
        eventName: 'Invalid',
        organizerName: 'Invalid',
        achievementDate: '2026-10-01',
      })
      .expect(403);
  });
});
