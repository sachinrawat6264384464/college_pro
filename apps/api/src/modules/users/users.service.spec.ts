import { BadRequestException, ConflictException, ForbiddenException } from '@nestjs/common';
import { RoleCode } from '@cms/shared';
import type { AuthenticatedUser } from '../../core/auth/auth-context.interface';
import type { PrismaService } from '../../core/prisma/prisma.service';
import type { AuditService } from '../audit/audit.service';
import type { MailService } from '../mail/mail.service';
import { UsersService } from './users.service';

describe('UsersService', () => {
  const mockPrisma = {
    user: {
      findMany: jest.fn(),
      findFirst: jest.fn(),
      findUniqueOrThrow: jest.fn(),
      count: jest.fn(),
      create: jest.fn(),
      update: jest.fn(),
    },
    role: { findMany: jest.fn() },
    userRole: { createMany: jest.fn(), deleteMany: jest.fn() },
    userSession: { updateMany: jest.fn() },
    passwordResetToken: { updateMany: jest.fn(), create: jest.fn() },
    $transaction: jest.fn(),
  };

  const mockAudit = { record: jest.fn().mockResolvedValue({ id: 'audit-1' }) };
  const mockMail = { sendPasswordResetEmail: jest.fn().mockResolvedValue({ delivered: true }) };

  let service: UsersService;

  const adminActor: AuthenticatedUser = {
    userId: 'admin-1',
    institutionId: 'inst-1',
    email: 'admin@college.edu',
    roles: [RoleCode.ADMIN],
  };

  const coordinatorActor: AuthenticatedUser = {
    userId: 'coord-1',
    institutionId: 'inst-1',
    email: 'coordinator@college.edu',
    roles: [RoleCode.DEPARTMENT_COORDINATOR],
  };

  const studentActor: AuthenticatedUser = {
    userId: 'stu-1',
    institutionId: 'inst-1',
    email: 'student@college.edu',
    roles: [RoleCode.STUDENT],
  };

  beforeEach(() => {
    jest.clearAllMocks();
    mockPrisma.$transaction.mockImplementation(
      async (cb: (tx: typeof mockPrisma) => Promise<unknown>) => cb(mockPrisma),
    );
    service = new UsersService(
      mockPrisma as unknown as PrismaService,
      mockAudit as unknown as AuditService,
      mockMail as unknown as MailService,
    );
  });

  it('prevents Student and Department Coordinator from creating a Department Coordinator account (403)', async () => {
    await expect(
      service.create(
        studentActor,
        {
          email: 'othercoord@college.edu',
          fullName: 'Other Coordinator',
          password: 'Strong@Password1',
          roles: [RoleCode.DEPARTMENT_COORDINATOR],
        },
        {},
      ),
    ).rejects.toThrow(ForbiddenException);

    await expect(
      service.create(
        coordinatorActor,
        {
          email: 'othercoord@college.edu',
          fullName: 'Other Coordinator',
          password: 'Strong@Password1',
          roles: [RoleCode.DEPARTMENT_COORDINATOR],
        },
        {},
      ),
    ).rejects.toThrow(ForbiddenException);
  });

  it('allows Admin to create coordinator users with Argon2id password and AuditLog', async () => {
    mockPrisma.user.findFirst.mockResolvedValue(null);
    mockPrisma.role.findMany.mockResolvedValue([
      { id: 'role-coord', code: RoleCode.DEPARTMENT_COORDINATOR },
    ]);
    mockPrisma.user.create.mockResolvedValue({
      id: 'new-coord',
      institutionId: 'inst-1',
      email: 'coord2@college.edu',
      fullName: 'Coordinator Two',
    });
    mockPrisma.user.findUniqueOrThrow.mockResolvedValue({
      id: 'new-coord',
      institutionId: 'inst-1',
      email: 'coord2@college.edu',
      fullName: 'Coordinator Two',
      phone: null,
      avatarUrl: null,
      isActive: true,
      lastLoginAt: null,
      createdAt: new Date(),
      updatedAt: new Date(),
      userRoles: [
        {
          role: {
            id: 'role-coord',
            code: RoleCode.DEPARTMENT_COORDINATOR,
            name: 'Department Coordinator',
          },
        },
      ],
    });

    const created = await service.create(
      adminActor,
      {
        email: 'Coord2@College.edu',
        fullName: 'Coordinator Two',
        password: 'Strong@Password1',
        roles: [RoleCode.DEPARTMENT_COORDINATOR],
      },
      {},
    );

    expect(created.email).toBe('coord2@college.edu');
    expect(created.roles).toEqual([RoleCode.DEPARTMENT_COORDINATOR]);
    expect(mockPrisma.user.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          passwordHash: expect.stringMatching(/^\$argon2id\$/),
        }),
      }),
    );
    expect(mockAudit.record).toHaveBeenCalledWith(
      expect.objectContaining({ action: 'USER_CREATED', entityId: 'new-coord' }),
      mockPrisma,
    );
  });

  it('rejects duplicate email on user creation', async () => {
    mockPrisma.user.findFirst.mockResolvedValue({ id: 'existing-u' });

    await expect(
      service.create(
        adminActor,
        {
          email: 'dup@college.edu',
          fullName: 'Dup User',
          password: 'Strong@Password1',
          roles: [RoleCode.STUDENT],
        },
        {},
      ),
    ).rejects.toThrow(ConflictException);
  });

  it('prevents self-deactivation and revokes active sessions when deactivating another user', async () => {
    await expect(
      service.updateStatus(adminActor, adminActor.userId, { isActive: false }, {}),
    ).rejects.toThrow(BadRequestException);

    mockPrisma.user.findFirst.mockResolvedValue({
      id: 'stu-2',
      institutionId: 'inst-1',
      email: 'stu2@college.edu',
      fullName: 'Student Two',
      phone: null,
      avatarUrl: null,
      isActive: true,
      lastLoginAt: null,
      createdAt: new Date(),
      updatedAt: new Date(),
      userRoles: [{ role: { id: 'r-stu', code: RoleCode.STUDENT, name: 'Student' } }],
    });
    mockPrisma.user.update.mockResolvedValue({
      id: 'stu-2',
      institutionId: 'inst-1',
      email: 'stu2@college.edu',
      fullName: 'Student Two',
      phone: null,
      avatarUrl: null,
      isActive: false,
      lastLoginAt: null,
      createdAt: new Date(),
      updatedAt: new Date(),
      userRoles: [{ role: { id: 'r-stu', code: RoleCode.STUDENT, name: 'Student' } }],
    });

    const updated = await service.updateStatus(
      adminActor,
      'stu-2',
      { isActive: false, reason: 'Graduated' },
      {},
    );

    expect(updated.isActive).toBe(false);
    expect(mockPrisma.userSession.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: { userId: 'stu-2', revokedAt: null } }),
    );
  });
});
