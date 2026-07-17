# 35. MVP Roadmap

> Deliverable #35. A focused MVP that proves the core value: a high-quality
> generated article end-to-end.

## 35.1 MVP scope

**In scope:**
- Single-tenant (no org/tenant UI; one default tenant).
- Auth: email/password + JWT access/refresh.
- Project + Article CRUD.
- Core agent pipeline (a **subset**, not all 30+): Topic → Intent → Keyword
  Research → Outline → Title → Intro → Body → Style → Grammar → Readability →
  SEO (title/meta/slug/JSON-LD) → HTML/Markdown export → QA + Quality scoring.
- Minimal RAG: ingest markdown docs → chunk → OpenAI embeddings → Qdrant →
  semantic retrieval (no rerank/hybrid yet).
- Writing profiles: 2 built-in (Technical, B2B Marketing).
- Editorial rules: 4 built-in (paragraph length, forbidden phrases, min
  headings, required CTA).
- Quality engine: 6 metrics (readability, grammar, vocabulary, sentence
  variety, SEO, originality).
- Admin UI: articles list/editor, generate, view quality/SEO report, prompts.
- Generation via BullMQ + progress over WebSocket.
- Docker compose dev stack; CI (lint/test/build).

**Explicitly out of MVP:** multi-tenant UI, billing/subscriptions, SSO/OAuth,
all export formats (DOCX/PDF/email/social), analytics dashboard, A/B prompt
testing, reranker/hybrid search, advanced EEAT, full audit log UI, K8s prod.

## 35.2 MoSCoW

| Priority | Feature |
|----------|---------|
| Must | Auth, Project/Article CRUD, core agents, generation pipeline, RAG minimal, quality engine (6), SEO basic, 2 profiles, 4 rules, HTML/MD export, progress WS, Docker, CI |
| Should | Prompt management UI, version history, Meilisearch list search, basic observability (Pino + /metrics) |
| Could | Image prompt/alt agents, FAQ generator, schema (Breadcrumb) |
| Won't (this MVP) | Multi-tenant, billing, SSO, full export suite, analytics, rerank |

## 35.3 Timeline (~10–12 weeks)

```mermaid
gantt
    title MVP Timeline
    dateFormat  YYYY-MM-DD
    axisFormat  %W
    section Foundation
    Scaffold + CI + Docker            :a1, 2026-01-06, 1w
    Prisma schema + migrations        :a2, after a1, 1w
    Auth (JWT) + users                :a3, after a2, 1w
    section Core
    Projects + Articles CRUD          :b1, after a3, 1w
    LLM gateway + failover            :b2, after a3, 1w
    Agent framework + orchestrator    :b3, after b2, 1w
    Core agents (research→drafting)   :b4, after b3, 2w
    Refinement + SEO + QA agents      :b5, after b4, 1w
    section Intelligence
    RAG minimal (embed+retrieve)      :c1, after b2, 1w
    Quality engine (6 metrics)        :c2, after b5, 1w
    Editorial rules + profiles        :c3, after b5, 1w
    section Delivery
    Admin UI + editor + generate flow :d1, after b5, 2w
    WebSocket progress                :d2, after d1, 1w
    Hardening + load test + ship MVP  :d3, after d1, 1w
```

## 35.4 Success criteria

- A user can request an article on a topic and receive a publish-ready draft
  (HTML + Markdown) with a quality score ≥ 80 and a complete SEO package, within
  ~3 minutes, with live progress.
- Quality score demonstrates value (measurably better than a single raw LLM
  call on a golden dataset).
- Cost-per-article within budget band; p95 generation latency ≤ 180s.
