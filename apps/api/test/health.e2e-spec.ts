import {
  type INestApplication,
  Logger,
  type MiddlewareConsumer,
  Module,
  type NestModule,
  ValidationPipe,
  VersioningType,
} from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import request from 'supertest';
import { GlobalExceptionFilter } from '../src/core/filters/http-exception.filter';
import { RequestCorrelationMiddleware } from '../src/core/http/request-correlation.middleware';
import { configureSwagger } from '../src/core/http/swagger.util';
import { ResponseInterceptor } from '../src/core/interceptors/response.interceptor';
import { PrismaModule } from '../src/core/prisma/prisma.module';
import { PrismaService } from '../src/core/prisma/prisma.service';
import { HealthModule } from '../src/modules/health/health.module';

@Module({
  imports: [PrismaModule, HealthModule],
})
class HealthTestAppModule implements NestModule {
  configure(consumer: MiddlewareConsumer): void {
    consumer.apply(RequestCorrelationMiddleware).forRoutes('*');
  }
}

describe('Health, Correlation IDs & Production Swagger Gate (e2e)', () => {
  let app: INestApplication;
  const mockQueryRaw = jest.fn();

  beforeAll(async () => {
    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [HealthTestAppModule],
    })
      .overrideProvider(PrismaService)
      .useValue({
        $queryRaw: mockQueryRaw,
        $connect: jest.fn(),
        $disconnect: jest.fn(),
      })
      .compile();

    app = moduleFixture.createNestApplication();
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
    // Intentionally configure as production to prove Swagger docs remain disabled
    configureSwagger(app, 'production', undefined);
    await app.init();
  });

  afterAll(async () => {
    await app?.close();
  });

  beforeEach(() => {
    mockQueryRaw.mockReset();
    jest.restoreAllMocks();
  });

  it('/api/v1/health (GET) returns standard success envelope with correlation x-request-id header', async () => {
    const logSpy = jest.spyOn(Logger.prototype, 'log').mockImplementation();

    const res = await request(app.getHttpServer())
      .get('/api/v1/health')
      .set('x-request-id', 'trace-health-1234')
      .expect(200);

    expect(res.headers['x-request-id']).toBe('trace-health-1234');
    expect(res.body.success).toBe(true);
    expect(res.body.data.status).toBe('ok');
    expect(typeof res.body.data.timestamp).toBe('string');

    expect(logSpy).toHaveBeenCalled();
    const logPayload = String(logSpy.mock.calls.at(-1)?.[0] ?? '');
    expect(logPayload).toContain('"requestId":"trace-health-1234"');
    expect(logPayload).toContain('"statusCode":200');
  });

  it('/api/v1/health/ready (GET) returns 200 when database query succeeds', async () => {
    mockQueryRaw.mockResolvedValueOnce([{ '?column?': 1 }]);

    const res = await request(app.getHttpServer()).get('/api/v1/health/ready').expect(200);
    expect(res.headers['x-request-id']).toBeTruthy();
    expect(res.body.success).toBe(true);
    expect(res.body.data.status).toBe('ready');
    expect(res.body.data.database).toBe('up');
    expect(mockQueryRaw).toHaveBeenCalledTimes(1);
  });

  it('/api/v1/health/ready (GET) returns sanitized 503 with matching requestId when DB fails', async () => {
    mockQueryRaw.mockRejectedValueOnce(new Error('postgres://secret:pass@db.internal:5432/down'));

    const res = await request(app.getHttpServer())
      .get('/api/v1/health/ready')
      .set('x-request-id', 'trace-db-down-99')
      .expect(503);

    expect(res.headers['x-request-id']).toBe('trace-db-down-99');
    expect(res.body.success).toBe(false);
    expect(res.body.error.message).toBe('Database unavailable');
    expect(res.body.error.requestId).toBe('trace-db-down-99');
    expect(JSON.stringify(res.body)).not.toContain('postgres://');
    expect(JSON.stringify(res.body)).not.toContain('secret');
  });

  it('does not expose Swagger UI or OpenAPI JSON in production mode by default', async () => {
    await request(app.getHttpServer()).get('/api/docs').expect(404);
    await request(app.getHttpServer()).get('/api/docs-json').expect(404);
  });
});
