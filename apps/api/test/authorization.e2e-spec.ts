import {
  Controller,
  Get,
  INestApplication,
  Param,
  Patch,
  Post,
  UseGuards,
  ValidationPipe,
  VersioningType,
} from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { Test, TestingModule } from '@nestjs/testing';
import cookieParser from 'cookie-parser';
import request from 'supertest';
import { RoleCode } from '@cms/shared';
import { AppModule } from '../src/app.module';
import { RequirePermissions, Roles } from '../src/core/auth/auth-context.interface';
import { GlobalExceptionFilter } from '../src/core/filters/http-exception.filter';
import { ResponseInterceptor } from '../src/core/interceptors/response.interceptor';
import { PrismaService } from '../src/core/prisma/prisma.service';
import type { ResolvedAccessScope } from '../src/modules/authorization/authorization.types';
import { CheckScope, CurrentScope } from '../src/modules/authorization/decorators/scope.decorator';
import { ScopeGuard } from '../src/modules/authorization/guards/scope.guard';
import { PermissionCode } from '../src/modules/authorization/rbac-policy';

/**
 * Test-only controller mounted exclusively inside authorization.e2e-spec.ts
 * to exercise JwtAuthGuard + RolesGuard + ScopeGuard over real HTTP requests.
 */
@Controller('test-authz')
@UseGuards(ScopeGuard)
class AuthzTestHarnessController {
  @Get('institution-admin')
  @Roles(RoleCode.SUPER_ADMIN)
  @RequirePermissions(PermissionCode.INSTITUTION_MANAGE)
  getInstitutionAdminOnly() {
    return { scope: 'institution' };
  }

  @Post('departments/:departmentId/manage')
  @Roles(RoleCode.SUPER_ADMIN, RoleCode.COLLEGE_ADMIN)
  @RequirePermissions(PermissionCode.ACADEMIC_MANAGE)
  @CheckScope({ accessType: 'WRITE' })
  manageDepartment(@Param('departmentId') departmentId: string) {
    return { managed: departmentId };
  }

  @Get('departments/:departmentId/monitor')
  @RequirePermissions(PermissionCode.STUDENTS_READ)
  @CheckScope({
    accessType: 'READ',
    allowHodRead: true,
    allowCoordinatorRead: true,
    allowNarrowedParentList: true,
    allowFacultyRead: false,
  })
  monitorDepartment(
    @Param('departmentId') departmentId: string,
    @CurrentScope() scope: ResolvedAccessScope,
  ) {
    return {
      departmentId,
      coordinatorAssignments: scope.coordinatorAssignments.length,
      hodDepartments: scope.hodDepartmentIds,
    };
  }

  @Get('sections/:sectionId/students')
  @RequirePermissions(PermissionCode.STUDENTS_READ)
  @CheckScope({
    accessType: 'READ',
    allowHodRead: true,
    allowCoordinatorRead: true,
    allowFacultyRead: true,
  })
  listSectionStudents(@Param('sectionId') sectionId: string) {
    return { sectionId };
  }

  @Post('sections/:sectionId/review')
  @RequirePermissions(PermissionCode.SUBMISSIONS_REVIEW)
  @CheckScope({
    accessType: 'WRITE',
    allowCoordinatorWrite: true,
    allowHodRead: false,
    allowFacultyRead: false,
  })
  reviewSectionSubmission(@Param('sectionId') sectionId: string) {
    return { reviewedInSection: sectionId };
  }

  @Get('students/:studentId')
  @RequirePermissions(PermissionCode.STUDENTS_READ)
  @CheckScope({
    accessType: 'READ',
    allowSelfStudent: true,
    allowHodRead: true,
    allowCoordinatorRead: true,
    allowFacultyRead: true,
  })
  getStudent(@Param('studentId') studentId: string) {
    return { studentId };
  }

  @Patch('students/:studentId/contact')
  @RequirePermissions(PermissionCode.STUDENTS_SELF_UPDATE)
  @CheckScope({
    accessType: 'WRITE',
    allowSelfStudent: true,
  })
  updateOwnContact(@Param('studentId') studentId: string) {
    return { updatedStudentId: studentId };
  }
}

