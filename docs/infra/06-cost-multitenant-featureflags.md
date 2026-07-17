# 29–31. Cost Optimization, Multi-Tenancy & Feature Flags

> Deliverables #29 (Cost), #30 (Multi-Tenant), #31 (Feature Flags).

## 29. Cost Optimization

LLM cost is the dominant variable expense. Strategy: route the right model to
the right job, cache aggressively, and cap budgets.

### 29.1 Model routing (per agent tier)

| Tier | Use for | Default models |
|------|---------|----------------|
| economy | research, fact-check, grammar, summaries, embeddings | GPT-4o-mini, Claude Haiku, DeepSeek-V3, bge-m3 |
| balanced | planning, body drafting, SEO | Claude Sonnet, GPT-4o, Gemini Pro |
| premium | final editor, QA reasoning, hard creative | Claude Opus / GPT-4o (top), Gemini Ultra |

Orchestrator picks tier from `generateArticleSchema.modelTier`; per-agent
override allowed. A/B routing measures quality delta vs cost delta.

### 29.2 Caching that saves tokens

| Cache | Saves | TTL |
|-------|-------|-----|
| LLM completion cache (hash of prompt+model) | full agent calls | 30m |
| Prompt prefix cache (provider-native) | repeated system prompts | provider-managed |
| Embedding cache (chunk checksum) | re-embeds | until checksum changes |
| Query→contexts RAG cache | retrieval + rerank | 5m |
| HTTP response cache (public reads) | API compute | CDN 60s |

### 29.3 Token budgeting

- Per-article token cap (`TOKEN_BUDGETS.DEFAULT_ARTICLE`); orchestrator debits
  and drops optional agents near the limit.
- Per-tenant monthly quota (plan-based); soft alert at 80%, hard stop at 100%
  (downgrade to economy tier or block generation).
- `cost_usd` tracked per agent in `agent_logs`; rolled up to `generation_jobs.actualCostUsd`.

### 29.4 Batch & off-peak

- Embeddings & analytics use batch APIs / nightly CronJobs on spot workers.
- Non-urgent regenerations scheduled off-peak.

### 29.5 Self-hosted fallback

- Ollama (bge-m3 embeddings, reranker, and low-stakes LLM agents) on spot GPU
  nodes for tenants with privacy requirements or to cut per-call cost.

### 29.6 KPI: cost-per-article

Dashboard tracks `cost_usd_per_article` by tenant & plan; target bands set per
plan; alerts on regression. This single KPI keeps optimization honest.

---

## 30. Multi-Tenant Architecture

### 30.1 Isolation models

| Mode | When | Implementation |
|------|------|----------------|
| **Shared DB, shared schema** (default) | most tenants | `tenantId` on every row; enforced in repositories |
| **Shared DB, isolated schema** | mid enterprise | separate Prisma schema per tenant, same MySQL |
| **DB-per-tenant** | regulated/premium | connection router picks datasource by `tenantId` |

`tenants.isolationMode` drives the runtime choice; default keeps operational
cost low and scales to thousands of tenants.

### 30.2 Tenant resolution

- **Authoritative**: `tenantId` from the **JWT** (not the request body) —
  prevents tenant spoofing.
- Resolved in `TenantResolverMiddleware`, attached to `req.tenantId`; a
  `TenantGuard` ensures any tenant id in the path/body matches the token.

### 30.3 Data isolation enforcement

- Every repository method takes `{ tenantId }` and every query includes
  `WHERE tenant_id = ?` (Prisma parameterized — no SQL injection).
- Qdrant payload filter `{ tenantId }` is mandatory on every search.
- Meilisearch uses per-tenant indexes or a mandatory `tenantId` filter.
- MinIO bucket key prefix `tenants/{tenantId}/...`.

### 30.4 Per-tenant limits (noisy-neighbor)

- Rate limits (token bucket) per tenant + per user + per IP.
- Queue concurrency cap per tenant (BullMQ group limiter).
- Monthly token/usage quotas enforced before generation.

### 30.5 Onboarding

- Create tenant → org → admin user → seed defaults (built-in writing profiles,
  editorial rules, model providers) → provision Qdrant payload index → welcome.
- Tenant deactivation cascades (soft-delete tenant; jobs paused; data retained
  per policy, then purged on schedule / GDPR request).

---

## 31. Feature Flags

### 31.1 Service

- Source of truth: `feature_flags` table (`tenantId`-scoped, nullable = global).
- Cached in Redis (`ff:{tenantId}:{key}`, TTL 30s) for hot reads.
- Evaluated via `FeatureFlagService` injected everywhere.

### 31.2 Rollout strategies

| Strategy | Example |
|----------|---------|
| **Kill switch** | `disable_generation` — instant global off |
| **Percentage** | `new_orchestrator` 10% → 50% → 100% |
| **Tenant allowlist** | beta tenants |
| **Role-gated** | `admin_v2_ui` for OrgAdmin+ |
| **Plan-gated** | `sso` only on Enterprise |

### 31.3 Evaluation

```ts
@Injectable()
export class FeatureFlagService {
  async isEnabled(key: string, ctx: { tenantId: string; userId: string; roles: Role[] }): Promise<boolean> {
    const flag = await this.cache.cached(`ff:${ctx.tenantId}:${key}`, 30, () => this.repo.get(key, ctx.tenantId));
    if (!flag?.enabled) return false;
    if (flag.rules.tenants && !flag.rules.tenants.includes(ctx.tenantId)) return false;
    if (flag.rules.roles && !flag.rules.roles.some(r => ctx.roles.includes(r))) return false;
    if (flag.rolloutPct < 100) return bucket(ctx.userId, key) < flag.rolloutPct; // stable hash 0..99
    return true;
  }
}

// decorator usage on a controller/route:
@RequireFeature('new_orchestrator')
```

### 31.4 Lifecycle

`draft → enabled (off) → partial rollout → fully enabled → deprecated → removed`.
Flags are tracked in code with an owner + expiry; stale flags (past expiry) are
flagged in CI to force cleanup.
