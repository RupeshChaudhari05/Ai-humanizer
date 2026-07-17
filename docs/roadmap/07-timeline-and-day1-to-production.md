# 39 & 40. Development Timeline & Day-1 → Production Plan

## 39. Development Timeline (12-month program)

```mermaid
gantt
    title 12-Month Program (MVP → Enterprise)
    dateFormat  YYYY-MM-DD
    axisFormat  %b %Y
    section MVP
    Foundation (scaffold/CI/Docker/Prisma/Auth) :m1, 2026-01-06, 4w
    Core agents + orchestrator + LLM gateway    :m2, after m1, 5w
    RAG minimal + quality + SEO + editorial     :m3, after m2, 3w
    Admin UI + generation UX + ship MVP         :m4, after m3, 3w
    section P1 Scale
    Multi-tenant + RBAC + quotas                :p1, after m4, 5w
    Observability + DR + backups                :p2, after m4, 6w
    section P2 Intelligence
    Full agent suite                            :p3, after p1, 6w
    Hybrid search + rerank + EEAT               :p4, after p2, 5w
    section P3 Monetization
    Billing + metering                          :p5, after p3, 5w
    Prompt versioning + A/B + eval              :p6, after p3, 6w
    SSO/SCIM + audit UI                         :p7, after p5, 5w
    section P4 Reach
    Export suite + images                       :p8, after p6, 6w
    Public API + webhooks + white-label         :p9, after p8, 6w
    GA hardened release                         :ga, after p9, 3w
```

### 39.1 Team composition

| Role | Count | Focus |
|------|-------|-------|
| Backend / NestJS | 2–3 | modules, agents, RAG, infra |
| Frontend / React | 1–2 | admin UI, editor, realtime UX |
| AI / Prompt engineer | 1 | prompts, eval harness, model routing |
| DevOps / SRE | 1 | K8s, CI/CD, observability, DR |
| QA | 1 | test pyramid, eval, load |
| Design | 0.5 | UX, design system |
| Tech lead / Architect | 1 | architecture, review, ADRs |

### 39.2 Risks & mitigations

| Risk | Mitigation |
|------|-----------|
| LLM cost overrun | token budgets, caching, model routing, per-tenant quotas |
| Provider outage | multi-provider failover + circuit breakers |
| Quality drift | eval harness gates prompt/model changes |
| Multi-tenant data leak | repository enforcement + integration tests + audits |
| Scope creep | strict MVP, MoSCoW, phase gates |
| Key-person risk | ADRs, pair programming, docs |

---

## 40. Step-by-Step Implementation Plan (Day 1 → Production)

Ordered, with acceptance criteria (AC).

### Phase 0 — Foundations (Weeks 1–2)
1. **Scaffold monorepo**: workspaces, turbo, tsconfigs, ESLint/Prettier. *AC*: `npm run build` green.
2. **Docker compose** dev stack (mysql/redis/qdrant/meili/minio). *AC*: `docker:up` → all healthy.
3. **CI** (ci.yml): lint/typecheck/test/build. *AC*: PR pipeline green.
4. **Prisma schema + first migration**. *AC*: `prisma migrate deploy` clean; seed creates default tenant+admin.
5. **Nest bootstrap**: main, app.module, helmet, global pipes/filters, Swagger. *AC*: `/health` 200.

### Phase 1 — Identity & Core CRUD (Weeks 3–5)
6. **Auth**: register/login/JWT access+refresh, guards, ZodValidationPipe, exception filter. *AC*: login → tokens; refresh rotates; reuse revokes family.
7. **Users/Orgs/Projects** modules (Clean Architecture layout). *AC*: tenant-scoped CRUD via API.
8. **Articles** CRUD + versions + sections. *AC*: create/list/get/update; cross-tenant returns 404.
9. **Cache + Redis** module (CacheService, single-flight). *AC*: cache hit/miss logs; invalidation on update.
10. **Realtime** Socket.IO gateway (auth handshake, rooms). *AC*: connect with JWT, join room.

### Phase 2 — LLM & Agents (Weeks 6–9)
11. **LLM gateway**: provider abstraction (OpenAI/Anthropic/Gemini/OpenRouter/DeepSeek/Ollama), failover, circuit breaker, cost accounting. *AC*: call returns usage+cost; failover triggers on simulated error.
12. **Agent framework**: `AgentBase`, registry, `AgentCapability`, logging to `agent_logs`. *AC*: a hello-world agent runs & logs.
13. **Orchestrator**: planner, DAG, parallel execution, confidence gating, budget, events. *AC*: 3-agent plan executes in order with progress events.
14. **Research agents**: Topic, Intent, Keyword, SERP(offline), Audience. *AC*: outputs valid per Zod.
15. **Planning agents**: Outline, Title, Headline.
16. **Drafting agents**: Intro, Body, Example, Storytelling, Technical.
17. **Refinement agents**: Style, Tone, Vocabulary, Sentence, Transition, Readability, Grammar.
18. **BullMQ**: generation queue + worker + progress over WS + DLQ. *AC*: generate returns jobId; progress events arrive; retry on transient fail.

### Phase 3 — Intelligence (Weeks 10–12)
19. **RAG**: ingest → chunk → embed (OpenAI) → Qdrant → retrieve. *AC*: query returns tenant-filtered chunks.
20. **Quality engine**: 6 MVP metrics + weighted overall. *AC*: report shape valid; score sensible on samples.
21. **SEO engine**: title/meta/slug/TOC/JSON-LD/OG/Twitter/links/images. *AC*: JSON-LD validates; slug unique.
22. **Editorial rule engine** (4 rules) + 2 writing profiles. *AC*: violations surfaced; auto-publish blocked on errors.
23. **SEO/QA/Export agents** (HTML/Markdown) + Final Editor.

### Phase 4 — UX & Ship MVP (Weeks 13–15)
24. **Admin UI**: auth, projects/articles list, editor, generate panel, quality/SEO views, prompt list. *AC*: end-to-end happy path in browser.
25. **Generation UX**: live progress timeline via WS; cancel.
26. **Observability v1**: Pino JSON, `/metrics` (prom-client), basic Grafana dashboard.
27. **Hardening**: rate limits, headers, input sanitization, tenant tests.
28. **Load test** (k6) + fix top bottlenecks. *AC*: p95 SLO met.
29. **Ship MVP** (staging → canary → prod). *AC*: production checklist Phase-0..4 boxes ticked.

### Phase 5+ — Enterprise (per `05-enterprise-roadmap.md`)
30. Multi-tenant onboarding + RBAC matrix + quotas.
31. Full observability (OTel traces, dashboards, alerts, SLOs).
32. DR + backups + restore drills.
33. Full agent suite (30+) + hybrid search + rerank + EEAT.
34. Billing + metering + prompt versioning/A/B + eval harness.
35. SSO/SCIM + audit UI.
36. Export suite + images + public API/webhooks + white-label.
37. **GA hardened release** — final production checklist fully signed off.

Each step ends with a demoable artifact and updated docs; nothing is "done"
until tests + docs + AC are met.
