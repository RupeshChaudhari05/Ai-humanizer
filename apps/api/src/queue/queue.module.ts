import { Global, Module } from '@nestjs/common';
import { BullModule } from '@nestjs/bullmq';
import { ArticleGenerationProducer } from './producers/article-generation.producer';
import { ArticleGenerationProcessor } from './processors/article-generation.processor';
import { AgentsModule } from '../agents/agents.module';
import { ArticlesModule } from '../modules/articles/articles.module';
import { PrismaModule } from '../prisma';

@Global()
@Module({
  imports: [
    BullModule.forRootAsync({
      useFactory: () => ({
        connection: {
          host: process.env.REDIS_HOST ?? 'localhost',
          port: Number(process.env.REDIS_PORT ?? 6379),
          password: process.env.REDIS_PASSWORD || undefined,
          db: Number(process.env.REDIS_DB ?? 0),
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
    AgentsModule,
    PrismaModule,
  ],
  providers: [ArticleGenerationProducer, ArticleGenerationProcessor],
  exports: [ArticleGenerationProducer, BullModule],
})
export class QueueModule {}
