import { Injectable, Logger } from '@nestjs/common';
import { QueueService } from './queue.service.interface';
import { ArticleGenerationProcessor } from './processors/article-generation.processor';

@Injectable()
export class NoopQueueProvider implements QueueService {
  private readonly logger = new Logger(NoopQueueProvider.name);

  constructor(private readonly processor: ArticleGenerationProcessor) {}

  async add(name: string, data: any) {
    this.logger.warn(`Redis queues disabled: processing job inline for ${name}`);
    await this.processor.process({ data, id: data.generationJobId } as any);
    return { id: data.generationJobId };
  }

  async remove(jobId: string): Promise<void> {
    this.logger.warn(`Redis queues disabled: skipped remove ${jobId}`);
  }
}
