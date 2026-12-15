import { INestApplication, ValidationPipe, VersioningType } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { Test, TestingModule } from '@nestjs/testing';
import cookieParser from 'cookie-parser';
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { EnrollmentStatus, RoleCode, StudentStatus } from '@cms/shared';
import { AppModule } from '../src/app.module';
import { GlobalExceptionFilter } from '../src/core/filters/http-exception.filter';
import { ResponseInterceptor } from '../src/core/interceptors/response.interceptor';
import { PrismaService } from '../src/core/prisma/prisma.service';

describe('Core Management (Users, Academic, Coordinators, Students, Bulk Import) (e2e)', () => {
  let app!: INestApplication;
  let jwtService!: JwtService;

  const instId = '11111111-1111-4111-8111-111111111111';
  const campusId = '22222222-2222-4222-8222-222222222222';
  const deptCsId = '33333333-3333-4333-8333-333333333333';
  const deptMechId = '44444444-4444-4444-8444-444444444444';
  const progCsId = '55555555-5555-4555-8555-555555555555';
  const branchCsId = '66666666-6666-4666-8666-666666666666';
  const year2026Id = '77777777-7777-4777-8777-777777777777';
  const secCsAId = '88888888-8888-4888-8888-888888888888';
  const secCsBId = '99999999-9999-4999-8999-999999999999';
  const secCsUnusedId = '99999999-9999-4999-8999-999999999998';
  const sem1Id = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';

  const adminUserId = '01010101-0101-4010-8010-010101010101';
  const coordCsAUserId = 'dddddddd-dddd-4ddd-8ddd-dddddddddddd';
  const stuAUserId = 'ffffffff-ffff-4fff-8fff-ffffffffffff';
  const stuBUserId = '12121212-1212-4121-8121-121212121212';
  const stuAProfileId = '23232323-2323-4232-8232-232323232323';
  const stuBProfileId = '34343434-3434-4343-8343-343434343434';

  const rolesTable = [
    { id: 'role-admin', code: RoleCode.ADMIN, name: 'Administrator' },
    { id: 'role-coord', code: RoleCode.DEPARTMENT_COORDINATOR, name: 'Department Coordinator' },
    { id: 'role-stu', code: RoleCode.STUDENT, name: 'Student' },
  ];

  interface UserRow {
    id: string;
    institutionId: string;
    email: string;
    passwordHash: string;
    fullName: string;
    phone: string | null;
    avatarUrl: string | null;
    isActive: boolean;
    lastLoginAt: Date | null;
    createdAt: Date;
    updatedAt: Date;
    deletedAt: Date | null;
    roles: RoleCode[];
  }

  interface StudentProfileRow {
    id: string;
    institutionId: string;
    userId: string;
    enrollmentNumber: string;
    rollNumber: string | null;
    admissionYear: number;
    status: StudentStatus;
    issuedPasswordEnc?: string | null;
    credentialsIssuedAt?: Date | null;
    credentialsSentAt?: Date | null;
    credentialsActivatedAt?: Date | null;
    deletedAt: Date | null;
    createdAt: Date;
  }

  interface EnrollmentRow {
    id: string;
    studentId: string;
    branchId: string;
    academicYearId: string;
    sectionId: string;
    semesterId: string;
    status: EnrollmentStatus;
    enrolledAt: Date;
    deletedAt: Date | null;
  }

  let users: UserRow[] = [];
  let students: StudentProfileRow[] = [];
  let enrollments: EnrollmentRow[] = [];
  const auditLogs: Array<Record<string, unknown>> = [];

  const campuses = [
    {
      id: campusId,
      institutionId: instId,
      code: 'MAIN',
      name: 'Main Campus',
      address: '100 University Rd',
      isActive: true,
      deletedAt: null as Date | null,
    },
  ];

  const departments = [
    {
      id: deptCsId,
      institutionId: instId,
      campusId,
      code: 'CSE',
      name: 'Computer Science',
      hodUserId: null,
      isActive: true,
      deletedAt: null,
    },
    {
      id: deptMechId,
      institutionId: instId,
      campusId,
      code: 'MECH',
      name: 'Mechanical Engineering',
      hodUserId: null,
      isActive: true,
      deletedAt: null,
    },
  ];

  const branches = [
    {
      id: branchCsId,
      institutionId: instId,
      programId: progCsId,
      code: 'CSE',
      name: 'CSE Core',
      deletedAt: null,
      program: {
        id: progCsId,
        code: 'BTECH_CSE',
        name: 'B.Tech CSE',
        departmentId: deptCsId,
        department: { id: deptCsId, code: 'CSE', name: 'Computer Science' },
      },
    },
  ];

  const academicYears = [
    { id: year2026Id, institutionId: instId, label: '2026-2027', deletedAt: null },
  ];

  const sections = [
    {
      id: secCsAId,
      institutionId: instId,
      branchId: branchCsId,
      academicYearId: year2026Id,
      name: 'A',
      capacity: 60,
      isActive: true,
      deletedAt: null as Date | null,
      branch: branches[0],
    },
    {
      id: secCsBId,
      institutionId: instId,
      branchId: branchCsId,
      academicYearId: year2026Id,
      name: 'B',
      capacity: 60,
      isActive: true,
      deletedAt: null as Date | null,
      branch: branches[0],
    },
    {
      id: secCsUnusedId,
      institutionId: instId,
      branchId: branchCsId,
      academicYearId: year2026Id,
      name: 'C',
      capacity: 60,
      isActive: true,
      deletedAt: null as Date | null,
      branch: branches[0],
    },
  ];

  const semesters = [
    { id: sem1Id, institutionId: instId, academicYearId: year2026Id, number: 1, name: 'Sem 1', deletedAt: null },
  ];

  function hydrateStudent(profile: StudentProfileRow) {
    const user = users.find((u) => u.id === profile.userId);
    const stuEnrollments = enrollments
      .filter((e) => e.studentId === profile.id && e.deletedAt === null)
      .map((e) => ({
        ...e,
        branch: branches.find((b) => b.id === e.branchId),
        academicYear: academicYears.find((y) => y.id === e.academicYearId),
        section: sections.find((s) => s.id === e.sectionId),
        semester: semesters.find((sem) => sem.id === e.semesterId),
      }));
    return {
      ...profile,
      user: user
        ? {
            id: user.id,
            email: user.email,
            fullName: user.fullName,
            phone: user.phone,
            avatarUrl: user.avatarUrl,
            isActive: user.isActive,
            lastLoginAt: user.lastLoginAt,
          }
        : null,
      enrollments: stuEnrollments,
      statusHistory: [],
    };
  }

  function enrollmentMatchesFilter(
    enrollment: EnrollmentRow,
    filter: Record<string, unknown>,
  ): boolean {
    if (filter.sectionId && enrollment.sectionId !== filter.sectionId) return false;
    if (filter.branchId && enrollment.branchId !== filter.branchId) return false;
    if (filter.academicYearId && enrollment.academicYearId !== filter.academicYearId) return false;
    if (filter.semesterId && enrollment.semesterId !== filter.semesterId) return false;
    if (filter.studentId && enrollment.studentId !== filter.studentId) return false;
    if (filter.branch && typeof filter.branch === 'object') {
      const branch = branches.find((b) => b.id === enrollment.branchId);
      const progFilter = (filter.branch as { program?: { departmentId?: unknown } }).program;
      if (progFilter?.departmentId) {
        if (typeof progFilter.departmentId === 'string') {
          if (branch?.program.departmentId !== progFilter.departmentId) return false;
        } else if (
          typeof progFilter.departmentId === 'object' &&
          'in' in progFilter.departmentId
        ) {
          const allowed = (progFilter.departmentId as { in: string[] }).in;
          if (!branch || !allowed.includes(branch.program.departmentId)) return false;
        }
      }
    }
    if (Array.isArray(filter.OR)) {
      return filter.OR.some((sub) => enrollmentMatchesFilter(enrollment, sub as Record<string, unknown>));
    }
    if (Array.isArray(filter.AND)) {
      return filter.AND.every((sub) => enrollmentMatchesFilter(enrollment, sub as Record<string, unknown>));
    }
    return true;
  }

  const mockPrisma = {
    $connect: jest.fn(),
    $disconnect: jest.fn(),
    $transaction: jest.fn(),
    institution: {
      findUnique: jest.fn().mockResolvedValue({ id: instId, name: 'Test College' }),
    },
    userSession: {
      findUnique: jest.fn(async ({ where }: { where: { id: string } }) => {
        const userId = where.id.replace('sess-', '');
        const user = users.find((u) => u.id === userId && u.deletedAt === null);
        if (!user) return null;
        return {
          id: where.id,
          userId: user.id,
          revokedAt: null,
          expiresAt: new Date(Date.now() + 60_000),
          user: {
            ...user,
            institution: { id: instId, isActive: true, deletedAt: null },
            userRoles: user.roles.map((code) => ({ role: { code } })),
          },
        };
      }),
      updateMany: jest.fn().mockResolvedValue({ count: 0 }),
    },
    role: {
      findMany: jest.fn(async ({ where }: { where: { code: { in: RoleCode[] } } }) =>
        rolesTable.filter((r) => where.code.in.includes(r.code)),
      ),
      findUnique: jest.fn(async ({ where }: { where: { code: RoleCode } }) =>
        rolesTable.find((r) => r.code === where.code) ?? null,
      ),
    },
    user: {
      findMany: jest.fn(async ({ where }: { where: { institutionId?: string } }) =>
        users.filter((u) => u.institutionId === (where.institutionId ?? instId) && u.deletedAt === null),
      ),
      findFirst: jest.fn(async ({ where }: { where: { id?: string; email?: string; institutionId?: string } }) =>
        users.find(
          (u) =>
            u.institutionId === (where.institutionId ?? instId) &&
            u.deletedAt === null &&
            (!where.id || u.id === where.id) &&
            (!where.email || u.email === where.email),
        ) ?? null,
      ),
      create: jest.fn(async ({ data }: { data: Omit<UserRow, 'id' | 'createdAt' | 'updatedAt' | 'deletedAt' | 'roles' | 'lastLoginAt' | 'avatarUrl'> }) => {
        const row: UserRow = {
          id: randomUUID(),
          institutionId: data.institutionId,
          email: data.email,
          passwordHash: data.passwordHash,
          fullName: data.fullName,
          phone: data.phone ?? null,
          avatarUrl: null,
          isActive: data.isActive ?? true,
          lastLoginAt: null,
          createdAt: new Date(),
          updatedAt: new Date(),
          deletedAt: null,
          roles: [],
        };
        users.push(row);
        return row;
      }),
      createMany: jest.fn(async ({ data }: { data: Array<Partial<UserRow> & { id: string; institutionId: string; email: string; passwordHash: string; fullName: string }> }) => {
        for (const item of data) {
          users.push({
            id: item.id,
            institutionId: item.institutionId,
            email: item.email,
            passwordHash: item.passwordHash,
            fullName: item.fullName,
            phone: item.phone ?? null,
            avatarUrl: null,
            isActive: item.isActive ?? true,
            lastLoginAt: null,
            createdAt: new Date(),
            updatedAt: new Date(),
            deletedAt: null,
            roles: [],
          });
        }
        return { count: data.length };
      }),
      update: jest.fn(async ({ where, data }: { where: { id: string }; data: Partial<UserRow> }) => {
        const found = users.find((u) => u.id === where.id);
        if (found) {
          Object.assign(found, data, { updatedAt: new Date() });
        }
        return found;
      }),
      findUniqueOrThrow: jest.fn(async ({ where }: { where: { id: string } }) => {
        const found = users.find((u) => u.id === where.id);
        if (!found) {
          throw new Error('User not found');
        }
        return {
          ...found,
          userRoles: found.roles.map((code) => ({
            role: rolesTable.find((r) => r.code === code) ?? { id: code, code, name: code },
          })),
        };
      }),
    },
    userRole: {
      create: jest.fn(async ({ data }: { data: { userId: string; roleId: string } }) => {
        const user = users.find((u) => u.id === data.userId);
        const role = rolesTable.find((r) => r.id === data.roleId);
        if (user && role && !user.roles.includes(role.code)) {
          user.roles.push(role.code);
        }
        return data;
      }),
      createMany: jest.fn(async ({ data }: { data: Array<{ userId: string; roleId: string }> }) => {
        for (const item of data) {
          const user = users.find((u) => u.id === item.userId);
          const role = rolesTable.find((r) => r.id === item.roleId);
          if (user && role && !user.roles.includes(role.code)) {
            user.roles.push(role.code);
          }
        }
        return { count: data.length };
      }),
    },
    campus: {
      findFirst: jest.fn(
        async ({
          where,
        }: {
          where: { id?: string; institutionId?: string; deletedAt?: null };
        }) =>
          campuses.find(
            (c) =>
              (!where.id || c.id === where.id) &&
              (!where.institutionId || c.institutionId === where.institutionId) &&
              (where.deletedAt !== null || c.deletedAt === null),
          ) ?? null,
      ),
      update: jest.fn(async ({ where, data }: { where: { id: string }; data: Record<string, unknown> }) => {
        const found = campuses.find((c) => c.id === where.id);
        if (found) Object.assign(found, data);
        return found;
      }),
    },
    department: {
      count: jest.fn(
        async ({ where }: { where: { campusId?: string; institutionId?: string; deletedAt?: null } }) =>
          departments.filter(
            (d) =>
              (!where.campusId || d.campusId === where.campusId) &&
              (!where.institutionId || d.institutionId === where.institutionId) &&
              (where.deletedAt !== null || d.deletedAt === null),
          ).length,
      ),
      findMany: jest.fn(async ({ where }: { where: { hodUserId?: string; institutionId: string } }) =>
        departments.filter(
          (d) =>
            d.institutionId === where.institutionId &&
            (!where.hodUserId || d.hodUserId === where.hodUserId),
        ),
      ),
      findFirst: jest.fn(async ({ where }: { where: { id?: string; institutionId: string } }) =>
        departments.find(
          (d) => d.institutionId === where.institutionId && (!where.id || d.id === where.id),
        ) ?? null,
      ),
    },
    program: {
      count: jest.fn().mockResolvedValue(1),
    },
    branch: {
      count: jest.fn().mockResolvedValue(1),
      findMany: jest.fn(async () => branches),
      findFirst: jest.fn(async ({ where }: { where: { id: string } }) =>
        branches.find((b) => b.id === where.id) ?? null,
      ),
    },
    academicYear: {
      findMany: jest.fn(async () => academicYears),
      findFirst: jest.fn(async ({ where }: { where: { id: string } }) =>
        academicYears.find((y) => y.id === where.id) ?? null,
      ),
    },
    section: {
      findMany: jest.fn(async () => sections.filter((s) => s.deletedAt === null)),
      findFirst: jest.fn(
        async ({
          where,
        }: {
          where: {
            id?: string | { not?: string };
            institutionId?: string;
            branchId?: string;
            academicYearId?: string;
            name?: string;
            deletedAt?: null;
          };
        }) =>
          sections.find((s) => {
            if (typeof where.id === 'string' && s.id !== where.id) return false;
            if (where.id && typeof where.id === 'object' && where.id.not && s.id === where.id.not) {
              return false;
            }
            if (where.institutionId && s.institutionId !== where.institutionId) return false;
            if (where.branchId && s.branchId !== where.branchId) return false;
            if (where.academicYearId && s.academicYearId !== where.academicYearId) return false;
            if (where.name && s.name !== where.name) return false;
            if (where.deletedAt === null && s.deletedAt !== null) return false;
            return true;
          }) ?? null,
      ),
      update: jest.fn(async ({ where, data }: { where: { id: string }; data: Record<string, unknown> }) => {
        const found = sections.find((s) => s.id === where.id);
        if (found) Object.assign(found, data);
        return found;
      }),
    },
    semester: {
      findMany: jest.fn(async () => semesters),
      findFirst: jest.fn(async ({ where }: { where: { id: string } }) =>
        semesters.find((s) => s.id === where.id) ?? null,
      ),
    },
    coordinatorAssignment: {
      count: jest.fn(async ({ where }: { where?: { sectionId?: string; isActive?: boolean } }) => {
        if (where?.sectionId && where.sectionId !== secCsAId) return 0;
        return 1;
      }),
      findMany: jest.fn(async ({ where }: { where: { coordinatorUserId?: string } }) =>
        where.coordinatorUserId === coordCsAUserId || !where.coordinatorUserId
          ? [
              {
                id: 'assign-cs-a',
                coordinatorUserId: coordCsAUserId,
                departmentId: deptCsId,
                branchId: branchCsId,
                academicYearId: year2026Id,
                sectionId: secCsAId,
                coordinator: { id: coordCsAUserId, fullName: 'Coord A', email: 'coord@college.edu' },
                department: departments[0],
                branch: branches[0],
                academicYear: academicYears[0],
                section: sections[0],
              },
            ]
          : [],
      ),
    },
    facultyProfile: {
      count: jest.fn().mockResolvedValue(0),
      findMany: jest.fn(async () => []),
    },
    studentEnrollment: {
      count: jest.fn(async ({ where }: { where?: { sectionId?: string } }) =>
        where?.sectionId
          ? enrollments.filter((e) => e.sectionId === where.sectionId && e.deletedAt === null).length
          : enrollments.length,
      ),
      findMany: jest.fn(async ({ where }: { where: Record<string, unknown> }) => {
        return enrollments
          .filter((e) => enrollmentMatchesFilter(e, where))
          .map((e) => {
            const prof = students.find((s) => s.id === e.studentId);
            const user = users.find((u) => u.id === prof?.userId);
            return {
              ...e,
              student: {
                id: prof?.id,
                enrollmentNumber: prof?.enrollmentNumber,
                rollNumber: prof?.rollNumber,
                status: prof?.status,
                user: { id: user?.id, fullName: user?.fullName, email: user?.email, phone: user?.phone },
              },
              branch: branches[0],
              academicYear: academicYears[0],
              section: sections.find((s) => s.id === e.sectionId),
              semester: semesters[0],
            };
          });
      }),
      create: jest.fn(async ({ data }: { data: Omit<EnrollmentRow, 'id' | 'enrolledAt' | 'deletedAt'> }) => {
        const row: EnrollmentRow = {
          id: randomUUID(),
          ...data,
          enrolledAt: new Date(),
          deletedAt: null,
        };
        enrollments.push(row);
        return row;
      }),
      createMany: jest.fn(async ({ data }: { data: Array<Omit<EnrollmentRow, 'id' | 'enrolledAt' | 'deletedAt'>> }) => {
        for (const item of data) {
          enrollments.push({
            id: randomUUID(),
            ...item,
            enrolledAt: new Date(),
            deletedAt: null,
          });
        }
        return { count: data.length };
      }),
    },
    studentProfile: {
      findMany: jest.fn(async ({ where }: { where: Record<string, unknown> }) => {
        const matched = students.filter((s) => {
          if (s.deletedAt !== null) return false;
          const idFilter = where.id as { in?: string[] } | undefined;
          if (idFilter?.in && !idFilter.in.includes(s.id)) return false;
          if (where.issuedPasswordEnc === null && s.issuedPasswordEnc) return false;
          if (
            where.issuedPasswordEnc &&
            typeof where.issuedPasswordEnc === 'object' &&
            'not' in where.issuedPasswordEnc &&
            !s.issuedPasswordEnc
          ) {
            return false;
          }
          if (where.credentialsSentAt === null && s.credentialsSentAt) return false;
          if (
            where.credentialsSentAt &&
            typeof where.credentialsSentAt === 'object' &&
            'not' in where.credentialsSentAt &&
            !s.credentialsSentAt
          ) {
            return false;
          }
          if (where.credentialsActivatedAt === null && s.credentialsActivatedAt) return false;
          if (
            where.credentialsActivatedAt &&
            typeof where.credentialsActivatedAt === 'object' &&
            'not' in where.credentialsActivatedAt &&
            !s.credentialsActivatedAt
          ) {
            return false;
          }
          const enrFilter = where.enrollments as { some?: Record<string, unknown> } | undefined;
          if (enrFilter?.some) {
            const stuEnr = enrollments.filter((e) => e.studentId === s.id);
            return stuEnr.some((e) => enrollmentMatchesFilter(e, enrFilter.some!));
          }
          return true;
        });
        return matched.map(hydrateStudent);
      }),
      count: jest.fn(async ({ where }: { where: Record<string, unknown> }) => {
        return students.filter((s) => {
          if (s.deletedAt !== null) return false;
          if (where.issuedPasswordEnc === null && s.issuedPasswordEnc) return false;
          if (
            where.issuedPasswordEnc &&
            typeof where.issuedPasswordEnc === 'object' &&
            'not' in where.issuedPasswordEnc &&
            !s.issuedPasswordEnc
          ) {
            return false;
          }
          if (where.credentialsSentAt === null && s.credentialsSentAt) return false;
          if (
            where.credentialsSentAt &&
            typeof where.credentialsSentAt === 'object' &&
            'not' in where.credentialsSentAt &&
            !s.credentialsSentAt
          ) {
            return false;
          }
          if (where.credentialsActivatedAt === null && s.credentialsActivatedAt) return false;
          if (
            where.credentialsActivatedAt &&
            typeof where.credentialsActivatedAt === 'object' &&
            'not' in where.credentialsActivatedAt &&
            !s.credentialsActivatedAt
          ) {
            return false;
          }
          const enrFilter = where.enrollments as { some?: Record<string, unknown> } | undefined;
          if (enrFilter?.some) {
            const stuEnr = enrollments.filter((e) => e.studentId === s.id);
            return stuEnr.some((e) => enrollmentMatchesFilter(e, enrFilter.some!));
          }
          return true;
        }).length;
      }),
      update: jest.fn(async ({ where, data }: { where: { id: string }; data: Partial<StudentProfileRow> }) => {
        const found = students.find((s) => s.id === where.id);
        if (found) Object.assign(found, data);
        return found;
      }),
      updateMany: jest.fn(async ({ where, data }: { where: { id?: { in?: string[] } }; data: Partial<StudentProfileRow> }) => {
        let count = 0;
        for (const s of students) {
          if (!where.id?.in || where.id.in.includes(s.id)) {
            Object.assign(s, data);
            count += 1;
          }
        }
        return { count };
      }),
      findFirst: jest.fn(
        async ({ where }: { where: { id?: string; userId?: string; enrollmentNumber?: string } }) => {
          const found = students.find(
            (s) =>
              s.deletedAt === null &&
              (!where.id || s.id === where.id) &&
              (!where.userId || s.userId === where.userId) &&
              (!where.enrollmentNumber || s.enrollmentNumber === where.enrollmentNumber),
          );
          return found ? hydrateStudent(found) : null;
        },
      ),
      create: jest.fn(async ({ data }: { data: Omit<StudentProfileRow, 'id' | 'deletedAt' | 'createdAt'> }) => {
        const row: StudentProfileRow = {
          id: randomUUID(),
          ...data,
          deletedAt: null,
          createdAt: new Date(),
        };
        students.push(row);
        return row;
      }),
      createMany: jest.fn(async ({ data }: { data: Array<Omit<StudentProfileRow, 'deletedAt' | 'createdAt'>> }) => {
        for (const item of data) {
          students.push({
            ...item,
            deletedAt: null,
            createdAt: new Date(),
          });
        }
        return { count: data.length };
      }),
    },
    studentStatusHistory: {
      create: jest.fn().mockResolvedValue({ id: 'ssh-1' }),
      createMany: jest.fn().mockResolvedValue({ count: 1 }),
    },
    auditLog: {
      create: jest.fn(async ({ data }: { data: Record<string, unknown> }) => {
        auditLogs.push(data);
        return { id: randomUUID(), ...data };
      }),
    },
    securityEvent: {
      create: jest.fn().mockResolvedValue({ id: 'sec-1' }),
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
    auditLogs.length = 0;
    if (campuses[0]) {
      campuses[0].name = 'Main Campus';
      campuses[0].isActive = true;
      campuses[0].deletedAt = null;
    }
    const secUnused = sections.find((s) => s.id === secCsUnusedId);
    if (secUnused) {
      secUnused.name = 'C';
      secUnused.capacity = 60;
      secUnused.isActive = true;
      secUnused.deletedAt = null;
    }
    users = [
      {
        id: adminUserId,
        institutionId: instId,
        email: 'admin@college.edu',
        passwordHash: 'hash',
        fullName: 'Institution Admin',
        phone: null,
        avatarUrl: null,
        isActive: true,
        lastLoginAt: null,
        createdAt: new Date(),
        updatedAt: new Date(),
        deletedAt: null,
        roles: [RoleCode.ADMIN],
      },
      {
        id: coordCsAUserId,
        institutionId: instId,
        email: 'coord.csa@college.edu',
        passwordHash: 'hash',
        fullName: 'Coord CS A',
        phone: null,
        avatarUrl: null,
        isActive: true,
        lastLoginAt: null,
        createdAt: new Date(),
        updatedAt: new Date(),
        deletedAt: null,
        roles: [RoleCode.DEPARTMENT_COORDINATOR],
      },
      {
        id: stuAUserId,
        institutionId: instId,
        email: 'stua@college.edu',
        passwordHash: 'hash',
        fullName: 'Student A',
        phone: null,
        avatarUrl: null,
        isActive: true,
        lastLoginAt: null,
        createdAt: new Date(),
        updatedAt: new Date(),
        deletedAt: null,
        roles: [RoleCode.STUDENT],
      },
      {
        id: stuBUserId,
        institutionId: instId,
        email: 'stub@college.edu',
        passwordHash: 'hash',
        fullName: 'Student B',
        phone: null,
        avatarUrl: null,
        isActive: true,
        lastLoginAt: null,
        createdAt: new Date(),
        updatedAt: new Date(),
        deletedAt: null,
        roles: [RoleCode.STUDENT],
      },
    ];

    students = [
      {
        id: stuAProfileId,
        institutionId: instId,
        userId: stuAUserId,
        enrollmentNumber: '2026CSE001',
        rollNumber: 'A-01',
        admissionYear: 2026,
        status: StudentStatus.ACTIVE,
        deletedAt: null,
        createdAt: new Date(),
      },
      {
        id: stuBProfileId,
        institutionId: instId,
        userId: stuBUserId,
        enrollmentNumber: '2026CSE002',
        rollNumber: 'B-01',
        admissionYear: 2026,
        status: StudentStatus.ACTIVE,
        deletedAt: null,
        createdAt: new Date(),
      },
    ];

    enrollments = [
      {
        id: 'enr-a',
        studentId: stuAProfileId,
        branchId: branchCsId,
        academicYearId: year2026Id,
        sectionId: secCsAId,
        semesterId: sem1Id,
        status: EnrollmentStatus.ACTIVE,
        enrolledAt: new Date(),
        deletedAt: null,
      },
      {
        id: 'enr-b',
        studentId: stuBProfileId,
        branchId: branchCsId,
        academicYearId: year2026Id,
        sectionId: secCsBId,
        semesterId: sem1Id,
        status: EnrollmentStatus.ACTIVE,
        enrolledAt: new Date(),
        deletedAt: null,
      },
    ];
  });

  it('enforces RBAC on user creation (Student and Coordinator denied 403, Admin allowed)', async () => {
    const stuAToken = await tokenFor(stuAUserId);
    const coordToken = await tokenFor(coordCsAUserId);
    const adminToken = await tokenFor(adminUserId);

    await request(app.getHttpServer())
      .post('/api/v1/users')
      .set('Authorization', `Bearer ${stuAToken}`)
      .send({
        email: 'escalate@college.edu',
        fullName: 'Escalated Coordinator',
        password: 'Strong@Password1',
        roles: [RoleCode.DEPARTMENT_COORDINATOR],
      })
      .expect(403);

    await request(app.getHttpServer())
      .post('/api/v1/users')
      .set('Authorization', `Bearer ${coordToken}`)
      .send({
        email: 'escalatecoord@college.edu',
        fullName: 'Coordinator Escalate',
        password: 'Strong@Password1',
        roles: [RoleCode.DEPARTMENT_COORDINATOR],
      })
      .expect(403);

    const ok = await request(app.getHttpServer())
      .post('/api/v1/users')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        email: 'newcoord@college.edu',
        fullName: 'New Coordinator',
        password: 'Strong@Password1',
        roles: [RoleCode.DEPARTMENT_COORDINATOR],
      })
      .expect(201);

    expect(ok.body.data.email).toBe('newcoord@college.edu');
  });

  it('enforces Student self-service boundaries (contact edit allowed, academic fields rejected, foreign student 403)', async () => {
    const stuAToken = await tokenFor(stuAUserId);

    await request(app.getHttpServer())
      .get('/api/v1/students/me')
      .set('Authorization', `Bearer ${stuAToken}`)
      .expect(200);

    // Allowed: phone/avatarUrl only
    const patchOk = await request(app.getHttpServer())
      .patch('/api/v1/students/me')
      .set('Authorization', `Bearer ${stuAToken}`)
      .send({ phone: '+91-9999988888' })
      .expect(200);
    expect(patchOk.body.data.phone).toBe('+91-9999988888');

    // Rejected: non-whitelisted protected fields
    await request(app.getHttpServer())
      .patch('/api/v1/students/me')
      .set('Authorization', `Bearer ${stuAToken}`)
      .send({ enrollmentNumber: 'HACKED001' })
      .expect(400);

    // Denied: accessing another student's profile (403)
    await request(app.getHttpServer())
      .get(`/api/v1/students/${stuBProfileId}`)
      .set('Authorization', `Bearer ${stuAToken}`)
      .expect(403);
  });

  it('isolates Department Coordinator strictly to assigned students while granting Admin global student & department access', async () => {
    const adminToken = await tokenFor(adminUserId);
    const coordToken = await tokenFor(coordCsAUserId);
    const stuAToken = await tokenFor(stuAUserId);

    const myStudents = await request(app.getHttpServer())
      .get('/api/v1/coordinators/my-students')
      .set('Authorization', `Bearer ${coordToken}`)
      .expect(200);
    expect(myStudents.body.data.length).toBeGreaterThanOrEqual(1);

    await request(app.getHttpServer())
      .get(`/api/v1/students/${stuAProfileId}`)
      .set('Authorization', `Bearer ${coordToken}`)
      .expect(200);

    await request(app.getHttpServer())
      .get(`/api/v1/students/${stuBProfileId}`)
      .set('Authorization', `Bearer ${coordToken}`)
      .expect(403);

    await request(app.getHttpServer())
      .get(`/api/v1/departments/${deptCsId}/statistics`)
      .set('Authorization', `Bearer ${coordToken}`)
      .expect(403);

    await request(app.getHttpServer())
      .get(`/api/v1/students/${stuBProfileId}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);

    await request(app.getHttpServer())
      .get(`/api/v1/departments/${deptCsId}/statistics`)
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);

    await request(app.getHttpServer())
      .get(`/api/v1/departments/${deptMechId}/statistics`)
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);

    await request(app.getHttpServer())
      .get('/api/v1/coordinators/my-students')
      .set('Authorization', `Bearer ${stuAToken}`)
      .expect(403);

    await request(app.getHttpServer())
      .patch(`/api/v1/students/${stuAProfileId}`)
      .set('Authorization', `Bearer ${stuAToken}`)
      .send({ fullName: 'Tampered' })
      .expect(403);
  });

  it('executes bulk student import dry-run preview and all-or-nothing transactional commit over HTTP with Coordinator scope check', async () => {
    const adminToken = await tokenFor(adminUserId);
    const coordToken = await tokenFor(coordCsAUserId);
    const beforeCount = students.length;

    const badCsv = [
      'enrollmentNumber,fullName,email,admissionYear,branchCode,academicYearLabel,sectionName,semesterNumber',
      '2026CSE101,Valid Student,valid101@college.edu,2026,CSE,2026-2027,A,1',
      '2026CSE001,Duplicate DB Enrollment,unique102@college.edu,2026,CSE,2026-2027,A,1',
    ].join('\n');

    const previewRes = await request(app.getHttpServer())
      .post('/api/v1/students/bulk-import/preview')
      .set('Authorization', `Bearer ${coordToken}`)
      .attach('file', Buffer.from(badCsv, 'utf8'), 'bad.csv')
      .expect(201);
    expect(previewRes.body.data.canCommit).toBe(false);
    expect(previewRes.body.data.errorCount).toBe(1);

    // Commit with error aborts all-or-nothing (0 new students persisted)
    await request(app.getHttpServer())
      .post('/api/v1/students/bulk-import/commit')
      .set('Authorization', `Bearer ${coordToken}`)
      .attach('file', Buffer.from(badCsv, 'utf8'), 'bad.csv')
      .expect(422);
    expect(students).toHaveLength(beforeCount);

    // Cross-section CSV rejected for Coordinator A (Section B is outside assigned scope)
    const crossScopeCsv = [
      'enrollmentNumber,fullName,email,admissionYear,branchCode,academicYearLabel,sectionName,semesterNumber',
      '2026CSE201,Bulk Student 1,bulk201@college.edu,2026,CSE,2026-2027,A,1',
      '2026CSE202,Bulk Student 2,bulk202@college.edu,2026,CSE,2026-2027,B,1',
    ].join('\n');
    await request(app.getHttpServer())
      .post('/api/v1/students/bulk-import/commit')
      .set('Authorization', `Bearer ${coordToken}`)
      .attach('file', Buffer.from(crossScopeCsv, 'utf8'), 'cross-scope.csv')
      .expect(422);
    expect(students).toHaveLength(beforeCount);

    // Valid scoped CSV commits atomically for Coordinator A (Section A only)
    const coordCsv = [
      'enrollmentNumber,fullName,email,admissionYear,branchCode,academicYearLabel,sectionName,semesterNumber',
      '2026CSE201,Bulk Student 1,bulk201@college.edu,2026,CSE,2026-2027,A,1',
    ].join('\n');
    const coordCommitRes = await request(app.getHttpServer())
      .post('/api/v1/students/bulk-import/commit')
      .set('Authorization', `Bearer ${coordToken}`)
      .attach('file', Buffer.from(coordCsv, 'utf8'), 'coord.csv')
      .expect(201);
    expect(coordCommitRes.body.data.importedCount).toBe(1);

    // Admin can commit across sections atomically
    const adminCsv = [
      'enrollmentNumber,fullName,email,admissionYear,branchCode,academicYearLabel,sectionName,semesterNumber',
      '2026CSE202,Bulk Student 2,bulk202@college.edu,2026,CSE,2026-2027,B,1',
    ].join('\n');
    const adminCommitRes = await request(app.getHttpServer())
      .post('/api/v1/students/bulk-import/commit')
      .set('Authorization', `Bearer ${adminToken}`)
      .attach('file', Buffer.from(adminCsv, 'utf8'), 'admin.csv')
      .expect(201);
    expect(adminCommitRes.body.data.importedCount).toBe(1);
    expect(students).toHaveLength(beforeCount + 2);
  });

  it('enforces Academic RBAC, dependency-safe soft-archive (409 on active dependents), and AuditLog writes on PATCH/DELETE', async () => {
    const adminToken = await tokenFor(adminUserId);
    const coordToken = await tokenFor(coordCsAUserId);
    const stuAToken = await tokenFor(stuAUserId);

    // Student & Coordinator cannot modify Campuses or Sections (403)
    await request(app.getHttpServer())
      .patch(`/api/v1/campuses/${campusId}`)
      .set('Authorization', `Bearer ${stuAToken}`)
      .send({ name: 'Unauthorized Rename' })
      .expect(403);

    await request(app.getHttpServer())
      .patch(`/api/v1/campuses/${campusId}`)
      .set('Authorization', `Bearer ${coordToken}`)
      .send({ name: 'Coordinator Unauthorized Rename' })
      .expect(403);

    await request(app.getHttpServer())
      .patch(`/api/v1/sections/${secCsUnusedId}`)
      .set('Authorization', `Bearer ${stuAToken}`)
      .send({ capacity: 75 })
      .expect(403);

    // Admin can update Campus -> audited
    const campusPatch = await request(app.getHttpServer())
      .patch(`/api/v1/campuses/${campusId}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ name: 'North Engineering Campus' })
      .expect(200);
    expect(campusPatch.body.data.name).toBe('North Engineering Campus');
    expect(auditLogs.some((l) => l.action === 'CAMPUS_UPDATED' && l.entityId === campusId)).toBe(true);

    // Cannot archive Campus while active departments exist (409)
    await request(app.getHttpServer())
      .delete(`/api/v1/campuses/${campusId}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(409);

    const secPatch = await request(app.getHttpServer())
      .patch(`/api/v1/sections/${secCsUnusedId}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ name: 'D', capacity: 75 })
      .expect(200);
    expect(secPatch.body.data.name).toBe('D');
    expect(secPatch.body.data.capacity).toBe(75);
    expect(auditLogs.some((l) => l.action === 'SECTION_UPDATED' && l.entityId === secCsUnusedId)).toBe(true);

    // Archiving enrolled section fails with 409; archiving unused section succeeds cleanly with soft-delete + audit
    await request(app.getHttpServer())
      .delete(`/api/v1/sections/${secCsAId}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(409);

    const secDel = await request(app.getHttpServer())
      .delete(`/api/v1/sections/${secCsUnusedId}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);
    expect(secDel.body.data.id).toBe(secCsUnusedId);
    expect(auditLogs.some((l) => l.action === 'SECTION_ARCHIVED' && l.entityId === secCsUnusedId)).toBe(true);
    expect(sections.find((s) => s.id === secCsUnusedId)?.deletedAt).not.toBeNull();
  });

  it('issues scoped student username/passwords, exposes them safely in View Details, blocks cross-section access, and sends onboarding emails in one click', async () => {
    const coordToken = await tokenFor(coordCsAUserId);
    const stuAToken = await tokenFor(stuAUserId);

    // 1. Coordinator issues credentials -> scoped strictly to Section A (Student A only, not Section B)
    const issueRes = await request(app.getHttpServer())
      .post('/api/v1/students/credentials/issue-bulk')
      .set('Authorization', `Bearer ${coordToken}`)
      .send({ onlyMissing: true })
      .expect(201);
    expect(issueRes.body.data.issuedCount).toBe(1);
    expect(issueRes.body.data.items[0].enrollmentNumber).toBe('2026CSE001');
    const issuedPassword = issueRes.body.data.items[0].issuedPassword as string;
    expect(issuedPassword.length).toBeGreaterThanOrEqual(8);

    // 2. GET /students/credentials returns decrypted password & summary only for Section A
    const listRes = await request(app.getHttpServer())
      .get('/api/v1/students/credentials')
      .set('Authorization', `Bearer ${coordToken}`)
      .expect(200);
    expect(listRes.body.data.items).toHaveLength(1);
    expect(listRes.body.data.items[0].issuedPassword).toBe(issuedPassword);

    // 3. View Details (GET /students/:id) shows issuedPassword to Coordinator, hides from Student
    const coordDetail = await request(app.getHttpServer())
      .get(`/api/v1/students/${stuAProfileId}`)
      .set('Authorization', `Bearer ${coordToken}`)
      .expect(200);
    expect(coordDetail.body.data.issuedPassword).toBe(issuedPassword);

    const stuDetail = await request(app.getHttpServer())
      .get(`/api/v1/students/${stuAProfileId}`)
      .set('Authorization', `Bearer ${stuAToken}`)
      .expect(200);
    expect(stuDetail.body.data.issuedPassword).toBeUndefined();

    // 4. Cross-section IDOR blocked (403) when targeting Student B
    await request(app.getHttpServer())
      .post('/api/v1/students/credentials/issue-bulk')
      .set('Authorization', `Bearer ${coordToken}`)
      .send({ studentIds: [stuBProfileId] })
      .expect(403);

    // 5. One-click email dispatch sends onboarding instructions cleanly
    const emailRes = await request(app.getHttpServer())
      .post('/api/v1/students/credentials/send-emails')
      .set('Authorization', `Bearer ${coordToken}`)
      .send({})
      .expect(201);
    expect(emailRes.body.data.sentCount).toBe(1);
    expect(emailRes.body.data.failedCount).toBe(0);
    expect(auditLogs.some((l) => l.action === 'STUDENT_CREDENTIALS_EMAILED')).toBe(true);
  });
});
