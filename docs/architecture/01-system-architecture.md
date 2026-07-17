# 1. Enterprise System Architecture

> Deliverable #1 of the Implementation Guide. This document defines the
> end-to-end architecture of the **Enterprise Multi-Agent AI Writing Platform**.

## 1.1 Design Goals

| Goal | How it's met |
|------|--------------|
| **Quality first** | Orchestrator + 30+ specialized agents + weighted quality engine; publish-ready output. |
| **Scalability** | Stateless API behind a load balancer; queue-driven workers; horizontal autoscaling. |
| **Multi-tenancy** | Shared-DB/shared-schema default with row-level `tenantId`; optional DB-per-tenant for enterprise. |
| **Cost control** | Model routing (economy/balanced/premium tiers), prompt & result caching, token budgets. |
| **Resilience** | Multi-provider LLM failover, circuit breakers, retries with backoff, dead-letter queues. |
| **Maintainability** | Clean Architecture + DDD + modular monolith ready to extract into microservices. |
| **Observability** | OpenTelemetry traces, Prometheus metrics, Loki logs, structured Pino JSON. |

## 1.2 C4 Level 1 — System Context

```mermaid
flowchart LR
  User([Business User<br/>Editor / Writer / SEO]) --> Web[Web App<br/>React/Vite]
  User --> API[REST/WS API]
  Admin([Org Admin]) --> Web
  External([External System]) -->|Webhook / API Key| API
  API -->|Webhook delivery| External
  Web --> API
  API --> MySQL[(MySQL 8)]
  API --> Redis[(Redis)]
  API --> Qdrant[(Qdrant)]
  API --> Meili[(Meilisearch)]
  API --> MinIO[(MinIO / S3)]
  API -->|LLM calls| LLMs[OpenAI / Anthropic /<br/>Gemini / OpenRouter /<br/>DeepSeek / Ollama]
  API --> Queue[(BullMQ on Redis)]
  Queue --> Workers[Worker Pool]
  Workers --> LLMs
  Workers --> Qdrant
```

## 1.3 C4 Level 2 — Containers

```mermaid
flowchart TB
  subgraph Client
    Web[Web SPA<br/>React+Vite+Tailwind+ShadCN]
  end
  subgraph Edge
    Nginx[Nginx Ingress<br/>TLS / WAF / CDN]
  end
  subgraph AppTier["Application Tier (K8s)"]
    APIGw[NestJS API<br/>REST + WebSocket]
    WorkerA[Article-Generation Worker]
    WorkerE[Embedding Worker]
    WorkerX[Export / Media Worker]
    Sched[Scheduler / CronJobs]
  end
  subgraph DataTier["Data Tier"]
    MySQL[(MySQL 8<br/>+ Read Replicas)]
    RedisM[(Redis<br/>cache+queue+session)]
    QdrantM[(Qdrant<br/>vector DB)]
    MeiliM[(Meilisearch)]
    MinIOM[(MinIO)]
  end
  subgraph LLMTier["LLM Tier"]
    OAI[OpenAI]
    ANT[Anthropic]
    GEM[Gemini]
    OR[OpenRouter]
    DS[DeepSeek]
    OLL[Ollama / self-hosted]
  end
  subgraph Obs["Observability"]
    OTel[OpenTelemetry Collector]
    Prom[Prometheus]
    Graf[Grafana]
    Loki[Loki]
  end

  Web --> Nginx --> APIGw
  APIGw --> MySQL
  APIGw --> RedisM
  APIGw --> QdrantM
  APIGw --> MeiliM
  APIGw --> MinIOM
  APIGw --> RedisM --> WorkerA & WorkerE & WorkerX
  WorkerA & WorkerE & WorkerX --> LLMTier
  APIGw & WorkerA & WorkerE & WorkerX -.telemetry.-> OTel --> Prom & Loki
  Prom & Loki --> Graf
  Sched --> RedisM
```

## 1.4 Component View — API Process

