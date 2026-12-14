import { ServiceUnavailableException } from '@nestjs/common';
import { PrismaService } from '../../core/prisma/prisma.service';
import { HealthController } from './health.controller';

describe('HealthController', () => {
  it('returns status ok with ISO timestamp for liveness check', () => {
    const mockPrisma = { $queryRaw: jest.fn() } as unknown as PrismaService;
    const controller = new HealthController(mockPrisma);
    const result = controller.check();

    expect(result.status).toBe('ok');
    expect(Number.isNaN(Date.parse(result.timestamp))).toBe(false);
    expect(mockPrisma.$queryRaw).not.toHaveBeenCalled();
  });

  it('returns ready status when PostgreSQL SELECT 1 succeeds', async () => {
    const mockPrisma = {
      $queryRaw: jest.fn().mockResolvedValue([{ '?column?': 1 }]),
    } as unknown as PrismaService;
    const controller = new HealthController(mockPrisma);

    const result = await controller.ready();
    expect(result.status).toBe('ready');
    expect(result.database).toBe('up');
    expect(Number.isNaN(Date.parse(result.timestamp))).toBe(false);
    expect(mockPrisma.$queryRaw).toHaveBeenCalledTimes(1);
  });

  it('throws sanitized 503 ServiceUnavailableException when database fails', async () => {
    const mockPrisma = {
      $queryRaw: jest.fn().mockRejectedValue(new Error('postgres://secret@host:5432 failed')),
    } as unknown as PrismaService;
    const controller = new HealthController(mockPrisma);

    await expect(controller.ready()).rejects.toThrow(ServiceUnavailableException);
    await expect(controller.ready()).rejects.toThrow('Database unavailable');
  });
});
