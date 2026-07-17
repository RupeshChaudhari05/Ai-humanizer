import { Injectable, Inject } from '@nestjs/common';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { PrismaService } from '../../prisma/prisma.service';
import { AgentRegistry } from '../registry/agent.registry';
import type { AgentBase } from '../base/agent.base';
import type { AgentContext, AgentResult, AgentPhase, GenerateArticleInput } from '@aiwp/shared';
import { DomainError, PartialGenerationError } from '../../common/errors';
import { CACHE_SERVICE, CacheService } from '../../cache/cache.service.interface';
import { hashId } from '../../common/utils';

/** Shared mutable blackboard between agents. */
export interface ArticleBlackboard {
  topic: string;
  intent?: { type: string; confidence: number };
  audience?: unknown;
  keywords?: { primary: string; secondary: string[]; lsi: string[] };
  outline?: Array<{ heading: string; bullets: string[] }>;
  title?: string;
  sections?: Array<{ heading: string; markdown: string; wordCount: number }>;
  ragContext?: Array<{ text: string; source: string; score: number }>;
  citations?: Array<{ url: string; title: string }>;
  qualityReport?: unknown;
  seoReport?: unknown;
  exports?: Partial<Record<string, string>>;
  totalCostUsd: number;
  totalTokens: number;
}

const PHASE_ORDER: AgentPhase[] = ['research', 'planning', 'drafting', 'refinement', 'seo', 'export', 'qa'];

@Injectable()
export class OrchestratorService {
  constructor(
    private readonly registry: AgentRegistry,
    private readonly prisma: PrismaService,
    private readonly events: EventEmitter2,
    @Inject(CACHE_SERVICE) private readonly cache: CacheService,
  ) {}

  async run(input: GenerateArticleInput, ctx: AgentContext): Promise<{ blackboard: ArticleBlackboard; costUsd: number; tokensUsed: number }> {
    const bb: ArticleBlackboard = { topic: input.topic, totalCostUsd:0, totalTokens:0 };
    const skipped: string[] = [];

    this.events.emit('orchestrator.job.started', { jobId: ctx.articleId, input });
    await this.persistProgress(ctx, 'STARTED', 0);

    for (const phase of PHASE_ORDER) {
      const agents = this.registry.byPhase(phase).filter((a) => this.applies(a, input));
      if (!agents.length) continue;

      this.events.emit('orchestrator.phase.started', { phase, jobId: ctx.articleId });
      this.events.emit('orchestrator.progress', { jobId: ctx.articleId, phase, pct: this.phasePct(phase) });

      // Run independent agents in this phase concurrently.
      const results = await Promise.allSettled(
        agents.map((agent) => this.runAgent(agent, bb, ctx, input)),
      );

      for (let i = 0; i < results.length; i++) {
        const r = results[i];
        const agent = agents[i];
        if (r.status === 'fulfilled') {
          this.mergeOutputs(bb, agent, r.value);
          bb.totalCostUsd += r.value.costUsd;
          bb.totalTokens += r.value.tokensUsed.prompt + r.value.tokensUsed.completion;
        } else {
          if (agent.capability.optional) {
            skipped.push(agent.name);
            this.events.emit('orchestrator.agent.skipped', { agentName: agent.name, reason: String(r.reason) });
          } else {
            // A required agent failed; attempt partial if some phases are done.
            const completed = PHASE_ORDER.slice(0, PHASE_ORDER.indexOf(phase)).map((p) => p);
            throw new PartialGenerationError(completed, skipped);
          }
        }
      }

      this.events.emit('orchestrator.phase.done', { phase, jobId: ctx.articleId });
    }

    this.events.emit('orchestrator.job.completed', {
      jobId: ctx.articleId, costUsd: bb.totalCostUsd, tokensUsed: bb.totalTokens,
    });
    await this.persistProgress(ctx, 'COMPLETED', 100);

    return { blackboard: bb, costUsd: bb.totalCostUsd, tokensUsed: bb.totalTokens };
  }

  private async runAgent(agent: AgentBase<unknown, unknown>, bb: ArticleBlackboard, ctx: AgentContext, input: GenerateArticleInput): Promise<AgentResult> {
    // Project only the blackboard keys this agent declares as inputs.
    const agentInput = this.projectInputs(agent, bb, input);
    const cached = await this.cache.get<AgentResult>(`agent:${hashId(agent.name, JSON.stringify(agentInput))}`);
    if (cached) {
      this.events.emit('orchestrator.agent.cached', { agentName: agent.name });
      return cached;
    }
    this.events.emit('orchestrator.agent.started', { agentName: agent.name, phase: agent.phase });
    const result = await agent.run(agentInput, ctx);
    await this.cache.set(`agent:${hashId(agent.name, JSON.stringify(agentInput))}`, result, 1800);
    await this.prisma.agentLog.create({
      data: {
        tenantId: ctx.tenantId, articleId: ctx.articleId,
        agentName: agent.name, phase: agent.phase as any,
        provider: (result.model.split('/')[0] as any) ?? null,
        model: result.model, status: result.success ? 'SUCCESS' : 'FAILED',
        output: result.output as any, confidence: result.confidence,
        tokensPrompt: result.tokensUsed.prompt, tokensCompletion: result.tokensUsed.completion,
        costUsd: result.costUsd, durationMs: result.durationMs, retries: result.retries ?? 0,
        correlationId: ctx.correlationId,
      },
    });
    this.events.emit('orchestrator.agent.completed', {
      agentName: agent.name, confidence: result.confidence, costUsd: result.costUsd,
    });
    return result;
  }

  private applies(agent: AgentBase<unknown, unknown>, input: GenerateArticleInput): boolean {
    // TODO: filter optional agents by writing profile / cost tier.
    return true;
  }

  private projectInputs(agent: AgentBase<unknown, unknown>, bb: ArticleBlackboard, input: GenerateArticleInput): Record<string, unknown> {
    const out: Record<string, unknown> = { topic: bb.topic, input };
    for (const key of agent.capability.inputs) {
      if (key in bb) out[key] = (bb as any)[key];
    }
    return out;
  }

  private mergeOutputs(bb: ArticleBlackboard, agent: AgentBase<unknown, unknown>, result: AgentResult): void {
    const o = result.output as Record<string, unknown>;
    for (const key of agent.capability.outputs) {
      if (o && key in o) (bb as any)[key] = o[key];
    }
  }

  private phasePct(phase: AgentPhase): number {
    const idx = PHASE_ORDER.indexOf(phase);
    return Math.round(((idx + 1) / PHASE_ORDER.length) * 100);
  }

  private async persistProgress(ctx: AgentContext, state: string, pct: number): Promise<void> {
    await this.prisma.generationJob.updateMany({
      where: { articleId: ctx.articleId, tenantId: ctx.tenantId },
      data: { progress: pct, currentPhase: state },
    }).catch(() => undefined); // best-effort
  }
}