```mermaid
flowchart TB
  subgraph API["NestJS API"]
    Ctrl[Controllers / Presentation]
    AuthG[Auth Guards + RBAC + Tenant]
    Cmd[Application Services / CQRS]
    Dom[Domain Layer<br/>Aggregates/Entities/VOs]
    Repo[Repositories<br/>Prisma]
    Orch[Agent Orchestrator]
    Reg[Agent Registry]
    LLM[LLM Provider Abstraction]
    RAG[RAG Pipeline]
    Quality[Quality Engine]
    SEO[SEO Engine]
    Edit[Editorial Rule Engine]
    Cache[Cache Service]
    Queue[Queue Producer]
    RT[Socket.IO Gateway]
  end
  Ctrl --> AuthG --> Cmd --> Repo
  Cmd --> Orch --> Reg --> LLM
  Orch --> RAG --> QdrantM[(Qdrant)]
  Orch --> Quality & SEO & Edit
  Cmd --> Cache --> Redis[(Redis)]
  Cmd --> Queue --> Redis
  Cmd --> RT
  Repo --> MySQL[(MySQL)]
```

## 1.5 Request Lifecycle (sync path)

1. Request hits **Ingress/Nginx** → TLS termination, WAF, rate limit.
2. **Global middleware**: request ID, Pino logger, helmet, tenant resolution.
3. **Auth guard**: verify JWT (or API key), populate `req.user`.
4. **Tenant guard**: enforce `tenantId` match between token & route/resource.
5. **Scope guard**: RBAC permission check (`@Scopes('articles:write')`).
6. **Validation pipe**: Zod schema → typed DTO; reject invalid input.
7. **Controller** delegates to **Application Service** (CQRS command/query).
8. Service uses **Repositories** (tenant-scoped) + **Cache** + emits **Events**.
9. Response shaped by DTO + serialized; **audit/activity** logged asynchronously.
10. For generation: controller enqueues a **BullMQ** job and returns `202 + jobId`;
    the client receives progress via **WebSocket/SSE**; final result persisted.

## 1.6 Multi-Agent Orchestration Overview

The **Orchestrator** is a planning + execution engine (see `docs/agents/`):
- Builds a **DAG** of agents for the requested article type & profile.
- Runs **research & planning** phases first (often in parallel).
- Drives **drafting** phase sequentially with shared blackboard context.
- Fans out **refinement** agents (style, tone, grammar, readability) in parallel.
- Runs **SEO** and **export** agents, then a final **QA** gate with confidence thresholds.
- Decides fallback models & retries per agent based on cost/quality trade-offs.

## 1.7 LLM Provider Failover

```
primary provider  ──┐
                    ├─► try (timeout, retries w/ exp backoff + jitter)
fallback[0]   ──────┤
fallback[1]   ──────┤
fallback[n]   ──────┘──► success? return
                          └─► all failed? raise ProviderUnavailable → DLQ / partial result
```

A **circuit breaker** per provider trips after N consecutive failures to shed
load; a half-open probe re-enables it after a cool-down.

## 1.8 Scaling Philosophy

| Layer | Scaling unit | Trigger |
|-------|--------------|---------|
| API | Pods (HPA) | CPU > 60% / RPS |
| Workers (generation) | Pods (HPA) | Queue depth / age |
| Workers (embedding) | Pods (KEDA) | Queue depth |
| MySQL | Read replicas + connection pool | CPU / connections |
| Redis | Cluster (shard by tenant hash) | Memory / ops |
| Qdrant | Sharding + replicas | Vector count / QPS |
| Object storage | MinIO distributed | Bucket replication |

**Async-first**: any work expected to exceed ~2s (generation, embedding,
exports, media processing) is offloaded to BullMQ. The API only coordinates.

## 1.9 Monolith → Microservices Evolution

Phase 1 (**MVP**): single deployable NestJS app, modular monolith, shared DB.

Phase 2 (**Scale**): extract the **worker** into its own service; add read replicas.

Phase 3 (**Enterprise**): split into bounded-context services — `identity`,
`content`, `generation`, `rag`, `billing` — communicating via events (Redis
Streams / Kafka). The Prisma schema already groups models by bounded context,
and the repository layer isolates data access, so extraction is mechanical.
