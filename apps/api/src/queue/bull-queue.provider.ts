import { Inject, Injectable } from '@nestjs/common';
import { InjectQueue } from '@nestjs/bullmq';
import type { Queue } from 'bullmq';
import { QUEUES } from '@aiwp/shared';
import { QueueService } from './queue.service.interface';

@Injectable()
export class BullQueueProvider implements QueueService {
  constructor(
    @InjectQueue(QUEUES.ARTICLE_GENERATION) private readonly queue: Queue,
  ) { }

  add(name: string, data: any, opts?: any) {
    return this.queue.add('generate', data, opts);
  }

  async remove(jobId: string): Promise<void> {
    await this.queue.remove(jobId);
  }
}
