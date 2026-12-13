import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { Request } from 'express';
import {
  AuthenticatedUser,
  IS_PUBLIC_KEY,
} from '../../../core/auth/auth-context.interface';
import { AuditService } from '../../audit/audit.service';
import type {
  ResolvedAccessScope,
  ScopeAccessType,
  ScopeCheckOptions,
  ScopeParamMapping,
  ScopeTargetHints,
} from '../authorization.types';
import { SCOPE_CHECK_KEY } from '../decorators/scope.decorator';
import { ScopeResolverService } from '../scope-resolver.service';

const READ_HTTP_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);

function pickParamValue(
  sources: Array<Record<string, unknown> | undefined>,
  key: string,
): string | undefined {
  for (const source of sources) {
    if (!source) {
      continue;
    }
    const raw = source[key];
    if (typeof raw === 'string' && raw.trim().length > 0) {
      return raw.trim();
    }
  }
  return undefined;
}

@Injectable()
export class ScopeGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly scopeResolver: ScopeResolverService,
    private readonly auditService: AuditService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (isPublic) {
      return true;
    }

    const options = this.reflector.getAllAndOverride<ScopeCheckOptions>(SCOPE_CHECK_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (!options) {
      return true;
    }

    const request = context.switchToHttp().getRequest<
      Request & {
        user?: AuthenticatedUser;
        accessScope?: ResolvedAccessScope;
      }
    >();
    const user = request.user;

    if (!user || !user.userId || !user.institutionId) {
      throw new UnauthorizedException('Authentication is required');
    }

    const accessScope = request.accessScope ?? (await this.scopeResolver.resolveForUser(user));
    request.accessScope = accessScope;

    const hints = this.extractTargetHints(request, options.paramMap);
    const accessType: ScopeAccessType =
      options.accessType ?? (READ_HTTP_METHODS.has(request.method.toUpperCase()) ? 'READ' : 'WRITE');

    try {
      await this.scopeResolver.verifyTargetAccess(accessScope, hints, options, accessType);
      return true;
    } catch (error) {
      if (error instanceof ForbiddenException) {
        await this.auditService
          .recordSecurityEvent({
            institutionId: user.institutionId,
            userId: user.userId,
            eventType: 'AUTHORIZATION_SCOPE_DENIED',
            severity: 'MEDIUM',
            details: {
              method: request.method,
              path: request.path,
              accessType,
              roles: user.roles,
              hints,
            },
            ipAddress: request.ip ?? null,
          })
          .catch(() => undefined);
      }
      throw error;
    }
  }

  private extractTargetHints(
    request: Request,
    paramMap: ScopeParamMapping = {},
  ): ScopeTargetHints {
    const params = request.params as Record<string, unknown> | undefined;
    const query = request.query as Record<string, unknown> | undefined;
    const body =
      request.body && typeof request.body === 'object'
        ? (request.body as Record<string, unknown>)
        : undefined;
    const sources = [params, query, body];

    return {
      departmentId: pickParamValue(sources, paramMap.departmentId ?? 'departmentId'),
      programId: pickParamValue(sources, paramMap.programId ?? 'programId'),
      branchId: pickParamValue(sources, paramMap.branchId ?? 'branchId'),
      academicYearId: pickParamValue(sources, paramMap.academicYearId ?? 'academicYearId'),
      sectionId: pickParamValue(sources, paramMap.sectionId ?? 'sectionId'),
      studentId: pickParamValue(sources, paramMap.studentId ?? 'studentId'),
      userId: pickParamValue(sources, paramMap.userId ?? 'userId'),
      submissionId: pickParamValue(sources, paramMap.submissionId ?? 'submissionId'),
      certificateId: pickParamValue(sources, paramMap.certificateId ?? 'certificateId'),
    };
  }
}
