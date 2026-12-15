import { INestApplication, NotFoundException, UnprocessableEntityException, ValidationPipe, VersioningType, ConflictException, ForbiddenException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Test, TestingModule } from '@nestjs/testing';
import cookieParser from 'cookie-parser';
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import {
  AchievementLevel,
  AnnouncementStatus,
  CertificateVerificationStatus,
  EnrollmentStatus,
  NotificationChannel,
  NotificationDeliveryStatus,
  NotificationPriority,
  NotificationType,
  ReportFormat,
  ReportJobStatus,
  ReportType,
  RoleCode,
  SemesterStatus,
  StudentStatus,
  SubmissionStatus,
} from '@cms/shared';
import { AppModule } from '../src/app.module';
import type { AuthenticatedUser } from '../src/core/auth/auth-context.interface';
import { GlobalExceptionFilter } from '../src/core/filters/http-exception.filter';
import { configureSwagger } from '../src/core/http/swagger.util';
import { ResponseInterceptor } from '../src/core/interceptors/response.interceptor';
import { PrismaService } from '../src/core/prisma/prisma.service';
import { AcademicService } from '../src/modules/academic/academic.service';
import { AchievementsService } from '../src/modules/achievements/achievements.service';
import { hashPassword } from '../src/modules/auth/utils/auth-crypto.util';
import { ScopeResolverService } from '../src/modules/authorization/scope-resolver.service';
import { CertificateStorageService } from '../src/modules/certificates/certificate-storage.service';
import { CertificatesService } from '../src/modules/certificates/certificates.service';
import { MailService } from '../src/modules/mail/mail.service';
import { AnnouncementsService } from '../src/modules/notifications/announcements.service';
import { NotificationDispatcherService } from '../src/modules/notifications/notification-dispatcher.service';
import { NotificationOutboxService } from '../src/modules/notifications/notification-outbox.service';
import { MAX_EMAIL_DELIVERY_ATTEMPTS } from '../src/modules/notifications/notification-policy.util';
import { NotificationSchedulerService } from '../src/modules/notifications/notification-scheduler.service';
import { NotificationsService } from '../src/modules/notifications/notifications.service';
import { OverrideDecisionStatus } from '../src/modules/reviews/dto/reviews.dto';
import { ReviewsService } from '../src/modules/reviews/reviews.service';
import { CoordinatorsService } from '../src/modules/coordinators/coordinators.service';
import { BulkImportService } from '../src/modules/students/bulk-import.service';
import { StudentsService } from '../src/modules/students/students.service';
import { UsersService } from '../src/modules/users/users.service';

