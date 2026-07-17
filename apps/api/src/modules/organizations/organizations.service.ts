import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';

@Injectable()
export class OrganizationsService {
  constructor(private readonly prisma: PrismaService) {}

  async list(tenantId: string) {
    return this.prisma.organization.findMany({ where: { tenantId }, select: { id: true, name: true, slug: true } });
  }

  async findById(id: string, tenantId: string) {
    return this.prisma.organization.findFirst({ where: { id, tenantId } });
  }
}
