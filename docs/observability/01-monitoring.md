# 24. Monitoring Stack

> Deliverable #24. OpenTelemetry + Prometheus + Grafana + Loki + alerts + SLOs.

## 24.1 Telemetry pipeline

```mermaid
flowchart LR
  APP[App instrumentation<br/>OTel SDK] --> COLL[OTel Collector]
  COLL -->|OTLP traces| TR[Tempo / Jaeger]
  COLL -->|OTLP metrics| PROM[Prometheus]
  COLL -->|OTLP logs| LOKI[Loki]
  PROM --> GRAF[Grafana]
  LOKI --> GRAF
  TR --> GRAF
  PROM --> AM[Alertmanager] --> SL[Slack / PagerDuty]
  APP -->|/metrics scrape| PROM
  APP -->|Pino JSON stdout| PLO[Promtail] --> LOKI
```

Logs flow as structured JSON on stdout → Promtail → Loki. Traces/metrics via
OTLP to the Collector. Grafana is the single pane.

## 24.2 OpenTelemetry instrumentation

- **Auto-instrumentation**: HTTP, Express, NestJS, ioredis, undici/fetch, pg/prisma.
- **Custom spans** around high-value operations:

```ts
// usage: tracer.startActiveSpan('agent.run', { attributes }, (span) => ...)
const span = tracer.startSpan(`agent.${name}.run`);
span.setAttributes({
  'agent.name': name, 'agent.phase': phase, 'tenant.id': ctx.tenantId,
  'llm.provider': provider, 'llm.model': model, 'gen.correlation_id': ctx.correlationId,
});
// ... work ...
span.setAttribute('llm.tokens.prompt', tokensPrompt)
    .setAttribute('llm.cost.usd', costUsd)
    .setAttribute('agent.confidence', confidence);
span.end();
```

- Trace context propagates across the API → worker → LLM call boundary via W3C
  TraceContext headers, so one article generation is one distributed trace.

## 24.3 Prometheus metrics

**USE** (infrastructure) + **RED** (services) + **business**:

| Metric | Type | Labels |
|--------|------|--------|
| `http_requests_total` | counter | method, route, status |
| `http_request_duration_seconds` | histogram | method, route |
| `http_in_flight_requests` | gauge | |
| `bullmq_active_jobs` / `bullmq_waiting_jobs` / `bullmq_failed_jobs_total` | gauge/counter | queue |
| `llm_calls_total` | counter | provider, model, status |
| `llm_tokens_total` | counter | provider, model, kind(prompt/completion) |
| `llm_cost_usd_total` | counter | provider, model |
| `llm_call_duration_seconds` | histogram | provider, model |
| `agent_runs_total` / `agent_duration_seconds` / `agent_confidence` | counter/hist/gauge | agent_name, phase |
| `articles_generated_total` | counter | tenant, status |
| `quality_score` | histogram | tenant |
| `db_query_duration_seconds` | histogram | operation |
| `cache_hits_total` / `cache_misses_total` | counter | namespace |
| `circuit_breaker_state` | gauge | provider |

Custom metrics via `prom-client`; `/metrics` endpoint scraped by Prometheus.

## 24.4 Grafana dashboards

1. **Overview** — RPS, p95 latency, error rate, active users, articles/day, cost/day.
2. **API RED** — per-route rate/errors/duration; status distribution.
3. **Agents** — per-agent count, duration, confidence, failure rate.
4. **LLM** — calls/tokens/cost by provider+model; provider error rate; circuit state.
5. **RAG** — retrieval latency, recall@k, rerank latency, cache hit rate.
6. **Queues** — depth, throughput, age, DLQ, retries.
7. **DB** — query duration, connections, replication lag, slow queries.
8. **Cost** — cost-per-article, cost-per-tenant, token efficiency.
9. **Infra (USE)** — CPU/mem/disk/net per service, pod restarts.

## 24.5 Loki logs

- Structured Pino JSON with `requestId`, `tenantId`, `userId`, `correlationId`.
- LogQL for queries, e.g. `{service="api"} |= "error" | json | line_format "{{.err.message}}"`.
- Traces ↔ logs linked via `trace_id` label (Grafana "logs for this trace").

## 24.6 Alerting

| Alert | Condition | Severity |
|-------|-----------|----------|
| API error rate high | `rate(http_requests_total{status=~"5.."}[5m]) / rate(http_requests_total[5m]) > 0.02` | page |
| p95 latency SLO burn | `histogram_quantile(0.95, ...) > 800ms for 10m` | page |
| Queue DLQ depth | `bullmq_dlq_depth > 0` | page |
| Queue oldest waiting | `bullmq_oldest_waiting_seconds > 300` | warn |
| LLM provider down | `up{job="llm"} == 0 or circuit_open == 1` | page |
| Pod crash-looping | `kube_pod_container_status_restarts_total > 5` | warn |
| DB connections high | `pg_connections / pg_max_connections > 0.8` | warn |
| Cost anomaly | `increase(llm_cost_usd_total[1h]) > tenant_budget*1.5` | warn |

Alertmanager routes to Slack (#alerts) + PagerDuty for `page` sev; grouping,
inhibition, and silences for maintenance windows.

## 24.7 Health checks

- `/health` (liveness): process alive, returns 200 trivially.
- `/ready` (readiness): pings DB (`SELECT 1`), Redis (`PING`), Qdrant; returns
  200 only when dependencies reachable so the LB stops routing during outages.
- `/metrics`: Prometheus scrape (internal only).

## 24.8 SLOs & error budgets

| Service | SLI | SLO Target | Window |
|---------|-----|-----------|--------|
| API availability | `1 - 5xx_rate` | 99.9% | 30d |
| API latency | `p95 < 800ms` (sync) | 99% | 30d |
| Generation success | `completed / started` | 99% | 30d |
| Generation p95 | `< 180s` | 95% | 30d |

Error budget = `1 − SLO`. Burn-rate alerts (multi-window: 1h/5m fast, 6h/30m
slow) trigger before exhaustion, gating risky deploys when budget is low.
