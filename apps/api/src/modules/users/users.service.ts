import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import { RoleCode } from '@cms/shared';
import type { AuthenticatedUser } from '../../core/auth/auth-context.interface';
import {
  buildPaginationMeta,
  getPaginationParams,
} from '../../core/dto/pagination-query.dto';
import { PrismaService } from '../../core/prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import type { RequestClientMeta } from '../auth/auth.types';
import {
  generateOpaqueToken,
  hashPassword,
  sha256Hex,
} from '../auth/utils/auth-crypto.util';
import { MailService } from '../mail/mail.service';
import {
  AdminResetUserPasswordDto,
  AssignUserRolesDto,
  CreateUserDto,
  UpdateUserDto,
  UpdateUserStatusDto,
  UserQueryDto,
} from './dto/users.dto';

const ADMIN_PROTECTED_ROLES = new Set<RoleCode>([RoleCode.DEPARTMENT_COORDINATOR]);

const USER_PUBLIC_SELECT = {
  id: true,
  institutionId: true,
  email: true,
  fullName: true,
  phone: true,
  avatarUrl: true,
  isActive: true,
  lastLoginAt: true,
  createdAt: true,
  updatedAt: true,
  userRoles: {
    select: {
      role: {
        select: {
          id: true,
          code: true,
          name: true,
        },
      },
    },
  },
} satisfies Prisma.UserSelect;

