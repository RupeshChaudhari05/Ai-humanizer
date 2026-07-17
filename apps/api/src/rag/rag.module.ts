import { Module } from '@nestjs/common';
import { MarkdownChunker } from './chunking/chunker';
import { EmbeddingService } from './embeddings/embedding.service';
import { RagRetrieverService } from './retriever/rag-retriever.service';
import { PrismaModule } from '../prisma';
import { CacheModule } from '../cache/cache.module';

@Module({
  imports: [PrismaModule, CacheModule],
  providers: [MarkdownChunker, EmbeddingService, RagRetrieverService],
  exports: [EmbeddingService, RagRetrieverService, MarkdownChunker],
})
export class RagModule {}
