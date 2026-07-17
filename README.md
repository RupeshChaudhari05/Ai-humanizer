# 🚀 Enterprise AI Writing Platform

A production-ready, multi-agent AI writing platform that generates extremely
high-quality, original, factually accurate, SEO-optimized articles. Built with a
multi-agent architecture (30+ specialized agents), RAG, a weighted quality
engine, an SEO engine, and a configurable editorial rule engine.

> **Goal:** produce publish-ready articles that sound like an experienced human
> writer — not to bypass AI detectors, but to provide genuine value.

---

## ✨ Features

- **30+ specialized AI agents** orchestrated by a planning + execution engine
- **RAG pipeline** with hybrid search, reranking, and source attribution (Qdrant)
- **Multi-provider LLM support** (OpenAI, Anthropic, Gemini, OpenRouter, DeepSeek, Ollama) with automatic failover & circuit breakers
- **Weighted quality engine** (18+ metrics incl. EEAT, readability, originality)
- **SEO engine** (JSON-LD, OpenGraph, Twitter cards, keyword clusters, LSI)
- **Editorial rule engine** with configurable, severity-tagged rules
- **Writing style profiles** (Technical, B2B Marketing, Casual, Editorial)
- **Real-time generation progress** via WebSocket
- **Multi-tenant** with RBAC, tenant isolation, per-tenant quotas
- **Async job pipeline** via BullMQ with retries, DLQ, idempotency
- **Observability**: OpenTelemetry, Prometheus, Grafana, Loki
- **Production infra**: Docker, Kubernetes (HPA/KEDA), GitHub Actions CI/CD

---

## 🏗️ Tech Stack

| Layer | Technology |
|-------|-----------|
| Backend | Node.js, NestJS, TypeScript |
| Frontend | React, Vite, Tailwind CSS, ShadCN UI |
| Database | MySQL 8 + Prisma ORM |
| Cache / Queue | Redis + BullMQ |
| Realtime | Socket.IO |
| Object Storage | MinIO (S3) |
| Search | Meilisearch |
| Vector DB | Qdrant |
| LLM Providers | OpenAI, Anthropic, Gemini, OpenRouter, DeepSeek, Ollama |
| Container | Docker |
| Orchestration | Kubernetes |
| CI/CD | GitHub Actions |
| Monitoring | Prometheus, Grafana, Loki, OpenTelemetry |
| Validation | Zod |
| Testing | Vitest, Playwright, Supertest |

---

## 📦 Project Structure

```
ai-writing-platform/
├── apps/
│   ├── api/              # NestJS backend (agents, RAG, modules)
│   └── web/              # React + Vite frontend
├── packages/
│   └── shared/           # Shared types, Zod schemas, constants
├── deploy/
│   ├── docker/           # docker-compose for local dev
│   ├── kubernetes/       # K8s manifests (base + overlays)
│   ├── monitoring/       # Prometheus, Grafana, alerts
│   └── nginx/            # Reverse proxy config
├── docs/                 # 33-file implementation guide (40 deliverables)
├── .github/workflows/    # CI & CD pipelines
└── package.json          # Monorepo workspace root
```

---

## 🚀 Quick Start

### Prerequisites
- Node.js ≥ 20.10
- Docker & Docker Compose
- npm 10+

### 1. Clone & install
```bash
git clone <repo-url> ai-writing-platform
cd ai-writing-platform
npm install
```

### 2. Start infrastructure (MySQL, Redis, Qdrant, Meilisearch, MinIO)
```bash
npm run docker:up
```

### 3. Configure environment
```bash
cp apps/api/.env.example apps/api/.env
# Edit .env — at minimum set OPENAI_API_KEY
```

### 4. Run database migrations & seed
```bash
npm run prisma:generate
npm run prisma:migrate
npm run prisma:seed
```
Seed creates a demo workspace:
- **Login:** `admin@demo.com`
- **Password:** `Admin@12345`

### 5. Start the app
```bash
npm run dev          # starts API (4000) + Web (5173)
```

- **Frontend:** http://localhost:5173
- **API:** http://localhost:4000/api/v1
- **Swagger:** http://localhost:4000/api/v1/docs
- **Health:** http://localhost:4000/api/v1/health

---

## 🔑 Default Credentials

| Service | URL | Credentials |
|---------|-----|------------|
| App login | http://localhost:5173/login | admin@demo.com / Admin@12345 |
| MinIO Console | http://localhost:9001 | minioadmin / minioadmin |
| Meilisearch | http://localhost:7700 | (master key in .env) |
| Qdrant Dashboard | http://localhost:6333/dashboard | — |

---

## 🧠 How Article Generation Works

```
User request → API creates Article + GenerationJob → BullMQ queue
                                                         ↓
                                              Orchestrator builds DAG
                                                         ↓
  ┌──────────────────────────────────────────────────────────────┐
  │ research     → planning    → drafting   → refinement         │
  │ (Topic,      → (Outline,  → (Intro,    → (Style, Tone,       │
  │  Keyword,    →  Title,    →  Body,     →  Grammar, Read.)    │
  │  SERP, ...)  →  Headline) →  Story)                          │
  └──────────────────────────────────────────────────────────────┘
                                                         ↓
                                          seo → export → qa
                                                         ↓
                                        Persist + notify via WS
```

Each agent declares an input/output contract (Zod-validated), runs with retries
+ fallback models, logs to `agent_logs`, and writes to a shared blackboard.
The orchestrator runs independent agents in parallel and gates on confidence
thresholds. Progress streams to the UI via Socket.IO.

📖 See the [Agent Architecture doc](docs/agents/01-agent-architecture.md) and
[Communication Flow doc](docs/agents/02-communication-flow.md).

---

## 📚 Documentation

The complete implementation guide lives in [`docs/`](docs/README.md) — 33 files
covering all 40 deliverables (architecture, agents, RAG, quality/SEO/editorial
engines, API spec, security, infra, observability, roadmap).

---

## 🧪 Testing

```bash
npm run test           # unit + integration (Vitest)
npm run test:e2e       # e2e (Supertest / Playwright)
npm run typecheck      # TypeScript checking
```

---

## 🐳 Production Deployment

### Docker
```bash
docker compose -f deploy/docker/docker-compose.yml up -d
```

### Kubernetes
```bash
kubectl apply -k deploy/kubernetes/overlays/prod
```

See [`docs/infra/04-kubernetes.md`](docs/infra/04-kubernetes.md) for HPA/KEDA,
ingress, TLS, and canary details.

---

## 🔒 Security Highlights

- JWT access (15min) + rotating refresh tokens with reuse detection
- Per-tenant row-level isolation enforced in repositories
- AES-256-GCM envelope encryption for secrets
- Rate limiting (per IP/user/tenant) via Redis token bucket
- Prompt injection defenses + output validation
- RBAC with 9 roles and scoped permissions
- Tamper-evident hash-chained audit logs

📖 See [Security Architecture](docs/security/01-security-and-rbac.md).

---

## 📄 License

UNLICENSED — proprietary.
