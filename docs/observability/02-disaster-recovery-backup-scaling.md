# 26–28. Disaster Recovery, Backup & Scaling

> Deliverables #26 (DR), #27 (Backup), #28 (Scaling).

## 26. Disaster Recovery Plan

### 26.1 Targets

| Tier | RPO | RTO |
|------|-----|-----|
| Articles / content | 5 min | 1 h |
| Knowledge / embeddings | 1 h | 4 h |
| Tenant config | 15 min | 2 h |

(RPO = max acceptable data loss; RTO = max acceptable downtime.)

### 26.2 Failure modes & response

| Failure | Detection | Response |
|---------|-----------|----------|
| Single pod crash | liveness probe | K8s auto-restart |
| Node loss | node-not-ready | reschedule on healthy node; PDB protects quorum |
| AZ outage | multi-AZ deployment | traffic shifts to healthy AZs via LB |
| Region outage | health probes / synthetics | failover to DR region (RPO/RTO above) |
| MySQL primary loss | replica lag alerts | promote read replica; re-point DSN |
| Redis loss | queue depth spike | AOF restore; jobs re-queued from `queue_jobs` mirror |
| LLM provider outage | circuit breaker open | failover to configured fallback providers |
| Bad deploy | SLO burn / canary gate | auto-rollback (Argo Rollouts) |

### 26.3 DR region

- Standby region with warm infra (lower replica count); DB via async replica;
  Qdrant/MinIO via cross-region replication.
- DNS (Route53/Cloudflare) health-checked failover.
- Quarterly **DR drill**: simulate region loss, measure RTO, fix gaps.
- Runbooks in `docs/` + on-call wiki.

### 26.4 Chaos testing

- Periodic chaos (Litmus/Chaos Mesh): kill pods, inject latency, drop network to
  LLM provider, fill disk — validates resilience assumptions in staging.

---

## 27. Backup Strategy

### 27.1 What we back up

| Data | Method | Frequency | Retention |
|------|--------|-----------|-----------|
| MySQL | `mysqldump` (logical) + volume snapshot; **binlog PITR** | hourly snapshot + continuous binlog | 35 days + monthly GFS for 1y |
| Redis | RDB snapshot + AOF | hourly RDB, everysec AOF | 7 days |
| Qdrant | collection `snapshot` API → MinIO/S3 | daily | 14 days |
| MinIO objects | bucket versioning + cross-region replication | continuous | versioned, 90d lifecycle |
| Config/secrets | external-secrets store (Vault/AWS SM) versioning | on change | indefinite |

### 27.2 Encryption

- Backups encrypted at rest (KMS-managed keys); separate key per backup class.
- Backup integrity verified by checksum on write + on restore test.

### 27.3 Restore testing

- **Weekly automated restore** of the latest MySQL backup into an ephemeral env;
  run smoke tests; alert if restore or queries fail.
- **Quarterly full DR restore exercise** (DB + Qdrant + MinIO).
- Restore runbooks document each data store's exact procedure + verification.

### 27.4 Retention (Grandfather-Father-Son)

- Daily backups: keep 14 days.
- Weekly (Sunday): keep 8 weeks.
- Monthly: keep 12 months.
- Yearly: keep 3 years (compliance-driven).
Reduces storage while preserving long-range recovery.

---

## 28. Scaling Strategy

```mermaid
flowchart TB
  CDN[CDN / Cloudflare] --> LB[Load Balancer]
  LB --> API[API pods<br/>HPA: CPU/RPS]
  API --> RR[(MySQL read replicas)]
  API --> RC[(Redis cluster)]
  API --> Q[(Qdrant<br/>shards + replicas)]
  API --> M[(Meilisearch)]
  API -->|enqueue| REDISQ[(Redis/BullMQ)]
  REDISQ --> W1[Article workers<br/>KEDA: queue depth]
  REDISQ --> W2[Embedding workers<br/>KEDA]
  API --> OBJ[(MinIO/S3<br/>replicated)]
  RR --> PRIMARY[(MySQL primary)]
  W1 --> LLM[LLM providers]
```

### 28.1 Stateful vs stateless

- **Stateless** (API, web, workers): scale horizontally behind LB/autoscaler.
- **Stateful** (DB, Redis, Qdrant, MinIO): scale via read replicas / sharding /
  clustering; prefer managed services with built-in scaling.

### 28.2 Read scaling

- MySQL **read replicas** serve list/get queries; writes hit primary. Prisma
  routes via a read/write split datasource or app-level replica selection.
- Qdrant **replicas** increase read throughput; searches fan out across shards.
- Meilisearch scales per-index with replicas.

### 28.3 Write scaling

- MySQL: connection pooling (Prisma + a pooler like ProxySQL/RDS Proxy),
  partition large append-only tables by month, archive cold data.
- Redis: **cluster** shard by key (tenant-hash) to spread writes; dedicated
  instance for BullMQ so queue writes don't contend with cache.
- Qdrant: shard by collection; vectors distributed across shards.

### 28.4 Queue & worker scaling

- KEDA scales workers on queue depth/age (scales to zero when idle — big cost
  win for spiky generation load).
- Per-provider rate limiters prevent overwhelming an LLM provider.

### 28.5 Caching tiers

- **CDN**: static assets + cached public article HTML.
- **App cache** (Redis): hot reads, prompts, configs.
- **LLM cache**: identical completions reused (hash key).
- **Embedding cache**: identical chunk embeddings skipped (checksum).

### 28.6 Async offloading

Anything > ~2s is a job (generation, embedding, export, media). API stays
fast & cheap to scale; workers absorb bursts.

### 28.7 Database connection pooling

- Prisma's built-in pool sized to connections; for high pod counts, a pooler
  (PgBouncer-equivalent for MySQL: ProxySQL/RDS Proxy) multiplexes so N pods ×
  pool doesn't exceed DB `max_connections`.
- Monitor `pg_connections`; alert near 80%.

### 28.8 Capacity planning

- Track growth (articles/day, tenants, vectors, storage) → forecast 3–6 months
  out → pre-provision. Quarterly capacity review with cost team.
