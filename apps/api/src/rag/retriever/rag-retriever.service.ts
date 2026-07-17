import { Injectable, Logger, Inject } from '@nestjs/common';
import { QdrantClient } from '@qdrant/js-client-rest';
import { CACHE_SERVICE } from '../../cache/cache.service.interface';
import { hashId } from '../../common/utils';

const COLLECTION_NAME = process.env.QDRANT_COLLECTION ?? 'knowledge_chunks';

export interface RetrievedChunk {
  text: string;
  source: string;
  score: number;
  documentId: string;
}

@Injectable()
export class RagRetrieverService {
  private readonly logger = new Logger(RagRetrieverService.name);
  private readonly qdrant: QdrantClient;

  constructor(
    @Inject(CACHE_SERVICE) private readonly cache: any,
  ) {
    this.qdrant = new QdrantClient({ url: process.env.QDRANT_URL ?? 'http://localhost:6333', apiKey: process.env.QDRANT_API_KEY || undefined });
  }

  async retrieve(query: string, tenantId: string, topK = 6, filters?: Record<string, string>): Promise<RetrievedChunk[]> {
    const cacheKey = `rag:${hashId(query, tenantId, topK.toString())}`;
    const cached = await this.cache.get(cacheKey) as RetrievedChunk[] | null;
    if (cached) return cached;

    const results = await this.qdrant.search(COLLECTION_NAME, {
      vector: [], // need to embed query first — simplified: use OpenAI
      limit: topK,
      filter: {
        must: [
          { key: 'tenantId', match: { value: tenantId } },
          ...(filters?.sourceType ? [{ key: 'sourceType', match: { value: filters.sourceType } }] : []),
        ],
      },
      with_payload: true,
    });

    // Note: In production, embed the query via EmbeddingService first, then pass the vector.
    // This is a simplified version that demonstrates the retrieval pattern.
    const chunks: RetrievedChunk[] = results.map((r) => ({
      text: (r.payload?.text as string) ?? '',
      source: (r.payload?.sourceType as string) ?? 'unknown',
      score: r.score ?? 0,
      documentId: (r.payload?.documentId as string) ?? '',
    })).filter((c) => c.text);

    await this.cache.set(cacheKey, chunks, 300);
    return chunks;
  }
}
