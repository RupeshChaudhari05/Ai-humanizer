import { Inject, Injectable } from '@nestjs/common';
import type { GenerateArticleInput } from '@aiwp/shared';
import { hashId } from '../../common/utils';
import { QUEUES } from '@aiwp/shared';
import { QUEUE_SERVICE, QueueService } from '../queue.service.interface';

const priorityMap: Record<string, number> = { CRITICAL: 1, HIGH: 2, NORMAL: 3, LOW: 4 };

export interface ArticleJobData {
  generationJobId: string;
  articleId: string;
  input: GenerateArticleInput;
  tenantId: string;
  userId: string;
  correlationId: string;
}

@Injectable()
export class ArticleGenerationProducer {
  constructor(@Inject(QUEUE_SERVICE) private queue: QueueService) { }

  async enqueue(data: ArticleJobData): Promise<string> {
    const job = await this.queue.add(QUEUES.ARTICLE_GENERATION, data, {
      jobId: hashId(data.tenantId, data.input.idempotencyKey ?? data.articleId),
      priority: priorityMap[data.input.priority] ?? 3,
      attempts: 3,
      backoff: { type: 'exponential', delay: 2000 },
      removeOnComplete: { age: 3600, count: 5000 },
      removeOnFail: { age: 86400 },
    });
    return job.id ?? '';
  }

  async cancel(jobId: string): Promise<void> {
    await this.queue.remove(jobId);
  }
}