@Injectable()
export class UsersService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly auditService: AuditService,
    private readonly mailService: MailService,
  ) {}

  async list(institutionId: string, query: UserQueryDto) {
    const { skip, take, page, limit, sortOrder } = getPaginationParams(query);
    const search = query.search?.trim();

    const where: Prisma.UserWhereInput = {
      institutionId,
      deletedAt: null,
      ...(query.isActive !== undefined ? { isActive: query.isActive } : {}),
      ...(query.roleCode
        ? {
            userRoles: {
              some: {
                role: {
                  code: query.roleCode,
                },
              },
            },
          }
        : {}),
      ...(search
        ? {
            OR: [
              { fullName: { contains: search, mode: 'insensitive' } },
              { email: { contains: search, mode: 'insensitive' } },
              { phone: { contains: search, mode: 'insensitive' } },
            ],
          }
        : {}),
    };

    const orderBy: Prisma.UserOrderByWithRelationInput = {
      [query.sortBy]: sortOrder,
    };

    const [rows, total] = await Promise.all([
      this.prisma.user.findMany({
        where,
        skip,
        take,
        orderBy,
        select: USER_PUBLIC_SELECT,
      }),
      this.prisma.user.count({ where }),
    ]);

    return {
      items: rows.map((row) => this.formatUser(row)),
      meta: buildPaginationMeta(page, limit, total),
    };
  }

  async findById(institutionId: string, userId: string) {
    const user = await this.prisma.user.findFirst({
      where: { id: userId, institutionId, deletedAt: null },
      select: USER_PUBLIC_SELECT,
    });

    if (!user) {
      throw new NotFoundException('User not found');
    }

    return this.formatUser(user);
  }

  async create(actor: AuthenticatedUser, dto: CreateUserDto, meta: RequestClientMeta) {
    const normalizedEmail = dto.email.trim().toLowerCase();
    const uniqueRoles = Array.from(new Set(dto.roles));

    this.assertRoleManagementPrivilege(actor, uniqueRoles, []);

    const existing = await this.prisma.user.findFirst({
      where: { institutionId: actor.institutionId, email: normalizedEmail },
      select: { id: true },
    });
    if (existing) {
      throw new ConflictException('A user with this email already exists in the institution');
    }

    const roleRecords = await this.prisma.role.findMany({
      where: { code: { in: uniqueRoles } },
      select: { id: true, code: true },
    });
    if (roleRecords.length !== uniqueRoles.length) {
      throw new BadRequestException('One or more requested roles do not exist');
    }

    const passwordHash = await hashPassword(dto.password);

    const created = await this.prisma.$transaction(async (tx) => {
      const user = await tx.user.create({
        data: {
          institutionId: actor.institutionId,
          email: normalizedEmail,
          passwordHash,
          fullName: dto.fullName.trim(),
          phone: dto.phone?.trim() ?? null,
          isActive: true,
        },
      });

      await tx.userRole.createMany({
        data: roleRecords.map((role) => ({
          userId: user.id,
          roleId: role.id,
          assignedBy: actor.userId,
        })),
      });

      await this.auditService.record(
        {
          institutionId: actor.institutionId,
          actorId: actor.userId,
          action: 'USER_CREATED',
          entityType: 'User',
          entityId: user.id,
          afterState: {
            email: user.email,
            fullName: user.fullName,
            roles: uniqueRoles,
          },
          ipAddress: meta.ipAddress ?? null,
          userAgent: meta.userAgent ?? null,
          requestId: meta.requestId ?? null,
        },
        tx,
      );

      return tx.user.findUniqueOrThrow({
        where: { id: user.id },
        select: USER_PUBLIC_SELECT,
      });
    });

    return this.formatUser(created);
  }

  async update(
    actor: AuthenticatedUser,
    targetUserId: string,
    dto: UpdateUserDto,
    meta: RequestClientMeta,
  ) {
    const existing = await this.loadTargetUser(actor.institutionId, targetUserId);
    const existingRoles = existing.userRoles.map((r) => r.role.code as RoleCode);

    if (targetUserId !== actor.userId) {
      this.assertCanManageTargetAccount(actor, existingRoles);
    }

    const updated = await this.prisma.$transaction(async (tx) => {
      const row = await tx.user.update({
        where: { id: existing.id },
        data: {
          ...(dto.fullName !== undefined ? { fullName: dto.fullName.trim() } : {}),
          ...(dto.phone !== undefined ? { phone: dto.phone.trim() || null } : {}),
          ...(dto.avatarUrl !== undefined ? { avatarUrl: dto.avatarUrl.trim() || null } : {}),
        },
        select: USER_PUBLIC_SELECT,
      });

      await this.auditService.record(
        {
          institutionId: actor.institutionId,
          actorId: actor.userId,
          action: 'USER_UPDATED',
          entityType: 'User',
          entityId: existing.id,
          beforeState: {
            fullName: existing.fullName,
            phone: existing.phone,
            avatarUrl: existing.avatarUrl,
          },
          afterState: {
            fullName: row.fullName,
            phone: row.phone,
            avatarUrl: row.avatarUrl,
          },
          ipAddress: meta.ipAddress ?? null,
          userAgent: meta.userAgent ?? null,
          requestId: meta.requestId ?? null,
        },
        tx,
      );

      return row;
    });

    return this.formatUser(updated);
  }

  async assignRoles(
    actor: AuthenticatedUser,
    targetUserId: string,
    dto: AssignUserRolesDto,
    meta: RequestClientMeta,
  ) {
    const existing = await this.loadTargetUser(actor.institutionId, targetUserId);
    const previousRoles = existing.userRoles.map((r) => r.role.code as RoleCode);
    const nextRoles = Array.from(new Set(dto.roles));

    if (
      targetUserId === actor.userId &&
      !nextRoles.includes(RoleCode.DEPARTMENT_COORDINATOR) &&
      previousRoles.includes(RoleCode.DEPARTMENT_COORDINATOR)
    ) {
      throw new BadRequestException('You cannot remove your own DEPARTMENT_COORDINATOR role');
    }

    this.assertRoleManagementPrivilege(actor, nextRoles, previousRoles);

    const roleRecords = await this.prisma.role.findMany({
      where: { code: { in: nextRoles } },
      select: { id: true, code: true },
    });
    if (roleRecords.length !== nextRoles.length) {
      throw new BadRequestException('One or more requested roles do not exist');
    }

    const updated = await this.prisma.$transaction(async (tx) => {
      await tx.userRole.deleteMany({
        where: { userId: existing.id },
      });

      await tx.userRole.createMany({
        data: roleRecords.map((role) => ({
          userId: existing.id,
          roleId: role.id,
          assignedBy: actor.userId,
        })),
      });

      await this.auditService.record(
        {
          institutionId: actor.institutionId,
          actorId: actor.userId,
          action: 'USER_ROLES_UPDATED',
          entityType: 'User',
          entityId: existing.id,
          beforeState: { roles: previousRoles },
          afterState: { roles: nextRoles },
          ipAddress: meta.ipAddress ?? null,
          userAgent: meta.userAgent ?? null,
          requestId: meta.requestId ?? null,
        },
        tx,
      );

      return tx.user.findUniqueOrThrow({
        where: { id: existing.id },
        select: USER_PUBLIC_SELECT,
      });
    });

    return this.formatUser(updated);
  }

  async updateStatus(
    actor: AuthenticatedUser,
    targetUserId: string,
    dto: UpdateUserStatusDto,
    meta: RequestClientMeta,
  ) {
    if (targetUserId === actor.userId && !dto.isActive) {
      throw new BadRequestException('You cannot deactivate your own account');
    }

    const existing = await this.loadTargetUser(actor.institutionId, targetUserId);
    const existingRoles = existing.userRoles.map((r) => r.role.code as RoleCode);
    this.assertCanManageTargetAccount(actor, existingRoles);

    const updated = await this.prisma.$transaction(async (tx) => {
      const row = await tx.user.update({
        where: { id: existing.id },
        data: { isActive: dto.isActive },
        select: USER_PUBLIC_SELECT,
      });

      if (!dto.isActive) {
        await tx.userSession.updateMany({
          where: { userId: existing.id, revokedAt: null },
          data: { revokedAt: new Date() },
        });
      }

      await this.auditService.record(
        {
          institutionId: actor.institutionId,
          actorId: actor.userId,
          action: dto.isActive ? 'USER_ACTIVATED' : 'USER_DEACTIVATED',
          entityType: 'User',
          entityId: existing.id,
          beforeState: { isActive: existing.isActive },
          afterState: { isActive: dto.isActive, reason: dto.reason ?? null },
          ipAddress: meta.ipAddress ?? null,
          userAgent: meta.userAgent ?? null,
          requestId: meta.requestId ?? null,
        },
        tx,
      );

      return row;
    });

    return this.formatUser(updated);
  }

  async initiatePasswordReset(
    actor: AuthenticatedUser,
    targetUserId: string,
    dto: AdminResetUserPasswordDto,
    meta: RequestClientMeta,
  ): Promise<{ message: string; delivery: 'email' | 'temporary_password' }> {
    const existing = await this.loadTargetUser(actor.institutionId, targetUserId);
    const existingRoles = existing.userRoles.map((r) => r.role.code as RoleCode);
    this.assertCanManageTargetAccount(actor, existingRoles);

    const now = new Date();

    if (dto.temporaryPassword) {
      const passwordHash = await hashPassword(dto.temporaryPassword);
      await this.prisma.$transaction(async (tx) => {
        await tx.user.update({
          where: { id: existing.id },
          data: { passwordHash },
        });
        await tx.userSession.updateMany({
          where: { userId: existing.id, revokedAt: null },
          data: { revokedAt: now },
        });
        await this.auditService.record(
          {
            institutionId: actor.institutionId,
            actorId: actor.userId,
            action: 'USER_PASSWORD_RESET_BY_ADMIN',
            entityType: 'User',
            entityId: existing.id,
            ipAddress: meta.ipAddress ?? null,
            userAgent: meta.userAgent ?? null,
            requestId: meta.requestId ?? null,
          },
          tx,
        );
      });

      return {
        message: 'Temporary password assigned and active sessions revoked',
        delivery: 'temporary_password',
      };
    }

    const rawToken = generateOpaqueToken(32);
    const tokenHash = sha256Hex(rawToken);
    const expiresAt = new Date(Date.now() + 30 * 60 * 1000);

    await this.prisma.$transaction(async (tx) => {
      await tx.passwordResetToken.updateMany({
        where: { userId: existing.id, usedAt: null },
        data: { usedAt: now },
      });
      await tx.passwordResetToken.create({
        data: {
          userId: existing.id,
          tokenHash,
          expiresAt,
        },
      });
      await tx.userSession.updateMany({
        where: { userId: existing.id, revokedAt: null },
        data: { revokedAt: now },
      });
      await this.auditService.record(
        {
          institutionId: actor.institutionId,
          actorId: actor.userId,
          action: 'USER_PASSWORD_RESET_EMAIL_SENT',
          entityType: 'User',
          entityId: existing.id,
          ipAddress: meta.ipAddress ?? null,
          userAgent: meta.userAgent ?? null,
          requestId: meta.requestId ?? null,
        },
        tx,
      );
    });

    await this.mailService.sendPasswordResetEmail({
      to: existing.email,
      recipientName: existing.fullName,
      resetToken: rawToken,
      expiresInMinutes: 30,
    });

    return {
      message: 'Password reset link dispatched and active sessions revoked',
      delivery: 'email',
    };
  }

  async softDelete(actor: AuthenticatedUser, targetUserId: string, meta: RequestClientMeta) {
    if (targetUserId === actor.userId) {
      throw new BadRequestException('You cannot delete your own account');
    }

    const existing = await this.loadTargetUser(actor.institutionId, targetUserId);
    const existingRoles = existing.userRoles.map((r) => r.role.code as RoleCode);
    this.assertCanManageTargetAccount(actor, existingRoles);

    const now = new Date();
    await this.prisma.$transaction(async (tx) => {
      await tx.user.update({
        where: { id: existing.id },
        data: { deletedAt: now, isActive: false },
      });
      await tx.userSession.updateMany({
        where: { userId: existing.id, revokedAt: null },
        data: { revokedAt: now },
      });
      await this.auditService.record(
        {
          institutionId: actor.institutionId,
          actorId: actor.userId,
          action: 'USER_ARCHIVED',
          entityType: 'User',
          entityId: existing.id,
          beforeState: { email: existing.email, isActive: existing.isActive },
          afterState: { deletedAt: now, isActive: false },
          ipAddress: meta.ipAddress ?? null,
          userAgent: meta.userAgent ?? null,
          requestId: meta.requestId ?? null,
        },
        tx,
      );
    });

    return { message: 'User archived successfully' };
  }

  private async loadTargetUser(institutionId: string, userId: string) {
    const user = await this.prisma.user.findFirst({
      where: { id: userId, institutionId, deletedAt: null },
      select: {
        ...USER_PUBLIC_SELECT,
        id: true,
      },
    });
    if (!user) {
      throw new NotFoundException('User not found');
    }
    return user;
  }

  private assertCanManageTargetAccount(
    actor: AuthenticatedUser,
    targetRoles: readonly RoleCode[],
  ): void {
    const isCoordinator = actor.roles.includes(RoleCode.DEPARTMENT_COORDINATOR);
    if (isCoordinator) {
      return;
    }

    const targetsProtectedRole = targetRoles.some((r) => ADMIN_PROTECTED_ROLES.has(r));
    if (targetsProtectedRole) {
      throw new ForbiddenException(
        'Only Department Coordinators may modify Department Coordinator accounts',
      );
    }
  }

  private assertRoleManagementPrivilege(
    actor: AuthenticatedUser,
    nextRoles: readonly RoleCode[],
    previousRoles: readonly RoleCode[],
  ): void {
    const isCoordinator = actor.roles.includes(RoleCode.DEPARTMENT_COORDINATOR);
    if (isCoordinator) {
      return;
    }

    const touchesProtected = [...nextRoles, ...previousRoles].some((r) =>
      ADMIN_PROTECTED_ROLES.has(r),
    );
    if (touchesProtected) {
      throw new ForbiddenException(
        'Only Department Coordinators may assign or modify Department Coordinator roles',
      );
    }
  }

  private formatUser(
    row: Prisma.UserGetPayload<{ select: typeof USER_PUBLIC_SELECT }>,
  ) {
    return {
      id: row.id,
      institutionId: row.institutionId,
      email: row.email,
      fullName: row.fullName,
      phone: row.phone,
      avatarUrl: row.avatarUrl,
      isActive: row.isActive,
      lastLoginAt: row.lastLoginAt,
      createdAt: row.createdAt,
      updatedAt: row.updatedAt,
      roles: row.userRoles.map((ur) => ur.role.code as RoleCode),
    };
  }
}
