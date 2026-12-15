import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService, type JwtSignOptions } from '@nestjs/jwt';
import { randomUUID } from 'node:crypto';
import type { RoleCode } from '@cms/shared';
import type { AuthenticatedUser } from '../../core/auth/auth-context.interface';
import { PrismaService } from '../../core/prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import { MailService } from '../mail/mail.service';
import type {
  AccessTokenPayload,
  AuthUserSummary,
  LoginResult,
  RefreshResult,
  RefreshTokenPayload,
  RequestClientMeta,
} from './auth.types';
import {
  ChangePasswordDto,
  ForgotPasswordDto,
  LoginDto,
  ResetPasswordDto,
} from './dto/auth.dto';
import {
  generateOpaqueToken,
  hashPassword,
  hashSessionSecret,
  sha256Hex,
  verifyDummyPassword,
  verifyPassword,
  verifySessionSecret,
} from './utils/auth-crypto.util';

const RESET_TOKEN_TTL_MINUTES = 30;

@Injectable()
export class AuthService {
  private readonly accessSecret: string;
  private readonly refreshSecret: string;
  private readonly accessExpiresIn: string;
  private readonly refreshExpiresDays: number;

  constructor(
    private readonly prisma: PrismaService,
    private readonly jwtService: JwtService,
    private readonly configService: ConfigService,
    private readonly auditService: AuditService,
    private readonly mailService: MailService,
  ) {
    this.accessSecret = this.configService.getOrThrow<string>('JWT_ACCESS_SECRET');
    this.refreshSecret = this.configService.getOrThrow<string>('JWT_REFRESH_SECRET');
    this.accessExpiresIn = this.configService.get<string>('JWT_ACCESS_EXPIRES_IN', '15m');
    this.refreshExpiresDays = this.configService.get<number>('JWT_REFRESH_EXPIRES_DAYS', 7);
  }

