# 4. Database Schema

> Deliverable #4. Normalized MySQL 8 design. Prisma schema lives at
> `apps/api/prisma/schema.prisma`; this doc explains intent, columns, indexes
> and constraints model-by-model.

## 4.1 Conventions

| Concern | Decision |
|---------|----------|
| Primary keys | UUID `VarChar(36)` (avoids enumerable IDs; safe to expose). |
| Multi-tenancy | `tenantId` on every tenant-owned table; composite index `(_, tenantId)`. |
| Soft deletes | `deletedAt DateTime?` on content/audit tables; filtered in repositories. |
| Audit columns | `createdAt`, `updatedAt`, `createdBy` where relevant. |
| Enums | Prisma `enum` → MySQL `ENUM` for finite value sets (status, role...). |
| Structured payloads | `Json` columns (config, reports, schema) validated by Zod in code. |
| Text sizes | `@db.Text` for abstracts; `@db.LongText` for article bodies. |
| Timestamps | UTC `DateTime(3)`. |

## 4.2 Indexing strategy

- **BTREE** (default) on FKs, `(tenantId, ...)`, lookup columns.
- **UNIQUE** for natural keys: `(tenantId, email)`, `(tenantId, slug)`, `(articleId, version)`.
- **FULLTEXT** (MySQL) only on `articles.title`/`excerpt` as a local fallback;
  primary search is Meilisearch.
- **Composite covering indexes** for hot list queries e.g. `(tenantId, status, publishedAt)`.

## 4.3 Multi-tenant isolation

- **Default**: shared DB + shared schema with mandatory `tenantId` predicate.
  Enforced in `TenantScopedRepository` (every query carries `tenantId`).
- **Premium**: optional `DB_PER_TENANT` — `TenantIsolationMode` flag drives
  a connection/pool router. Same Prisma schema, different datasource.
- **Noisy-neighbor prevention**: per-tenant rate limits + queue concurrency caps.

## 4.4 Tables

### tenants
Root tenancy record. Columns: `id`, `name`, `slug` (unique), `isolationMode`,
`plan`, `settings` (Json), `featureFlags` (Json), `isActive`, timestamps,
`deletedAt`. Index: `slug`.

### organizations
Sub-division within a tenant (e.g., agency clients). Columns: `id`, `tenantId`,
`name`, `slug`, `description`, `logoUrl`, `settings`. Unique `(tenantId, slug)`,
index `(tenantId)`.

### users
Identity. Columns: `id`, `tenantId`, `organizationId`, `email`, `emailVerified`,
`passwordHash` (bcrypt), `fullName`, `avatarUrl`, `roles` (Role[]),
`status` (UserStatus), `authMethods` (AuthMethod[]), `mfaSecretHash`,
`lastLoginAt`, `loginCount`, `preferences` (Json), `failedLoginAttempts`,
`lockedUntil`, timestamps, `deletedAt`. Unique `(tenantId, email)`, indexes on
`email`, `organizationId`.

### refresh_tokens
Rotating refresh tokens with family id for reuse detection. Columns: `id`,
`userId`, `tokenHash` (unique), `sessionId`, `familyId`, `userAgent`,
`ipAddress`, `expiresAt`, `revokedAt`, `replacedBy`. Indexes: `userId`,
`sessionId`, `familyId`.

### api_keys
Service/account keys. Columns: `id`, `tenantId`, `userId`, `name`, `keyPrefix`
(visible identifier), `keyHash` (unique), `scopes`, `lastUsedAt`, `expiresAt`,
`revokedAt`.

### projects
Container for a set of articles. Columns: `id`, `tenantId`, `organizationId`,
`ownerId`, `name`, `slug`, `description`, `defaultProfileId`, `settings`.
Unique `(tenantId, slug)`.

### articles
Core content. Columns: `id`, `tenantId`, `projectId`, `authorId`, `title`,
`slug`, `excerpt`, `contentMarkdown/contentHtml/contentPlain` (LongText),
`primaryKeyword`, `status` (ArticleStatus), `wordCount`, `readingTimeMin`,
`language`, `featuredImageId`, `publishedAt`, `scheduledAt`, `meta` (Json).
Unique `(tenantId, projectId, slug)`. Indexes: `(tenantId, status)`,
`(projectId, status)`, `authorId`, `publishedAt`.

### article_versions
Immutable history. Columns: `id`, `articleId`, `version`, `authorId`,
`contentMd/Html`, `wordCount`, `changeSummary`, `diffSummary`, `isActive`.
Unique `(articleId, version)`.

### sections
Heading-broken content units. Columns: `id`, `articleId`, `heading`, `orderIdx`,
`level`, `contentMarkdown/Html`, `anchor`, `wordCount`. Index `(articleId, orderIdx)`.

### knowledge_documents
RAG source docs. Columns: `id`, `tenantId`, `title`, `sourceType`, `sourceUrl`,
`mimeType`, `contentText`, `metadata` (Json), `checksum`, `language`, `status`.
Index `(tenantId, sourceType)`.

### knowledge_chunks
Chunked doc fragments. Columns: `id`, `documentId`, `tenantId`, `chunkIndex`,
`content` (Text), `tokenCount`, `vectorId` (Qdrant point), `metadata` (Json).
Unique `(documentId, chunkIndex)`.

### embeddings_metadata
Embedding provenance. Columns: `id`, `chunkId`, `documentId`, `tenantId`,
`provider` (LlmProvider), `model`, `dimensions`, `vectorCollection`,
`vectorPointId`. Index `(tenantId, model)`.

