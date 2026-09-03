import type { Queue } from 'bullmq';

export const QUEUE_SERVICE = Symbol('QUEUE_SERVICE');

export interface QueueService {
  add(name: string, data: any, opts?: any): Promise<any>;
  remove(jobId: string): Promise<void>;
}
