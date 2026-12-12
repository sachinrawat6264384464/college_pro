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
    mockMetadata({ roles: [RoleCode.COLLEGE_ADMIN] });
    expect(() => guard.canActivate(createContext(undefined))).toThrow(UnauthorizedException);
  });

  it('forbids vertical escalation (College Admin cannot hit Super Admin INSTITUTION_MANAGE)', () => {
    mockMetadata({
      roles: [RoleCode.SUPER_ADMIN],
      permissions: [PermissionCode.INSTITUTION_MANAGE],
    });

    expect(() =>
      guard.canActivate(
        createContext({
          userId: 'u-1',
          institutionId: 'inst-1',
          email: 'cadmin@college.edu',
          roles: [RoleCode.COLLEGE_ADMIN],
        }),
      ),
    ).toThrow(ForbiddenException);
  });

  it('enforces read-only restrictions on HOD, Faculty, and Auditor permissions', () => {
    mockMetadata({ permissions: [PermissionCode.SUBMISSIONS_REVIEW] });
    expect(() =>
      guard.canActivate(
        createContext({
          userId: 'hod-1',
          institutionId: 'inst-1',
          email: 'hod@college.edu',
          roles: [RoleCode.HOD],
        }),
      ),
    ).toThrow(ForbiddenException);

    mockMetadata({ permissions: [PermissionCode.STUDENTS_MANAGE] });
    expect(() =>
      guard.canActivate(
        createContext({
          userId: 'aud-1',
          institutionId: 'inst-1',
          email: 'auditor@college.edu',
          roles: [RoleCode.AUDITOR],
        }),
      ),
    ).toThrow(ForbiddenException);

    mockMetadata({ permissions: [PermissionCode.REPORTS_EXPORT] });
    expect(() =>
      guard.canActivate(
        createContext({
          userId: 'fac-1',
          institutionId: 'inst-1',
          email: 'faculty@college.edu',
          roles: [RoleCode.FACULTY],
        }),
      ),
    ).toThrow(ForbiddenException);
  });

  it('allows Coordinator with SUBMISSIONS_REVIEW and Student with ACHIEVEMENTS_SUBMIT', () => {
    mockMetadata({ permissions: [PermissionCode.SUBMISSIONS_REVIEW] });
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
