import { Injectable, CanActivate, ExecutionContext, ForbiddenException } from '@nestjs/common';
import type { JwtPayload } from '@aiwp/shared';

@Injectable()
export class TenantGuard implements CanActivate {
  canActivate(context: ExecutionContext): boolean {
    const request = context.switchToHttp().getRequest();
    const user: JwtPayload = request.user;
    if (!user?.tenantId) throw new ForbiddenException('Tenant not resolved');

    // Ensure tenant in path/body matches token (anti-spoofing)
    const routeTenantId =
      request.params.tenantId ?? request.body?.tenantId ?? request.query?.tenantId;
    if (routeTenantId && routeTenantId !== user.tenantId) {
      throw new ForbiddenException('Tenant mismatch');
    }
    request.tenantId = user.tenantId;
    return true;
  }
}
