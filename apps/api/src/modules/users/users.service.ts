import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';

@Injectable()
export class UsersService {
  constructor(private readonly prisma: PrismaService) {}
  async findById(id: string, tenantId: string) { return this.prisma.user.findFirst({ where: { id, tenantId, deletedAt: null }, select: { id: true, email: true, fullName: true, roles: true, avatarUrl: true, status: true } }); }
  async list(tenantId: string, limit = 20, cursor?: string) {
    return this.prisma.user.findMany({ where: { tenantId, deletedAt: null }, take: limit, ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}), orderBy: { createdAt: 'desc' }, select: { id: true, email: true, fullName: true, roles: true, status: true } });
  }
}
