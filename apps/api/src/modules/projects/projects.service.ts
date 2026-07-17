import { Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';
import { slugify } from '../../common/utils';
import { v4 as uuid } from 'uuid';

@Injectable()
export class ProjectsService {
  constructor(private readonly prisma: PrismaService) {}

  async list(tenantId: string, limit = 20, cursor?: string) {
    return this.prisma.project.findMany({
      where: { tenantId, deletedAt: null },
      take: limit, ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}),
      orderBy: { updatedAt: 'desc' },
    });
  }

  async findById(id: string, tenantId: string) {
    const p = await this.prisma.project.findFirst({ where: { id, tenantId, deletedAt: null }, include: { _count: { select: { articles: true } } } });
    if (!p) throw new NotFoundException('Project');
    return p;
  }

  async create(tenantId: string, orgId: string, ownerId: string, data: { name: string; description?: string }) {
    const slug = slugify(data.name) + '-' + uuid().slice(0, 6);
    return this.prisma.project.create({ data: { id: uuid(), tenantId, organizationId: orgId, ownerId, name: data.name, slug, description: data.description } });
  }

  async update(id: string, tenantId: string, data: { name?: string; description?: string }) {
    await this.findById(id, tenantId);
    return this.prisma.project.update({ where: { id }, data });
  }

  async remove(id: string, tenantId: string) {
    await this.prisma.project.update({ where: { id, tenantId }, data: { deletedAt: new Date() } });
  }
}
