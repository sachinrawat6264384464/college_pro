import { Global, Module } from '@nestjs/common';
import { RolesGuard } from './guards/roles.guard';
import { ScopeGuard } from './guards/scope.guard';
import { ScopeResolverService } from './scope-resolver.service';

@Global()
@Module({
  providers: [RolesGuard, ScopeResolverService, ScopeGuard],
  exports: [RolesGuard, ScopeResolverService, ScopeGuard],
})
export class AuthorizationModule {}