### writing_profiles
Reusable style configs. Columns: `id`, `tenantId` (nullable → builtin),
`name`, `description`, `config` (WritingStyleProfile Json), `isBuiltin`,
`isActive`, `version`. Index `(tenantId, isActive)`.

### editorial_rules
Configurable rules. Columns: `id`, `tenantId`, `name`, `ruleType`, `severity`,
`params` (Json), `appliesTo` (String[]), `enabled`. Index `(tenantId, enabled)`.

### prompts
Prompt templates. Columns: `id`, `tenantId`, `agentName`, `name`, `description`,
`status`, `variables` (String[]), `tags`. Index `(tenantId, agentName, status)`.

### prompt_versions
Versioned prompt bodies. Columns: `id`, `promptId`, `version` (semver),
`systemPrompt`, `userTemplate`, `outputSchema` (Json), `modelHint`,
`temperature`, `isDefault`, `parentVersionId`, `createdBy`, `metadata`.
Unique `(promptId, version)`.

### quality_reports
Full QualityReport snapshot. Columns: `id`, `tenantId`, `articleId`, `overall`,
`report` (Json), `model`. Index `(tenantId, articleId, createdAt)`, `(overall)`.

### seo_reports
SeoReport snapshot. Columns: `id`, `tenantId`, `articleId`, `report` (Json).
Index `(tenantId, articleId)`.

### keywords
SEO keywords. Columns: `id`, `tenantId`, `articleId`, `term`, `volume`,
`difficulty`, `intent`, `cluster`, `type` (PRIMARY/SECONDARY/LSI).
Index `(tenantId, term)`, `(articleId)`.

### categories / tags / article_categories / article_tags
Taxonomy. `categories` is hierarchical (`parentId`). Join tables use composite PKs.

### media
Uploaded files (MinIO). Columns: `id`, `tenantId`, `articleId`, `kind`,
`filename`, `storageKey`, `bucket`, `mimeType`, `sizeBytes`, `width`, `height`,
`altText`, `caption`, `url`, `metadata` (Json), `uploadedById`.

### images
Generated/managed images. Columns: `id`, `tenantId`, `articleId`, `mediaId`,
`promptText`, `altText`, `placement`, `sourceProvider`, `url`.

### internal_links / external_links
Linking suggestions & metadata. `external_links.rel` defaults `noopener nofollow`.

### citations
Fact references. Columns: `id`, `tenantId`, `articleId`, `sourceTitle`,
`sourceUrl`, `sourceType`, `author`, `publishedDate`, `accessedDate`,
`confidence`, `snippet`.

### generation_jobs
Async generation tracking. Columns: `id`, `tenantId`, `articleId`, `userId`,
`status` (GenerationJobStatus), `priority`, `input` (Json), `progress`,
`currentPhase`, `errorMessage`, `idempotencyKey`, `startedAt`, `completedAt`,
`estimatedCostUsd`, `actualCostUsd`, `tokensUsed`. Unique `(tenantId, idempotencyKey)`.

### queue_jobs
BullMQ mirror for observability. Columns: `id`, `tenantId`, `jobId`, `queueName`,
`generationJobId`, `state` (QueueJobState), `attempts`, `maxAttempts`,
`payload/result` (Json), `error`, `processedAt`. Index `(tenantId, queueName, state)`.

### agent_logs
Per-agent execution audit. Columns: `id`, `tenantId`, `articleId`,
`generationJobId`, `agentName`, `phase`, `provider`, `model`, `status`,
`inputHash`, `inputPreview`, `output` (Json), `confidence`, `tokensPrompt`,
`tokensCompletion`, `costUsd`, `durationMs`, `retries`, `errorMessage`,
`correlationId`. Indexes for tenant+article, generationJob, agentName+createdAt.

### subscriptions
Billing. Columns: `id`, `tenantId`, `plan` (OrgPlan), `status`
(SubscriptionStatus), `provider`, `externalSubId`, `currentPeriodStart/End`,
`cancelAtPeriodEnd`, `quantity`, `metadata`.

### audit_logs
Tamper-evident (hash-chain) audit. Columns: `id`, `tenantId`, `userId`,
`action` (AuditAction), `resource`, `resourceId`, `before/after` (Json),
`ipAddress`, `userAgent`, `hashChain`, `metadata`.

### activity_logs
User activity feed (non-security). Columns: `id`, `tenantId`, `userId`,
`action`, `entityType`, `entityId`, `metadata`.

### notifications
In-app notifications. Columns: `id`, `tenantId`, `userId`, `type`, `title`,
`body`, `data` (Json), `readAt`.

### settings / model_providers / feature_flags
Config stores. `settings` key/value with `encrypted` flag for secrets;
`model_providers` registers LLM providers per tenant; `feature_flags` controls
rollout.

## 4.5 Partitioning strategy (scale)

Large append-only tables are range-partitioned by `createdAt` (monthly):
- `agent_logs` (high write volume)
- `audit_logs`
- `activity_logs`
- `queue_jobs` (archive old states)

`articles`/`article_versions` are not partitioned but rely on indexes + read
replicas; the bulk reads go to Meilisearch, not the OLTP DB.

## 4.6 Migrations

`prisma migrate dev` in development; `prisma migrate deploy` in CI/CD. Shadow DB
(`SHADOW_DATABASE_URL`) validates migrations in isolation. Destructive changes
are reviewed in PRs; `prisma migrate resolve` only for hot-fixes.
