import { Injectable, Logger, Inject } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';
import { QdrantClient } from '@qdrant/js-client-rest';
import OpenAI from 'openai';
import { MarkdownChunker, Chunk } from '../chunking/chunker';
import { CACHE_SERVICE } from '../../cache/cache.service.interface';
import { v4 as uuid } from 'uuid';
import { chunkArray } from '../../common/utils';

const COLLECTION_NAME = process.env.QDRANT_COLLECTION ?? 'knowledge_chunks';
const BATCH_SIZE = 100;

@Injectable()
export class EmbeddingService {
  private readonly logger = new Logger(EmbeddingService.name);
  private readonly openai: OpenAI;
  private readonly qdrant: QdrantClient;

  constructor(
    private readonly prisma: PrismaService,
    private readonly chunker: MarkdownChunker,
    @Inject(CACHE_SERVICE) private readonly cache: any,
  ) {
    this.openai = new OpenAI({ apiKey: process.env.OPENAI_API_KEY });
    this.qdrant = new QdrantClient({ url: process.env.QDRANT_URL ?? 'http://localhost:6333', apiKey: process.env.QDRANT_API_KEY || undefined });
  }

  async ensureCollection(dimensions = 1536): Promise<void> {
    try {
      await this.qdrant.getCollection(COLLECTION_NAME);
    } catch {
      await this.qdrant.createCollection(COLLECTION_NAME, {
        vectors: { size: dimensions, distance: 'Cosine' },
        hnsw_config: { m: 16, ef_construct: 100 },
      });
      this.logger.log(`Created Qdrant collection ${COLLECTION_NAME}`);
    }
  }

  async embedDocument(documentId: string, tenantId: string): Promise<void> {
    const doc = await this.prisma.knowledgeDocument.findFirst({ where: { id: documentId, tenantId } });
    if (!doc?.contentText) { this.logger.warn(`No content for document ${documentId}`); return; }

    const chunks = this.chunker.split(doc.contentText);
    this.logger.log(`Document ${documentId}: ${chunks.length} chunks`);

    for (const batch of chunkArray(chunks, BATCH_SIZE)) {
      const texts = batch.map((c) => c.text);
      const { data } = await this.openai.embeddings.create({ model: 'text-embedding-3-small', input: texts });
      const points = batch.map((chunk, i) => ({
        id: uuid(),
        vector: data[i].embedding,
        payload: { tenantId, documentId, chunkId: undefined, sourceType: doc.sourceType, language: doc.language, section_path: chunk.sectionPath, text: chunk.text },
      }));

      await this.qdrant.upsert(COLLECTION_NAME, { points });

      // Persist chunks + metadata in MySQL
      for (let j = 0; j < batch.length; j++) {
        const chunkId = uuid();
        await this.prisma.knowledgeChunk.create({
          data: { id: chunkId, documentId, tenantId, chunkIndex: batch[j].index, content: batch[j].text, tokenCount: batch[j].tokenCount, vectorId: points[j].id },
        });
        await this.prisma.embeddingsMetadata.create({
          data: { chunkId, documentId, tenantId, provider: 'OPENAI', model: 'text-embedding-3-small', dimensions: data[0].embedding.length, vectorCollection: COLLECTION_NAME, vectorPointId: points[j].id },
        });
      }
    }

    await this.prisma.knowledgeDocument.update({ where: { id: documentId }, data: { status: 'INDEXED' } });
    this.logger.log(`Indexed ${chunks.length} chunks for document ${documentId}`);
  }
}
