# 37 & 38. AI Model Selection & Future Agent Expansion

## 37. AI Model Selection Strategy

> Deliverable #37. Match model capability & cost to each task.

### 37.1 Decision criteria

| Criterion | Why it matters |
|-----------|----------------|
| Quality on task | writing/reasoning vs. classification |
| Cost / 1M tokens | dominant variable cost |
| Latency | UX for streaming/interactive |
| Context window | long RAG contexts, full-article editing |
| Structured output | JSON mode / tool use for schema-bound agents |
| Privacy/licensing | on-prem requirement → Ollama |
| Reliability/uptime | failover chain depth |
| Rate limits | provider TPM/RPM headroom |

### 37.2 Routing matrix (agent → recommended model)

| Agent / task | Tier | Primary | Fallback |
|--------------|------|---------|----------|
| Topic / Intent / Audience / Keyword / SERP / Competitor (research) | economy | GPT-4o-mini / Haiku / DeepSeek-V3 | Gemini Flash |
| Fact Verification / Knowledge Retrieval | economy | GPT-4o-mini | Haiku |
| Outline / Title / Headline | balanced | Claude Sonnet | GPT-4o |
| Introduction / Body / Example / Storytelling / Technical | balanced→premium | Claude Sonnet (premium: Opus/GPT-4o) | Gemini Pro |
| Style / Tone / Vocab / Sentence / Transition / Readability | economy→balanced | Haiku / GPT-4o-mini | Sonnet |
| Grammar | economy | GPT-4o-mini / Ollama | Haiku |
| SEO / Schema / FAQ / Links / Meta | balanced | Sonnet | GPT-4o |
| Image Prompt / Alt | economy | Haiku | GPT-4o-mini |
| QA / Quality Scoring / Final Editor (reasoning) | premium | GPT-4o / Opus | Sonnet |
| Embeddings | — | text-embedding-3-large / bge-m3 (self-host) | jina-v3 |
| Reranking | — | bge-reranker-v2-m3 (Ollama) / Cohere | — |

### 37.3 Failover chains

Each model config (`llmConfigSchema.failover`) lists alternates; the LLM
gateway tries primary → fallbacks with a per-provider circuit breaker. Tier is
decoupled from provider so the same tier can be served by any provider.

### 37.4 KPIs

- `quality_per_dollar` (quality score ÷ cost) per agent & model.
- p95 latency per agent.
- provider error rate & circuit-open time.
Quarterly review re-ranks the routing matrix; new models slotted in via config
(no code change) since routing is data-driven.

---

## 38. Future AI Agent Expansion

> Deliverable #38. Planned agents & the plug-in process.

### 38.1 Roadmap of new agents

| Agent | Purpose | Phase |
|-------|---------|-------|
| **Author Voice / Persona** | mimic a specific writer's voice from samples | P2 |
| **Personalization** | adapt to reader segment / account | P2 |
| **Accessibility (WCAG)** | ensure content meets AA (alt, headings, readability) | P2 |
| **Translation / Localization** | multilingual variants | P4 |
| **Compliance / Legal** | regulatory disclaimers & checks (HIPAA/FCRA…) | P3 |
| **Plagiarism** | external originality scan integration | P2 |
| **Image Generation** | produce hero/inline images | P4 |
| **Video Script** | derive short-form video script | P4 |
| **Newsletter Optimizer** | subject lines, preview text, segmentation | P4 |
| **Trend Detection** | refresh suggestions from SERP/news signals | P4 |
| **Content Refresh** | detect decay & propose updates to old articles | P4 |
| **Internal Link Graph** | site-wide linking optimization | P3 |

### 38.2 How to add a new agent

1. **Define contract**: `inputSchema` + `outputSchema` (Zod) in the agent file.
2. **Implement** `AgentBase` subclass with `phase`, `modelTier`, `execute`.
3. **Prompt**: create `prompts` + a `prompt_versions` default (or a built-in).
4. **Register** in `AgentsModule` providers + the `'AGENTS'` factory array.
5. **(Optional) declare capability** (`inputs/outputs/dependsOn`) so the
   orchestrator plans it.
6. **Tests**: unit (mocked LLM) + golden output + eval-harness entry.
7. **Feature flag**: ship behind a flag until evaluated.

No orchestrator changes are needed — it discovers agents via the registry and
the capability metadata. This is the core extensibility guarantee.

```ts
// example: adding TrendDetectionAgent
@Injectable()
export class TrendDetectionAgent extends AgentBase<...> {
  readonly name = 'TrendDetection';
  readonly phase = 'research';
  readonly modelTier = 'economy';
  readonly inputSchema = ...; readonly outputSchema = ...;
  protected async execute(input, ctx) { /* ... */ }
}
// register in AgentsModule providers + factory inject array → done.
```
