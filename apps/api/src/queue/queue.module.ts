import { Global, Module } from '@nestjs/common';
import { BullModule } from '@nestjs/bullmq';
import { ArticleGenerationProducer } from './producers/article-generation.producer';
import { ArticleGenerationProcessor } from './processors/article-generation.processor';
import { AgentsModule } from '../agents/agents.module';
import { PrismaModule } from '../prisma';
import { NoopQueueProvider } from './noop-queue.provider';
import { BullQueueProvider } from './bull-queue.provider';
import { QUEUE_SERVICE } from './queue.service.interface';

const disableRedis = process.env.DISABLE_REDIS === 'true' || process.env.DISABLE_REDIS === '1';

const queueImports = disableRedis
  ? []
  : [
    BullModule.forRootAsync({
      useFactory: () => ({
        connection: {
          host: process.env.REDIS_HOST ?? 'localhost',
          port: Number(process.env.REDIS_PORT ?? 6379),
          password: process.env.REDIS_PASSWORD || undefined,
          db: Number(process.env.REDIS_DB ?? 0),
          lazyConnect: true,
          enableReadyCheck: false,
          maxRetriesPerRequest: null,
          enableOfflineQueue: true,
        },
        prefix: `${process.env.QUEUE_PREFIX ?? 'aiwp'}:`,
      }),
    }),
    BullModule.registerQueue(
      { name: 'article-generation' },
      { name: 'embedding-sync' },
      { name: 'export' },
      { name: 'notification' },
    ),
  ];

const queueProviders: any[] = [
  ArticleGenerationProducer,
  ArticleGenerationProcessor,
  {
    provide: QUEUE_SERVICE,
    useClass: disableRedis ? NoopQueueProvider : BullQueueProvider,
  },
];

@Global()
@Module({
  imports: [...queueImports, AgentsModule, PrismaModule],
  providers: queueProviders,
  exports: [ArticleGenerationProducer],
})
export class QueueModule { }
