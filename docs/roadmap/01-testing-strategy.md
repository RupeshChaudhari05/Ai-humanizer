# 32. Testing Strategy

> Deliverable #32. Confidence through a layered, fast, deterministic test suite.

## 32.1 Testing pyramid

```mermaid
flowchart BT
  E2E[E2E — Playwright + Supertest<br/>few, slow, real stack]
  INT[Integration — Testcontainers<br/>medium, DB/Redis/Qdrant]
  UNIT[Unit — Vitest<br/>many, fast, isolated]
  UNIT --> INT --> E2E
```

- **Unit** (~70% of tests): pure domain logic, quality math, chunking, slug,
  scoring weights, Zod schemas, prompt template rendering, agent `execute`
  with a mocked `LlmGateway`.
- **Integration** (~25%): Nest modules with real MySQL/Redis/Qdrant via
  Testcontainers; Supertest against the HTTP layer; tenant isolation checks.
- **E2E** (~5%): Playwright for critical web flows (login, create article,
  generate, view); Supertest end-to-end API for the generation pipeline.

## 32.2 LLM / agent testing

LLM outputs are non-deterministic — we make them testable via:

| Technique | Use |
|-----------|-----|
| **Mock LLM provider** | inject a deterministic fake returning canned completions in CI |
| **Golden tests** | snapshot key agent outputs; review diffs on prompt PRs |
| **Contract tests** | every agent's Zod output schema validated against fixtures |
| **Eval harness** | golden dataset of inputs → scored by quality engine; gate on regression |
| **Property tests** | e.g., slug generator always `[a-z0-9-]`, unique on collision |

The eval harness runs nightly + on prompt PRs; a quality-score drop > threshold
blocks the prompt promotion.

## 32.3 Test data & factories

- Centralized factories (`test/factories`) build valid entities with sensible
  defaults; tests override only what matters (`buildArticle({ status: 'PUBLISHED' })`).
- Each integration test owns its tenant; cleanup via transaction rollback or
  ephemeral Testcontainers.

## 32.4 Coverage & gates

- **Vitest coverage** thresholds: lines/functions/statements 80%, branches 75%.
- Coverage gate fails CI below threshold; PRs can't merge.
- Critical modules (auth, tenant scoping, quality engine) targeted at 90%+.

## 32.5 CI integration

- Unit + integration on every PR; e2e on `main` + release tags.
- Parallelized across shards; failed test artifacts (logs/screenshots) uploaded.
- Flaky-test quarantine + weekly retry to keep suites green.

## 32.6 Samples

```ts
// unit — quality math
describe('overall quality score', () => {
  it('weights metrics by confidence', () => {
    const r = computeOverall({ readability: { score: 80, confidence: 1 }, /*...*/ });
    expect(r.score).toBeCloseTo(84.2, 1);
    expect(r.confidence).toBeGreaterThan(0.8);
  });
});

// integration — tenant isolation
it('never returns another tenant article', async () => {
  await createArticle({ tenantId: TENANT_A });
  const res = await request(app).get('/api/v1/articles').set(authFor(TENANT_B));
  expect(res.body.items).toHaveLength(0);
});
```

## 32.7 Load / performance / chaos

- **k6** load tests in staging: API RPS, generation concurrency; capture p95/cost.
- **k6** soak tests reveal leaks (memory, connections).
- Chaos (Chaos Mesh) as described in DR doc.
