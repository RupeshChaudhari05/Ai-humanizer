import { Injectable, Logger, Inject } from '@nestjs/common';
import { Processor, WorkerHost } from '@nestjs/bullmq';
import { Job } from 'bullmq';
import { QUEUES } from '@aiwp/shared';
import { OrchestratorService } from '../../agents/orchestrator/orchestrator.service';
import { PrismaService } from '../../prisma/prisma.service';
import { RealtimeGateway } from '../../realtime/realtime.gateway';
import { EventEmitter2 } from '@nestjs/event-emitter';
import type { ArticleJobData } from '../producers/article-generation.producer';

@Processor(QUEUES.ARTICLE_GENERATION, { concurrency: 3 })
@Injectable()
export class ArticleGenerationProcessor extends WorkerHost {
  private readonly logger = new Logger(ArticleGenerationProcessor.name);

  constructor(
    private readonly orchestrator: OrchestratorService,
    private readonly prisma: PrismaService,
    private readonly realtime: RealtimeGateway,
    private readonly events: EventEmitter2,
  ) {
    super();
  }

  async process(job: Job<ArticleJobData>): Promise<void> {
    const { generationJobId, articleId, input, tenantId, userId } = job.data;
    this.logger.log(`Processing generation job ${generationJobId} for article ${articleId}`);

    await this.prisma.generationJob.update({
      where: { id: generationJobId },
      data: { status: 'RUNNING', startedAt: new Date() },
    });

    // Wire orchestrator events to the WebSocket room for this job.
    const progressHandler = (p: any) => {
      if (p.jobId === articleId) this.realtime.emitJobProgress(articleId, p);
    };
    this.events.on('orchestrator.progress', progressHandler);

    try {
      const result = await this.orchestrator.run(input, {
        tenantId,
        orgId: '',
        userId,
        articleId,
        projectId: input.projectId,
        blackboard: {},
        correlationId: generationJobId,
      });

      // Persist the generated article content.
      const bb = result.blackboard;
      const markdown = bb.exports?.markdown ?? (bb.sections ?? []).map((s) => `## ${s.heading}\n\n${s.markdown}`).join('\n\n');
      const html = bb.exports?.html ?? '';

      await this.prisma.article.update({
        where: { id: articleId },
        data: {
          title: bb.title ?? input.topic,
          contentMarkdown: markdown,
          contentHtml: html,
          wordCount: (bb.sections ?? []).reduce((sum, s) => sum + s.wordCount, 0),
          status: input.autoPublish ? 'PUBLISHED' : 'REVIEW',
          ...(input.autoPublish ? { publishedAt: new Date() } : {}),
        },
      });

      if (bb.qualityReport) {
        await this.prisma.qualityReport.create({
          data: { tenantId, articleId, overall: 0, report: bb.qualityReport as any },
        });
      }
      if (bb.seoReport) {
        await this.prisma.seoReport.create({
          data: { tenantId, articleId, report: bb.seoReport as any },
        });
      }

      await this.prisma.generationJob.update({
        where: { id: generationJobId },
        data: {
          status: 'COMPLETED', completedAt: new Date(), progress: 100,
          actualCostUsd: result.costUsd, tokensUsed: result.tokensUsed,
        },
      });

      this.realtime.emitJobCompleted(articleId, { costUsd: result.costUsd });
      this.logger.log(`Generation ${generationJobId} completed (cost $${result.costUsd.toFixed(4)})`);
    } catch (err) {
      const partial = err instanceof Error && err.name === 'PartialGenerationError';
      await this.prisma.generationJob.update({
        where: { id: generationJobId },
        data: {
          status: partial ? 'COMPLETED' : 'FAILED',
          completedAt: new Date(),
          errorMessage: (err as Error).message,
        },
      });
      this.realtime.emitJobFailed(articleId, (err as Error).message);
      if (partial) return; // acceptable partial
      throw err; // BullMQ will retry per backoff
    } finally {
      this.events.off('orchestrator.progress', progressHandler);
    }
  }
}
