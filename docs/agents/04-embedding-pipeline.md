# 10. Embedding Pipeline

> Deliverable #10. Model selection, chunking, Qdrant collection design, upsert &
> re-embedding flows.

## 10.1 Supported embedding models

| Provider | Model | Dims | Cost/1M tok | Notes |
|----------|-------|------|-------------|-------|
| OpenAI | `text-embedding-3-large` | 3072 | ~$0.13 | Best quality; supports dim reduction (`dimensions` param). |
| OpenAI | `text-embedding-3-small` | 1536 | ~$0.02 | Cheaper; good for economy tier. |
| Jina | `jina-embeddings-v3` | 1024 | usage-based | Strong multilingual. |
| BAAI (self-hosted via Ollama) | `bge-m3` | 1024 | free (infra) | Multilingual; on-prem privacy. |

**Selection rule**: one collection = one model = fixed dimension. Changing a
model requires re-embedding the affected documents into a new collection, then
swapping — provenance tracked in `embeddings_metadata`.

## 10.2 Chunking strategies

| Strategy | When | Params |
|----------|------|--------|
| **Recursive markdown-aware** (default) | Articles, guidelines | `chunkSize=1000`, `overlap=150`, split on `#/##/###` then `\n\n` |
| **Fixed-window** | Logs, plain text | `chunkSize=512`, `overlap=64` |
| **Semantic** (sentence clustering) | Research papers | cluster until ~250 tokens, similarity threshold 0.75 |
| **Table/code-aware** | Technical docs | keep `<pre>`, `<table>` atomic |

Token count via `gpt-tokenizer` (or model-specific) so chunks fit the embedding
model's max input (8191 for OpenAI v3).

## 10.3 Qdrant collection design

```jsonc
// Collection: knowledge_chunks_openai_3large
{
  "vectors": { "size": 3072, "distance": "Cosine" },
  "hnsw_config": { "m": 16, "ef_construct": 100 },
  "optimizers_config": { "default_segment_number": 4 },
  "quantization_config": { "scalar": { "type": "int8", "quantile": 0.99, "always_ram": true } }
}
```

**Payload** (point metadata) per chunk:
```jsonc
{
  "tenantId": "...",
  "documentId": "...",
  "chunkId": "...",
  "sourceType": "brand_voice",
  "language": "en",
  "section_path": "Brand Voice > Tone",
  "text": "..." // optional: store small text; else fetch from MySQL by chunkId
}
```

**Payload indexes**: `tenantId` (keyword), `sourceType` (keyword),
`documentId` (keyword), `language` (keyword) → fast filtered search.

## 10.4 Embedding service interface

```ts
// rag/embeddings/embedding.service.ts
export interface EmbeddingProvider {
  readonly name: string;
  readonly dimensions: number;
  embed(texts: string[]): Promise<{ vectors: number[][]; model: string; tokens: number }>;
}

@Injectable()
export class EmbeddingService {
  constructor(
    private readonly providers: Record<string, EmbeddingProvider>,
    private readonly qdrant: QdrantClient,
    private readonly prisma: PrismaService,
  ) {}

  async embedDocument(documentId: string, tenantId: string, providerName: string): Promise<void> {
    const doc = await this.prisma.knowledgeDocument.findFirst({ where: { id: documentId, tenantId } });
    if (!doc?.contentText) return;
    if (doc.checksum && !(await this.hasContentChanged(doc))) return; // skip if unchanged

    const provider = this.providers[providerName];
    const chunks = MarkdownChunker.split(doc.contentText);
    const batches = chunkArray(chunks, EMBEDDING_BATCH_SIZE);

    for (const [i, batch] of batches.entries()) {
      const { vectors, model, tokens } = await provider.embed(batch.map((c) => c.text));
      const points = vectors.map((vector, j) => ({
        id: uuid(), vector,
        payload: { tenantId, documentId, chunkId: undefined, sourceType: doc.sourceType,
                   language: doc.language, section_path: batch[j].sectionPath, text: batch[j].text },
      }));
      await this.qdrant.upsert(`${COLLECTION}_${providerName}`, { points, wait: false });
      // persist chunk + embeddingsMetadata rows
      await this.prisma.knowledgeChunk.createMany({ ... });
    }
    await this.prisma.knowledgeDocument.update({ where: { id: documentId }, data: { status: 'INDEXED' } });
  }
}
```

## 10.5 Upsert flow

1. Worker `embedding-sync` receives `{ documentId, tenantId, provider }`.
2. Fetch document; skip if `checksum` unchanged.
3. Chunk → batch embed → upsert to Qdrant (async `wait:false` for throughput).
4. Persist `knowledge_chunks` + `embeddings_metadata` rows.
5. Mark document `status=INDEXED`; emit `document.indexed` event (Meilisearch
   indexing for keyword search is triggered here too).

## 10.6 Re-embedding on model change

- Create a **new collection** for the new model/dimensions.
- Re-run `embedDocument` for all tenant documents (batched, throttled).
- When complete, atomically swap the collection name in config + update
  `embeddings_metadata.vector_collection` references.
- Delete the old collection after a verification window.
- `embeddings_metadata` retains both old + new provenance for auditability.

## 10.7 Metadata filtering fields

Used by retriever for tenant isolation and scoped retrieval:

| Field | Filter purpose |
|-------|----------------|
| `tenantId` | hard isolation (always applied) |
| `sourceType` | restrict to `brand_voice` for tone agents, `seo_best_practices` for SEO, etc. |
| `language` | match article language |
| `documentId` | re-retrieve within a specific doc |
