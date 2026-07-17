import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';

@Injectable()
export class PromptsService {
  constructor(private readonly prisma: PrismaService) {}

  async list(tenantId: string, agentName?: string, status?: string) {
    return this.prisma.prompt.findMany({
      where: { tenantId, agentName, status: status as any },
      include: { _count: { select: { versions: true } } },
      orderBy: { updatedAt: 'desc' },
    });
  }

  async findById(id: string) {
    return this.prisma.prompt.findFirst({
      where: { id },
      include: { versions: { orderBy: { createdAt: 'desc' } } },
    });
  }

  async create(data: { tenantId: string; agentName: string; name: string; description?: string; systemPrompt: string; userTemplate: string; variables?: string[] }) {
    const prompt = await this.prisma.prompt.create({ data: { tenantId: data.tenantId, agentName: data.agentName, name: data.name, description: data.description, status: 'DRAFT', variables: data.variables ?? [] } });
    await this.prisma.promptVersion.create({
      data: { promptId: prompt.id, version: '1.0.0', systemPrompt: data.systemPrompt, userTemplate: data.userTemplate, isDefault: true },
    });
    return prompt;
  }
}
