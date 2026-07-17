import { Inject, Injectable, Logger } from '@nestjs/common';
import type { ZodSchema } from 'zod';
import type { AgentContext, AgentResult, AgentPhase } from '@aiwp/shared';
import { LLM_GATEWAY, LlmGateway, LlmRequest, TokenUsage } from '../../llm/interfaces/llm-gateway.interface';
import { AgentExecutionError } from '../../common/errors';
import { backoffWithJitter, sleep } from '../../common/utils';

export interface AgentCapability {
  name: string;
  phase: AgentPhase;
  inputs: string[];
  outputs: string[];
  dependsOn: string[];
  modelTier: 'economy' | 'balanced' | 'premium';
  optional?: boolean;
  minConfidence: number;
  maxRetries: number;
  timeoutMs: number;
}

export abstract class AgentBase<TInput, TOutput> {
  abstract readonly name: string;
  abstract readonly phase: AgentPhase;
  abstract readonly description: string;
  abstract readonly inputSchema: ZodSchema<TInput>;
  abstract readonly outputSchema: ZodSchema<TOutput>;
  abstract readonly capability: AgentCapability;

  protected readonly logger = new Logger(`Agent:${this.constructor.name}`);

  constructor(@Inject(LLM_GATEWAY) protected readonly llm: LlmGateway) {}

  async run(rawInput: unknown, ctx: AgentContext): Promise<AgentResult<TOutput>> {
    const input = this.inputSchema.parse(rawInput);
    const startedAt = Date.now();
    let lastError: unknown;

    for (let attempt = 0; attempt <= this.capability.maxRetries; attempt++) {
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
          retries: attempt,
        };
        this.logger.debug(`${this.name} ✓ confidence=${confidence.toFixed(2)} cost=$${usage.costUsd.toFixed(4)} ${Date.now() - startedAt}ms`);
        return result;
      } catch (err) {
        lastError = err;
        if (attempt < this.capability.maxRetries) {
          this.logger.warn(`${this.name} attempt ${attempt + 1} failed: ${(err as Error).message}`);
          await sleep(backoffWithJitter(attempt + 1));
        }
      }
    }
    throw new AgentExecutionError(this.name, lastError);
  }

  protected abstract execute(
    input: TInput,
    ctx: AgentContext,
  ): Promise<{ output: unknown; usage: TokenUsage; model: string; confidence: number; warnings?: string[] }>;

  /** Helper for subclasses to call the LLM with this agent's tier. */
  protected async complete(
    messages: LlmRequest['messages'],
    opts: { temperature?: number; jsonMode?: boolean; signal?: AbortSignal; tier?: 'economy' | 'balanced' | 'premium' } = {},
  ) {
    const res = await this.llm.complete({
      modelTier: opts.tier ?? this.capability.modelTier,
      messages,
      temperature: opts.temperature,
      jsonMode: opts.jsonMode,
      signal: opts.signal,
    });
    return res;
  }
}