describe('Neon PostgreSQL Live Integration (real DB + transactions)', () => {
  let app!: INestApplication;
  let prisma!: PrismaService;
  let usersService!: UsersService;
  let academicService!: AcademicService;
  let coordinatorsService!: CoordinatorsService;
  let studentsService!: StudentsService;
  let bulkImportService!: BulkImportService;
  let scopeResolver!: ScopeResolverService;
  let achievementsService!: AchievementsService;
  let certificatesService!: CertificatesService;
  let reviewsService!: ReviewsService;
  let notificationsService!: NotificationsService;
  let announcementsService!: AnnouncementsService;
  let notificationDispatcher!: NotificationDispatcherService;
  let notificationOutbox!: NotificationOutboxService;
  let notificationScheduler!: NotificationSchedulerService;
  let mailService!: MailService;

  const runSuffix = randomUUID().slice(0, 8).toUpperCase();
  let institutionId = '';
  let superActor!: AuthenticatedUser;
  let adminActor!: AuthenticatedUser;
  let submittedSubId = '';

  // Shared entities across ordered integration checks
  let hodUserId = '';
  let coordUserId = '';
  let coordEmail = '';
  let deptCsId = '';
  let branchId = '';
  let academicYearId = '';
  let academicYearLabel = '';
  let branchCode = '';
  let sectionAId = '';
  let sectionBId = '';
  let sem1Id = '';
  let sem2Id = '';
  let studentAId = '';
  let studentAEmail = '';
  let studentBId = '';

  async function cleanupTestInstitutions(): Promise<void> {
    if (!prisma) return;
    const testInsts = await prisma.institution.findMany({
      where: { code: { startsWith: 'TEST_' } },
      select: { id: true },
    });
    const testInstIds = testInsts.map((i) => i.id);
    if (testInstIds.length === 0) return;

    // Wave 0: notifications, announcements, certificates, reviews, status history, submissions, achievement catalog & categories
    await Promise.all([
      prisma.announcementRead.deleteMany({
        where: { announcement: { institutionId: { in: testInstIds } } },
      }),
      prisma.notificationLog.deleteMany({
        where: { notification: { institutionId: { in: testInstIds } } },
      }),
      prisma.notificationRecipient.deleteMany({
        where: { notification: { institutionId: { in: testInstIds } } },
      }),
      prisma.userNotificationPreference.deleteMany({
        where: { institutionId: { in: testInstIds } },
      }),
      prisma.certificate.deleteMany({ where: { institutionId: { in: testInstIds } } }),
      prisma.achievementReview.deleteMany({
        where: { submission: { institutionId: { in: testInstIds } } },
      }),
      prisma.achievementStatusHistory.deleteMany({
        where: { submission: { institutionId: { in: testInstIds } } },
      }),
    ]);
    await Promise.all([
      prisma.announcement.deleteMany({ where: { institutionId: { in: testInstIds } } }),
      prisma.notification.deleteMany({ where: { institutionId: { in: testInstIds } } }),
      prisma.achievementSubmission.deleteMany({ where: { institutionId: { in: testInstIds } } }),
    ]);
    await prisma.achievement.deleteMany({ where: { institutionId: { in: testInstIds } } });
    await prisma.achievementCategory.deleteMany({ where: { institutionId: { in: testInstIds } } });

    // Wave 1: independent leaf logs, auth tokens, enrollments & coordinator assignments
    await prisma.exportLog.deleteMany({ where: { institutionId: { in: testInstIds } } });
    await Promise.all([
      prisma.reportJob.deleteMany({ where: { institutionId: { in: testInstIds } } }),
      prisma.auditLog.deleteMany({ where: { institutionId: { in: testInstIds } } }),
      prisma.securityEvent.deleteMany({ where: { institutionId: { in: testInstIds } } }),
      prisma.loginHistory.deleteMany({ where: { user: { institutionId: { in: testInstIds } } } }),
      prisma.userSession.deleteMany({ where: { user: { institutionId: { in: testInstIds } } } }),
      prisma.passwordResetToken.deleteMany({
        where: { user: { institutionId: { in: testInstIds } } },
      }),
      prisma.studentStatusHistory.deleteMany({
        where: { student: { institutionId: { in: testInstIds } } },
      }),
      prisma.studentEnrollment.deleteMany({
        where: { student: { institutionId: { in: testInstIds } } },
      }),
      prisma.coordinatorAssignment.deleteMany({ where: { institutionId: { in: testInstIds } } }),
    ]);

    // Wave 2: profiles, semesters, sections (now safe after assignments & enrollments deleted)
    await Promise.all([
      prisma.studentProfile.deleteMany({ where: { institutionId: { in: testInstIds } } }),
      prisma.facultyProfile.deleteMany({ where: { institutionId: { in: testInstIds } } }),
      prisma.semester.deleteMany({ where: { institutionId: { in: testInstIds } } }),
      prisma.section.deleteMany({ where: { institutionId: { in: testInstIds } } }),
    ]);

    // Wave 3: academic years & branches
    await Promise.all([
      prisma.academicYear.deleteMany({ where: { institutionId: { in: testInstIds } } }),
      prisma.branch.deleteMany({ where: { institutionId: { in: testInstIds } } }),
    ]);

    // Wave 4: programs -> departments -> campuses & user roles
    await prisma.program.deleteMany({ where: { institutionId: { in: testInstIds } } });
    await prisma.department.deleteMany({ where: { institutionId: { in: testInstIds } } });
    await Promise.all([
      prisma.campus.deleteMany({ where: { institutionId: { in: testInstIds } } }),
      prisma.userRole.deleteMany({ where: { user: { institutionId: { in: testInstIds } } } }),
    ]);

    // Wave 5: drain any notification rows written mid-cleanup before removing users & institutions
    await Promise.all([
      prisma.notificationLog.deleteMany({
        where: { notification: { institutionId: { in: testInstIds } } },
      }),
      prisma.notificationRecipient.deleteMany({
        where: { notification: { institutionId: { in: testInstIds } } },
      }),
    ]);
    await prisma.notification.deleteMany({ where: { institutionId: { in: testInstIds } } });
    await prisma.user.deleteMany({ where: { institutionId: { in: testInstIds } } });
    await prisma.institution.deleteMany({ where: { id: { in: testInstIds } } });
  }

  beforeAll(async () => {
    const mockStorage: CertificateStorageService = {
      isConfigured: () => true,
      upload: async (input) => ({
        publicId: `${input.folder}/${input.publicId}.${input.extension}`,
        resourceType: input.resourceType,
        deliveryType: 'authenticated',
        bytes: input.buffer.length,
      }),
      delete: async () => undefined,
      createSignedAccessUrl: (input) =>
        `https://api.cloudinary.com/v1_1/test/${input.resourceType}/download?public_id=${encodeURIComponent(input.publicId)}&expires_at=${input.expiresAtUnix}&signature=test-sig`,
    };

    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    })
      .overrideProvider(CertificateStorageService)
      .useValue(mockStorage)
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

    prisma = app.get(PrismaService);
    usersService = app.get(UsersService);
    academicService = app.get(AcademicService);
    coordinatorsService = app.get(CoordinatorsService);
    studentsService = app.get(StudentsService);
    bulkImportService = app.get(BulkImportService);
    scopeResolver = app.get(ScopeResolverService);
    achievementsService = app.get(AchievementsService);
    certificatesService = app.get(CertificatesService);
    reviewsService = app.get(ReviewsService);
    notificationsService = app.get(NotificationsService);
    announcementsService = app.get(AnnouncementsService);
    notificationDispatcher = app.get(NotificationDispatcherService);
    notificationOutbox = app.get(NotificationOutboxService);
    notificationScheduler = app.get(NotificationSchedulerService);
    mailService = app.get(MailService);

    await cleanupTestInstitutions();

    const inst = await prisma.institution.create({
      data: {
        code: `TEST_${runSuffix}`,
        name: `Test College ${runSuffix}`,
      },
    });
    institutionId = inst.id;

    const adminRole = await prisma.role.findUniqueOrThrow({
      where: { code: RoleCode.ADMIN },
    });
    const superHash = await hashPassword('SuperAdmin@2026!');
    const superUser = await prisma.user.create({
      data: {
        institutionId,
        email: `super.${runSuffix.toLowerCase()}@testcollege.edu`,
        passwordHash: superHash,
        fullName: 'Lead Admin',
        isActive: true,
      },
    });
    await prisma.userRole.create({
      data: { userId: superUser.id, roleId: adminRole.id },
    });

    superActor = {
      userId: superUser.id,
      institutionId,
      email: superUser.email,
      roles: [RoleCode.ADMIN],
    };
  }, 60000);

  afterAll(async () => {
    try {
      await cleanupTestInstitutions();
    } finally {
      await app?.close();
    }
  }, 60000);

  it('1. verifies the 3 seeded system roles exist in Neon PostgreSQL', async () => {
    const roles = await prisma.role.findMany({ orderBy: { code: 'asc' } });
    expect(roles).toHaveLength(3);
    expect(roles.map((r) => r.code).sort()).toEqual(Object.values(RoleCode).sort());
  });

  it('2. creates and updates users with Argon2id, role checks, and audit logs', async () => {
    const adminUser = await usersService.create(
      superActor,
      {
        email: `admin.${runSuffix.toLowerCase()}@testcollege.edu`,
        fullName: 'College Admin Two',
        password: 'CollegeAdmin@2026!',
        roles: [RoleCode.ADMIN],
      },
      {},
    );
    adminActor = {
      userId: adminUser.id,
      institutionId,
      email: adminUser.email,
      roles: [RoleCode.ADMIN],
    };

    const updatedAdmin = await usersService.update(
      superActor,
      adminUser.id,
      { phone: '+91-9876500001' },
      {},
    );
    expect(updatedAdmin.phone).toBe('+91-9876500001');

    const [hodUser, coordUser] = await Promise.all([
      usersService.create(
        adminActor,
        {
          email: `hod.${runSuffix.toLowerCase()}@testcollege.edu`,
          fullName: 'Dr. Dept Lead CS',
          password: 'HodPass@2026!',
          roles: [RoleCode.DEPARTMENT_COORDINATOR],
        },
        {},
      ),
      usersService.create(
        adminActor,
        {
          email: `coord.${runSuffix.toLowerCase()}@testcollege.edu`,
          fullName: 'Coordinator Sec A',
          password: 'CoordPass@2026!',
          roles: [RoleCode.DEPARTMENT_COORDINATOR],
        },
        {},
      ),
    ]);

    hodUserId = hodUser.id;
    coordUserId = coordUser.id;
    coordEmail = coordUser.email;
  });

  it('3. creates department and full academic structure in Neon PostgreSQL', async () => {
    const campus = await academicService.createCampus(
      superActor,
      { code: `MAIN_${runSuffix}`, name: 'Main Campus' },
      {},
    );
    const deptCs = await academicService.createDepartment(
      adminActor,
      { campusId: campus.id, code: `CSE_${runSuffix}`, name: 'Computer Science', hodUserId },
      {},
    );
    deptCsId = deptCs.id;

    const prog = await academicService.createProgram(
      adminActor,
      { departmentId: deptCs.id, code: `BTECH_${runSuffix}`, name: 'B.Tech CSE', durationYears: 4 },
      {},
    );
    const branch = await academicService.createBranch(
      adminActor,
      { programId: prog.id, code: `CSE_${runSuffix}`, name: 'CSE Core' },
      {},
    );
    branchId = branch.id;
    branchCode = branch.code;

    const academicYear = await academicService.createAcademicYear(
      adminActor,
      {
        label: `2026-2027-${runSuffix}`,
        startDate: '2026-07-01',
        endDate: '2027-06-30',
        isCurrent: true,
      },
      {},
    );
    academicYearId = academicYear.id;
    academicYearLabel = academicYear.label;

    const [sectionA, sectionB, sem1, sem2] = await Promise.all([
      academicService.createSection(
        adminActor,
        { branchId, academicYearId, name: 'A', capacity: 60 },
        {},
      ),
      academicService.createSection(
        adminActor,
        { branchId, academicYearId, name: 'B', capacity: 60 },
        {},
      ),
      academicService.createSemester(
        adminActor,
        {
          academicYearId,
          number: 3,
          name: 'Semester 3',
          startDate: '2026-07-01',
          endDate: '2026-12-20',
          submissionDeadline: '2026-12-10T23:59:59.000Z',
          allowLateSubmissions: true,
          lateSubmissionUntil: '2026-12-15T23:59:59.000Z',
          status: SemesterStatus.ACTIVE,
        },
        {},
      ),
      academicService.createSemester(
        adminActor,
        {
          academicYearId,
          number: 4,
          name: 'Semester 4',
          startDate: '2027-01-05',
          endDate: '2027-05-30',
          allowLateSubmissions: false,
          status: SemesterStatus.UPCOMING,
        },
        {},
      ),
    ]);

    sectionAId = sectionA.id;
    sectionBId = sectionB.id;
    sem1Id = sem1.id;
    sem2Id = sem2.id;
  });

  it('4. enforces student enrollment constraints, academic progression history, and duplicate rejection', async () => {
    studentAEmail = `stua.${runSuffix.toLowerCase()}@testcollege.edu`;
    const studentA = await studentsService.create(
      adminActor,
      {
        email: studentAEmail,
        fullName: 'Student Alpha',
        password: 'StudentPass@2026!',
        enrollmentNumber: `ENR_${runSuffix}_001`,
        admissionYear: 2026,
        branchId,
        academicYearId,
        sectionId: sectionAId,
        semesterId: sem1Id,
      },
      {},
    );
    studentAId = studentA.id;

    const studentB = await studentsService.create(
      adminActor,
      {
        email: `stub.${runSuffix.toLowerCase()}@testcollege.edu`,
        fullName: 'Student Beta',
        password: 'StudentPass@2026!',
        enrollmentNumber: `ENR_${runSuffix}_002`,
        admissionYear: 2026,
        branchId,
        academicYearId,
        sectionId: sectionBId,
        semesterId: sem1Id,
      },
      {},
    );
    studentBId = studentB.id;

    await expect(
      studentsService.create(
        adminActor,
        {
          email: `stuc.${runSuffix.toLowerCase()}@testcollege.edu`,
          fullName: 'Duplicate Enrollment',
          password: 'StudentPass@2026!',
          enrollmentNumber: `ENR_${runSuffix}_001`,
          admissionYear: 2026,
          branchId,
          academicYearId,
          sectionId: sectionAId,
          semesterId: sem1Id,
        },
        {},
      ),
    ).rejects.toThrow(ConflictException);

    await studentsService.promoteEnrollment(
      adminActor,
      studentAId,
      {
        branchId,
        academicYearId,
        sectionId: sectionAId,
        semesterId: sem2Id,
        previousEnrollmentOutcome: EnrollmentStatus.PROMOTED,
      },
      {},
    );

    const hydratedA = await studentsService.findById(institutionId, studentAId);
    expect(hydratedA.enrollments).toHaveLength(2);
    expect(hydratedA.enrollments.some((e) => e.status === EnrollmentStatus.PROMOTED)).toBe(true);
    expect(hydratedA.enrollments.some((e) => e.status === EnrollmentStatus.ACTIVE)).toBe(true);
  });

  it('5. verifies strict coordinator section isolation, student self isolation, and live department stats against Neon', async () => {
    await coordinatorsService.createAssignment(
      adminActor,
      {
        coordinatorUserId: coordUserId,
        departmentId: deptCsId,
        branchId,
        academicYearId,
        sectionId: sectionAId,
      },
      {},
    );

    const coordActor: AuthenticatedUser = {
      userId: coordUserId,
      institutionId,
      email: coordEmail,
      roles: [RoleCode.DEPARTMENT_COORDINATOR],
    };
    const coordScope = await scopeResolver.resolveForUser(coordActor);

    await expect(
      scopeResolver.verifyTargetAccess(
        coordScope,
        { studentId: studentAId },
        { accessType: 'READ', allowCoordinatorRead: true },
        'READ',
      ),
    ).resolves.toBeUndefined();
    await expect(
      scopeResolver.verifyTargetAccess(
        coordScope,
        { studentId: studentBId },
        { accessType: 'READ', allowCoordinatorRead: true },
        'READ',
      ),
    ).rejects.toThrow(ForbiddenException);

    const stuAProfile = await prisma.studentProfile.findUniqueOrThrow({
      where: { id: studentAId },
      select: { userId: true },
    });
    const stuScope = await scopeResolver.resolveForUser({
      userId: stuAProfile.userId,
      institutionId,
      email: studentAEmail,
      roles: [RoleCode.STUDENT],
    });
    await expect(
      scopeResolver.verifyTargetAccess(stuScope, { studentId: studentBId }, { allowSelfStudent: true }, 'READ'),
    ).rejects.toThrow(ForbiddenException);
    await expect(
      scopeResolver.verifyTargetAccess(stuScope, { sectionId: sectionBId }, { allowSelfStudent: true }, 'READ'),
    ).rejects.toThrow(ForbiddenException);

    const assignedList = await coordinatorsService.getMyAssignedStudents(coordScope, {
      page: 1,
      limit: 20,
      sortOrder: 'desc' as never,
    });
    expect(assignedList.items.some((item) => item.student.id === studentAId)).toBe(true);

    const deptStats = await academicService.getDepartmentStatistics(institutionId, deptCsId);
    expect(deptStats.metrics.programsCount).toBe(1);
    expect(deptStats.metrics.activeCoordinatorsCount).toBe(1);
    expect(deptStats.metrics.activeEnrollmentsCount).toBe(2);

    const closedSem = await academicService.closeSemester(adminActor, sem1Id, {});
    expect(closedSem.status).toBe(SemesterStatus.CLOSED);
  });

  it('6. verifies bulk import atomic transaction & rollback and Prisma rollback on error', async () => {
    const invalidCsv = [
      'enrollmentNumber,fullName,email,admissionYear,branchCode,academicYearLabel,sectionName,semesterNumber',
      `BULK_${runSuffix}_1,Bulk Valid,bulk1.${runSuffix.toLowerCase()}@testcollege.edu,2026,${branchCode},${academicYearLabel},A,4`,
      `ENR_${runSuffix}_001,Duplicate DB,bulk2.${runSuffix.toLowerCase()}@testcollege.edu,2026,${branchCode},${academicYearLabel},A,4`,
    ].join('\n');

    await expect(
      bulkImportService.commit(adminActor, Buffer.from(invalidCsv, 'utf8'), 'bad.csv', {}, {}),
    ).rejects.toThrow(UnprocessableEntityException);

    const abortedRow = await prisma.studentProfile.findFirst({
      where: { institutionId, enrollmentNumber: `BULK_${runSuffix}_1` },
    });
    expect(abortedRow).toBeNull();

    await expect(
      prisma.$transaction(async (tx) => {
        await tx.campus.create({
          data: { institutionId, code: `RB_${runSuffix}`, name: 'Rollback Campus' },
        });
        throw new Error('Intentional rollback test');
      }),
    ).rejects.toThrow('Intentional rollback test');

    const rolledBackCampus = await prisma.campus.findFirst({
      where: { institutionId, code: `RB_${runSuffix}` },
    });
    expect(rolledBackCampus).toBeNull();

    const validCsv = [
      'enrollmentNumber,fullName,email,admissionYear,branchCode,academicYearLabel,sectionName,semesterNumber',
      `BULK_${runSuffix}_1,Bulk One,bulk1.${runSuffix.toLowerCase()}@testcollege.edu,2026,${branchCode},${academicYearLabel},A,4`,
      `BULK_${runSuffix}_2,Bulk Two,bulk2.${runSuffix.toLowerCase()}@testcollege.edu,2026,${branchCode},${academicYearLabel},B,4`,
    ].join('\n');

    const bulkCommit = await bulkImportService.commit(
      adminActor,
      Buffer.from(validCsv, 'utf8'),
      'good.csv',
      { defaultPassword: 'BulkInit@2026!' },
      {},
    );
    expect(bulkCommit.importedCount).toBe(2);
  });

  it('7. verifies soft-delete behavior, status history, audit logs, and live HTTP login/query on Neon', async () => {
    await request(app.getHttpServer()).get('/api/v1/health').expect(200);

    const loginRes = await request(app.getHttpServer())
      .post('/api/v1/auth/login')
      .send({
        email: studentAEmail,
        password: 'StudentPass@2026!',
        institutionCode: `TEST_${runSuffix}`,
      })
      .expect(200);

    const stuToken = loginRes.body.data.accessToken as string;
    const meRes = await request(app.getHttpServer())
      .get('/api/v1/students/me')
      .set('Authorization', `Bearer ${stuToken}`)
      .expect(200);
    expect(meRes.body.data.enrollmentNumber).toBe(`ENR_${runSuffix}_001`);
    expect(meRes.body.data.issuedPassword).toBeUndefined();

    // Coordinator issues onboarding credentials -> Student logs in with Enrollment Number username -> 1-click email sent
    const bulkEnrollment = `BULK_${runSuffix}_1`;
    const bulkEmail = `bulk1.${runSuffix.toLowerCase()}@testcollege.edu`;
    const bulkStudent = await prisma.studentProfile.findFirstOrThrow({
      where: { institutionId, enrollmentNumber: bulkEnrollment },
      select: { id: true },
    });
    const coordActor: AuthenticatedUser = {
      userId: coordUserId,
      institutionId,
      email: coordEmail,
      roles: [RoleCode.DEPARTMENT_COORDINATOR],
    };
    const coordScope = await scopeResolver.resolveForUser(coordActor);
    const issuedBatch = await studentsService.issueCredentials(
      coordActor,
      coordScope,
      { studentIds: [bulkStudent.id], regenerateAll: true },
      {},
    );
    expect(issuedBatch.issuedCount).toBe(1);
    const issuedPassword = issuedBatch.items[0]!.issuedPassword;

    await request(app.getHttpServer())
      .post('/api/v1/auth/login')
      .send({
        email: bulkEnrollment,
        password: issuedPassword,
        institutionCode: `TEST_${runSuffix}`,
      })
      .expect(200);

    mailService.clearDevOutbox();
    const emailDispatch = await studentsService.sendCredentialEmails(
      coordActor,
      coordScope,
      { studentIds: [bulkStudent.id] },
      {},
    );
    expect(emailDispatch.sentCount).toBe(1);
    expect(emailDispatch.failedCount).toBe(0);
    expect(
      mailService
        .getDevOutbox()
        .some((m) => m.to === bulkEmail && m.text.includes(bulkEnrollment)),
    ).toBe(true);

    const updatedStatus = await studentsService.updateStatus(
      adminActor,
      studentBId,
      { status: StudentStatus.GRADUATED, reason: 'Completed program' },
      {},
    );
    expect(updatedStatus.status).toBe(StudentStatus.GRADUATED);
    expect(updatedStatus.graduatedAt).toBeTruthy();

    await studentsService.archiveStudent(adminActor, studentBId, {});
    await expect(studentsService.findById(institutionId, studentBId)).rejects.toThrow(
      NotFoundException,
    );

    const archivedInDb = await prisma.studentProfile.findUniqueOrThrow({
      where: { id: studentBId },
      include: { statusHistory: true },
    });
    expect(archivedInDb.deletedAt).toBeTruthy();
    expect(archivedInDb.status).toBe(StudentStatus.ARCHIVED);
    expect(archivedInDb.statusHistory.length).toBeGreaterThanOrEqual(3);

    const auditCount = await prisma.auditLog.count({ where: { institutionId } });
    expect(auditCount).toBeGreaterThanOrEqual(10);
  });

  it('8. verifies achievement submission, duplicate SHA-256 certificates, archival replacement, and live scope checks on Neon', async () => {
    await prisma.semester.update({
      where: { id: sem2Id },
      data: {
        status: SemesterStatus.ACTIVE,
        submissionDeadline: new Date(Date.now() + 86_400_000),
      },
    });

    const category = await achievementsService.createCategory(
      adminActor,
      {
        code: `HACK_${runSuffix}`,
        name: 'Hackathons',
        requiresCertificate: true,
        maxPoints: 50,
      },
      {},
    );

    const stuAProfile = await prisma.studentProfile.findUniqueOrThrow({
      where: { id: studentAId },
      select: { userId: true },
    });
    const stuActor: AuthenticatedUser = {
      userId: stuAProfile.userId,
      institutionId,
      email: studentAEmail,
      sessionId: 'neon-test-stu-session',
      roles: [RoleCode.STUDENT],
    };

    const sub = await achievementsService.createSubmission(
      stuActor,
      {
        categoryId: category.id,
        eventName: 'National Neon Hackathon',
        organizerName: 'IEEE',
        level: AchievementLevel.NATIONAL,
        achievementDate: '2026-10-15',
        submitNow: false,
      },
      {},
    );
    expect(sub.status).toBe(SubmissionStatus.DRAFT);

    const pdfBytes = Buffer.from(`%PDF-1.7\n%NeonCert-${runSuffix}\n`);
    const cert1 = await certificatesService.uploadForSubmission(
      stuActor,
      sub.id,
      { originalname: 'cert1.pdf', mimetype: 'application/pdf', buffer: pdfBytes },
      {},
    );
    expect(cert1.duplicateWarning).toBe(false);
    expect(cert1.verificationStatus).toBe(CertificateVerificationStatus.PENDING);

    // Second submission uploading the same file verifies non-unique SHA-256 duplicate index + warning
    const sub2 = await achievementsService.createSubmission(
      stuActor,
      {
        categoryId: category.id,
        eventName: 'National Neon Hackathon Part 2',
        organizerName: 'IEEE',
        level: AchievementLevel.NATIONAL,
        achievementDate: '2026-10-16',
        submitNow: false,
      },
      {},
    );
    const cert2 = await certificatesService.uploadForSubmission(
      stuActor,
      sub2.id,
      { originalname: 'cert2.pdf', mimetype: 'application/pdf', buffer: pdfBytes },
      {},
    );
    expect(cert2.duplicateWarning).toBe(true);
    expect(cert2.verificationStatus).toBe(CertificateVerificationStatus.FLAGGED_DUPLICATE);
    expect(cert2.duplicateMatchCount).toBe(1);

    // Replace cert1 -> archives cert1 non-destructively and links replacement
    const pngBytes = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x01, 0x02]);
    const replaced = await certificatesService.replaceCertificate(
      stuActor,
      cert1.id,
      { originalname: 'updated.png', mimetype: 'image/png', buffer: pngBytes },
      {},
    );
    expect(replaced.replacedCertificateId).toBe(cert1.id);

    const archivedOld = await prisma.certificate.findUniqueOrThrow({ where: { id: cert1.id } });
    expect(archivedOld.verificationStatus).toBe(CertificateVerificationStatus.ARCHIVED);
    expect(archivedOld.archivedAt).toBeTruthy();

    // Submit original submission now that active replacement certificate is attached
    const submitted = await achievementsService.submitSubmission(stuActor, sub.id, {});
    expect(submitted.status).toBe(SubmissionStatus.SUBMITTED);
    submittedSubId = submitted.id;

    // Verify ScopeResolverService grants Coordinator read on certificateId inside their section
    const coordScope = await scopeResolver.resolveForUser({
      userId: coordUserId,
      institutionId,
      email: coordEmail,
      sessionId: 'neon-coord-sess',
      roles: [RoleCode.DEPARTMENT_COORDINATOR],
    });
    await expect(
      scopeResolver.verifyTargetAccess(
        coordScope,
        { certificateId: replaced.id },
        { accessType: 'READ', allowCoordinatorRead: true },
        'READ',
      ),
    ).resolves.toBeUndefined();
  });

  it('9. verifies transactional Coordinator review, CHANGES_REQUESTED resubmission v2, Postgres race lock, and Admin override on Neon', async () => {
    const coordActor: AuthenticatedUser = {
      userId: coordUserId,
      institutionId,
      email: coordEmail,
      sessionId: 'neon-coord-sess',
      roles: [RoleCode.DEPARTMENT_COORDINATOR],
    };

    // 1. Coordinator sees submitted item in queue & starts review
    const queue = await reviewsService.listQueue(
      await scopeResolver.resolveForUser(coordActor),
      { page: 1, limit: 20 } as never,
    );
    expect(queue.items.some((i) => i.id === submittedSubId)).toBe(true);

    const started = await reviewsService.startReview(coordActor, submittedSubId, {});
    expect(started.status).toBe(SubmissionStatus.UNDER_REVIEW);

    // 2. Request changes -> CHANGES_REQUESTED
    const reqChanges = await reviewsService.decideByCoordinator(
      coordActor,
      submittedSubId,
      SubmissionStatus.CHANGES_REQUESTED,
      'Please add award rank details',
      {},
    );
    expect(reqChanges.status).toBe(SubmissionStatus.CHANGES_REQUESTED);

    // 3. Student edits & resubmits -> version 2
    const stuAProfile = await prisma.studentProfile.findUniqueOrThrow({
      where: { id: studentAId },
      select: { userId: true },
    });
    const stuActor: AuthenticatedUser = {
      userId: stuAProfile.userId,
      institutionId,
      email: studentAEmail,
      sessionId: 'neon-test-stu-session',
      roles: [RoleCode.STUDENT],
    };

    await achievementsService.updateSubmission(
      stuActor,
      submittedSubId,
      { positionOrAward: '1st Place' },
      {},
    );
    const resubmitted = await achievementsService.submitSubmission(stuActor, submittedSubId, {});
    expect(resubmitted.status).toBe(SubmissionStatus.SUBMITTED);
    expect(resubmitted.submissionVersion).toBe(2);

    // 4. Real PostgreSQL concurrency test: simultaneous approve & reject -> exactly 1 succeeds, 1 throws ConflictException
    const [r1, r2] = await Promise.allSettled([
      reviewsService.decideByCoordinator(
        coordActor,
        submittedSubId,
        SubmissionStatus.APPROVED,
        'Concurrent approve',
        {},
      ),
      reviewsService.decideByCoordinator(
        coordActor,
        submittedSubId,
        SubmissionStatus.REJECTED,
        'Concurrent reject',
        {},
      ),
    ]);

    const fulfilled = [r1, r2].filter((r) => r.status === 'fulfilled');
    const rejected = [r1, r2].filter((r) => r.status === 'rejected');
    expect(fulfilled).toHaveLength(1);
    expect(rejected).toHaveLength(1);
    expect((rejected[0] as PromiseRejectedResult).reason).toBeInstanceOf(ConflictException);

    // 5. College Admin overrides winner to the opposite status with mandatory overrideReason
    const winnerStatus = (fulfilled[0] as PromiseFulfilledResult<{ status: string }>).value.status;
    const overrideTarget =
      winnerStatus === SubmissionStatus.APPROVED
        ? OverrideDecisionStatus.REJECTED
        : OverrideDecisionStatus.APPROVED;
    const expectedSubStatus =
      overrideTarget === OverrideDecisionStatus.REJECTED
        ? SubmissionStatus.REJECTED
        : SubmissionStatus.APPROVED;
    const expectedCertStatus =
      overrideTarget === OverrideDecisionStatus.REJECTED
        ? CertificateVerificationStatus.REJECTED
        : CertificateVerificationStatus.VERIFIED;

    const overridden = await reviewsService.overrideByAdmin(
      adminActor,
      submittedSubId,
      {
        decision: overrideTarget,
        overrideReason: 'Verified event audit record with organizer and dean',
        remarks: 'Overridden following institutional verification',
      },
      {},
    );
    expect(overridden.status).toBe(expectedSubStatus);
    expect(overridden.reviews).toHaveLength(3);
    expect(overridden.reviews.some((r) => r.isAdminOverride)).toBe(true);
    expect(overridden.statusHistory.length).toBeGreaterThanOrEqual(6);

    const syncedCertCount = await prisma.certificate.count({
      where: {
        submissionId: submittedSubId,
        deletedAt: null,
        archivedAt: null,
        verificationStatus: expectedCertStatus,
      },
    });
    expect(syncedCertCount).toBe(1);
  });

  it('10. verifies Notification persistence, idempotency deduplication, preferences, and retry-safe Email Outbox on Neon', async () => {
    const stuAProfile = await prisma.studentProfile.findUniqueOrThrow({
      where: { id: studentAId },
      select: { userId: true },
    });
    const stuActor: AuthenticatedUser = {
      userId: stuAProfile.userId,
      institutionId,
      email: studentAEmail,
      sessionId: 'neon-test-stu-session',
      roles: [RoleCode.STUDENT],
    };

    // 1. Workflow notifications from Tests 8 & 9 already persisted in Neon
    const stuUnreadBefore = await notificationsService.getUnreadCount(stuActor);
    expect(stuUnreadBefore.unreadCount).toBeGreaterThanOrEqual(4);

    // 2. Idempotency deduplication under repeated event delivery
    const idemKey = `NEON_IDEM_${runSuffix}`;
    const firstDispatch = await prisma.$transaction((tx) =>
      notificationDispatcher.dispatchInTransaction(tx, {
        institutionId,
        type: NotificationType.ACHIEVEMENT_APPROVED,
        priority: NotificationPriority.HIGH,
        title: 'Idempotent Neon Check',
        message: 'Testing transactional outbox + deduplication',
        entityType: 'AchievementSubmission',
        entityId: submittedSubId,
        idempotencyKey: idemKey,
        statusLabel: 'APPROVED',
        recipientUserIds: [stuAProfile.userId],
      }),
    );
    expect(firstDispatch.deduplicated).toBe(false);
    expect(firstDispatch.notificationId).toBeTruthy();

    const secondDispatch = await prisma.$transaction((tx) =>
      notificationDispatcher.dispatchInTransaction(tx, {
        institutionId,
        type: NotificationType.ACHIEVEMENT_APPROVED,
        priority: NotificationPriority.HIGH,
        title: 'Idempotent Neon Check',
        message: 'Duplicate retry',
        entityType: 'AchievementSubmission',
        entityId: submittedSubId,
        idempotencyKey: idemKey,
        statusLabel: 'APPROVED',
        recipientUserIds: [stuAProfile.userId],
      }),
    );
    expect(secondDispatch.deduplicated).toBe(true);

    const dbNotifCount = await prisma.notification.count({
      where: { institutionId, idempotencyKey: idemKey },
    });
    expect(dbNotifCount).toBe(1);

    // 3. Simulated transient SMTP failure -> FAILED with retry backoff -> retry succeeds SENT
    const spy = jest
      .spyOn(mailService, 'sendWorkflowNotificationEmail')
      .mockResolvedValueOnce({
        delivered: false,
        transport: 'smtp',
        errorMessage: 'Simulated 421 SMTP busy',
      });

    const failedSummary = await notificationOutbox.processPendingEmails(
      firstDispatch.notificationId!,
    );
    expect(failedSummary).toEqual({ processed: 1, sent: 0, failed: 1 });

    const failedLog = await prisma.notificationLog.findFirstOrThrow({
      where: { notificationId: firstDispatch.notificationId!, channel: NotificationChannel.EMAIL },
    });
    expect(failedLog.status).toBe(NotificationDeliveryStatus.FAILED);
    expect(failedLog.attemptCount).toBe(1);

    spy.mockRestore();
    await prisma.notificationLog.update({
      where: { id: failedLog.id },
      data: { nextRetryAt: new Date(Date.now() - 1000) },
    });

    const retrySummary = await notificationOutbox.processPendingEmails(
      firstDispatch.notificationId!,
    );
    expect(retrySummary).toEqual({ processed: 1, sent: 1, failed: 0 });

    // 4. User disables emailEnabled -> mandatory in-app still works, zero email outbox rows queued
    await notificationsService.updateMyPreferences(
      stuActor,
      { emailEnabled: false, inAppEnabled: false },
      {},
    );

    const noEmailDispatch = await prisma.$transaction((tx) =>
      notificationDispatcher.dispatchInTransaction(tx, {
        institutionId,
        type: NotificationType.ACHIEVEMENT_REJECTED,
        priority: NotificationPriority.HIGH,
        title: 'Pref Check Rejection',
        message: 'Mandatory in-app even with email disabled',
        idempotencyKey: `NEON_PREF_${runSuffix}`,
        recipientUserIds: [stuAProfile.userId],
      }),
    );
    expect(noEmailDispatch.recipientCount).toBe(1);
    expect(noEmailDispatch.emailQueuedCount).toBe(0);
  });

  it('11. verifies Announcements lifecycle, Coordinator management, Student audience visibility, and deadline reminders on Neon', async () => {
    const hodUser = await prisma.user.findUniqueOrThrow({ where: { id: hodUserId } });
    const leadActor: AuthenticatedUser = {
      userId: hodUser.id,
      institutionId,
      email: hodUser.email,
      sessionId: 'neon-hod-sess',
      roles: [RoleCode.DEPARTMENT_COORDINATOR],
    };
    const leadScope = await scopeResolver.resolveForUser(leadActor);
    const adminScope = await scopeResolver.resolveForUser(adminActor);

    const stuAProfile = await prisma.studentProfile.findUniqueOrThrow({
      where: { id: studentAId },
      select: { userId: true },
    });
    const stuActor: AuthenticatedUser = {
      userId: stuAProfile.userId,
      institutionId,
      email: studentAEmail,
      sessionId: 'neon-test-stu-session',
      roles: [RoleCode.STUDENT],
    };
    const stuScopeCheck = await scopeResolver.resolveForUser(stuActor);

    // Student and Coordinator blocked from creating announcements (403); Admin creates & publishes CS student announcement
    await expect(
      announcementsService.create(
        stuActor,
        stuScopeCheck,
        {
          title: 'Global Attempt',
          content: 'Should be rejected for Student',
          category: 'GENERAL',
          priority: NotificationPriority.NORMAL,
          departmentId: null,
          targetRoles: [],
        },
        {},
      ),
    ).rejects.toThrow(ForbiddenException);

    await expect(
      announcementsService.create(
        leadActor,
        leadScope,
        {
          title: 'Coordinator Attempt',
          content: 'Should be rejected for Coordinator',
          category: 'ACADEMIC',
          priority: NotificationPriority.HIGH,
          departmentId: deptCsId,
          targetRoles: [RoleCode.STUDENT],
        },
        {},
      ),
    ).rejects.toThrow(ForbiddenException);

    const hodAnn = await announcementsService.create(
      adminActor,
      adminScope,
      {
        title: `CS Deadline Notice ${runSuffix}`,
        content: 'Please submit all hackathon certificates before semester closure.',
        category: 'ACADEMIC',
        priority: NotificationPriority.HIGH,
        departmentId: deptCsId,
        targetRoles: [RoleCode.STUDENT],
        publishNow: true,
      },
      {},
    );
    expect(hodAnn.status).toBe(AnnouncementStatus.PUBLISHED);
    const stuScope = await scopeResolver.resolveForUser(stuActor);

    const stuFeed = await announcementsService.list(stuActor, stuScope, { page: 1, limit: 20 } as never);
    expect(stuFeed.items.some((a) => a.id === hodAnn.id && !a.isRead)).toBe(true);

    await announcementsService.markAsRead(stuActor, stuScope, hodAnn.id);
    const afterRead = await announcementsService.getById(stuActor, stuScope, hodAnn.id);
    expect(afterRead.isRead).toBe(true);

    // Admin creates institution-wide draft -> edits -> archives
    const draft = await announcementsService.create(
      adminActor,
      adminScope,
      {
        title: `Draft Campus Notice ${runSuffix}`,
        content: 'Initial content',
        category: 'GENERAL',
        priority: NotificationPriority.NORMAL,
        targetRoles: [],
      },
      {},
    );
    await announcementsService.update(
      adminActor,
      adminScope,
      draft.id,
      { content: 'Updated campus content' },
      {},
    );
    const archived = await announcementsService.archive(adminActor, adminScope, draft.id, {});
    expect(archived.status).toBe(AnnouncementStatus.ARCHIVED);

    // Clear any deadline reminder dispatched asynchronously by a concurrent local dev server polling shared Neon DB
    await prisma.notification.deleteMany({
      where: { institutionId, type: NotificationType.DEADLINE_REMINDER },
    });

    // Deadline reminders dispatch idempotently for active sem2Id (deadline in 24h)
    const reminderRun1 = await notificationDispatcher.dispatchUpcomingDeadlineReminders(
      institutionId,
      48,
    );
    expect(reminderRun1.notificationsCreated).toBe(1);
    expect(reminderRun1.recipientsNotified).toBeGreaterThanOrEqual(1);

    const reminderRun2 = await notificationDispatcher.dispatchUpcomingDeadlineReminders(
      institutionId,
      48,
    );
    expect(reminderRun2.notificationsCreated).toBe(0);
  });

  it('12. verifies production scheduler automation, concurrent worker leasing, restart recovery, scheduled announcements, and mandatory visibility on Neon', async () => {
    const adminScope = await scopeResolver.resolveForUser(adminActor);
    const stuAProfile = await prisma.studentProfile.findUniqueOrThrow({
      where: { id: studentAId },
      select: { userId: true },
    });
    const stuActor: AuthenticatedUser = {
      userId: stuAProfile.userId,
      institutionId,
      email: studentAEmail,
      sessionId: 'neon-test-stu-session',
      roles: [RoleCode.STUDENT],
    };

    // 1. Mandatory notification from Test 10 remains visible in student inbox despite inAppEnabled=false
    const stuFeed = await notificationsService.listMyNotifications(stuActor, {
      page: 1,
      limit: 20,
      type: NotificationType.ACHIEVEMENT_REJECTED,
    } as never);
    expect(stuFeed.items.some((n) => n.title === 'Pref Check Rejection')).toBe(true);

    // 2. Concurrent outbox worker leasing: 2 workers race on 1 PENDING email log -> only 1 processes & sends
    const raceDispatch = await prisma.$transaction((tx) =>
      notificationDispatcher.dispatchInTransaction(tx, {
        institutionId,
        type: NotificationType.SYSTEM,
        priority: NotificationPriority.CRITICAL,
        title: `Concurrent Outbox ${runSuffix}`,
        message: 'Verify optimistic lease under dual workers',
        idempotencyKey: `NEON_LEASE_${runSuffix}`,
        recipientUserIds: [adminActor.userId],
      }),
    );
    expect(raceDispatch.emailQueuedCount).toBe(1);

    const outboxWorkerA = new NotificationOutboxService(prisma, mailService);
    const outboxWorkerB = new NotificationOutboxService(prisma, mailService);
    const sendSpy = jest.spyOn(mailService, 'sendWorkflowNotificationEmail');
    sendSpy.mockClear();

    const [leaseA, leaseB] = await Promise.all([
      outboxWorkerA.processPendingEmails(raceDispatch.notificationId!),
      outboxWorkerB.processPendingEmails(raceDispatch.notificationId!),
    ]);
    expect(leaseA.processed + leaseB.processed).toBe(1);
    expect(leaseA.sent + leaseB.sent).toBe(1);
    expect(sendSpy).toHaveBeenCalledTimes(1);

    // 3. Failed email retries after nextRetryAt and stops permanently after MAX_EMAIL_DELIVERY_ATTEMPTS
    const retryDispatch = await prisma.$transaction((tx) =>
      notificationDispatcher.dispatchInTransaction(tx, {
        institutionId,
        type: NotificationType.SYSTEM,
        priority: NotificationPriority.HIGH,
        title: `Max Retry Check ${runSuffix}`,
        message: 'Verify retry stop at max attempts',
        idempotencyKey: `NEON_MAXRETRY_${runSuffix}`,
        recipientUserIds: [adminActor.userId],
      }),
    );
    const retryLog = await prisma.notificationLog.findFirstOrThrow({
      where: { notificationId: retryDispatch.notificationId!, channel: NotificationChannel.EMAIL },
    });

    sendSpy.mockResolvedValue({
      delivered: false,
      transport: 'smtp',
      errorMessage: '550 Mailbox unavailable',
    });

    const t0 = new Date(Date.now() + 5_000);
    const firstAttempt = await outboxWorkerA.processPendingEmails(
      retryDispatch.notificationId!,
      50,
      t0,
    );
    expect(firstAttempt.failed).toBe(1);
    // Before nextRetryAt (t0 + 60s), scheduler skips retry cleanly
    const tooEarly = await outboxWorkerA.processPendingEmails(
      retryDispatch.notificationId!,
      50,
      new Date(t0.getTime() + 10_000),
    );
    expect(tooEarly.processed).toBe(0);

    // Advance to final attempt -> nextRetryAt becomes null and FAILED record stays retained for inspection
    await prisma.notificationLog.update({
      where: { id: retryLog.id },
      data: {
        attemptCount: MAX_EMAIL_DELIVERY_ATTEMPTS - 1,
        nextRetryAt: new Date(t0.getTime() + 60_000),
      },
    });
    const finalFail = await outboxWorkerA.processPendingEmails(
      retryDispatch.notificationId!,
      50,
      new Date(t0.getTime() + 65_000),
    );
    expect(finalFail.failed).toBe(1);

    const terminalLog = await prisma.notificationLog.findUniqueOrThrow({
      where: { id: retryLog.id },
    });
    expect(terminalLog.status).toBe(NotificationDeliveryStatus.FAILED);
    expect(terminalLog.attemptCount).toBe(MAX_EMAIL_DELIVERY_ATTEMPTS);
    expect(terminalLog.nextRetryAt).toBeNull();
    sendSpy.mockRestore();

    // 4. Scheduled announcements: due item auto-publishes once under concurrent workers; expired item is archived safely
    const futureStartsAt = new Date(Date.now() + 3600_000).toISOString();
    const dueAnnouncement = await announcementsService.create(
      adminActor,
      adminScope,
      {
        title: `Scheduled Auto Publish ${runSuffix}`,
        content: 'Should auto publish once startsAt arrives',
        category: 'GENERAL',
        priority: NotificationPriority.NORMAL,
        targetRoles: [RoleCode.STUDENT],
        startsAt: futureStartsAt,
        publishNow: true,
      },
      {},
    );
    expect(dueAnnouncement.status).toBe(AnnouncementStatus.SCHEDULED);

    const expiredAnnouncement = await announcementsService.create(
      adminActor,
      adminScope,
      {
        title: `Scheduled Expired Skip ${runSuffix}`,
        content: 'Should never notify once expired',
        category: 'GENERAL',
        priority: NotificationPriority.NORMAL,
        targetRoles: [RoleCode.STUDENT],
        scheduledFor: futureStartsAt,
        expiresAt: new Date(Date.now() + 7200_000).toISOString(),
      },
      {},
    );

    // Move due announcement startsAt/publishedAt into past, and move expired announcement expiresAt into past
    const pastTime = new Date(Date.now() - 120_000);
    await prisma.announcement.update({
      where: { id: dueAnnouncement.id },
      data: { startsAt: pastTime, publishedAt: pastTime },
    });
    await prisma.announcement.update({
      where: { id: expiredAnnouncement.id },
      data: {
        startsAt: new Date(Date.now() - 240_000),
        publishedAt: new Date(Date.now() - 240_000),
        expiresAt: new Date(Date.now() - 60_000),
      },
    });

    const [pubA, pubB] = await Promise.all([
      announcementsService.publishDueScheduledAnnouncements(),
      announcementsService.publishDueScheduledAnnouncements(),
    ]);
    expect(pubA.publishedCount + pubB.publishedCount).toBe(1);

    const dueAfter = await prisma.announcement.findUniqueOrThrow({ where: { id: dueAnnouncement.id } });
    const expAfter = await prisma.announcement.findUniqueOrThrow({ where: { id: expiredAnnouncement.id } });
    expect(dueAfter.status).toBe(AnnouncementStatus.PUBLISHED);
    expect(expAfter.status).toBe(AnnouncementStatus.ARCHIVED);

    const annNotifCount = await prisma.notification.count({
      where: {
        institutionId,
        idempotencyKey: `${NotificationType.ANNOUNCEMENT_PUBLISHED}:${dueAnnouncement.id}`,
      },
    });
    expect(annNotifCount).toBe(1);

    // 5. Simulated restart: fresh NotificationSchedulerService instance catches up pending job + runs repeated reminder cycle idempotently
    const pendingAfterRestart = await prisma.$transaction((tx) =>
      notificationDispatcher.dispatchInTransaction(tx, {
        institutionId,
        type: NotificationType.SYSTEM,
        priority: NotificationPriority.HIGH,
        title: `Restart Recovery ${runSuffix}`,
        message: 'Verify pending job resumes after app restart',
        idempotencyKey: `NEON_RESTART_${runSuffix}`,
        recipientUserIds: [adminActor.userId],
      }),
    );

    const restartedScheduler = new NotificationSchedulerService(
      new ConfigService({
        NODE_ENV: 'test',
        NOTIFICATION_SCHEDULERS_ENABLED: false,
        DEADLINE_REMINDER_WINDOW_HOURS: 48,
      }),
      notificationOutbox,
      announcementsService,
      notificationDispatcher,
    );
    await restartedScheduler.runStartupCatchup();

    const recoveredLog = await prisma.notificationLog.findFirstOrThrow({
      where: {
        notificationId: pendingAfterRestart.notificationId!,
        channel: NotificationChannel.EMAIL,
      },
    });
    expect(recoveredLog.status).toBe(NotificationDeliveryStatus.SENT);

    // Repeated deadline reminder cycle in same day creates 0 duplicate notifications
    const repeatCycle = await notificationScheduler.runDeadlineRemindersCycle();
    expect(repeatCycle.notificationsCreated).toBe(0);
  });

  it('13. verifies Stage 2 operational endpoints (/health/ready, correlation IDs, production Swagger block, academic PATCH/DELETE + audit, and coordinator my-students isolation) over HTTP on Neon', async () => {
    const customCorrelationId = `neon-stage2-${runSuffix.toLowerCase()}`;

    // 1. Real /health/ready SQL SELECT 1 check + correlation ID header echo
    const readyRes = await request(app.getHttpServer())
      .get('/api/v1/health/ready')
      .set('x-request-id', customCorrelationId)
      .expect(200);
    expect(readyRes.headers['x-request-id']).toBe(customCorrelationId);
    expect(readyRes.body.data.status).toBe('ready');
    expect(readyRes.body.data.database).toBe('up');

    // 2. Production Swagger guard: configureSwagger(..., 'production') leaves /api/docs and /api/docs-json unreachable (404)
    expect(configureSwagger(app, 'production')).toBe(false);
    await request(app.getHttpServer()).get('/api/docs-json').expect(404);

    // 3. Real HTTP login as Coordinator + College Admin
    const coordLogin = await request(app.getHttpServer())
      .post('/api/v1/auth/login')
      .set('x-request-id', `${customCorrelationId}-login`)
      .send({
        email: coordEmail,
        password: 'CoordPass@2026!',
        institutionCode: `TEST_${runSuffix}`,
      })
      .expect(200);
    const coordToken = coordLogin.body.data.accessToken as string;
    expect(coordLogin.headers['x-request-id']).toBe(`${customCorrelationId}-login`);

    const adminLogin = await request(app.getHttpServer())
      .post('/api/v1/auth/login')
      .send({
        email: adminActor.email,
        password: 'CollegeAdmin@2026!',
        institutionCode: `TEST_${runSuffix}`,
      })
      .expect(200);
    const adminToken = adminLogin.body.data.accessToken as string;

    // 4. Real nested /coordinators/my-students contract
    const myStudentsRes = await request(app.getHttpServer())
      .get('/api/v1/coordinators/my-students')
      .set('Authorization', `Bearer ${coordToken}`)
      .expect(200);
    const assignedEnrollments = myStudentsRes.body.data as Array<{
      id: string;
      section: { id: string; name: string };
      student: { id: string; enrollmentNumber: string; user: { fullName: string; email: string } };
    }>;
    expect(assignedEnrollments.length).toBeGreaterThanOrEqual(1);
    expect(assignedEnrollments.some((e) => e.student.id === studentAId && Boolean(e.student.user.fullName))).toBe(true);

    // 5. Academic update, dependency 409 conflict with consistent requestId, and soft-archive with AuditLog
    const conflictReqId = `neon-conflict-${runSuffix.toLowerCase()}`;
    const conflictRes = await request(app.getHttpServer())
      .delete(`/api/v1/sections/${sectionAId}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .set('x-request-id', conflictReqId)
      .expect(409);
    expect(conflictRes.headers['x-request-id']).toBe(conflictReqId);
    expect(conflictRes.body.error.requestId).toBe(conflictReqId);

    const tempSection = await academicService.createSection(
      adminActor,
      { branchId, academicYearId, name: `TEMP_${runSuffix}`, capacity: 45 },
      {},
    );
    const patchSectionRes = await request(app.getHttpServer())
      .patch(`/api/v1/sections/${tempSection.id}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ capacity: 80 })
      .expect(200);
    expect(patchSectionRes.body.data.capacity).toBe(80);

    await request(app.getHttpServer())
      .delete(`/api/v1/sections/${tempSection.id}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);

    const archivedSection = await prisma.section.findUniqueOrThrow({ where: { id: tempSection.id } });
    expect(archivedSection.deletedAt).not.toBeNull();
    expect(archivedSection.isActive).toBe(false);

    const academicAudits = await prisma.auditLog.findMany({
      where: {
        institutionId,
        entityType: 'Section',
        entityId: tempSection.id,
        action: { in: ['SECTION_UPDATED', 'SECTION_ARCHIVED'] },
      },
    });
    expect(academicAudits).toHaveLength(2);
  });

  it('14. verifies ReportsModule scoped reports, CSV/XLSX/PDF exports, ReportJob, ExportLog, and AuditLog persistence on Neon', async () => {
    const [adminLogin, coordLogin] = await Promise.all([
      request(app.getHttpServer())
        .post('/api/v1/auth/login')
        .send({
          email: adminActor.email,
          password: 'CollegeAdmin@2026!',
          institutionCode: `TEST_${runSuffix}`,
        })
        .expect(200),
      request(app.getHttpServer())
        .post('/api/v1/auth/login')
        .send({
          email: coordEmail,
          password: 'CoordPass@2026!',
          institutionCode: `TEST_${runSuffix}`,
        })
        .expect(200),
    ]);

    const adminToken = adminLogin.body.data.accessToken as string;
    const coordToken = coordLogin.body.data.accessToken as string;

    const deptReport = await request(app.getHttpServer())
      .get('/api/v1/reports/departments')
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);
    expect(deptReport.body.data.items.length).toBeGreaterThanOrEqual(1);
    expect(deptReport.body.data.summary.totalSubmissions).toBeGreaterThanOrEqual(1);

    // Coordinator is blocked 403 on unassigned Section B, allowed 200 on Section A; Student gets 403 on reports
    const stuLogin = await request(app.getHttpServer())
      .post('/api/v1/auth/login')
      .send({
        email: studentAEmail,
        password: 'StudentPass@2026!',
        institutionCode: `TEST_${runSuffix}`,
      })
      .expect(200);
    const stuToken = stuLogin.body.data.accessToken as string;

    await request(app.getHttpServer())
      .get(`/api/v1/reports/students?sectionId=${sectionBId}`)
      .set('Authorization', `Bearer ${stuToken}`)
      .expect(403);

    await request(app.getHttpServer())
      .get(`/api/v1/reports/students?sectionId=${sectionBId}`)
      .set('Authorization', `Bearer ${coordToken}`)
      .expect(403);

    const coordStudents = await request(app.getHttpServer())
      .get(`/api/v1/reports/students?sectionId=${sectionAId}`)
      .set('Authorization', `Bearer ${coordToken}`)
      .expect(200);
    expect(coordStudents.body.data.items.some((r: { enrollmentNumber: string }) => r.enrollmentNumber === `ENR_${runSuffix}_001`)).toBe(true);

    // Admin exports CSV and PDF -> real binary responses + Neon ExportLog/ReportJob/AuditLog persistence
    const csvExport = await request(app.getHttpServer())
      .post('/api/v1/reports/export')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ reportType: ReportType.STUDENTS, format: ReportFormat.CSV })
      .expect(200);
    expect(csvExport.headers['content-type']).toContain('text/csv');
    expect(csvExport.text).toContain(`ENR_${runSuffix}_001`);

    const pdfExport = await request(app.getHttpServer())
      .post('/api/v1/reports/export')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ reportType: ReportType.APPROVALS, format: ReportFormat.PDF })
      .buffer(true)
      .parse((res, cb) => {
        const chunks: Buffer[] = [];
        res.on('data', (chunk: Buffer) => chunks.push(chunk));
        res.on('end', () => cb(null, Buffer.concat(chunks)));
      })
      .expect(200);
    expect((pdfExport.body as Buffer).subarray(0, 5).toString('utf8')).toBe('%PDF-');

    const [jobs, logs, historyRes] = await Promise.all([
      prisma.reportJob.findMany({ where: { institutionId } }),
      prisma.exportLog.findMany({ where: { institutionId } }),
      request(app.getHttpServer())
        .get('/api/v1/reports/history')
        .set('Authorization', `Bearer ${adminToken}`)
        .expect(200),
    ]);

    expect(jobs).toHaveLength(2);
    expect(jobs.every((j) => j.status === ReportJobStatus.COMPLETED)).toBe(true);
    expect(logs).toHaveLength(2);
    expect(historyRes.body.data).toHaveLength(2);
  });
});
