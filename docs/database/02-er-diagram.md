# 5. ER Diagram

> Deliverable #5. Core entity relationships (Mermaid erDiagram) + walkthrough.

```mermaid
erDiagram
    TENANT ||--o{ ORGANIZATION : has
    TENANT ||--o{ USER : has
    TENANT ||--o{ PROJECT : has
    TENANT ||--o{ ARTICLE : owns
    TENANT ||--o{ GENERATION_JOB : owns
    TENANT ||--o{ KNOWLEDGE_DOCUMENT : owns
    TENANT ||--o{ WRITING_PROFILE : owns
    TENANT ||--o{ AUDIT_LOG : records

    ORGANIZATION ||--o{ USER : employs
    ORGANIZATION ||--o{ PROJECT : contains

    USER ||--o{ REFRESH_TOKEN : issues
    USER ||--o{ API_KEY : owns
    USER ||--o{ ARTICLE : authors
    USER ||--o{ ARTICLE_VERSION : creates
    USER ||--o{ PROJECT : owns

    PROJECT ||--o{ ARTICLE : contains

    ARTICLE ||--o{ ARTICLE_VERSION : versions
    ARTICLE ||--o{ SECTION : has
    ARTICLE ||--o{ KEYWORD : targets
    ARTICLE ||--o{ MEDIA : embeds
    ARTICLE ||--o{ IMAGE : shows
    ARTICLE ||--o{ INTERNAL_LINK : suggests
    ARTICLE ||--o{ CITATION : references
    ARTICLE ||--o{ QUALITY_REPORT : scored_by
    ARTICLE ||--o{ SEO_REPORT : analyzed_by
    ARTICLE ||--o{ GENERATION_JOB : produced_by
    ARTICLE ||--o{ AGENT_LOG : logs
    ARTICLE }o--o{ CATEGORY : via_article_categories
    ARTICLE }o--o{ TAG : via_article_tags

    ARTICLE_CATEGORY }o--|| ARTICLE : ""
    ARTICLE_CATEGORY }o--|| CATEGORY : ""
    ARTICLE_TAG }o--|| ARTICLE : ""
    ARTICLE_TAG }o--|| TAG : ""

    KNOWLEDGE_DOCUMENT ||--o{ KNOWLEDGE_CHUNK : splits_into
    KNOWLEDGE_CHUNK ||--o{ EMBEDDINGS_METADATA : embedded_as

    PROMPT ||--o{ PROMPT_VERSION : versioned_as

    GENERATION_JOB ||--o{ AGENT_LOG : runs
    GENERATION_JOB ||--o{ QUEUE_JOB : mirrors

    TENANT ||--o| SUBSCRIPTION : subscribes
```

## 5.1 Walkthrough

- **Tenancy root**: `TENANT` is the trust & billing boundary. Every tenant-owned
  row carries `tenantId`. `ORGANIZATION` groups users within a tenant (e.g.,
  agency → client). `USER` belongs to one tenant + one organization and has
  many `roles`.
- **Auth**: `USER 1—* REFRESH_TOKEN` (rotating, family-tracked);
  `USER 1—* API_KEY` for programmatic access.
- **Content hierarchy**: `TENANT → PROJECT → ARTICLE → SECTION`.
  `ARTICLE` is the central aggregate; it owns sections, keywords, media,
  images, internal links, citations, and is scored by `QUALITY_REPORT` and
  `SEO_REPORT`. Each publish-worthy change creates an immutable
  `ARTICLE_VERSION`.
- **Generation**: a `GENERATION_JOB` produces an `ARTICLE` and spawns many
  `AGENT_LOG` rows (one per agent execution) and `QUEUE_JOB` mirrors for
  observability. Idempotency key on `(tenantId, idempotencyKey)` prevents
  duplicate work.
- **Knowledge / RAG**: `KNOWLEDGE_DOCUMENT → KNOWLEDGE_CHUNK → EMBEDDINGS_METADATA`.
  The chunk's `vectorId` links to the Qdrant point; embeddings metadata records
  which provider/model/dimensions produced it (supports re-embedding on model
  upgrade without losing provenance).
- **Taxonomy**: many-to-many via `ARTICLE_CATEGORY` and `ARTICLE_TAG`;
  `CATEGORY` is hierarchical (`parentId`).
- **Prompt store**: `PROMPT 1—* PROMPT_VERSION` — versioned, semver-tagged,
  one `isDefault` active per prompt.
- **Billing**: `TENANT 1—0..1 SUBSCRIPTION` (one active subscription).
- **Audit**: `AUDIT_LOG` references `USER` + `TENANT` + resource; hash-chained
  for tamper-evidence. `ACTIVITY_LOG` is the lighter user-facing feed.

## 5.2 Cardinality cheat-sheet

| From | To | Relationship |
|------|----|--------------|
| Tenant | Organization/User/Project/Article/Job/Doc/Profile | 1 to many |
| Organization | User/Project | 1 to many |
| User | Article (author) / Project (owner) / Version / Token / ApiKey / AuditLog | 1 to many |
| Project | Article | 1 to many |
| Article | Section/Version/Keyword/Media/Image/InternalLink/Citation/Report/AgentLog | 1 to many |
| Article | Category/Tag | many to many (join tables) |
| KnowledgeDocument | KnowledgeChunk | 1 to many |
| KnowledgeChunk | EmbeddingsMetadata | 1 to many |
| Prompt | PromptVersion | 1 to many |
| GenerationJob | AgentLog/QueueJob | 1 to many |
| Tenant | Subscription | 1 to 0..1 |
