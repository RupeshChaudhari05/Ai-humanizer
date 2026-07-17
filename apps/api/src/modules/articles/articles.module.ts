import { Module } from '@nestjs/common';
import { PrismaModule } from '../../prisma';
import { QueueModule } from '../../queue/queue.module';
import { ArticlesService } from './articles.service';
import { ArticlesController } from './articles.controller';

@Module({ imports: [PrismaModule, QueueModule], controllers: [ArticlesController], providers: [ArticlesService], exports: [ArticlesService] })
export class ArticlesModule {}