  async login(dto: LoginDto, meta: RequestClientMeta): Promise<LoginResult> {
    const rawIdentifier = dto.email.trim();
    const normalizedIdentifier = rawIdentifier.includes('@')
      ? rawIdentifier.toLowerCase()
      : rawIdentifier.toUpperCase();
    const user = await this.findUserByLoginIdentifier(rawIdentifier, dto.institutionCode);

    if (!user) {
      await verifyDummyPassword(dto.password);
      await this.prisma.loginHistory.create({
        data: {
          userId: null,
          emailAttempt: normalizedIdentifier,
          success: false,
          failureReason: 'USER_NOT_FOUND',
          ipAddress: meta.ipAddress ?? null,
          userAgent: meta.userAgent ?? null,
        },
      });
      throw new UnauthorizedException('Invalid email or password');
    }

    const normalizedEmail = user.email;

    const passwordValid = await verifyPassword(user.passwordHash, dto.password);
    if (!passwordValid) {
      await Promise.all([
        this.prisma.loginHistory.create({
          data: {
            userId: user.id,
            emailAttempt: normalizedEmail,
            success: false,
            failureReason: 'INVALID_PASSWORD',
            ipAddress: meta.ipAddress ?? null,
            userAgent: meta.userAgent ?? null,
          },
        }),
        this.auditService.recordSecurityEvent({
          institutionId: user.institutionId,
          userId: user.id,
          eventType: 'LOGIN_FAILED_INVALID_PASSWORD',
          severity: 'LOW',
          details: { email: normalizedEmail },
          ipAddress: meta.ipAddress ?? null,
        }),
      ]);
      throw new UnauthorizedException('Invalid email or password');
    }

    if (!user.isActive || !user.institution.isActive || user.institution.deletedAt !== null) {
      await Promise.all([
        this.prisma.loginHistory.create({
          data: {
            userId: user.id,
            emailAttempt: normalizedEmail,
            success: false,
            failureReason: 'ACCOUNT_INACTIVE',
            ipAddress: meta.ipAddress ?? null,
            userAgent: meta.userAgent ?? null,
          },
        }),
        this.auditService.recordSecurityEvent({
          institutionId: user.institutionId,
          userId: user.id,
          eventType: 'LOGIN_BLOCKED_INACTIVE_ACCOUNT',
          severity: 'MEDIUM',
          details: { email: normalizedEmail },
          ipAddress: meta.ipAddress ?? null,
        }),
      ]);
      throw new ForbiddenException('Account is inactive. Please contact your administrator.');
    }

    const roles = this.extractRoles(user.userRoles);
    const expiresAt = this.computeRefreshExpiry();
    const sessionId = randomUUID();
    const [refreshToken, accessToken] = await Promise.all([
      this.signRefreshToken({
        sub: user.id,
        inst: user.institutionId,
        sid: sessionId,
        jti: generateOpaqueToken(16),
        type: 'refresh',
      }),
      this.signAccessToken({
        sub: user.id,
        inst: user.institutionId,
        sid: sessionId,
        type: 'access',
      }),
    ]);
    const refreshHash = await hashSessionSecret(refreshToken);

    await this.prisma.$transaction(async (tx) => {
      const now = new Date();
      await Promise.all([
        tx.userSession.create({
          data: {
            id: sessionId,
            userId: user.id,
            refreshTokenHash: refreshHash,
            ipAddress: meta.ipAddress ?? null,
            userAgent: meta.userAgent ?? null,
            expiresAt,
          },
        }),
        tx.user.update({
          where: { id: user.id },
          data: { lastLoginAt: now },
        }),
        tx.loginHistory.create({
          data: {
            userId: user.id,
            emailAttempt: normalizedEmail,
            success: true,
            ipAddress: meta.ipAddress ?? null,
            userAgent: meta.userAgent ?? null,
          },
        }),
        this.auditService.record(
          {
            institutionId: user.institutionId,
            actorId: user.id,
            action: 'AUTH_LOGIN_SUCCESS',
            entityType: 'UserSession',
            entityId: sessionId,
            afterState: { roles },
            ipAddress: meta.ipAddress ?? null,
            userAgent: meta.userAgent ?? null,
            requestId: meta.requestId ?? null,
          },
          tx,
        ),
      ]);
    });

    return {
      accessToken,
      expiresIn: this.accessExpiresIn,
      refreshToken,
      user: this.toUserSummary(user, roles),
    };
  }

