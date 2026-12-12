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

  const collegeAdmin: AuthenticatedUser = {
    userId: 'admin-1',
    institutionId: 'inst-1',
    email: 'admin@college.edu',
    roles: [RoleCode.COLLEGE_ADMIN],
  };

  const superAdmin: AuthenticatedUser = {
    userId: 'super-1',
    institutionId: 'inst-1',
    email: 'super@college.edu',
    roles: [RoleCode.SUPER_ADMIN],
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

  it('prevents College Admin from creating a College Admin or Super Admin user (403)', async () => {
    await expect(
      service.create(
        collegeAdmin,
        {
          email: 'otheradmin@college.edu',
          fullName: 'Other Admin',
          password: 'Strong@Password1',
          roles: [RoleCode.COLLEGE_ADMIN],
        },
        {},
      ),
    ).rejects.toThrow(ForbiddenException);
  });

  it('allows Super Admin to create College Admin with Argon2id password and AuditLog', async () => {
    mockPrisma.user.findFirst.mockResolvedValue(null);
    mockPrisma.role.findMany.mockResolvedValue([{ id: 'role-ca', code: RoleCode.COLLEGE_ADMIN }]);
    mockPrisma.user.create.mockResolvedValue({
      id: 'new-ca',
      institutionId: 'inst-1',
      email: 'ca@college.edu',
      fullName: 'College Admin',
    });
    mockPrisma.user.findUniqueOrThrow.mockResolvedValue({
      id: 'new-ca',
      institutionId: 'inst-1',
      email: 'ca@college.edu',
      fullName: 'College Admin',
      phone: null,
      avatarUrl: null,
      isActive: true,
      lastLoginAt: null,
      createdAt: new Date(),
      updatedAt: new Date(),
      userRoles: [{ role: { id: 'role-ca', code: RoleCode.COLLEGE_ADMIN, name: 'College Admin' } }],
    });

    const created = await service.create(
      superAdmin,
      {
        email: 'CA@College.edu',
        fullName: 'College Admin',
        password: 'Strong@Password1',
        roles: [RoleCode.COLLEGE_ADMIN],
      },
      {},
    );

    expect(created.email).toBe('ca@college.edu');
    expect(created.roles).toEqual([RoleCode.COLLEGE_ADMIN]);
    expect(mockPrisma.user.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          passwordHash: expect.stringMatching(/^\$argon2id\$/),
        }),
      }),
    );
    expect(mockAudit.record).toHaveBeenCalledWith(
      expect.objectContaining({ action: 'USER_CREATED', entityId: 'new-ca' }),
      mockPrisma,
    );
  });

  it('rejects duplicate email on user creation', async () => {
    mockPrisma.user.findFirst.mockResolvedValue({ id: 'existing-u' });

    await expect(
      service.create(
        collegeAdmin,
        {
          email: 'dup@college.edu',
          fullName: 'Dup User',
          password: 'Strong@Password1',
          roles: [RoleCode.FACULTY],
        },
        {},
      ),
    ).rejects.toThrow(ConflictException);
  });

  it('prevents self-deactivation and revokes active sessions when deactivating another user', async () => {
    await expect(
      service.updateStatus(collegeAdmin, collegeAdmin.userId, { isActive: false }, {}),
    ).rejects.toThrow(BadRequestException);

    mockPrisma.user.findFirst.mockResolvedValue({
      id: 'fac-1',
      institutionId: 'inst-1',
      email: 'fac@college.edu',
      fullName: 'Faculty One',
      phone: null,
      avatarUrl: null,
      isActive: true,
      lastLoginAt: null,
      createdAt: new Date(),
      updatedAt: new Date(),
      userRoles: [{ role: { id: 'r-fac', code: RoleCode.FACULTY, name: 'Faculty' } }],
    });
    mockPrisma.user.update.mockResolvedValue({
      id: 'fac-1',
      institutionId: 'inst-1',
      email: 'fac@college.edu',
      fullName: 'Faculty One',
      phone: null,
      avatarUrl: null,
      isActive: false,
      lastLoginAt: null,
      createdAt: new Date(),
      updatedAt: new Date(),
      userRoles: [{ role: { id: 'r-fac', code: RoleCode.FACULTY, name: 'Faculty' } }],
    });

    const updated = await service.updateStatus(
      collegeAdmin,
      'fac-1',
      { isActive: false, reason: 'Resigned' },
      {},
    );

    expect(updated.isActive).toBe(false);
    expect(mockPrisma.userSession.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: { userId: 'fac-1', revokedAt: null } }),
    );
  });
});
