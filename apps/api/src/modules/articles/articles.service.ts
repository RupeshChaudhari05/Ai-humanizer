import { Injectable, NotFoundException, ConflictException } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';
import { ArticleGenerationProducer } from '../../queue/producers/article-generation.producer';
import { slugify, countWords } from '../../common/utils';
import { v4 as uuid } from 'uuid';
import type { GenerateArticleInput } from '@aiwp/shared';

@Injectable()
export class ArticlesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly genProducer: ArticleGenerationProducer,
  ) { }

  async list(tenantId: string, projectId?: string, status?: string, limit = 20, cursor?: string) {
    return this.prisma.article.findMany({
      where: { tenantId, projectId, status: status as any, deletedAt: null },
      take: limit, ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}),
      orderBy: { updatedAt: 'desc' },
      include: { _count: { select: { sections: true, qualityReports: true } }, author: { select: { fullName: true } } },
    });
  }

  async findById(id: string, tenantId: string) {
    const a = await this.prisma.article.findFirst({
      where: { id, tenantId, deletedAt: null },
      include: {
        sections: { orderBy: { orderIdx: 'asc' } },
        keywords: true,
        categories: { include: { category: true } },
        tags: { include: { tag: true } },
        qualityReports: { orderBy: { createdAt: 'desc' }, take: 1 },
        seoReports: { orderBy: { createdAt: 'desc' }, take: 1 },
        citations: true,
        author: { select: { fullName: true } },
      },
    });
    if (!a) throw new NotFoundException('Article');
    return a;
  }

  async create(tenantId: string, projectId: string, authorId: string, data: { title: string; topic?: string }) {
    const slug = slugify(data.title) + '-' + uuid().slice(0, 6);
    return this.prisma.article.create({
      data: { id: uuid(), tenantId, projectId, authorId, title: data.title, slug, primaryKeyword: data.topic, status: 'DRAFT' },
    });
  }

  async generate(articleId: string, tenantId: string, userId: string, input: GenerateArticleInput) {
    const article = await this.findById(articleId, tenantId);

    // Check idempotency
    if (input.idempotencyKey) {
      const existing = await this.prisma.generationJob.findFirst({
        where: { tenantId, idempotencyKey: input.idempotencyKey, status: { in: ['QUEUED', 'RUNNING'] } },
      });
      if (existing) return { jobId: existing.id, status: existing.status };
    }

    // Create generation job record
    const job = await this.prisma.generationJob.create({
      data: {
        id: uuid(), tenantId, articleId, userId,
        status: 'QUEUED', priority: input.priority ?? 'NORMAL',
        input: input as any,
      },
    });

    // Enqueue
    const queueJobId = await this.genProducer.enqueue({
      generationJobId: job.id, articleId, input, tenantId, userId, correlationId: job.id,
    });

    // Update article status
    await this.prisma.article.update({ where: { id: articleId }, data: { status: 'GENERATING' } });

    return { jobId: job.id, queueJobId, status: 'QUEUED' };
  }

  async getJobStatus(jobId: string, tenantId: string) {
    return this.prisma.generationJob.findFirst({ where: { id: jobId, tenantId } });
  }

  async updateVersion(articleId: string, tenantId: string) {
    const article = await this.findById(articleId, tenantId);
    const versions = await this.prisma.articleVersion.findMany({ where: { articleId }, orderBy: { version: 'desc' }, take: 1 });
    const nextVersion = (versions[0]?.version ?? 0) + 1;
    return this.prisma.articleVersion.create({
      data: { articleId, version: nextVersion, authorId: article.authorId, contentMd: article.contentMarkdown ?? '', contentHtml: article.contentHtml ?? '', wordCount: article.wordCount },
    });
  }

  async getHistory(articleId: string, tenantId: string) {
    return this.prisma.articleVersion.findMany({ where: { articleId }, orderBy: { version: 'desc' } });
  }

  async regenerateSection(articleId: string, sectionId: string, tenantId: string, userId: string, instruction?: string) {
    // TODO: enqueue a targeted regeneration job for a single section.
    // Simplified: log the request and return a job placeholder.
    const job = await this.prisma.generationJob.create({
      data: { id: uuid(), tenantId, articleId, userId, status: 'QUEUED', input: { sectionId, instruction } as any },
    });
    return { jobId: job.id, status: 'QUEUED' };
  }
}
