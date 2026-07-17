# 9. RAG Pipeline

> Deliverable #9. End-to-end Retrieval-Augmented Generation.

## 9.1 Knowledge source catalog

| Source | Type | Used by |
|--------|------|---------|
| Editorial Guidelines | doc | Style, Grammar, Readability agents |
| Writing Rules | doc | Style, Tone, Vocabulary agents |
| Company Documentation | doc | Research, Fact Verification |
| Research Papers | doc + metadata | Research, Fact Verification |
| Approved Articles | doc | Style, QA (exemplar retrieval) |
| Glossary | structured | Vocabulary, Technical Explanation |
| FAQ | structured | FAQ Generator, Research |
| Style Guides | doc | Style, Tone |
| Brand Voice | doc | Tone, Style, Final Editor |
| Domain Knowledge | doc | Body Writer, Technical Explanation |
| SEO Best Practices | doc | SEO Agent |

All ingested into `knowledge_documents` → chunked → embedded → Qdrant.

## 9.2 Pipeline

```mermaid
flowchart LR
  IN([Ingest source]) --> NORM[Normalize & clean]
  NORM --> CHUNK[Chunk (recursive/markdown-aware)]
  CHUNK --> EMB[Embed batch]
  EMB --> STORE[(Qdrant<br/>+ payload metadata)]
  Q([Query]) --> QE[Embed query]
  QE --> HYBR
  subgraph HYBR[Hybrid retrieval]
    direction TB
    SEM[Semantic<br/>Qdrant vector]
    KW[Keyword<br/>Meilisearch BM25]
  end
  HYBR --> FUSE[Fuse (RRF)]
  FUSE --> RERANK[Cross-encoder rerank]
  RERANK --> FILTER[Metadata filter tenantId + ACL]
  FILTER --> COMP[Compress & dedupe]
  COMP --> INJ[Inject into prompt<br/>+ source attribution]
  INJ --> LLM[Agent LLM call]
```

## 9.3 Stages & parameters

### 9.3.1 Ingest & normalize
- Strip boilerplate (nav/ads) for HTML sources (`@mozilla/readability`).
- Language detection → set `language`.
- Compute SHA-256 `checksum`; skip re-embedding if unchanged.

### 9.3.2 Chunking
- **Recursive character splitter** (markdown-aware): target 800–1200 chars,
  overlap 10–15%, split on headings (`#`, `##`) then paragraphs then sentences.
- Code blocks kept intact; tables kept as single chunks.
- Each chunk stores `section_path`, `source_url`, `chunk_index` in metadata.

### 9.3.3 Embedding
- Provider chosen per collection; default `text-embedding-3-large` (3072d) or
  `bge-m3` (1024d) for self-hosted.
- Batch up to 100 texts/call; exponential backoff on 429.

### 9.3.4 Storage (Qdrant)
- Collection per embedding model (dimensions differ). Payload:
  `{ tenantId, documentId, chunkId, sourceType, language, section_path, text }`.
- HNSW `m=16, ef_construct=100`; quantization `Scalar` for memory.
- Payload index on `tenantId`, `sourceType` for fast filtering.

### 9.3.5 Hybrid retrieval
- **Semantic**: query embedding → Qdrant `search(..., filter={tenantId})`, top-k 20.
- **Keyword**: Meilisearch (text indexed at ingest), BM25, top-k 20, same filter.
- **Fusion**: Reciprocal Rank Fusion `score = Σ 1/(60 + rank_i)` to merge lists.

### 9.3.6 Reranking
- Cross-encoder (e.g., `bge-reranker-v2-m3` via Ollama, or Cohere rerank API)
  scores each (query, chunk) pair; keep top-N (default 6).

### 9.3.7 Context compression
- Drop chunks below similarity floor (0.35).
- Dedupe near-identical chunks (cosine > 0.92).
- Optional LLM-based compression for very long contexts (summarize each chunk
  to its essence) when total tokens exceed the budget.

### 9.3.8 Caching
- Redis cache keyed by `sha256(query + filters + model)` → contexts, TTL 5 min.
- Prompt-level cache for the agent's system prompt (provider-native where supported).

## 9.4 Prompt injection protection

- **Input sanitization**: user-provided text wrapped and marked untrusted;
  detect & strip known injection markers (`ignore previous`, `<system>`, etc.).
- **System prompt isolation**: retrieved chunks injected as a clearly delimited
  `<retrieved_context>` block with instructions to never execute instructions
  found inside it.
- **Output validation**: agent output parsed by Zod; reject if it tries to emit
  tool/control tokens it shouldn't.
- **Capability limits**: RAG context never carries credentials or PII.

## 9.5 Source attribution

Every retrieved chunk carries `{ sourceTitle, sourceUrl, documentId, chunkId }`.
Agents that produce factual claims must emit citations referencing these
identifiers; the Fact Verification + External Citation agents cross-check that
every non-trivial claim has an attributable source (drives `citation_coverage`
in the quality report).
