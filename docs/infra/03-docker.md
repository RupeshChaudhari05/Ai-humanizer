# 21. Docker Architecture

> Deliverable #21. Local dev compose + production Dockerfiles.

## 21.1 Service topology

```mermaid
flowchart TB
  subgraph Net["docker network: aiwp"]
    API[api:4000]
    WEB[web:5173 dev / nginx:80 prod]
    DB[(mysql:3306)]
    RDS[(redis:6379)]
    QDR[(qdrant:6333)]
    MLI[(meilisearch:7700)]
    MIN[(minio:9000 + console:9001)]
  end
  HOST[Host browser] --> WEB
  HOST --> API
  API --> DB & RDS & QDR & MLI & MIN
```

All services share the `aiwp` bridge network; only API + Web ports are
published to the host.

## 21.2 `deploy/docker/docker-compose.yml` (dev)

- `mysql:8.0` — volume `mysql-data`, healthcheck, init scripts.
- `redis:7-alpine` — AOF on, volume `redis-data`.
- `qdrant/qdrant:v1.x` — volume `qdrant-data`, ports 6333/6334.
- `getmeili/meilisearch:v1.x` — `MEILI_MASTER_KEY`, volume `meili-data`.
- `minio/minio` — volumes, console on 9001, create bucket via init.
- `api` — built from `apps/api/Dockerfile` (dev target with ts-node watch or
  bind mount + `nest start --watch`).
- `web` — Vite dev server with HMR, bind-mounted source.

Healthchecks gate startup order: `api` depends on `mysql/redis/qdrant` being
healthy; `web` depends on `api`.

## 21.3 Multi-stage API Dockerfile (prod)

Principles: build artifacts in a full Node image; copy only `dist` + prod
`node_modules` into a distroless/alpine runtime; run as non-root; expose health.

```dockerfile
# apps/api/Dockerfile
FROM node:20-bookworm-slim AS deps
WORKDIR /app
COPY package*.json ./
RUN npm ci --omit=dev=false

FROM node:20-bookworm-slim AS build
WORKDIR /app
COPY --from=deps /app/node_modules ./node_modules
COPY . .
RUN npx prisma generate && npm run build

FROM node:20-bookworm-slim AS prod-deps
WORKDIR /app
COPY package*.json ./
RUN npm ci --omit=dev

FROM gcr.io/distroless/nodejs20-debian12 AS runtime
WORKDIR /app
ENV NODE_ENV=production
COPY --from=prod-deps /app/node_modules ./node_modules
COPY --from=build /app/dist ./dist
COPY --from=build /app/prisma ./prisma
USER nonroot
EXPOSE 4000
HEALTHCHECK --interval=30s --timeout=3s CMD ["/nodejs/bin/node","-e","fetch('http://localhost:4000/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"]
CMD ["dist/main.js"]
```

## 21.4 Web Dockerfile (prod → nginx)

```dockerfile
FROM node:20-alpine AS build
WORKDIR /app
COPY . .
RUN npm ci && npm run build

FROM nginx:1.27-alpine AS runtime
COPY --from=build /app/dist /usr/share/nginx/html
COPY nginx.conf /etc/nginx/conf.d/default.conf
EXPOSE 80
HEALTHCHECK CMD wget -qO- http://localhost/ || exit 1
```

`nginx.conf` serves the SPA + proxies `/api` and `/socket.io` to the API.

## 21.5 Volumes & persistence

| Volume | Service | Purpose |
|--------|---------|---------|
| `mysql-data` | mysql | DB files |
| `redis-data` | redis | AOF/RDB |
| `qdrant-data` | qdrant | vectors + payload |
| `meili-data` | meilisearch | index |
| `minio-data` | minio | objects |

Production: these map to persistent cloud volumes / object storage (MinIO → S3).

## 21.6 Configuration & secrets

- Dev: `.env` injected via `env_file:` in compose.
- Prod: secrets via K8s Secrets (or external-secrets), never baked into images.
- Images are generic — same image runs in any env via env vars.

## 21.7 Healthchecks

Every container exposes `/health` (liveness) and the API exposes `/ready`
(readiness — checks DB + Redis connectivity). Compose `depends_on` uses
`condition: service_healthy` for correct boot order.