  async refresh(rawRefreshToken: string | undefined, meta: RequestClientMeta): Promise<RefreshResult> {
    if (!rawRefreshToken) {
      throw new UnauthorizedException('Refresh token is missing');
    }

    const payload = await this.verifyRefreshJwt(rawRefreshToken);

    const session = await this.prisma.userSession.findUnique({
      where: { id: payload.sid },
      include: {
        user: {
          include: {
            institution: true,
            userRoles: { include: { role: true } },
          },
        },
      },
    });

    if (
      !session ||
      session.userId !== payload.sub ||
      session.user.institutionId !== payload.inst
    ) {
      throw new UnauthorizedException('Invalid refresh session');
    }

    if (session.revokedAt !== null || session.expiresAt <= new Date()) {
      await this.auditService.recordSecurityEvent({
        institutionId: session.user.institutionId,
        userId: session.userId,
        eventType: 'REVOKED_OR_EXPIRED_REFRESH_ATTEMPT',
        severity: 'MEDIUM',
        details: { sessionId: session.id },
        ipAddress: meta.ipAddress ?? null,
      });
      throw new UnauthorizedException('Session has expired or been revoked');
    }

    if (
      !session.user.isActive ||
      session.user.deletedAt !== null ||
      !session.user.institution.isActive ||
      session.user.institution.deletedAt !== null
    ) {
      throw new ForbiddenException('Account is inactive');
    }

    const tokenMatches = await verifySessionSecret(session.refreshTokenHash, rawRefreshToken);
    if (!tokenMatches) {
      // Refresh token reuse detected: revoke all active sessions for this user immediately
      await this.prisma.$transaction(async (tx) => {
        await tx.userSession.updateMany({
          where: { userId: session.userId, revokedAt: null },
          data: { revokedAt: new Date() },
        });
        await this.auditService.recordSecurityEvent(
          {
            institutionId: session.user.institutionId,
            userId: session.userId,
            eventType: 'REFRESH_TOKEN_REUSE_DETECTED',
            severity: 'HIGH',
            details: { compromisedSessionId: session.id },
            ipAddress: meta.ipAddress ?? null,
          },
          tx,
        );
      });
      throw new UnauthorizedException('Refresh token reuse detected; all sessions revoked');
    }

    const newExpiresAt = this.computeRefreshExpiry();
    const [newRefreshToken, accessToken] = await Promise.all([
      this.signRefreshToken({
        sub: session.user.id,
        inst: session.user.institutionId,
        sid: session.id,
        jti: generateOpaqueToken(16),
        type: 'refresh',
      }),
      this.signAccessToken({
        sub: session.user.id,
        inst: session.user.institutionId,
        sid: session.id,
        type: 'access',
      }),
    ]);
    const newRefreshHash = await hashSessionSecret(newRefreshToken);

    await this.prisma.$transaction(async (tx) => {
      await Promise.all([
        tx.userSession.update({
          where: { id: session.id },
          data: {
            refreshTokenHash: newRefreshHash,
            expiresAt: newExpiresAt,
            ipAddress: meta.ipAddress ?? session.ipAddress,
            userAgent: meta.userAgent ?? session.userAgent,
          },
        }),
        this.auditService.record(
          {
            institutionId: session.user.institutionId,
            actorId: session.userId,
            action: 'AUTH_TOKEN_REFRESHED',
            entityType: 'UserSession',
            entityId: session.id,
            ipAddress: meta.ipAddress ?? null,
            userAgent: meta.userAgent ?? null,
            requestId: meta.requestId ?? null,
          },
          tx,
        ),
      ]);
    });

    return {
      accessToken,
      expiresIn: this.accessExpiresIn,
      refreshToken: newRefreshToken,
    };
  }

  async logout(user: AuthenticatedUser, meta: RequestClientMeta): Promise<{ message: string }> {
    if (user.sessionId) {
      await this.prisma.$transaction(async (tx) => {
        await tx.userSession.updateMany({
          where: { id: user.sessionId, userId: user.userId, revokedAt: null },
          data: { revokedAt: new Date() },
        });
        await this.auditService.record(
          {
            institutionId: user.institutionId,
            actorId: user.userId,
            action: 'AUTH_LOGOUT',
            entityType: 'UserSession',
            entityId: user.sessionId,
            ipAddress: meta.ipAddress ?? null,
            userAgent: meta.userAgent ?? null,
            requestId: meta.requestId ?? null,
          },
          tx,
        );
      });
    }

    return { message: 'Logged out successfully' };
  }

  async validateSessionUser(
    userId: string,
    institutionId: string,
    sessionId: string,
  ): Promise<AuthenticatedUser> {
    const session = await this.prisma.userSession.findUnique({
      where: { id: sessionId },
      include: {
        user: {
          include: {
            institution: true,
            userRoles: { include: { role: true } },
          },
        },
      },
    });

    if (
      !session ||
      session.userId !== userId ||
      session.revokedAt !== null ||
      session.expiresAt <= new Date()
    ) {
      throw new UnauthorizedException('Session is invalid or revoked');
    }

    const { user } = session;
    if (
      user.institutionId !== institutionId ||
      user.deletedAt !== null ||
      !user.isActive ||
      user.institution.deletedAt !== null ||
      !user.institution.isActive
    ) {
      throw new UnauthorizedException('User account is inactive or unavailable');
    }

    return {
      userId: user.id,
      institutionId: user.institutionId,
      email: user.email,
      roles: this.extractRoles(user.userRoles),
      sessionId: session.id,
    };
  }

