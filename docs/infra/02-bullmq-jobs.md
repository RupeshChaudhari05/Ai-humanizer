# 20. BullMQ Job Design

> Deliverable #20. Queues, lifecycle, retries, idempotency, progress, long-running jobs.

## 20.1 Queues

| Queue | Producer | Worker | Purpose |
|-------|----------|--------|---------|
| `article-generation` | Articles controller | Generation worker | Run orchestrator per article |
| `embedding-sync` | Knowledge module | Embedding worker | Chunk+embed docs into Qdrant |
| `media-processing` | Media upload | Media worker | Resize/transcode/derive alt |
| `export` | Export endpoint | Export worker | DOCX/PDF/email/social versions |
| `notification` | Various | Notification worker | In-app + email + webhook |
| `analytics-aggregation` | CronJob | Analytics worker | Roll up usage/cost KPIs |

Each queue = one Redis-backed BullMQ Queue, with its own concurrency setting
(`QUEUE_CONCURRENCY_*`).

## 20.2 Job lifecycle

```mermaid
stateDiagram-v2
    [*] --> WAITING: producer.add()
    WAITING --> ACTIVE: worker.next()
    ACTIVE --> COMPLETED: success → result
    ACTIVE --> FAILED: error (attempt < max)
    ACTIVE --> DELAYED: scheduled retry (backoff)
    DELAYED --> WAITING: timer
    FAILED --> WAITING: retry attempt
    FAILED --> DLQ: attempts exhausted
    COMPLETED --> [*]
    WAITING --> PAUSED: throttling
    PAUSED --> WAITING: resume
```

## 20.3 Retry strategy

- `attempts`: 3 default (configurable per job type).
- `backoff`: exponential `{ type: 'exponential', delay: 2000 }` **+ jitter**
  (worker adds `±25%` to avoid synchronized retries hitting a recovering provider).
- Non-retryable errors (e.g., validation) throw a `NonRetryableError` marked
  `attemptsMade = attempts` so BullMQ won't retry.

## 20.4 Dead-letter queue

When a job exhausts attempts, a `failed` event handler:
1. Moves a copy to a `<queue>:dlq` queue with full context.
2. Writes a `queue_jobs` row (`state=FAILED`, `error`).
3. Emits an alert (Prometheus counter + Alertmanager).

Operators can replay from the DLQ UI/admin after a fix.

## 20.5 Idempotency

- `jobId = sha256(tenantId + idempotencyKey + payload)` — BullMQ dedupes by `jobId`.
- Producers also write a `generation_jobs` row with unique
  `(tenantId, idempotencyKey)` as a second layer (DB constraint).
- Workers are idempotent: re-running a completed generation updates (not
  duplicates) the article/sections/reports.

## 20.6 Priority & concurrency

- Jobs carry `priority` (`LOW/NORMAL/HIGH/CRITICAL`); BullMQ serves higher first.
- Worker concurrency per queue caps parallelism (protects LLM rate limits).
- **Per-provider rate limiting**: a token-bucket group key limits LLM calls per
  provider (e.g., OpenAI TPM/RPM) — uses BullMQ `limiter: { max, duration }`
  plus a group key.

## 20.7 Progress reporting

Workers call `await job.updateProgress({ phase, pct, detail })`; a listener
forwards to Socket.IO so the UI renders a live timeline. Phases map to the
orchestrator phases (research/planning/drafting/...).

## 20.8 Long-running jobs

Article generation spans many agents and can run minutes. To survive worker
restarts/crashes mid-job:
- Job `attempts` restarts the **orchestrator from the last checkpoint** (each
  completed agent's output is persisted to `agent_logs` + blackboard snapshot
  in Redis under `bb:{jobId}`).
- A watchdog moves stale `ACTIVE` jobs (> staleness threshold) back to
  `WAITING` via `job.retry()`.
- Each phase commits progress; partial results are usable (`GenerationJobStatus.PARTIAL`).

## 20.9 Producer + worker (TypeScript)

```ts
// queue/producers/article-generation.producer.ts
@Injectable()
export class ArticleGenerationProducer {
  constructor(@InjectQueue('article-generation') private q: Queue) {}
  async enqueue(job: { generationJobId: string; input: GenerateArticleInput; tenantId: string; userId: string }) {
    return this.q.add('generate', job, {
      jobId: hashId(job.tenantId, job.input.idempotencyKey),
      priority: priorityMap[job.input.priority],
      attempts: 3,
      backoff: { type: 'exponential', delay: 2000 },
      removeOnComplete: { age: 3600, count: 5000 },
      removeOnFail: { age: 86400 },
    });
  }
}

// queue/workers/article-generation.processor.ts
@Processor('article-generation', { concurrency: 3 })
export class ArticleGenerationProcessor extends WorkerHost {
  constructor(private readonly orchestrator: OrchestratorService,
              private readonly jobs: GenerationJobService,
              @InjectRedis() private redis: Redis) { super(); }

  async process(job: Job): Promise<void> {
    const { generationJobId, input, tenantId, userId } = job.data;
    await this.jobs.markRunning(generationJobId);
    try {
      const result = await this.orchestrator.run(input, {
        tenantId, orgId: input.organizationId, userId, articleId: input.articleId,
        projectId: input.projectId, blackboard: {}, correlationId: generationJobId,
      });
      await job.updateProgress({ phase: 'done', pct: 100 });
      await this.jobs.markCompleted(generationJobId, result.costUsd, result.tokensUsed);
    } catch (e) {
      const partial = e instanceof PartialGenerationError;
      await this.jobs.markFailed(generationJobId, e, partial);
      if (partial) return; // do not retry — partial is acceptable
      throw e; // BullMQ retries per backoff
    }
  }
}
```

## 20.10 Observability

- BullBoard UI (admin) for queue inspection/replay.
- Prometheus metrics: `bullmq_jobs_total{queue,status}`, `bullmq_job_duration_seconds`,
  `bullmq_active_jobs`, `bullmq_failed_jobs`, `bullmq_dlq_depth`.
- Alert on `dlq_depth > 0` or `oldest_waiting_seconds > threshold`.
