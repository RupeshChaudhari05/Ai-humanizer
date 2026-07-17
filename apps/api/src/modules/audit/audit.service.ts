import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';
import { createHash } from 'crypto';
import { v4 as uuid } from 'uuid';

/**
 * Tamper-evident audit logging using a hash chain: each entry's hashChain
 * is sha256(prevHashChain + payload). Verification recomputes the chain.
 */
@Injectable()
export class AuditService {
  constructor(private readonly prisma: PrismaService) {}

  async log(data: {
    tenantId: string;
    userId?: string;
    action: string;
    resource: string;
    resourceId?: string;
    before?: unknown;
    after?: unknown;
    ipAddress?: string;
    userAgent?: string;
    metadata?: Record<string, unknown>;
  }): Promise<void> {
    // Fetch previous hash for this tenant (best-effort chain)
    const last = await this.prisma.auditLog.findFirst({
      where: { tenantId: data.tenantId },
      orderBy: { createdAt: 'desc' },
    });
    const prevHash = last?.hashChain ?? 'genesis';
    const payload = JSON.stringify({ ...data, ts: Date.now() });
    const hashChain = createHash('sha256').update(prevHash + payload).digest('hex');

    await this.prisma.auditLog.create({
      data: {
        id: uuid(),
        tenantId: data.tenantId,
        userId: data.userId,
        action: data.action as any,
        resource: data.resource,
        resourceId: data.resourceId,
        before: data.before as any,
        after: data.after as any,
        ipAddress: data.ipAddress,
        userAgent: data.userAgent,
        hashChain,
        metadata: (data.metadata ?? {}) as any,
      },
    });
  }

  async list(tenantId: string, limit = 50, cursor?: string, action?: string) {
    return this.prisma.auditLog.findMany({
      where: { tenantId, action: action as any },
      take: limit,
      ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}),
      orderBy: { createdAt: 'desc' },
    });
  }
}
