# 8. Agent Communication Flow

> Deliverable #8. How the orchestrator coordinates agents — planning, ordering,
> parallelism, fallback, confidence gating, cost control, events.

## 8.1 Orchestrator responsibilities

1. **Plan**: from the request (article type, profile, model tier) build a DAG of
   agents (capabilities + dependencies).
2. **Schedule**: run phases in order; within a phase, run independent agents in
   parallel up to a concurrency budget.
3. **Gate**: after each agent, check `confidence ≥ minConfidence`; if not, retry
   with a stronger model or fallback provider.
4. **Budget**: track tokens & cost against the per-article budget; skip optional
   agents if budget pressure.
5. **Observe**: emit events; persist `agent_logs`; update `generation_jobs.progress`.
6. **Recover**: on unrecoverable agent failure, decide partial-success vs. abort.

## 8.2 Shared blackboard pattern

Agents communicate via a **typed blackboard** — a mutable context object that
agents read from and write to. This decouples agents from each other (no direct
calls) and lets the orchestrator reorder/optimize.

```ts
interface ArticleBlackboard {
  topic: string;
  intent?: { type: string; confidence: number };
  audience?: AudienceProfile;
  keywords?: { primary: string; secondary: string[]; lsi: string[] };
  outline?: OutlineSection[];
  title?: string;
  sections?: Array<{ heading: string; markdown: string }>;
  ragContext?: RagChunk[];
  citations?: Citation[];
  qualityReport?: QualityReport;
  seoReport?: SeoReport;
  exports?: Partial<Record<OutputFormat, string>>;
}
```

Each agent declares `inputs` (blackboard keys it reads) and `outputs` (keys it
writes). The orchestrator treats these as DAG edges.

## 8.3 Execution DAG (default article)

```mermaid
flowchart TD
  subgraph RESEARCH[Research — parallel]
    T[Topic]
    IT[Intent Detection]
    AU[Audience Analysis]
    KW[Keyword Research]
    SERP[SERP Analysis]
    COMP[Competitor Research]
    KR[Knowledge Retrieval]
    FV[Fact Verification]
  end
  RESEARCH --> PL
  subgraph PLANNING[Planning]
    OL[Outline Planner]
    TI[Title Generator]
    HO[Headline Optimizer]
  end
  PL --> DR
  subgraph DRAFTING[Drafting]
    IW[Introduction Writer]
    BW[Body Writer]
    EG[Example Generator]
    ST[Storytelling]
    TE[Technical Explanation]
  end
  DR --> REF
  subgraph REFINEMENT[Refinement — parallel]
    SE[Style Editor]
    TO[Tone Optimizer]
    VO[Vocabulary Optimizer]
    SV[Sentence Variation]
    TR[Transition Improvement]
    RD[Readability]
    GR[Grammar]
  end
  REF --> SEO
  subgraph SEO[SEO]
    SX[SEO + Schema + FAQ + Links + Images + Meta]
  end
  SEO --> EXP
  subgraph EXPORT[Export — parallel]
    HT[HTML]
    MD[Markdown]
    DX[DOCX]
    PX[PDF]
  end
  EXP --> QA[QA + Quality Scoring + Final Editor]
  QA --> DONE([Persisted Article])
```

## 8.4 Scheduling algorithm (sketch)

```ts
async run(input: GenerateArticleInput, ctx: AgentContext): Promise<ArticleBlackboard> {
  const bb: ArticleBlackboard = { topic: input.topic };
  const plan = this.planner.build(input);             // ordered phases
  const budget = new TokenBudget(input.modelTier);    // per-article cap

  for (const phase of plan.phases) {
    const runnable = topologicalBatch(phase.agents, bb); // respects dependsOn + inputs available
    await pMap(runnable, (agent) => this.runAgent(agent, bb, ctx, budget), { concurrency: 4 });
    this.events.emit('orchestrator.phase.done', { phase, jobId: ctx.articleId });
    this.progress(ctx, phase);
  }
  return bb;
}

private async runAgent(agent, bb, ctx, budget) {
  if (agent.optional && budget.exhausted()) { this.skip(agent); return; }
  const input = projectInputs(bb, agent.capability.inputs);
  try {
    const res = await agent.run(input, ctx);
    if (res.success && res.confidence >= agent.minConfidence) {
      mergeOutputs(bb, agent.capability.outputs, res.output);
      budget.debit(res.tokensUsed);
      return;
    }
    // low confidence → retry once on a stronger tier
    const stronger = await agent.run(input, { ...ctx, forceTier: 'premium' });
    mergeOutputs(bb, agent.capability.outputs, stronger.output);
  } catch (e) {
    if (agent.optional) { this.skip(agent); return; }
    throw e; // required agent failed → orchestrator decides abort/partial
  }
}
```

## 8.5 Confidence gating

- Each agent returns `confidence ∈ [0,1]` (LLM self-score + heuristic).
- Below `minConfidence` → retry with a higher `modelTier` (e.g., balanced → premium).
- If still below threshold after one upgrade: accept if ≥ hard floor (0.5),
  else mark `PARTIAL` and surface to QA agent for repair.

## 8.6 Fallback & retry strategy

| Layer | Strategy |
|-------|----------|
| LLM call | timeout → exponential backoff + jitter (1s,2s,4s) up to 3 attempts |
| Provider | failover chain: `primary → fallback[0] → fallback[1]` (circuit breaker per provider) |
| Agent | up to `maxRetries` with stronger tier |
| Orchestrator | optional agents skipped on failure; required agents → `GenerationJobStatus.FAILED` or `PARTIAL` |
| Queue | DLQ + alert after `maxAttempts` |

## 8.7 Cost optimization

- **Model routing**: research/fact → economy (Haiku/GPT-4o-mini/DeepSeek);
  creative writing → premium (Sonnet/GPT-4o/Gemini Pro).
- **Caching**: identical `(agent, inputHash)` within TTL → reuse prior output
  (stored in Redis keyed by hash). Huge savings across regenerations.
- **Prompt caching**: provider-level prompt cache for system prompts.
- **Token budget**: per-article cap; orchestrator drops optional agents as the
  budget approaches the limit.
- **Batching**: embeddings via batch APIs; non-urgent analytics via nightly batch.
- **Self-hosted**: Ollama for low-stakes agents (e.g., grammar) on spot workers.

## 8.8 Events

The orchestrator publishes lifecycle events consumed by realtime + audit:

```
orchestrator.job.started      { jobId, articleId, plan }
orchestrator.phase.started    { phase }
orchestrator.phase.done       { phase, durations }
orchestrator.agent.started    { agentName }
orchestrator.agent.completed  { agentName, confidence, costUsd }
orchestrator.agent.failed     { agentName, error }
orchestrator.job.completed    { jobId, articleId, qualityOverall, costUsd }
orchestrator.job.partial      { jobId, skipped: [...] }
```

These map 1:1 to `agent_logs` rows + Socket.IO broadcasts so the UI shows a
live timeline of the generation.
