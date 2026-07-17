import { Injectable, CanActivate, ExecutionContext, ForbiddenException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { SCOPES_KEY, ROLES_KEY } from '../decorators/public.decorator';
import type { JwtPayload, Role } from '@aiwp/shared';

@Injectable()
export class ScopesGuard implements CanActivate {
  constructor(private readonly reflector: Reflector) {}

  canActivate(context: ExecutionContext): boolean {
    const requiredScopes = this.reflector.getAllAndOverride<string[]>(SCOPES_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    const requiredRoles = this.reflector.getAllAndOverride<Role[]>(ROLES_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);

    if (!requiredScopes?.length && !requiredRoles?.length) return true;

    const user: JwtPayload = context.switchToHttp().getRequest().user;
    if (!user) throw new ForbiddenException('No user');

    if (requiredRoles?.length) {
      const hasRole = requiredRoles.some((r) => user.roles.includes(r));
      if (!hasRole) throw new ForbiddenException('Insufficient role');
    }

    if (requiredScopes?.length) {
      const hasScope = requiredScopes.every((s) => user.scopes.includes(s));
      if (!hasScope) throw new ForbiddenException('Insufficient scope');
    }

    return true;
  }
}