describe('Authorization: RolesGuard & ScopeGuard (e2e)', () => {
  let app!: INestApplication;
  let jwtService!: JwtService;

  const instId = '11111111-1111-4111-8111-111111111111';
  const deptCsId = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
  const deptMechId = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
  const progCsId = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';
  const progMechId = 'dddddddd-dddd-4ddd-8ddd-dddddddddddd';
  const branchCsAiId = 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee';
  const branchMechId = 'ffffffff-ffff-4fff-8fff-ffffffffffff';
  const year2026Id = '12121212-1212-4121-8121-121212121212';
  const secCsAId = '23232323-2323-4232-8232-232323232323';
  const secCsBId = '34343434-3434-4343-8343-343434343434';
  const secMechAId = '45454545-4545-4454-8454-454545454545';

  const usersMap = new Map<string, { id: string; email: string; roles: RoleCode[] }>([
    ['super-1', { id: 'super-1', email: 'super@college.edu', roles: [RoleCode.SUPER_ADMIN] }],
    ['admin-1', { id: 'admin-1', email: 'admin@college.edu', roles: [RoleCode.COLLEGE_ADMIN] }],
    ['hod-cs', { id: 'hod-cs', email: 'hod.cs@college.edu', roles: [RoleCode.HOD] }],
    [
      'coord-cs-a',
      {
        id: 'coord-cs-a',
        email: 'coord.csa@college.edu',
        roles: [RoleCode.DEPARTMENT_COORDINATOR],
      },
    ],
    ['fac-cs', { id: 'fac-cs', email: 'faculty.cs@college.edu', roles: [RoleCode.FACULTY] }],
    ['stu-1', { id: 'stu-1', email: 'stu1@college.edu', roles: [RoleCode.STUDENT] }],
    ['stu-2', { id: 'stu-2', email: 'stu2@college.edu', roles: [RoleCode.STUDENT] }],
    ['auditor-1', { id: 'auditor-1', email: 'auditor@college.edu', roles: [RoleCode.AUDITOR] }],
  ]);

  const studentProfiles = [
    {
      id: 'prof-stu-1',
      institutionId: instId,
      userId: 'stu-1',
      deletedAt: null,
      enrollments: [
        {
          deletedAt: null,
          branchId: branchCsAiId,
          academicYearId: year2026Id,
          sectionId: secCsAId,
          branch: { program: { departmentId: deptCsId } },
        },
      ],
    },
    {
      id: 'prof-stu-2',
      institutionId: instId,
      userId: 'stu-2',
      deletedAt: null,
      enrollments: [
        {
          deletedAt: null,
          branchId: branchCsAiId,
          academicYearId: year2026Id,
          sectionId: secCsBId,
          branch: { program: { departmentId: deptCsId } },
        },
      ],
    },
  ];

  const departments = [
    { id: deptCsId, institutionId: instId, hodUserId: 'hod-cs', isActive: true, deletedAt: null },
    { id: deptMechId, institutionId: instId, hodUserId: null, isActive: true, deletedAt: null },
  ];

  const sections = [
    {
      id: secCsAId,
      institutionId: instId,
      branchId: branchCsAiId,
      academicYearId: year2026Id,
      deletedAt: null,
      branch: { id: branchCsAiId, program: { id: progCsId, departmentId: deptCsId } },
    },
    {
      id: secCsBId,
      institutionId: instId,
      branchId: branchCsAiId,
      academicYearId: year2026Id,
      deletedAt: null,
      branch: { id: branchCsAiId, program: { id: progCsId, departmentId: deptCsId } },
    },
    {
      id: secMechAId,
      institutionId: instId,
      branchId: branchMechId,
      academicYearId: year2026Id,
      deletedAt: null,
      branch: { id: branchMechId, program: { id: progMechId, departmentId: deptMechId } },
    },
  ];

  const securityEvents: Array<Record<string, unknown>> = [];

  const mockPrisma = {
    $connect: jest.fn(),
    $disconnect: jest.fn(),
    userSession: {
      findUnique: jest.fn(async ({ where }: { where: { id: string } }) => {
        const user = usersMap.get(where.id.replace('sess-', ''));
        if (!user) return null;
        return {
          id: where.id,
          userId: user.id,
          revokedAt: null,
          expiresAt: new Date(Date.now() + 60_000),
          user: {
            id: user.id,
            institutionId: instId,
            email: user.email,
            isActive: true,
            deletedAt: null,
            institution: { id: instId, isActive: true, deletedAt: null },
            userRoles: user.roles.map((code) => ({ role: { code } })),
          },
        };
      }),
    },
    department: {
      findMany: jest.fn(async ({ where }: { where: { hodUserId?: string; institutionId: string } }) =>
        departments.filter(
          (d) =>
            d.institutionId === where.institutionId &&
            (!where.hodUserId || d.hodUserId === where.hodUserId),
        ),
      ),
      findFirst: jest.fn(async ({ where }: { where: { id: string; institutionId: string } }) =>
        departments.find((d) => d.id === where.id && d.institutionId === where.institutionId) ?? null,
      ),
    },
    coordinatorAssignment: {
      findMany: jest.fn(async ({ where }: { where: { coordinatorUserId: string } }) =>
        where.coordinatorUserId === 'coord-cs-a'
          ? [
              {
                id: 'assign-cs-a',
                departmentId: deptCsId,
                branchId: branchCsAiId,
                academicYearId: year2026Id,
                sectionId: secCsAId,
              },
            ]
          : [],
      ),
    },
    facultyProfile: {
      findMany: jest.fn(async ({ where }: { where: { userId: string } }) =>
        where.userId === 'fac-cs' ? [{ departmentId: deptCsId }] : [],
      ),
    },
    studentProfile: {
      findFirst: jest.fn(
        async ({ where }: { where: { userId?: string; id?: string; institutionId: string } }) =>
          studentProfiles.find(
            (s) =>
              s.institutionId === where.institutionId &&
              (!where.userId || s.userId === where.userId) &&
              (!where.id || s.id === where.id),
          ) ?? null,
      ),
    },
    section: {
      findFirst: jest.fn(async ({ where }: { where: { id: string; institutionId: string } }) =>
        sections.find((s) => s.id === where.id && s.institutionId === where.institutionId) ?? null,
      ),
    },
    securityEvent: {
      create: jest.fn(async ({ data }: { data: Record<string, unknown> }) => {
        securityEvents.push(data);
        return { id: 'sec-evt', ...data };
      }),
    },
  };

  async function tokenFor(userId: string): Promise<string> {
    return jwtService.signAsync(
      {
        sub: userId,
        inst: instId,
        sid: `sess-${userId}`,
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
      controllers: [AuthzTestHarnessController],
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
    securityEvents.length = 0;
  });

  it('rejects unauthenticated requests with 401 and blocks vertical escalation with 403', async () => {
    await request(app.getHttpServer()).get('/api/v1/test-authz/institution-admin').expect(401);

    const adminToken = await tokenFor('admin-1');
    const superToken = await tokenFor('super-1');

    // College Admin cannot access Super Admin institutional management
    await request(app.getHttpServer())
      .get('/api/v1/test-authz/institution-admin')
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(403);

    await request(app.getHttpServer())
      .get('/api/v1/test-authz/institution-admin')
      .set('Authorization', `Bearer ${superToken}`)
      .expect(200);
  });

  it('enforces strict Coordinator section isolation (allowed in Section A, 403 in Section B & Mech)', async () => {
    const coordToken = await tokenFor('coord-cs-a');

    await request(app.getHttpServer())
      .get(`/api/v1/test-authz/sections/${secCsAId}/students`)
      .set('Authorization', `Bearer ${coordToken}`)
      .expect(200);

    await request(app.getHttpServer())
      .post(`/api/v1/test-authz/sections/${secCsAId}/review`)
      .set('Authorization', `Bearer ${coordToken}`)
      .expect(201);

    // Horizontal isolation: same branch, unassigned Section B -> 403
    await request(app.getHttpServer())
      .get(`/api/v1/test-authz/sections/${secCsBId}/students`)
      .set('Authorization', `Bearer ${coordToken}`)
      .expect(403);

    await request(app.getHttpServer())
      .post(`/api/v1/test-authz/sections/${secCsBId}/review`)
      .set('Authorization', `Bearer ${coordToken}`)
      .expect(403);

    // Other department section -> 403
    await request(app.getHttpServer())
      .get(`/api/v1/test-authz/sections/${secMechAId}/students`)
      .set('Authorization', `Bearer ${coordToken}`)
      .expect(403);

    // Student in Section A -> 200; Student in Section B -> 403
    await request(app.getHttpServer())
      .get('/api/v1/test-authz/students/prof-stu-1')
      .set('Authorization', `Bearer ${coordToken}`)
      .expect(200);

    await request(app.getHttpServer())
      .get('/api/v1/test-authz/students/prof-stu-2')
      .set('Authorization', `Bearer ${coordToken}`)
      .expect(403);

    expect(securityEvents.some((e) => e.eventType === 'AUTHORIZATION_SCOPE_DENIED')).toBe(true);
  });

  it('enforces HOD department monitoring (read-only) and blocks HOD from foreign dept or reviews', async () => {
    const hodToken = await tokenFor('hod-cs');

    await request(app.getHttpServer())
      .get(`/api/v1/test-authz/departments/${deptCsId}/monitor`)
      .set('Authorization', `Bearer ${hodToken}`)
      .expect(200);

    await request(app.getHttpServer())
      .get(`/api/v1/test-authz/departments/${deptMechId}/monitor`)
      .set('Authorization', `Bearer ${hodToken}`)
      .expect(403);

    await request(app.getHttpServer())
      .post(`/api/v1/test-authz/sections/${secCsAId}/review`)
      .set('Authorization', `Bearer ${hodToken}`)
      .expect(403);

    await request(app.getHttpServer())
      .post(`/api/v1/test-authz/departments/${deptCsId}/manage`)
      .set('Authorization', `Bearer ${hodToken}`)
      .expect(403);
  });

  it('enforces Faculty read-only access and Student self-only isolation (anti-IDOR)', async () => {
    const facultyToken = await tokenFor('fac-cs');
    const studentToken = await tokenFor('stu-1');
    const auditorToken = await tokenFor('auditor-1');

    // Faculty: read assigned dept student/section -> 200; foreign dept -> 403; write -> 403
    await request(app.getHttpServer())
      .get('/api/v1/test-authz/students/prof-stu-1')
      .set('Authorization', `Bearer ${facultyToken}`)
      .expect(200);

    await request(app.getHttpServer())
      .get(`/api/v1/test-authz/sections/${secMechAId}/students`)
      .set('Authorization', `Bearer ${facultyToken}`)
      .expect(403);

    await request(app.getHttpServer())
      .post(`/api/v1/test-authz/sections/${secCsAId}/review`)
      .set('Authorization', `Bearer ${facultyToken}`)
      .expect(403);

    // Student: self profile read/contact update -> 200; foreign student -> 403; section list -> 403
    await request(app.getHttpServer())
      .get('/api/v1/test-authz/students/prof-stu-1')
      .set('Authorization', `Bearer ${studentToken}`)
      .expect(200);

    await request(app.getHttpServer())
      .patch('/api/v1/test-authz/students/prof-stu-1/contact')
      .set('Authorization', `Bearer ${studentToken}`)
      .expect(200);

    await request(app.getHttpServer())
      .get('/api/v1/test-authz/students/prof-stu-2')
      .set('Authorization', `Bearer ${studentToken}`)
      .expect(403);

    await request(app.getHttpServer())
      .patch('/api/v1/test-authz/students/prof-stu-2/contact')
      .set('Authorization', `Bearer ${studentToken}`)
      .expect(403);

    await request(app.getHttpServer())
      .get(`/api/v1/test-authz/sections/${secCsAId}/students`)
      .set('Authorization', `Bearer ${studentToken}`)
      .expect(403);

    // Auditor: global read -> 200; write -> 403
    await request(app.getHttpServer())
      .get('/api/v1/test-authz/students/prof-stu-2')
      .set('Authorization', `Bearer ${auditorToken}`)
      .expect(200);

    await request(app.getHttpServer())
      .post(`/api/v1/test-authz/departments/${deptCsId}/manage`)
      .set('Authorization', `Bearer ${auditorToken}`)
      .expect(403);
  });
});