  async getCurrentUserProfile(userId: string, institutionId: string): Promise<AuthUserSummary> {
    const user = await this.prisma.user.findFirst({
      where: {
        id: userId,
        institutionId,
        deletedAt: null,
        isActive: true,
      },
      include: {
        userRoles: { include: { role: true } },
      },
    });

    if (!user) {
      throw new UnauthorizedException('User profile not available');
    }

    return this.toUserSummary(user, this.extractRoles(user.userRoles));
  }

  async listSessions(userId: string, currentSessionId?: string) {
    const sessions = await this.prisma.userSession.findMany({
      where: { userId },
      orderBy: { createdAt: 'desc' },
      take: 25,
      select: {
        id: true,
        ipAddress: true,
        userAgent: true,
        expiresAt: true,
        revokedAt: true,
        createdAt: true,
        updatedAt: true,
      },
    });

    return sessions.map((session) => ({
      ...session,
      isCurrent: currentSessionId === session.id,
    }));
  }

  async revokeSession(
    user: AuthenticatedUser,
    sessionId: string,
    meta: RequestClientMeta,
  ): Promise<{ message: string }> {
    const existing = await this.prisma.userSession.findFirst({
      where: { id: sessionId, userId: user.userId },
      select: { id: true, revokedAt: true },
    });

    if (!existing) {
      throw new NotFoundException('Session not found');
    }

    if (!existing.revokedAt) {
      await this.prisma.$transaction(async (tx) => {
        await tx.userSession.update({
          where: { id: existing.id },
          data: { revokedAt: new Date() },
        });
        await this.auditService.record(
          {
            institutionId: user.institutionId,
            actorId: user.userId,
            action: 'AUTH_SESSION_REVOKED',
            entityType: 'UserSession',
            entityId: existing.id,
            ipAddress: meta.ipAddress ?? null,
            userAgent: meta.userAgent ?? null,
            requestId: meta.requestId ?? null,
          },
          tx,
        );
      });
    }

    return { message: 'Session revoked' };
  }

  async revokeAllSessions(
    user: AuthenticatedUser,
    meta: RequestClientMeta,
  ): Promise<{ message: string; revokedCount: number }> {
    const result = await this.prisma.$transaction(async (tx) => {
      const updated = await tx.userSession.updateMany({
        where: { userId: user.userId, revokedAt: null },
        data: { revokedAt: new Date() },
      });
      await this.auditService.record(
        {
          institutionId: user.institutionId,
          actorId: user.userId,
          action: 'AUTH_ALL_SESSIONS_REVOKED',
          entityType: 'User',
          entityId: user.userId,
          afterState: { revokedCount: updated.count },
          ipAddress: meta.ipAddress ?? null,
          userAgent: meta.userAgent ?? null,
          requestId: meta.requestId ?? null,
        },
        tx,
      );
      return updated;
    });

    return { message: 'All active sessions revoked', revokedCount: result.count };
  }

  async forgotPassword(dto: ForgotPasswordDto, meta: RequestClientMeta): Promise<{ message: string }> {
    const genericResponse = {
      message: 'If an account with that email exists, a password reset link has been sent.',
    };

    const normalizedEmail = dto.email.trim().toLowerCase();
    const user = await this.findUserByEmailForAuth(normalizedEmail, dto.institutionCode);

    if (
      !user ||
      !user.isActive ||
      !user.institution.isActive ||
      user.institution.deletedAt !== null
    ) {
      return genericResponse;
    }

    const rawResetToken = generateOpaqueToken(32);
    const tokenHash = sha256Hex(rawResetToken);
    const expiresAt = new Date(Date.now() + RESET_TOKEN_TTL_MINUTES * 60 * 1000);

    await this.prisma.$transaction(async (tx) => {
      await tx.passwordResetToken.updateMany({
        where: { userId: user.id, usedAt: null },
        data: { usedAt: new Date() },
      });

      const resetRecord = await tx.passwordResetToken.create({
        data: {
          userId: user.id,
          tokenHash,
          expiresAt,
        },
      });

      await this.auditService.record(
        {
          institutionId: user.institutionId,
          actorId: user.id,
          action: 'AUTH_PASSWORD_RESET_REQUESTED',
          entityType: 'PasswordResetToken',
          entityId: resetRecord.id,
          ipAddress: meta.ipAddress ?? null,
          userAgent: meta.userAgent ?? null,
          requestId: meta.requestId ?? null,
        },
        tx,
      );
    });

    await this.mailService.sendPasswordResetEmail({
      to: user.email,
      recipientName: user.fullName,
      resetToken: rawResetToken,
      expiresInMinutes: RESET_TOKEN_TTL_MINUTES,
    });

    return genericResponse;
  }

