import { ExecutionContext, ForbiddenException, UnauthorizedException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { RoleCode } from '@cms/shared';
import {
  AuthenticatedUser,
  IS_PUBLIC_KEY,
  PERMISSIONS_KEY,
  ROLES_KEY,
} from '../../../core/auth/auth-context.interface';
import { PermissionCode } from '../rbac-policy';
import { RolesGuard } from './roles.guard';

function createContext(user?: AuthenticatedUser): ExecutionContext {
  return {
    switchToHttp: () => ({
      getRequest: () => ({ user }),
    }),
    getHandler: () => (() => undefined),
    getClass: () => class TestCtrl {},
  } as unknown as ExecutionContext;
}

describe('RolesGuard', () => {
  let reflector: Reflector;
  let guard: RolesGuard;

  beforeEach(() => {
    reflector = new Reflector();
    guard = new RolesGuard(reflector);
  });

  function mockMetadata(opts: {
    isPublic?: boolean;
    roles?: RoleCode[];
    permissions?: string[];
  }) {
    jest.spyOn(reflector, 'getAllAndOverride').mockImplementation((key: unknown) => {
      if (key === IS_PUBLIC_KEY) return opts.isPublic;
      if (key === ROLES_KEY) return opts.roles;
      if (key === PERMISSIONS_KEY) return opts.permissions;
      return undefined;
    });
  }

  it('allows @Public() routes without user', () => {
    mockMetadata({ isPublic: true });
    expect(guard.canActivate(createContext(undefined))).toBe(true);
  });

  it('throws UnauthorizedException when user is missing on role/permission protected route', () => {
    mockMetadata({ roles: [RoleCode.DEPARTMENT_COORDINATOR] });
    expect(() => guard.canActivate(createContext(undefined))).toThrow(UnauthorizedException);
  });

  it('blocks vertical escalation from Student to Coordinator institutional endpoints', () => {
    mockMetadata({
      roles: [RoleCode.DEPARTMENT_COORDINATOR],
      permissions: [PermissionCode.USERS_MANAGE],
    });

    expect(() =>
      guard.canActivate(
        createContext({
          userId: 'stu-1',
          institutionId: 'inst-1',
          email: 'student@college.edu',
          roles: [RoleCode.STUDENT],
        }),
      ),
    ).toThrow(ForbiddenException);

    mockMetadata({ permissions: [PermissionCode.REPORTS_EXPORT] });
    expect(() =>
      guard.canActivate(
        createContext({
          userId: 'stu-1',
          institutionId: 'inst-1',
          email: 'student@college.edu',
          roles: [RoleCode.STUDENT],
        }),
      ),
    ).toThrow(ForbiddenException);

    mockMetadata({ permissions: [PermissionCode.AUDIT_READ] });
    expect(() =>
      guard.canActivate(
        createContext({
          userId: 'stu-1',
          institutionId: 'inst-1',
          email: 'student@college.edu',
          roles: [RoleCode.STUDENT],
        }),
      ),
    ).toThrow(ForbiddenException);
  });

  it('allows Admin institutional permissions, Coordinator scoped review/export, and Student self permissions', () => {
    mockMetadata({
      roles: [RoleCode.ADMIN],
      permissions: [
        PermissionCode.INSTITUTION_MANAGE,
        PermissionCode.USERS_MANAGE,
        PermissionCode.SUBMISSIONS_REVIEW,
        PermissionCode.REPORTS_EXPORT,
        PermissionCode.AUDIT_READ,
      ],
    });
    expect(
      guard.canActivate(
        createContext({
          userId: 'admin-1',
          institutionId: 'inst-1',
          email: 'admin@college.edu',
          roles: [RoleCode.ADMIN],
        }),
      ),
    ).toBe(true);

    mockMetadata({
      roles: [RoleCode.DEPARTMENT_COORDINATOR],
      permissions: [PermissionCode.SUBMISSIONS_REVIEW, PermissionCode.REPORTS_EXPORT],
    });
    expect(
      guard.canActivate(
        createContext({
          userId: 'coord-1',
          institutionId: 'inst-1',
          email: 'coord@college.edu',
          roles: [RoleCode.DEPARTMENT_COORDINATOR],
        }),
      ),
    ).toBe(true);

    mockMetadata({ permissions: [PermissionCode.USERS_MANAGE] });
    expect(() =>
      guard.canActivate(
        createContext({
          userId: 'coord-1',
          institutionId: 'inst-1',
          email: 'coord@college.edu',
          roles: [RoleCode.DEPARTMENT_COORDINATOR],
        }),
      ),
    ).toThrow(ForbiddenException);

    mockMetadata({ permissions: [PermissionCode.ACHIEVEMENTS_SUBMIT] });
    expect(
      guard.canActivate(
        createContext({
          userId: 'stu-1',
          institutionId: 'inst-1',
          email: 'stu@college.edu',
          roles: [RoleCode.STUDENT],
        }),
      ),
    ).toBe(true);
  });
});
