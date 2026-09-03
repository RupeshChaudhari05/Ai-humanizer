import { Injectable, CanActivate, ExecutionContext, UnauthorizedException } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';
import * as crypto from 'crypto';

@Injectable()
export class ApiKeyGuard implements CanActivate {
  constructor(private readonly prisma: PrismaService) { }

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest();
    const key = request.headers['x-api-key'];
    if (!key) return false;

    const prefix = key.slice(0, 12);
    const hash = crypto.createHash('sha256').update(key).digest('hex');

    const record = await this.prisma.apiKey.findFirst({
      where: { keyPrefix: prefix, keyHash: hash, revokedAt: null },
      include: { tenant: true, user: { select: { id: true, roles: true, email: true } } },
    });
    if (!record || record.expiresAt && record.expiresAt < new Date()) return false;

    // Attach user-like payload so downstream guards work identically
    request.user = {
      sub: record.userId ?? record.tenantId,
      email: record.user?.email ?? 'api-key@system',
      tenantId: record.tenantId,
      orgId: '', // resolved separately if needed
      roles: record.user?.roles ?? ['API_ONLY'],
      scopes: record.scopes,
      jti: '', sid: '', type: 'access',
    };
    await this.prisma.apiKey.update({ where: { id: record.id }, data: { lastUsedAt: new Date() } });
    return true;
  }
}
