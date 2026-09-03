import { Injectable, UnauthorizedException, ConflictException, Inject } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { PrismaService } from '../../prisma/prisma.service';
import { CACHE_SERVICE } from '../../cache/cache.service.interface';
import * as bcrypt from 'bcrypt';
import { nanoid } from 'nanoid';
import { v4 as uuid } from 'uuid';
import type { JwtPayload, AuthTokens } from '@aiwp/shared';

@Injectable()
export class AuthService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly jwt: JwtService,
    @Inject(CACHE_SERVICE) private readonly cache: any,
  ) { }

  async register(email: string, password: string, fullName: string, orgName?: string, tenantName?: string) {
    // Check uniqueness
    const existing = await this.prisma.user.findFirst({ where: { email } });
    if (existing) throw new ConflictException('Email already registered');

    // Create tenant + org + user + role
    const tenant = await this.prisma.tenant.create({ data: { id: uuid(), name: tenantName ?? fullName + "'s Workspace", slug: nanoid(12), plan: 'FREE' } });
    const org = await this.prisma.organization.create({ data: { tenantId: tenant.id, name: orgName ?? tenant.name, slug: nanoid(12) } });
    const passwordHash = await bcrypt.hash(password, 12);
    const user = await this.prisma.user.create({
      data: { id: uuid(), tenantId: tenant.id, organizationId: org.id, email, passwordHash, fullName, roles: ['OrgAdmin'] },
    });
    return this.generateTokens(user, tenant.id, org.id);
  }

  async login(email: string, password: string): Promise<AuthTokens> {
    const user = await this.prisma.user.findFirst({ where: { email, deletedAt: null } });
    if (!user?.passwordHash) throw new UnauthorizedException('Invalid credentials');

    const valid = await bcrypt.compare(password, user.passwordHash);
    if (!valid) {
      await this.prisma.user.update({ where: { id: user.id }, data: { failedLoginAttempts: { increment: 1 } } });
      throw new UnauthorizedException('Invalid credentials');
    }

    // Reset failed attempts & update last login
    await this.prisma.user.update({ where: { id: user.id }, data: { failedLoginAttempts: 0, lastLoginAt: new Date(), loginCount: { increment: 1 } } });
    return this.generateTokens(user, user.tenantId, user.organizationId);
  }

  async refreshToken(refreshToken: string, userAgent?: string, ip?: string): Promise<AuthTokens> {
    const hash = await bcrypt.hash(refreshToken, 10);
    const record = await this.prisma.refreshToken.findFirst({ where: { tokenHash: hash, revokedAt: null } });
    if (!record) throw new UnauthorizedException('Invalid refresh token');

    if (record.expiresAt < new Date()) throw new UnauthorizedException('Refresh token expired');

    const user = await this.prisma.user.findFirst({ where: { id: record.userId, deletedAt: null } });
    if (!user) throw new UnauthorizedException('User not found');

    // Revoke old
    await this.prisma.refreshToken.update({ where: { id: record.id }, data: { revokedAt: new Date(), replacedBy: uuid() } });
    return this.generateTokens(user, user.tenantId, user.organizationId, userAgent, ip);
  }

  private async generateTokens(user: any, tenantId: string, orgId: string, userAgent?: string, ip?: string): Promise<AuthTokens> {
    const jti = nanoid(24);
    const sid = nanoid(24);
    const accessToken = this.jwt.sign(
      { sub: user.id, email: user.email, tenantId, orgId, roles: user.roles, scopes: this.scopesForRoles(user.roles), jti, sid, type: 'access' } as JwtPayload,
      { secret: process.env.JWT_ACCESS_SECRET, expiresIn: `${process.env.JWT_ACCESS_TTL ?? 900}s` },
    );
    const refreshToken = nanoid(64);
    const refreshTokenHash = await bcrypt.hash(refreshToken, 10);
    const expiresAt = new Date(Date.now() + (Number(process.env.JWT_REFRESH_TTL ?? 604800) * 1000));

    await this.prisma.refreshToken.create({
      data: { userId: user.id, tokenHash: refreshTokenHash, sessionId: sid, familyId: sid, userAgent, ipAddress: ip, expiresAt },
    });

    return { accessToken, refreshToken, expiresIn: Number(process.env.JWT_ACCESS_TTL ?? 900), tokenType: 'Bearer' };
  }

  private scopesForRoles(roles: string[]): string[] {
    const map: Record<string, string[]> = { SuperAdmin: ['*'], OrgAdmin: ['articles:*', 'prompts:*', 'knowledge:*', 'users:*', 'billing:*'], Editor: ['articles:*', 'prompts:read'], Writer: ['articles:write', 'articles:read'], Viewer: ['articles:read'] };
    return roles.flatMap((r) => map[r] ?? []);
  }
}
