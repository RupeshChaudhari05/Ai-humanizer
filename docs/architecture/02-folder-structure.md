# 2. Complete Folder Structure

> Deliverable #2. Full annotated monorepo tree with explanations.

```
ai-writing-platform/
├── apps/
│   ├── api/                          # NestJS backend (TypeScript)
│   │   ├── src/
│   │   │   ├── main.ts               # Bootstrap (NestFactory, helmet, pipes, swagger)
│   │   │   ├── app.module.ts         # Root module wiring
│   │   │   ├── config/               # Typed config (env, llm, db)
│   │   │   ├── common/               # Cross-cutting concerns
│   │   │   │   ├── guards/           # JwtAuthGuard, ScopeGuard, TenantGuard, ApiKeyGuard
│   │   │   │   ├── filters/          # HttpExceptionFilter (RFC7807 envelope)
│   │   │   │   ├── pipes/            # ZodValidationPipe
│   │   │   │   ├── interceptors/     # LoggingInterceptor, CacheInterceptor, TimeoutInterceptor
│   │   │   │   ├── decorators/       # @CurrentUser, @Tenant, @Scopes, @Public
│   │   │   │   ├── middleware/       # TenantResolver, RequestId, RateLimit
│   │   │   │   └── utils/            # hash, slug, crypto, retry, circuit-breaker
│   │   │   ├── modules/              # Domain modules (Clean Architecture inside)
│   │   │   │   ├── auth/             # login, register, oauth, refresh, mfa
│   │   │   │   ├── users/
│   │   │   │   ├── organizations/
│   │   │   │   ├── projects/
│   │   │   │   ├── articles/         # CRUD, generate, regenerate, versions
│   │   │   │   ├── prompts/          # prompt + version CRUD
│   │   │   │   ├── knowledge/        # documents, chunks, search
│   │   │   │   ├── media/            # upload to MinIO
│   │   │   │   ├── billing/          # subscriptions
│   │   │   │   ├── audit/
│   │   │   │   └── analytics/
│   │   │   ├── agents/               # Multi-agent subsystem
│   │   │   │   ├── base/             # AgentBase<TIn,TOut>, contracts
│   │   │   │   ├── registry/         # AgentRegistry (DI lookup)
│   │   │   │   ├── orchestrator/     # Planner + executor + DAG
│   │   │   │   └── specialized/      # 30+ concrete agents
│   │   │   ├── llm/                  # Provider abstraction + failover
│   │   │   │   ├── interfaces/
│   │   │   │   └── providers/        # openai, anthropic, gemini, openrouter, deepseek, ollama
│   │   │   ├── rag/                  # RAG pipeline
│   │   │   │   ├── embeddings/
│   │   │   │   ├── vector-db/        # Qdrant client
│   │   │   │   ├── retriever/        # hybrid search + rerank + compress
│   │   │   │   ├── chunking/
│   │   │   │   └── reranker/
│   │   │   ├── quality/              # Quality scoring engine
│   │   │   ├── seo/                  # SEO engine
│   │   │   ├── editorial/            # Rule engine + style profiles
│   │   │   ├── queue/                # BullMQ producers + workers
│   │   │   ├── cache/                # Redis CacheService
│   │   │   ├── realtime/             # Socket.IO gateway
│   │   │   └── health/               # /health, /ready, /metrics
│   │   ├── prisma/
│   │   │   ├── schema.prisma
│   │   │   ├── migrations/
│   │   │   └── seed.ts
│   │   ├── test/                     # e2e (Supertest)
│   │   ├── .env.example
│   │   ├── Dockerfile
│   │   ├── nest-cli.json
│   │   ├── package.json
│   │   ├── tsconfig.json
│   │   └── vitest.config.ts
│   └── web/                          # React + Vite + Tailwind + ShadCN
│       ├── src/
│       │   ├── main.tsx
│       │   ├── App.tsx
│       │   ├── components/ui/        # ShadCN primitives
│       │   ├── pages/                # Dashboard, Articles, Editor, Admin...
│       │   ├── routes/               # React Router
│       │   ├── hooks/                # useAuth, useArticle, useGenerationStream
│       │   ├── store/                # Zustand / Redux
│       │   ├── lib/                  # api client, axios, utils
│       │   ├── types/
│       │   └── assets/
│       ├── public/
│       ├── Dockerfile
│       ├── index.html
│       ├── vite.config.ts
│       ├── tailwind.config.ts
│       └── package.json
├── packages/
│   └── shared/                       # @aiwp/shared — types + Zod schemas + constants
│       ├── src/
│       │   ├── types/
│       │   ├── schemas/
│       │   ├── constants/
│       │   └── index.ts
│       └── package.json
├── deploy/
│   ├── docker/
│   │   ├── docker-compose.yml        # local dev stack
│   │   ├── docker-compose.prod.yml
│   │   └── volumes/                  # gitignored
│   ├── kubernetes/
│   │   ├── base/                     # kustomize base
│   │   └── overlays/{dev,staging,prod}
│   ├── monitoring/                   # Prometheus, Grafana dashboards, Loki, alerts
│   └── nginx/                        # nginx.conf, ingress templates
├── .github/
│   └── workflows/
│       ├── ci.yml                    # lint, typecheck, test, build
│       └── deploy.yml                # build image → registry → k8s
├── docs/                             # this implementation guide (40 sections)
│   ├── architecture/
│   ├── agents/
│   ├── rag/
│   ├── quality/
│   ├── seo/
│   ├── editorial/
│   ├── database/
│   ├── api/
│   ├── security/
│   ├── infra/
│   ├── observability/
│   └── roadmap/
├── scripts/                          # ops utilities (backup, restore, reindex)
├── package.json                      # workspace root
├── turbo.json                        # turborepo pipeline
├── tsconfig.base.json
├── .prettierrc
├── .gitignore
├── .nvmrc
└── README.md
```

## 2.1 Inside a NestJS Module — Clean Architecture Layout

Each domain module (`articles`, `projects`, ...) follows the same internal
structure so the codebase is predictable:

```
modules/articles/
├── articles.module.ts            # @Module wiring (DI)
├── presentation/
│   ├── articles.controller.ts    # HTTP routes
│   └── dto/                      # request/response DTOs + Zod schemas
├── application/
│   ├── commands/                 # write-side (CreateArticle, GenerateArticle...)
│   ├── queries/                  # read-side (ListArticles, GetArticle...)
│   ├── event-handlers/           # reacts to domain events
│   └── articles.service.ts       # application service facade
├── domain/
│   ├── article.entity.ts         # domain entity + invariants
│   ├── article.repository.ts     # repository interface (port)
│   ├── events/                   # ArticlePublished, ArticleGenerated...
│   └── value-objects/            # Slug, WordCount, Status
└── infrastructure/
    └── prisma-article.repository.ts  # adapter implementing the port
```

## 2.2 Why this layout

- **Predictability**: every module looks the same → onboarding is fast.
- **Dependency rule**: `presentation`/`application` depend on `domain`; `domain`
  depends on nothing. `infrastructure` implements `domain` ports. Inverted via DI.
- **Testability**: domain has zero framework imports → pure unit tests.
- **Extractability**: a module is a ready microservice candidate (bounded context).
