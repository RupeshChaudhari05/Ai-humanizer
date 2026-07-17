# 19. Redis Strategy

> Deliverable #19. Redis serves many roles; this doc defines each, plus key
> naming, TTLs, invalidation, and resilience.

## 19.1 Roles served by Redis

| Role | Namespace | TTL | Eviction |
|------|-----------|-----|----------|
| App/query cache | `cache:` | 60–3600s (per data type) | LRU |
| Session & token store | `session:` / `denylist:` | = token TTL | explicit revoke |
| Rate-limit counters | `rl:` | 60s window | sliding window Lua |
| BullMQ queues | `bull:{queue}` | job TTL | DLQ on fail |
| Socket.IO adapter | `socket.io:` | connection TTL | adapter-managed |
| Distributed locks | `lock:` | 10–30s with renewal | auto-release |
| Idempotency keys | `idem:` | 24h | expire |
| Feature flags | `ff:` | 30s (DB-backed source) | refresh |
| Prompt cache (per-provider) | `pcache:` | 5–30m | LRU |

## 19.2 Key naming convention

```
{PREFIX}:{namespace}:{tenantId?}:{key}
aiwp:cache:{tenantId}:article:{id}
aiwp:session:{sessionId}
aiwp:denylist:jti:{jti}
aiwp:rl:user:{userId}:{minute}
aiwp:lock:article-gen:{articleId}
aiwp:idem:{tenantId}:{key}
aiwp:ff:{tenantId}:{flagKey}
```

Global prefix from `REDIS_KEY_PREFIX` (`aiwp:`) to allow multiple envs on one
Redis during dev.

## 19.3 TTL strategy by data type

| Data | TTL | Rationale |
|------|-----|-----------|
| Article by id (read) | 300s | changes invalidate; 5m balances freshness/cache |
| Article list | 60s | high churn |
| Writing profile | 3600s | rarely changes; bump version to bust |
| Prompt default version | 1800s | versioned; cache long |
| Organization settings | 600s | |
| LLM completion (hash) | 1800s | identical prompt reuse |
| Rate-limit counter | window (60s) | |
| Idempotency | 86400s | 24h dedupe window |

## 19.4 Invalidation strategy

- **Write-through**: on mutation, update DB then **delete** the cache key
  (delete-on-write, not update-on-write, to avoid races).
- **Event-based eviction**: domain events (`ArticlePublished`, `ArticleUpdated`)
  are consumed by a cache-invalidation handler that deletes affected keys +
  list keys + Meilisearch reindex.
- **Versioned keys**: stable reference data (profiles, prompts) include
  `:v{n}` in the key; a version bump makes old keys unreachable (they expire
  naturally).

## 19.5 Cache stampede protection

On a miss, many requests could compute the same value simultaneously. We use
**single-flight via a lock**:

```ts
async function cached<T>(key: string, ttl: number, loader: () => Promise<T>): Promise<T> {
  const hit = await redis.get(key);
  if (hit) return JSON.parse(hit);
  const lockKey = `lock:${key}`;
  if (await redis.set(lockKey, '1', 'PX', 2000, 'NX')) {
    try {
      const val = await loader();
      await redis.set(key, JSON.stringify(val), 'EX', ttl);
      return val;
    } finally { await redis.del(lockKey); }
  }
  // another worker is computing; wait briefly and retry
  await sleep(50); return cached(key, ttl, loader);
}
```

Backfill with `SET ... NX EX` on compute prevents thundering herds; jitter on
TTLs (`ttl ± 10%`) avoids synchronized expiry.

## 19.6 Eviction policy

- `maxmemory-policy = allkeys-lru` for the **cache** DB.
- Queues/sessions live in a **separate logical DB** (`REDIS_DB`) or, in prod, a
  separate Redis instance, so cache eviction can never drop a queued job or
  active session. BullMQ's Redis is dedicated (`REDIS_DB=1` or own instance).

## 19.7 Persistence & HA

- **AOF** (`appendonly yes`, `appendfsync everysec`) — durable enough for
  queues/sessions; ~1s data loss acceptable.
- **RDB** snapshots hourly for point-in-time recovery.
- **HA**: Redis Sentinel (small/medium) or Redis Cluster (large, shard by
  tenant hash to spread writes).

## 19.8 Memory budgeting

Rule of thumb: cache hot data only. Monitor `used_memory / maxmemory`; alert at
80%. Set `maxmemory` to leave headroom for queues & sessions (separate instance
removes this tension). Re-evaluate TTLs when eviction rate climbs.

## 19.9 CacheService interface

```ts
@Injectable()
export class CacheService {
  constructor(@Inject('REDIS') private readonly redis: Redis) {}
  async get<T>(key: string): Promise<T | null> { /* ... */ }
  async set<T>(key: string, val: T, ttlSec: number): Promise<void> { /* ... */ }
  async del(key: string): Promise<void> { /* ... */ }
  async delByPrefix(prefix: string): Promise<void> { /* SCAN + DEL */ }
  async cached<T>(key: string, ttl: number, loader: () => Promise<T>): Promise<T> { /* single-flight */ }
  async lock(key: string, ttlMs: number): Promise<() => Promise<void>> { /* returns releaser */ }
}
```
