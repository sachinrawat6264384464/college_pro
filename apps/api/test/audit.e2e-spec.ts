import { INestApplication, ValidationPipe, VersioningType } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { NextFunction, Request, Response } from 'express';
import request from 'supertest';
import { RoleCode } from '@cms/shared';
import type { AuthenticatedUser } from '../src/core/auth/auth-context.interface';
import { GlobalExceptionFilter } from '../src/core/filters/http-exception.filter';
import { ResponseInterceptor } from '../src/core/interceptors/response.interceptor';
import { PrismaModule } from '../src/core/prisma/prisma.module';
import { PrismaService } from '../src/core/prisma/prisma.service';
import { AuditModule } from '../src/modules/audit/audit.module';
import { AuthorizationModule } from '../src/modules/authorization/authorization.module';

describe('AuditController Authorization & Immutability (e2e)', () => {
  let app!: INestApplication;
  let injectedUser: AuthenticatedUser | undefined;

  const mockPrismaService = {
    auditLog: {
      create: jest.fn(),
      findMany: jest.fn().mockResolvedValue([]),
      count: jest.fn().mockResolvedValue(0),
      findFirst: jest.fn().mockResolvedValue(null),
    },
    securityEvent: {
      create: jest.fn(),
      findMany: jest.fn().mockResolvedValue([]),
      count: jest.fn().mockResolvedValue(0),
    },
  };

  beforeAll(async () => {
    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [PrismaModule, AuthorizationModule, AuditModule],
    })
      .overrideProvider(PrismaService)
      .useValue(mockPrismaService)
      .compile();

    app = moduleFixture.createNestApplication();
    app.use((req: Request & { user?: AuthenticatedUser }, _res: Response, next: NextFunction) => {
      req.user = injectedUser;
      next();
    });
    app.setGlobalPrefix('api');
    app.enableVersioning({
      type: VersioningType.URI,
      defaultVersion: '1',
    });
    app.useGlobalPipes(
      new ValidationPipe({
        whitelist: true,
        forbidNonWhitelisted: true,
        transform: true,
      }),
    );
    app.useGlobalFilters(new GlobalExceptionFilter());
    app.useGlobalInterceptors(new ResponseInterceptor());
    await app.init();
  });

  afterAll(async () => {
    await app?.close();
  });

  beforeEach(() => {
    jest.clearAllMocks();
    injectedUser = undefined;
  });

  it('rejects unauthenticated requests with 401', async () => {
    await request(app.getHttpServer()).get('/api/v1/audit-logs').expect(401);
    await request(app.getHttpServer()).get('/api/v1/security-events').expect(401);
  });

  it('forbids STUDENT and DEPARTMENT_COORDINATOR from reading audit logs (403)', async () => {
    injectedUser = {
      userId: '11111111-1111-4111-8111-111111111111',
      institutionId: '22222222-2222-4222-8222-222222222222',
      email: 'user@college.edu',
      roles: [RoleCode.STUDENT],
    };

    await request(app.getHttpServer()).get('/api/v1/audit-logs').expect(403);
    await request(app.getHttpServer()).get('/api/v1/security-events').expect(403);

    injectedUser = {
      userId: '11111111-1111-4111-8111-111111111112',
      institutionId: '22222222-2222-4222-8222-222222222222',
      email: 'coordinator@college.edu',
      roles: [RoleCode.DEPARTMENT_COORDINATOR],
    };

    await request(app.getHttpServer()).get('/api/v1/audit-logs').expect(403);
    await request(app.getHttpServer()).get('/api/v1/security-events').expect(403);
  });

  it('allows ADMIN to read institution-scoped audit logs (200)', async () => {
    injectedUser = {
      userId: '11111111-1111-4111-8111-111111111111',
      institutionId: '22222222-2222-4222-8222-222222222222',
      email: 'admin@college.edu',
      roles: [RoleCode.ADMIN],
    };

    const res = await request(app.getHttpServer()).get('/api/v1/audit-logs').expect(200);
    expect(res.body.success).toBe(true);
    expect(mockPrismaService.auditLog.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { institutionId: '22222222-2222-4222-8222-222222222222' },
      }),
    );
  });

  it('exposes no mutation endpoints for audit logs (PATCH/DELETE return 404)', async () => {
    injectedUser = {
      userId: '11111111-1111-4111-8111-111111111111',
      institutionId: '22222222-2222-4222-8222-222222222222',
      email: 'admin@college.edu',
      roles: [RoleCode.ADMIN],
    };

    const id = '33333333-3333-4333-8333-333333333333';
    await request(app.getHttpServer()).patch(`/api/v1/audit-logs/${id}`).send({}).expect(404);
    await request(app.getHttpServer()).delete(`/api/v1/audit-logs/${id}`).expect(404);
  });

  it('rejects malformed UUID params with 400', async () => {
    injectedUser = {
      userId: '11111111-1111-4111-8111-111111111111',
      institutionId: '22222222-2222-4222-8222-222222222222',
      email: 'admin@college.edu',
      roles: [RoleCode.ADMIN],
    };

    await request(app.getHttpServer()).get('/api/v1/audit-logs/not-a-uuid').expect(400);
  });
});
