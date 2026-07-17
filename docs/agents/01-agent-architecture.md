# 7. Agent Architecture

> Deliverable #7. Design of the multi-agent subsystem — base contract, lifecycle,
> registry, and phase grouping.

## 7.1 Goals

- Each agent does **one thing** well with a strict input/output contract.
- Agents are **schema-validated** (Zod) on both input and output.
- Every invocation is **observable**: tokens, cost, confidence, duration, model.
- Agents are **pluggable**: adding a new agent requires zero changes to the orchestrator.
- Agents support **retries, fallback models, timeouts, cancellation**.

## 7.2 The base contract

```ts
// agents/base/agent.base.ts
import { z, ZodSchema } from 'zod';
import type { AgentContext, AgentResult } from '@aiwp/shared';

export abstract class AgentBase<TInput, TOutput> {
  abstract readonly name: string;
  abstract readonly phase: AgentPhase;
  abstract readonly description: string;
  abstract readonly inputSchema: ZodSchema<TInput>;
  abstract readonly outputSchema: ZodSchema<TOutput>;

  /** Preferred model tier; orchestrator may override. */
  readonly modelTier: 'economy' | 'balanced' | 'premium' = 'balanced';
  /** Max attempts before failing the agent. */
  readonly maxRetries = 2;
  /** Hard timeout per LLM call. */
  readonly timeoutMs = 60_000;
  /** Minimum confidence (0..1) below which the orchestrator triggers a retry/fallback. */
  readonly minConfidence = 0.7;

  constructor(protected readonly llm: LlmGateway) {}

  /** Public entry point — validates I/O, instruments, handles retries. */
  async run(rawInput: unknown, ctx: AgentContext): Promise<AgentResult<TOutput>> {
    const input = this.inputSchema.parse(rawInput); // throws ZodError → caller
    const startedAt = Date.now();
    let attempt = 0;
    let lastError: unknown;
    while (attempt <= this.maxRetries) {
      attempt++;
      try {
        const { output, usage, model, confidence, warnings } = await this.execute(input, ctx);
        const validated = this.outputSchema.parse(output);
        const result: AgentResult<TOutput> = {
          agentName: this.name,
          success: true,
          confidence,
          output: validated,
          tokensUsed: usage,
          costUsd: usage.costUsd,
          model,
          durationMs: Date.now() - startedAt,
          warnings,
          retries: attempt - 1,
        };
        await this.log(ctx, result);
        return result;
      } catch (err) {
        lastError = err;
        if (attempt <= this.maxRetries) await sleep(backoffWithJitter(attempt));
      }
    }
    const failed: AgentResult<TOutput> = {
      agentName: this.name, success: false, confidence: 0, output: null as never,
      tokensUsed: { prompt: 0, completion: 0 }, costUsd: 0, model: 'n/a',
      durationMs: Date.now() - startedAt, retries: attempt - 1,
      warnings: [String(lastError)],
    };
    await this.log(ctx, failed);
    throw new AgentExecutionError(this.name, lastError);
  }

  /** Subclass implements the actual work. */
  protected abstract execute(
    input: TInput,
    ctx: AgentContext,
  ): Promise<{ output: unknown; usage: TokenUsage; model: string; confidence: number; warnings?: string[] }>;

  protected async log(ctx: AgentContext, r: AgentResult): Promise<void> {
    // → AgentLogService writes to agent_logs (tenant-scoped)
  }
}
```

## 7.3 Lifecycle

```mermaid
flowchart LR
  IN([Validated Input]) --> EXEC[execute: build prompt + call LLM]
  EXEC --> PARSE[Zod parse output]
  PARSE -->|ok| SCORE[confidence ≥ min?]
  PARSE -->|fail| RETRY
  SCORE -->|yes| LOG[AgentLog] --> OUT([AgentResult])
  SCORE -->|no| RETRY[retry with fallback model]
  RETRY -->|attempts left| EXEC
  RETRY -->|exhausted| FAIL([AgentExecutionError])
```

## 7.4 Capabilities declaration

Each agent self-describes so the orchestrator can plan:

```ts
export interface AgentCapability {
  name: string;
  phase: AgentPhase;
  inputs: string[];      // names of blackboard keys it consumes
  outputs: string[];     // names it produces
  dependsOn: string[];   // agents that must run first
  canRunInParallelWith: string[];
  estimatedCostTier: 'cheap' | 'medium' | 'expensive';
  optional?: boolean;    // can be skipped on cost pressure
}
```

## 7.5 Registry & dependency injection

```ts
// agents/registry/agent.registry.ts
@Injectable()
export class AgentRegistry {
  private readonly map = new Map<string, AgentBase<unknown, unknown>>();
  constructor(refs: AgentBase<unknown, unknown>[]) {
    for (const a of refs) this.map.set(a.name, a);
  }
  get(name: string) { return this.map.get(name); }
  all() { return [...this.map.values()]; }
  byPhase(phase: AgentPhase) { return this.all().filter((a) => a.phase === phase); }
}

@Module({
  providers: [
    TopicAgent, IntentDetectionAgent, AudienceAnalysisAgent, /* ...all 30+... */,
    { provide: 'AGENTS', useFactory: (...all: AgentBase<unknown, unknown>[]) => all,
      inject: [TopicAgent, /* ... */, PdfExportAgent], },
    AgentRegistry,
  ],
  exports: [AgentRegistry],
})
export class AgentsModule {}
```

The orchestrator depends only on `AgentRegistry` — never on concrete agents.

## 7.6 Phase grouping

Agents are grouped into phases; within a phase, independent agents run in parallel.

| Phase | Agents (illustrative) |
|-------|-----------------------|
| **research** | Topic, Intent Detection, Audience Analysis, Competitor Research, Keyword Research, SERP Analysis, Research, Knowledge Retrieval, Fact Verification |
| **planning** | Outline Planner, Title Generator, Headline Optimizer |
| **drafting** | Introduction Writer, Body Writer, Example Generator, Storytelling, Technical Explanation |
| **refinement** | Style Editor, Tone Optimizer, Vocabulary Optimizer, Sentence Variation, Transition Improvement, Readability, Grammar |
| **seo** | SEO, Schema Generator, FAQ Generator, Internal Linking, External Citation, Image Prompt, Image Alt Text, Meta Generator |
| **export** | HTML Formatter, Markdown Formatter, JSON Export, DOCX Export, PDF Export |
| **qa** | Quality Assurance, Quality Scoring, Final Editor |

The orchestrator may skip optional agents (e.g., Storytelling) when the
writing profile or cost tier disables them.

## 7.7 Concrete agent example

```ts
// agents/specialized/body-writer.agent.ts
const input = z.object({
  sectionHeading: z.string(),
  sectionBrief: z.string(),
  outline: z.array(z.object({ heading: z.string(), bullets: z.array(z.string()) })),
  writingProfile: writingProfileSchema,
  ragContext: z.array(z.object({ text: z.string(), source: z.string() })),
  primaryKeyword: z.string(),
});
const output = z.object({ markdown: z.string(), wordCount: z.number(), citations: z.array(z.object({ url: z.string(), title: z.string() })) });

@Injectable()
export class BodyWriterAgent extends AgentBase<z.infer<typeof input>, z.infer<typeof output>> {
  readonly name = 'BodyWriter';
  readonly phase = 'drafting';
  readonly description = 'Writes a body section matching the outline & profile.';
  readonly inputSchema = input;
  readonly outputSchema = output;
  readonly modelTier = 'premium' as const;

  protected async execute(inp, ctx) {
    const prompt = PromptBuilder.for('BodyWriter', inp); // loads PromptVersion
    const res = await this.llm.complete({
      modelTier: this.modelTier,
      messages: prompt.messages,
      jsonMode: false,
      timeoutMs: this.timeoutMs,
      signal: ctx.abortSignal,
    });
    const md = extractMarkdown(res.text);
    return {
      output: { markdown: md, wordCount: countWords(md), citations: prompt.extractCitations() },
      usage: res.usage, model: res.model,
      confidence: scoreConfidence(md, inp.sectionBrief), warnings: [],
    };
  }
}
```

New agents follow the same recipe: declare schemas, implement `execute`,
register in `AgentsModule`. Nothing else changes.
