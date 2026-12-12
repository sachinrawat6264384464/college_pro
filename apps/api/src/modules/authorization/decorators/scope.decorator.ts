import { createParamDecorator, ExecutionContext, SetMetadata } from '@nestjs/common';
import type { ResolvedAccessScope, ScopeCheckOptions } from '../authorization.types';

export const SCOPE_CHECK_KEY = 'scopeCheckOptions';

export const CheckScope = (options: ScopeCheckOptions = {}) =>
  SetMetadata(SCOPE_CHECK_KEY, options);

export const CurrentScope = createParamDecorator(
  (_data: unknown, ctx: ExecutionContext): ResolvedAccessScope | undefined => {
    const request = ctx.switchToHttp().getRequest<{ accessScope?: ResolvedAccessScope }>();
    return request.accessScope;
  },
);