  async resetPassword(dto: ResetPasswordDto, meta: RequestClientMeta): Promise<{ message: string }> {
    const tokenHash = sha256Hex(dto.token);
    const now = new Date();

    const resetRecord = await this.prisma.passwordResetToken.findUnique({
      where: { tokenHash },
      include: {
        user: {
          include: { institution: true },
        },
      },
    });

    if (
      !resetRecord ||
      resetRecord.usedAt !== null ||
      resetRecord.expiresAt <= now ||
      resetRecord.user.deletedAt !== null ||
      !resetRecord.user.isActive ||
      resetRecord.user.institution.deletedAt !== null ||
      !resetRecord.user.institution.isActive
    ) {
      throw new BadRequestException('Invalid or expired password reset token');
    }

    const newPasswordHash = await hashPassword(dto.newPassword);

    await this.prisma.$transaction(async (tx) => {
      await tx.passwordResetToken.update({
        where: { id: resetRecord.id },
        data: { usedAt: now },
      });

      await tx.user.update({
        where: { id: resetRecord.userId },
        data: { passwordHash: newPasswordHash },
      });

      await tx.studentProfile?.updateMany?.({
        where: { userId: resetRecord.userId, deletedAt: null },
        data: { issuedPasswordEnc: null, credentialsActivatedAt: now },
      });

      await tx.userSession.updateMany({
        where: { userId: resetRecord.userId, revokedAt: null },
        data: { revokedAt: now },
      });

      await this.auditService.record(
        {
          institutionId: resetRecord.user.institutionId,
          actorId: resetRecord.userId,
          action: 'AUTH_PASSWORD_RESET_COMPLETED',
          entityType: 'User',
          entityId: resetRecord.userId,
          ipAddress: meta.ipAddress ?? null,
          userAgent: meta.userAgent ?? null,
          requestId: meta.requestId ?? null,
        },
        tx,
      );
    });

    return { message: 'Password has been reset successfully. Please sign in again.' };
  }

  async changePassword(
    user: AuthenticatedUser,
    dto: ChangePasswordDto,
    meta: RequestClientMeta,
  ): Promise<{ message: string }> {
    const dbUser = await this.prisma.user.findFirst({
      where: {
        id: user.userId,
        institutionId: user.institutionId,
        deletedAt: null,
        isActive: true,
      },
    });

    if (!dbUser) {
      throw new UnauthorizedException('Account is unavailable');
    }

    const currentValid = await verifyPassword(dbUser.passwordHash, dto.currentPassword);
    if (!currentValid) {
      throw new UnauthorizedException('Current password is incorrect');
    }

    if (dto.currentPassword === dto.newPassword) {
      throw new BadRequestException('New password must differ from current password');
    }

    const newPasswordHash = await hashPassword(dto.newPassword);
    const now = new Date();

    await this.prisma.$transaction(async (tx) => {
      await tx.user.update({
        where: { id: dbUser.id },
        data: { passwordHash: newPasswordHash },
      });

      await tx.studentProfile?.updateMany?.({
        where: { userId: dbUser.id, deletedAt: null },
        data: { issuedPasswordEnc: null, credentialsActivatedAt: now },
      });

      await tx.userSession.updateMany({
        where: {
          userId: dbUser.id,
          revokedAt: null,
          ...(user.sessionId ? { id: { not: user.sessionId } } : {}),
        },
        data: { revokedAt: now },
      });

      await this.auditService.record(
        {
          institutionId: user.institutionId,
          actorId: user.userId,
          action: 'AUTH_PASSWORD_CHANGED',
          entityType: 'User',
          entityId: user.userId,
          ipAddress: meta.ipAddress ?? null,
          userAgent: meta.userAgent ?? null,
          requestId: meta.requestId ?? null,
        },
        tx,
      );
    });

    return { message: 'Password updated successfully' };
  }

