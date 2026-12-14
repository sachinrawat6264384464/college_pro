import { Logger } from '@nestjs/common';
import type { NextFunction, Response } from 'express';
import {
  RequestCorrelationMiddleware,
  type RequestWithCorrelation,
  resolveCorrelationId,
  sanitizeRequestPath,
} from './request-correlation.middleware';
import { shouldEnableSwagger } from './swagger.util';

describe('RequestCorrelationMiddleware & Swagger policy', () => {
  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('reuses a safe incoming x-request-id header and strips query tokens from HTTP logs', () => {
    const middleware = new RequestCorrelationMiddleware();
    const logSpy = jest.spyOn(Logger.prototype, 'log').mockImplementation();

    const finishCallbacks: Array<() => void> = [];
    const req = {
      method: 'POST',
      originalUrl: '/api/v1/auth/reset-password?token=super-secret-token',
      headers: {
        'x-request-id': 'req-client-1234',
        authorization: 'Bearer secret-jwt',
      },
    } as unknown as RequestWithCorrelation;

    const setHeader = jest.fn();
    const res = {
      statusCode: 200,
      setHeader,
      on: (event: string, cb: () => void) => {
        if (event === 'finish') {
          finishCallbacks.push(cb);
        }
      },
    } as unknown as Response;

    const next = jest.fn() as NextFunction;
    middleware.use(req, res, next);

    expect(next).toHaveBeenCalledTimes(1);
    expect(req.requestId).toBe('req-client-1234');
    expect(setHeader).toHaveBeenCalledWith('x-request-id', 'req-client-1234');

    finishCallbacks.forEach((cb) => cb());
    expect(logSpy).toHaveBeenCalledTimes(1);
    const loggedString = String(logSpy.mock.calls[0]?.[0] ?? '');
    const parsed = JSON.parse(loggedString) as {
      requestId: string;
      method: string;
      path: string;
      statusCode: number;
      durationMs: number;
    };

    expect(parsed.requestId).toBe('req-client-1234');
    expect(parsed.method).toBe('POST');
    expect(parsed.path).toBe('/api/v1/auth/reset-password');
    expect(parsed.statusCode).toBe(200);
    expect(typeof parsed.durationMs).toBe('number');
    expect(loggedString).not.toContain('super-secret-token');
    expect(loggedString).not.toContain('secret-jwt');
  });

  it('replaces unsafe or missing x-request-id values with generated UUIDs', () => {
    const invalid = resolveCorrelationId('bad\r\ninjection id');
    const missing = resolveCorrelationId(undefined);

    expect(invalid).toMatch(
      /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i,
    );
    expect(missing).toMatch(
      /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i,
    );
    expect(sanitizeRequestPath('/api/v1/certificates/1/download?token=abc')).toBe(
      '/api/v1/certificates/1/download',
    );
  });

  it('disables Swagger by default when NODE_ENV=production', () => {
    expect(shouldEnableSwagger('production', undefined)).toBe(false);
    expect(shouldEnableSwagger('development', undefined)).toBe(true);
    expect(shouldEnableSwagger('test', undefined)).toBe(true);
    expect(shouldEnableSwagger('production', true)).toBe(true);
    expect(shouldEnableSwagger('production', 'true')).toBe(true);
    expect(shouldEnableSwagger('production', 'false')).toBe(false);
    expect(shouldEnableSwagger('development', false)).toBe(false);
    expect(shouldEnableSwagger('development', 'false')).toBe(false);
  });
});
