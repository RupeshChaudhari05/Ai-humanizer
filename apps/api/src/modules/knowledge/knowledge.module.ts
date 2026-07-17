import { Module } from '@nestjs/common';
import { PrismaModule } from '../../prisma';
import { KnowledgeService } from './knowledge.service';
import { KnowledgeController } from './knowledge.controller';
import { RagModule } from '../../rag/rag.module';

@Module({ imports: [PrismaModule, RagModule], controllers: [KnowledgeController], providers: [KnowledgeService], exports: [KnowledgeService] })
export class KnowledgeModule {}
