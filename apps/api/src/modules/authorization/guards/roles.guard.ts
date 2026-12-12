import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { RoleCode } from '@cms/shared';
import {
  AuthenticatedUser,
  IS_PUBLIC_KEY,
  PERMISSIONS_KEY,
  ROLES_KEY,
} from '../../../core/auth/auth-context.interface';
import { getPermissionsForRoles } from '../rbac-policy';

@Injectable()
export class RolesGuard implements CanActivate {
  constructor(private readonly reflector: Reflector) {}

  canActivate(context: ExecutionContext): boolean {
    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (isPublic) {
      return true;
    }

    const requiredRoles = this.reflector.getAllAndOverride<RoleCode[]>(ROLES_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    const requiredPermissions = this.reflector.getAllAndOverride<string[]>(PERMISSIONS_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);

    const hasRoleRequirement = Array.isArray(requiredRoles) && requiredRoles.length > 0;
    const hasPermissionRequirement =
      Array.isArray(requiredPermissions) && requiredPermissions.length > 0;

    if (!hasRoleRequirement && !hasPermissionRequirement) {
      return true;
    }

    const request = context.switchToHttp().getRequest<{ user?: AuthenticatedUser }>();
    const user = request.user;

    if (!user || !user.userId || !user.institutionId) {
      throw new UnauthorizedException('Authentication is required');
    }

    const userRoles = Array.isArray(user.roles) ? user.roles : [];

    if (hasRoleRequirement) {
      const roleMatched = requiredRoles.some((role) => userRoles.includes(role));
      if (!roleMatched) {
        throw new ForbiddenException('Insufficient role privileges for this resource');
      }
    }

    if (hasPermissionRequirement) {
      const grantedPermissions = getPermissionsForRoles(userRoles);
      const permissionsMatched = requiredPermissions.every((perm) => grantedPermissions.has(perm));
      if (!permissionsMatched) {
        throw new ForbiddenException('Missing required permission for this operation');
      }
    }

    return true;
  }
}
