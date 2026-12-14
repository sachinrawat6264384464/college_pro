import { INestApplication, ValidationPipe, VersioningType } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import cookieParser from 'cookie-parser';
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { RoleCode } from '@cms/shared';
import { AppModule } from '../src/app.module';
import { GlobalExceptionFilter } from '../src/core/filters/http-exception.filter';
import { ResponseInterceptor } from '../src/core/interceptors/response.interceptor';
import { PrismaService } from '../src/core/prisma/prisma.service';
import { hashPassword } from '../src/modules/auth/utils/auth-crypto.util';
import { MailService } from '../src/modules/mail/mail.service';

interface InMemoryUser {
  id: string;
  institutionId: string;
  email: string;
  passwordHash: string;
  fullName: string;
  phone: string | null;
  avatarUrl: string | null;
  isActive: boolean;
  lastLoginAt: Date | null;
  deletedAt: Date | null;
  institution: { id: string; code: string; isActive: boolean; deletedAt: Date | null };
  userRoles: Array<{ role: { code: RoleCode } }>;
}

interface InMemorySession {
  id: string;
  userId: string;
  refreshTokenHash: string;
  ipAddress: string | null;
  userAgent: string | null;
  expiresAt: Date;
  revokedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

interface InMemoryResetToken {
  id: string;
  userId: string;
  tokenHash: string;
  expiresAt: Date;
  usedAt: Date | null;
}

describe('AuthModule (e2e)', () => {
  let app!: INestApplication;
  let mailService!: MailService;

  const institutionId = '11111111-1111-4111-8111-111111111111';
  const studentUserId = '22222222-2222-4222-8222-222222222222';
  const adminUserId = '33333333-3333-4333-8333-333333333333';

  let users: InMemoryUser[] = [];
  let sessions: InMemorySession[] = [];
  let resetTokens: InMemoryResetToken[] = [];
  let auditLogs: Array<Record<string, unknown>> = [];
  let securityEvents: Array<Record<string, unknown>> = [];

  const mockPrisma = {
    $connect: jest.fn(),
    $disconnect: jest.fn(),
    user: {
      findMany: jest.fn(async ({ where }: { where: { email?: string } }) =>
        users.filter((u) => (!where.email || u.email === where.email) && u.deletedAt === null),
      ),
      findFirst: jest.fn(
        async ({ where }: { where: { id?: string; institutionId?: string; isActive?: boolean } }) =>
          users.find(
            (u) =>
              (!where.id || u.id === where.id) &&
              (!where.institutionId || u.institutionId === where.institutionId) &&
              (where.isActive === undefined || u.isActive === where.isActive) &&
              u.deletedAt === null,
          ) ?? null,
      ),
      update: jest.fn(
        async ({
          where,
          data,
        }: {
          where: { id: string };
          data: { lastLoginAt?: Date; passwordHash?: string };
        }) => {
          const found = users.find((u) => u.id === where.id);
          if (found) {
            if (data.lastLoginAt) found.lastLoginAt = data.lastLoginAt;
            if (data.passwordHash) found.passwordHash = data.passwordHash;
          }
          return found;
        },
      ),
    },
    userSession: {
      create: jest.fn(
        async ({
          data,
        }: {
          data: {
            id?: string;
            userId: string;
            refreshTokenHash: string;
            ipAddress: string | null;
            userAgent: string | null;
            expiresAt: Date;
          };
        }) => {
          const now = new Date();
          const created: InMemorySession = {
            id: data.id ?? randomUUID(),
            userId: data.userId,
            refreshTokenHash: data.refreshTokenHash,
            ipAddress: data.ipAddress,
            userAgent: data.userAgent,
            expiresAt: data.expiresAt,
            revokedAt: null,
            createdAt: now,
            updatedAt: now,
          };
          sessions.push(created);
          return created;
        },
      ),
      update: jest.fn(
        async ({
          where,
          data,
        }: {
          where: { id: string };
          data: Partial<InMemorySession>;
        }) => {
          const s = sessions.find((item) => item.id === where.id);
          if (s) {
            Object.assign(s, data, { updatedAt: new Date() });
          }
          return s;
        },
      ),
      updateMany: jest.fn(
        async ({
          where,
          data,
        }: {
          where: { id?: string | { not: string }; userId?: string; revokedAt?: null };
          data: { revokedAt: Date };
        }) => {
          let count = 0;
          for (const s of sessions) {
            const idMatches =
              where.id === undefined
                ? true
                : typeof where.id === 'string'
                  ? s.id === where.id
                  : s.id !== where.id.not;
            const userMatches = where.userId === undefined || s.userId === where.userId;
            const revokedMatches = where.revokedAt === undefined || s.revokedAt === null;
            if (idMatches && userMatches && revokedMatches) {
              s.revokedAt = data.revokedAt;
              count += 1;
            }
          }
          return { count };
        },
      ),
      findUnique: jest.fn(async ({ where }: { where: { id: string } }) => {
        const s = sessions.find((item) => item.id === where.id);
        if (!s) return null;
        const user = users.find((u) => u.id === s.userId);
        return user ? { ...s, user } : null;
      }),
      findMany: jest.fn(async ({ where }: { where: { userId: string } }) =>
        sessions.filter((s) => s.userId === where.userId),
      ),
      findFirst: jest.fn(async ({ where }: { where: { id: string; userId: string } }) =>
        sessions.find((s) => s.id === where.id && s.userId === where.userId) ?? null,
      ),
    },
    passwordResetToken: {
      updateMany: jest.fn(
        async ({ where, data }: { where: { userId: string; usedAt: null }; data: { usedAt: Date } }) => {
          let count = 0;
          for (const t of resetTokens) {
            if (t.userId === where.userId && t.usedAt === null) {
              t.usedAt = data.usedAt;
              count += 1;
            }
          }
          return { count };
        },
      ),
      create: jest.fn(
        async ({ data }: { data: { userId: string; tokenHash: string; expiresAt: Date } }) => {
          const item: InMemoryResetToken = {
            id: randomUUID(),
            userId: data.userId,
            tokenHash: data.tokenHash,
            expiresAt: data.expiresAt,
            usedAt: null,
          };
          resetTokens.push(item);
          return item;
        },
      ),
      findUnique: jest.fn(async ({ where }: { where: { tokenHash: string } }) => {
        const token = resetTokens.find((t) => t.tokenHash === where.tokenHash);
        if (!token) return null;
        const user = users.find((u) => u.id === token.userId);
        return user ? { ...token, user } : null;
      }),
      update: jest.fn(
        async ({ where, data }: { where: { id: string }; data: { usedAt: Date } }) => {
          const t = resetTokens.find((item) => item.id === where.id);
          if (t) t.usedAt = data.usedAt;
          return t;
        },
      ),
    },
    loginHistory: {
      create: jest.fn(async ({ data }: { data: Record<string, unknown> }) => ({
        id: randomUUID(),
        ...data,
      })),
    },
    auditLog: {
      create: jest.fn(async ({ data }: { data: Record<string, unknown> }) => {
        const entry = { id: randomUUID(), ...data, createdAt: new Date() };
        auditLogs.push(entry);
        return entry;
      }),
      findMany: jest.fn(async ({ where }: { where: { institutionId: string } }) =>
        auditLogs.filter((entry) => entry.institutionId === where.institutionId),
      ),
      count: jest.fn(async ({ where }: { where: { institutionId: string } }) =>
        auditLogs.filter((entry) => entry.institutionId === where.institutionId).length,
      ),
    },
    securityEvent: {
      create: jest.fn(async ({ data }: { data: Record<string, unknown> }) => {
        const entry = { id: randomUUID(), ...data, createdAt: new Date() };
        securityEvents.push(entry);
        return entry;
      }),
    },
    $transaction: jest.fn(),
  };

  beforeAll(async () => {
    process.env.NODE_ENV = 'test';
    process.env.SKIP_DB_CONNECT = 'true';
    process.env.DATABASE_URL = 'postgresql://postgres:postgres@localhost:5432/cms_test?pgbouncer=true';
    process.env.DIRECT_URL = 'postgresql://postgres:postgres@localhost:5432/cms_test';
    process.env.JWT_ACCESS_SECRET = 'test-access-secret-minimum-32-characters-long';
    process.env.JWT_REFRESH_SECRET = 'test-refresh-secret-minimum-32-characters-long';
    process.env.MAIL_TRANSPORT = 'console';
    process.env.APP_WEB_URL = 'http://localhost:3000';

    mockPrisma.$transaction.mockImplementation(
      async (callback: (tx: typeof mockPrisma) => Promise<unknown>) => callback(mockPrisma),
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

    mailService = app.get(MailService);
  });

  afterAll(async () => {
    await app?.close();
  });

  beforeEach(async () => {
    jest.clearAllMocks();
    mailService.clearDevOutbox();
    sessions = [];
    resetTokens = [];
    auditLogs = [];
    securityEvents = [];

    const studentHash = await hashPassword('Student@2026');
    const adminHash = await hashPassword('Admin@2026');
    const institution = {
      id: institutionId,
      code: 'DEFAULT_COLLEGE',
      isActive: true,
      deletedAt: null,
    };

    users = [
      {
        id: studentUserId,
        institutionId,
        email: 'student@college.edu',
        passwordHash: studentHash,
        fullName: 'Aarav Mehta',
        phone: null,
        avatarUrl: null,
        isActive: true,
        lastLoginAt: null,
        deletedAt: null,
        institution,
        userRoles: [{ role: { code: RoleCode.STUDENT } }],
      },
      {
        id: adminUserId,
        institutionId,
        email: 'admin@college.edu',
        passwordHash: adminHash,
        fullName: 'Dr. Kavita Rao',
        phone: null,
        avatarUrl: null,
        isActive: true,
        lastLoginAt: null,
        deletedAt: null,
        institution,
        userRoles: [{ role: { code: RoleCode.DEPARTMENT_COORDINATOR } }],
      },
    ];
  });

  it('keeps /api/v1/health public while protecting /api/v1/auth/me', async () => {
    await request(app.getHttpServer()).get('/api/v1/health').expect(200);
    await request(app.getHttpServer()).get('/api/v1/auth/me').expect(401);
  });

  it('completes login, cookie refresh rotation, reuse detection, and logout revocation', async () => {
    const loginRes = await request(app.getHttpServer())
      .post('/api/v1/auth/login')
      .send({ email: 'student@college.edu', password: 'Student@2026' })
      .expect(200);

    expect(loginRes.body.success).toBe(true);
    expect(loginRes.body.data.accessToken).toBeTruthy();
    expect(loginRes.body.data.refreshToken).toBeUndefined();
    expect(loginRes.body.data.user.passwordHash).toBeUndefined();
    expect(loginRes.body.data.user.roles).toEqual([RoleCode.STUDENT]);

    const rawCookies = loginRes.headers['set-cookie'] as unknown as string[];
    const initialRefreshCookie = rawCookies.find((c) => c.startsWith('cms_refresh_token='));
    expect(initialRefreshCookie).toBeTruthy();
    expect(initialRefreshCookie).toContain('HttpOnly');
    expect(initialRefreshCookie).toContain('Path=/api/v1/auth');

    const accessToken = loginRes.body.data.accessToken as string;

    const meRes = await request(app.getHttpServer())
      .get('/api/v1/auth/me')
      .set('Authorization', `Bearer ${accessToken}`)
      .expect(200);
    expect(meRes.body.data.email).toBe('student@college.edu');

    // Rotate refresh token
    const refreshRes = await request(app.getHttpServer())
      .post('/api/v1/auth/refresh')
      .set('Cookie', [initialRefreshCookie as string])
      .expect(200);
    const rotatedCookies = refreshRes.headers['set-cookie'] as unknown as string[];
    const rotatedRefreshCookie = rotatedCookies.find((c) => c.startsWith('cms_refresh_token='));
    expect(rotatedRefreshCookie).toBeTruthy();
    expect(rotatedRefreshCookie).not.toBe(initialRefreshCookie);

    // Replay the stale initial cookie -> triggers reuse detection & revokes session
    await request(app.getHttpServer())
      .post('/api/v1/auth/refresh')
      .set('Cookie', [initialRefreshCookie as string])
      .expect(401);

    expect(securityEvents.some((e) => e.eventType === 'REFRESH_TOKEN_REUSE_DETECTED')).toBe(true);

    // Existing access token is immediately rejected once session is revoked
    await request(app.getHttpServer())
      .get('/api/v1/auth/me')
      .set('Authorization', `Bearer ${accessToken}`)
      .expect(401);
  });

  it('enforces forgot-password -> reset-password single-use flow and invalidates old credentials', async () => {
    await request(app.getHttpServer())
      .post('/api/v1/auth/forgot-password')
      .send({ email: 'student@college.edu' })
      .expect(200);

    const outbox = mailService.getDevOutbox();
    expect(outbox).toHaveLength(1);
    const match = outbox[0]?.text.match(/token=([^\s]+)/);
    expect(match?.[1]).toBeTruthy();
    const rawToken = decodeURIComponent(match?.[1] as string);

    // Weak password rejected by DTO validation
    await request(app.getHttpServer())
      .post('/api/v1/auth/reset-password')
      .send({ token: rawToken, newPassword: 'weak' })
      .expect(400);

    await request(app.getHttpServer())
      .post('/api/v1/auth/reset-password')
      .send({ token: rawToken, newPassword: 'UpdatedPass@2026' })
      .expect(200);

    // Reusing the same token fails
    await request(app.getHttpServer())
      .post('/api/v1/auth/reset-password')
      .send({ token: rawToken, newPassword: 'AnotherPass@2026' })
      .expect(400);

    // Old password fails, new password succeeds
    await request(app.getHttpServer())
      .post('/api/v1/auth/login')
      .send({ email: 'student@college.edu', password: 'Student@2026' })
      .expect(401);

    await request(app.getHttpServer())
      .post('/api/v1/auth/login')
      .send({ email: 'student@college.edu', password: 'UpdatedPass@2026' })
      .expect(200);
  });

  it('blocks deactivated user mid-session and enforces RBAC on audit logs via real JWT', async () => {
    const studentLogin = await request(app.getHttpServer())
      .post('/api/v1/auth/login')
      .send({ email: 'student@college.edu', password: 'Student@2026' })
      .expect(200);
    const studentToken = studentLogin.body.data.accessToken as string;

    const adminLogin = await request(app.getHttpServer())
      .post('/api/v1/auth/login')
      .send({ email: 'admin@college.edu', password: 'Admin@2026' })
      .expect(200);
    const adminToken = adminLogin.body.data.accessToken as string;

    // Student JWT cannot read audit logs (403); Admin JWT can (200)
    await request(app.getHttpServer())
      .get('/api/v1/audit-logs')
      .set('Authorization', `Bearer ${studentToken}`)
      .expect(403);

    await request(app.getHttpServer())
      .get('/api/v1/audit-logs')
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);

    // Deactivate student -> immediate 401 on next request
    const student = users.find((u) => u.id === studentUserId);
    if (student) student.isActive = false;

    await request(app.getHttpServer())
      .get('/api/v1/auth/me')
      .set('Authorization', `Bearer ${studentToken}`)
      .expect(401);

    // Logout revokes admin session immediately
    await request(app.getHttpServer())
      .post('/api/v1/auth/logout')
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);

    await request(app.getHttpServer())
      .get('/api/v1/auth/me')
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(401);
  });
});
