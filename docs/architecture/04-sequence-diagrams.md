# 6. Sequence Diagrams

> Deliverable #6. End-to-end flows as Mermaid sequence diagrams.

## 6.1 Article Generation — full pipeline

```mermaid
sequenceDiagram
    autonumber
    participant U as User (Web)
    participant API as API (Controller)
    participant Q as BullMQ Queue
    participant W as Generation Worker
    participant O as Orchestrator
    participant A as Agents (30+)
    participant LLM as LLM Providers
    participant RAG as RAG (Qdrant)
    participant DB as MySQL
    participant WS as Socket.IO

    U->>API: POST /articles/:id/generate {topic, profile, formats}
    API->>API: Auth + Tenant + Zod validation
    API->>DB: upsert GenerationJob (status=QUEUED, idempotency check)
    API->>Q: add('article-generation', {jobId, input})
    API-->>U: 202 Accepted {jobId}
    Q->>W: dispatch job
    W->>DB: mark job RUNNING
    W->>O: run(input, ctx)
    O->>RAG: retrieve(topic, tenantId)
    RAG-->>O: chunks (hybrid + reranked)
    O->>A: Research agents (parallel): Topic, Intent, Keyword, SERP, Competitor
    A->>LLM: calls (model tier = research)
    LLM-->>A: outputs
    A-->>O: results + confidence
    O->>A: Planning: Outline, Title
    O-->>WS: progress(phase=planning)
    WS-->>U: event
    loop For each section
        O->>A: Drafting: Intro, Body, Example, Storytelling
        A->>LLM: calls (model tier = writing)
        LLM-->>A: text
    end
    O->>A: Refinement (parallel): Style, Tone, Vocab, Readability, Grammar
    O->>A: SEO: Meta, Schema, Links, Images
    O->>A: Export: HTML/MD/DOCX/PDF...
    O->>A: QA + Quality Scoring + Final Editor
    A-->>O: assembled article + QualityReport
    O->>DB: persist Article, Sections, Quality/SEO reports, AgentLogs, cost
    O-->>W: result
    W->>DB: mark job COMPLETED + actualCost
    W->>WS: emit 'generation.completed' {articleId}
    WS-->>U: event → navigate to article
```

## 6.2 Authentication — Login + Refresh

```mermaid
sequenceDiagram
    autonumber
    participant U as User
    participant API as API
    participant DB as MySQL
    participant R as Redis

    U->>API: POST /auth/login {email, password}
    API->>DB: find user by (tenantId,email)
    API->>API: bcrypt.verify; check lockedUntil/status
    API->>R: rate-limit check (IP+email)
    API->>API: issue access JWT (15m, jti) + refresh (7d, familyId, sid)
    API->>DB: store refresh hash (hashChain)
    API-->>U: 200 {accessToken} + Set-Cookie refresh (httpOnly, SameSite)
    Note over U,API: ...time passes, access expires...
    U->>API: POST /auth/refresh {cookie}
    API->>DB: find refresh by hash; verify not revoked
    alt valid & not reused
        API->>DB: revoke old; issue new (replacedBy), same family
        API-->>U: 200 {new accessToken} + new cookie
    else reuse detected (revoked token presented)
        API->>DB: revoke entire family (compromise defense)
        API-->>U: 401 (forces re-login)
    end
```

## 6.3 RAG Retrieval

```mermaid
sequenceDiagram
    autonumber
    participant Agent as Research Agent
    participant Ret as Retriever
    participant Q as Qdrant
    participant Meili as Meilisearch
    participant RR as Reranker
    participant Comp as Compressor
    participant Cache as Redis

    Agent->>Ret: query(text, tenantId, topK, filters)
    Ret->>Cache: hit? (hash(query)+filters)
    alt cache hit
        Cache-->>Ret: contexts
    else miss
        par parallel branches
            Ret->>Q: semantic search (vector)
            Q-->>Ret: candidates + scores
        and
            Ret->>Meili: keyword/BM25 search (metadata filter tenantId)
            Meili-->>Ret: candidates
        end
        Ret->>RR: fuse (RRF) + cross-encoder rerank → topN
        RR-->>Ret: ranked chunks
        Ret->>Comp: drop low-similarity / dedupe / context-compress
        Comp-->>Ret: final context
        Ret->>Cache: set(ttl=300s)
    end
    Ret-->>Agent: contexts[] with source attribution
```

## 6.4 Streaming Response over WebSocket

```mermaid
sequenceDiagram
    autonumber
    participant U as Client
    participant WS as Socket.IO Gateway
    participant Q as BullMQ
    participant W as Worker

    U->>WS: connect (auth JWT in handshake)
    WS->>WS: verify token, join room tenant:{tid} & user:{uid}
    U->>WS: subscribe job:{jobId}
    WS-->>U: ack
    Note over W: Worker emits events as it progresses
    W->>WS: io.to(`job:${jobId}`).emit('progress', {phase, pct})
    W->>WS: io.to(...).emit('section.draft', {sectionId, chunk})
    WS-->>U: forwarded events (real-time UI updates)
    W->>WS: io.to(...).emit('generation.completed', {articleId})
    WS-->>U: final event
```

## 6.5 Background Job with Retries

```mermaid
sequenceDiagram
    autonumber
    participant API
    participant Q as BullMQ (Redis)
    participant W as Worker
    participant LLM as LLM Provider
    participant DLQ as Dead-Letter Queue

    API->>Q: add job {attempts:3, backoff:exp}
    Q->>W: dispatch
    W->>LLM: call
    alt success
        LLM-->>W: result
        W-->>Q: complete
    else transient failure (timeout/5xx)
        LLM-->>W: error
        W-->>Q: failed (attempt n)
        Q->>Q: schedule retry (backoff + jitter)
        Q->>W: redispatch (attempt n+1)
    else exhausted attempts
        W-->>Q: final failed
        Q->>DLQ: move to DLQ + alert
    end
```

## 6.6 Multi-Tenant Request Resolution

```mermaid
sequenceDiagram
    autonumber
    participant U as Client
    participant MW as Tenant Middleware
    participant Guard as Tenant Guard
    participant Repo as Tenant-Scoped Repo
    participant DB as MySQL

    U->>MW: request (Authorization + X-Tenant or subdomain)
    MW->>MW: decode JWT → tenantId (authoritative)
    MW->>MW: attach req.tenantId
    MW->>Guard: next
    Guard->>Guard: ensure route's tenantId (path/body) === req.tenantId
    Guard->>Repo: call with {tenantId}
    Repo->>DB: SELECT ... WHERE tenant_id = ?  (param)
    DB-->>Repo: only this tenant's rows
    Repo-->>U: data
```
