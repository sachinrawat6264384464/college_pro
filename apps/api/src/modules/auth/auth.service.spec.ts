import { ForbiddenException, NotFoundException, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { RoleCode } from '@cms/shared';
import type { PrismaService } from '../../core/prisma/prisma.service';
import type { AuditService } from '../audit/audit.service';
import type { MailService } from '../mail/mail.service';
import { AuthService } from './auth.service';
import { hashPassword, hashSessionSecret, sha256Hex } from './utils/auth-crypto.util';

describe('AuthService', () => {
  let service: AuthService;
  let jwtService: JwtService;

  const mockPrisma = {
    user: {
      findMany: jest.fn(),
      findFirst: jest.fn(),
      update: jest.fn(),
    },
    userSession: {
      create: jest.fn(),
      update: jest.fn(),
      updateMany: jest.fn(),
      findUnique: jest.fn(),
      findMany: jest.fn(),
      findFirst: jest.fn(),
    },
    passwordResetToken: {
      updateMany: jest.fn(),
      create: jest.fn(),
      findUnique: jest.fn(),
      update: jest.fn(),
    },
    loginHistory: {
      create: jest.fn(),
    },
    $transaction: jest.fn(),
  };

  const mockAuditService = {
    record: jest.fn().mockResolvedValue({ id: 'audit-1' }),
    recordSecurityEvent: jest.fn().mockResolvedValue({ id: 'sec-1' }),
  };

  const mockMailService = {
    sendPasswordResetEmail: jest.fn().mockResolvedValue({ delivered: true, transport: 'console' }),
  };

  const configService = new ConfigService({
    JWT_ACCESS_SECRET: 'access-secret-minimum-32-characters-long',
    JWT_REFRESH_SECRET: 'refresh-secret-minimum-32-characters-long',
    JWT_ACCESS_EXPIRES_IN: '15m',
    JWT_REFRESH_EXPIRES_DAYS: 7,
  });

  beforeEach(() => {
    jest.clearAllMocks();
    jwtService = new JwtService();
    mockPrisma.$transaction.mockImplementation(
      async (callback: (tx: typeof mockPrisma) => Promise<unknown>) => callback(mockPrisma),
    );
    service = new AuthService(
      mockPrisma as unknown as PrismaService,
      jwtService,
      configService,
      mockAuditService as unknown as AuditService,
      mockMailService as unknown as MailService,
    );
  });

  it('authenticates active user, stores hashed refresh token, and logs audit & login history', async () => {
    const passwordHash = await hashPassword('CorrectPass@123');
    mockPrisma.user.findMany.mockResolvedValue([
      {
        id: 'user-1',
        institutionId: 'inst-1',
        email: 'student@college.edu',
        passwordHash,
        fullName: 'Riya Sharma',
        phone: null,
        avatarUrl: null,
        isActive: true,
        lastLoginAt: null,
        institution: { id: 'inst-1', isActive: true, deletedAt: null },
        userRoles: [{ role: { code: RoleCode.STUDENT } }],
      },
    ]);
    mockPrisma.userSession.create.mockResolvedValue({ id: 'sess-1' });
    mockPrisma.userSession.update.mockResolvedValue({ id: 'sess-1' });
    mockPrisma.user.update.mockResolvedValue({ id: 'user-1' });
    mockPrisma.loginHistory.create.mockResolvedValue({ id: 'lh-1' });

    const result = await service.login(
      { email: '  Student@College.edu ', password: 'CorrectPass@123' },
      { ipAddress: '127.0.0.1', userAgent: 'Jest' },
    );

    expect(result.accessToken).toBeTruthy();
    expect(result.refreshToken).toBeTruthy();
    expect(result.user.email).toBe('student@college.edu');
    expect(result.user.roles).toEqual([RoleCode.STUDENT]);
    expect(mockPrisma.userSession.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          userId: 'user-1',
          refreshTokenHash: expect.stringMatching(/^\$argon2id\$/),
        }),
      }),
    );
    expect(mockAuditService.record).toHaveBeenCalledWith(
      expect.objectContaining({ action: 'AUTH_LOGIN_SUCCESS', actorId: 'user-1' }),
      mockPrisma,
    );

    const enrollmentResult = await service.login(
      { email: ' 2026IT1001 ', password: 'CorrectPass@123' },
      { ipAddress: '127.0.0.1', userAgent: 'Jest' },
    );
    expect(enrollmentResult.accessToken).toBeTruthy();
    expect(mockPrisma.user.findMany).toHaveBeenLastCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          studentProfile: {
            is: {
              enrollmentNumber: { equals: '2026IT1001', mode: 'insensitive' },
              deletedAt: null,
            },
          },
        }),
      }),
    );
  });

  it('rejects wrong password and logs security event', async () => {
    const passwordHash = await hashPassword('CorrectPass@123');
    mockPrisma.user.findMany.mockResolvedValue([
      {
        id: 'user-1',
        institutionId: 'inst-1',
        email: 'student@college.edu',
        passwordHash,
        isActive: true,
        institution: { id: 'inst-1', isActive: true, deletedAt: null },
        userRoles: [],
      },
    ]);

    await expect(
      service.login({ email: 'student@college.edu', password: 'WrongPassword' }, {}),
    ).rejects.toThrow(UnauthorizedException);

    expect(mockPrisma.loginHistory.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ success: false, failureReason: 'INVALID_PASSWORD' }),
      }),
    );
    expect(mockAuditService.recordSecurityEvent).toHaveBeenCalledWith(
      expect.objectContaining({ eventType: 'LOGIN_FAILED_INVALID_PASSWORD' }),
    );
  });

  it('blocks inactive user even with valid password and logs security event', async () => {
    const passwordHash = await hashPassword('CorrectPass@123');
    mockPrisma.user.findMany.mockResolvedValue([
      {
        id: 'user-1',
        institutionId: 'inst-1',
        email: 'disabled@college.edu',
        passwordHash,
        isActive: false,
        institution: { id: 'inst-1', isActive: true, deletedAt: null },
        userRoles: [],
      },
    ]);

    await expect(
      service.login({ email: 'disabled@college.edu', password: 'CorrectPass@123' }, {}),
    ).rejects.toThrow(ForbiddenException);

    expect(mockAuditService.recordSecurityEvent).toHaveBeenCalledWith(
      expect.objectContaining({ eventType: 'LOGIN_BLOCKED_INACTIVE_ACCOUNT' }),
    );
  });

  it('detects refresh token reuse and revokes all user sessions', async () => {
    const staleRefreshToken = await jwtService.signAsync(
      { sub: 'user-1', inst: 'inst-1', sid: 'sess-1', jti: 'old-jti', type: 'refresh' },
      { secret: 'refresh-secret-minimum-32-characters-long', expiresIn: '7d' },
    );
    const currentHash = await hashSessionSecret('completely-different-current-refresh-token');

    mockPrisma.userSession.findUnique.mockResolvedValue({
      id: 'sess-1',
      userId: 'user-1',
      refreshTokenHash: currentHash,
      revokedAt: null,
      expiresAt: new Date(Date.now() + 60_000),
      user: {
        id: 'user-1',
        institutionId: 'inst-1',
        isActive: true,
        deletedAt: null,
        institution: { isActive: true, deletedAt: null },
        userRoles: [{ role: { code: RoleCode.STUDENT } }],
      },
    });

    await expect(service.refresh(staleRefreshToken, { ipAddress: '10.0.0.1' })).rejects.toThrow(
      UnauthorizedException,
    );

    expect(mockPrisma.userSession.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { userId: 'user-1', revokedAt: null },
      }),
    );
    expect(mockAuditService.recordSecurityEvent).toHaveBeenCalledWith(
      expect.objectContaining({
        eventType: 'REFRESH_TOKEN_REUSE_DETECTED',
        severity: 'HIGH',
      }),
      mockPrisma,
    );
  });

  it('returns enumeration-safe response on forgotPassword for unknown email', async () => {
    mockPrisma.user.findMany.mockResolvedValue([]);

    const res = await service.forgotPassword({ email: 'nobody@college.edu' }, {});
    expect(res.message).toContain('If an account with that email exists');
    expect(mockMailService.sendPasswordResetEmail).not.toHaveBeenCalled();
  });

  it('stores SHA-256 hash on forgotPassword and resets password + revokes sessions', async () => {
    mockPrisma.user.findMany.mockResolvedValue([
      {
        id: 'user-1',
        institutionId: 'inst-1',
        email: 'student@college.edu',
        fullName: 'Riya Sharma',
        isActive: true,
        institution: { isActive: true, deletedAt: null },
        userRoles: [],
      },
    ]);
    mockPrisma.passwordResetToken.create.mockResolvedValue({ id: 'prt-1' });

    await service.forgotPassword({ email: 'student@college.edu' }, {});

    const mailCall = mockMailService.sendPasswordResetEmail.mock.calls[0]?.[0] as {
      resetToken: string;
    };
    expect(mailCall.resetToken).toBeTruthy();

    const storedCreateArg = mockPrisma.passwordResetToken.create.mock.calls[0]?.[0] as {
      data: { tokenHash: string };
    };
    expect(storedCreateArg.data.tokenHash).toBe(sha256Hex(mailCall.resetToken));
    expect(storedCreateArg.data.tokenHash).not.toBe(mailCall.resetToken);

    mockPrisma.passwordResetToken.findUnique.mockResolvedValue({
      id: 'prt-1',
      userId: 'user-1',
      tokenHash: storedCreateArg.data.tokenHash,
      usedAt: null,
      expiresAt: new Date(Date.now() + 60_000),
      user: {
        id: 'user-1',
        institutionId: 'inst-1',
        isActive: true,
        deletedAt: null,
        institution: { isActive: true, deletedAt: null },
      },
    });

    await service.resetPassword({ token: mailCall.resetToken, newPassword: 'NewStrong@Password1' }, {});

    expect(mockPrisma.user.update).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: 'user-1' },
        data: { passwordHash: expect.stringMatching(/^\$argon2id\$/) },
      }),
    );
    expect(mockPrisma.userSession.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { userId: 'user-1', revokedAt: null },
      }),
    );
  });

  it('prevents revoking another user session (anti-IDOR)', async () => {
    mockPrisma.userSession.findFirst.mockResolvedValue(null);

    await expect(
      service.revokeSession(
        {
          userId: 'user-1',
          institutionId: 'inst-1',
          email: 'u1@college.edu',
          roles: [RoleCode.STUDENT],
        },
        'foreign-session-id',
        {},
      ),
    ).rejects.toThrow(NotFoundException);
  });
});