  private async findUserByLoginIdentifier(identifier: string, institutionCode?: string) {
    const trimmed = identifier.trim();
    if (!trimmed) {
      return null;
    }

    if (trimmed.includes('@')) {
      return this.findUserByEmailForAuth(trimmed.toLowerCase(), institutionCode);
    }

    const matches = await this.prisma.user.findMany({
      where: {
        deletedAt: null,
        studentProfile: {
          is: {
            enrollmentNumber: { equals: trimmed, mode: 'insensitive' },
            deletedAt: null,
          },
        },
        ...(institutionCode
          ? {
              institution: {
                code: institutionCode.trim(),
                deletedAt: null,
              },
            }
          : {}),
      },
      include: {
        institution: true,
        userRoles: { include: { role: true } },
      },
      take: 2,
    });

    if (matches.length !== 1) {
      return null;
    }

    return matches[0] ?? null;
  }

  private async findUserByEmailForAuth(email: string, institutionCode?: string) {
    const matches = await this.prisma.user.findMany({
      where: {
        email,
        deletedAt: null,
        ...(institutionCode
          ? {
              institution: {
                code: institutionCode.trim(),
                deletedAt: null,
              },
            }
          : {}),
      },
      include: {
        institution: true,
        userRoles: { include: { role: true } },
      },
      take: 2,
    });

    if (matches.length !== 1) {
      return null;
    }

    return matches[0] ?? null;
  }

  private async verifyRefreshJwt(token: string): Promise<RefreshTokenPayload> {
    try {
      const payload = await this.jwtService.verifyAsync<RefreshTokenPayload>(token, {
        secret: this.refreshSecret,
      });
      if (
        !payload ||
        payload.type !== 'refresh' ||
        !payload.sub ||
        !payload.inst ||
        !payload.sid
      ) {
        throw new UnauthorizedException('Invalid refresh token');
      }
      return payload;
    } catch {
      throw new UnauthorizedException('Invalid or expired refresh token');
    }
  }

  private async signAccessToken(payload: AccessTokenPayload): Promise<string> {
    return this.jwtService.signAsync(payload, {
      secret: this.accessSecret,
      expiresIn: this.accessExpiresIn as JwtSignOptions['expiresIn'],
    });
  }

  private async signRefreshToken(payload: RefreshTokenPayload): Promise<string> {
    return this.jwtService.signAsync(payload, {
      secret: this.refreshSecret,
      expiresIn: `${this.refreshExpiresDays}d` as JwtSignOptions['expiresIn'],
    });
  }

  private computeRefreshExpiry(): Date {
    return new Date(Date.now() + this.refreshExpiresDays * 24 * 60 * 60 * 1000);
  }

  private extractRoles(userRoles: Array<{ role: { code: string } }>): RoleCode[] {
    return userRoles.map((entry) => entry.role.code as RoleCode);
  }

  private toUserSummary(
    user: {
      id: string;
      institutionId: string;
      email: string;
      fullName: string;
      phone: string | null;
      avatarUrl: string | null;
      lastLoginAt: Date | null;
    },
    roles: RoleCode[],
  ): AuthUserSummary {
    return {
      id: user.id,
      institutionId: user.institutionId,
      email: user.email,
      fullName: user.fullName,
      phone: user.phone,
      avatarUrl: user.avatarUrl,
      roles,
      lastLoginAt: user.lastLoginAt,
    };
  }
}
