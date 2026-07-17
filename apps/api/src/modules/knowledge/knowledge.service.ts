import { Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';
import { EmbeddingService } from '../../rag/embeddings/embedding.service';
import { v4 as uuid } from 'uuid';

@Injectable()
export class KnowledgeService {
  constructor(private readonly prisma: PrismaService, private readonly embedding: EmbeddingService) {}

  async list(tenantId: string, sourceType?: string) {
    return this.prisma.knowledgeDocument.findMany({ where: { tenantId, sourceType, deletedAt: null }, orderBy: { createdAt: 'desc' } });
  }

  async findById(id: string, tenantId: string) {
    const doc = await this.prisma.knowledgeDocument.findFirst({ where: { id, tenantId, deletedAt: null }, include: { chunks: true } });
    if (!doc) throw new NotFoundException('Document');
    return doc;
  }

  async create(tenantId: string, data: { title: string; sourceType: string; sourceUrl?: string; contentText: string; mimeType?: string }) {
    const crypto = require('crypto');
    const checksum = crypto.createHash('sha256').update(data.contentText).digest('hex');
    const doc = await this.prisma.knowledgeDocument.create({
      data: { id: uuid(), tenantId, title: data.title, sourceType: data.sourceType, sourceUrl: data.sourceUrl, contentText: data.contentText, mimeType: data.mimeType, checksum, status: 'PENDING' },
    });
    // Fire-and-forget embedding job
    this.embedding.embedDocument(doc.id, tenantId).catch((e) => console.error('Embedding failed:', e));
    return doc;
  }

  async syncEmbeddings(documentId: string, tenantId: string) {
    await this.embedding.embedDocument(documentId, tenantId);
    return { status: 'synced' };
  }

  async delete(id: string, tenantId: string) {
    await this.prisma.knowledgeDocument.update({ where: { id, tenantId }, data: { deletedAt: new Date() } });
  }
}
