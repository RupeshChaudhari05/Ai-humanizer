import { Injectable, Inject, Logger } from '@nestjs/common';
import type { LlmProviderAdapter, LlmGateway, LlmRequest, LlmResponse } from './interfaces/llm-gateway.interface';
import { CircuitBreaker } from '../common/utils/circuit-breaker';
import { backoffWithJitter, sleep } from '../common/utils';
import { ProviderUnavailableError } from '../common/errors';

const TIER_DEFAULTS: Record<string, { provider: string; model: string }[]> = {
  economy: [
    { provider: 'openai', model: 'gpt-4o-mini' },
    { provider: 'anthropic', model: 'claude-3-5-haiku-20241022' },
    { provider: 'ollama', model: 'llama3.1:8b' },
  ],
  balanced: [
    { provider: 'anthropic', model: 'claude-3-5-sonnet-20241022' },
    { provider: 'openai', model: 'gpt-4o' },
    { provider: 'ollama', model: 'llama3.1:70b' },
  ],
  premium: [
    { provider: 'openai', model: 'gpt-4o' },
    { provider: 'anthropic', model: 'claude-3-opus-20240229' },
    { provider: 'ollama', model: 'llama3.1:70b' },
  ],
};

@Injectable()
export class LlmGatewayService implements LlmGateway {
  private readonly logger = new Logger(LlmGatewayService.name);

  constructor(
    @Inject('LLM_PROVIDERS') private readonly providers: Map<string, LlmProviderAdapter>,
    private readonly breaker: CircuitBreaker,
  ) {}

  async complete(request: LlmRequest): Promise<LlmResponse> {
    // Build the chain: explicit overrides first, then tier defaults.
    const chain: Array<{ provider: string; model: string }> = [];
    if (request.providerOverride && request.modelOverride) {
      chain.push({ provider: request.providerOverride, model: request.modelOverride });
    }
    chain.push(...TIER_DEFAULTS[request.modelTier]);

    let lastError: unknown;
    for (const { provider, model } of chain) {
      if (this.breaker.isOpen(`llm:${provider}`)) {
        this.logger.warn(`Skipping ${provider} (circuit open)`);
        continue;
      }
      const adapter = this.providers.get(provider);
      if (!adapter || !(await adapter.isHealthy())) continue;

      for (let attempt = 1; attempt <= 3; attempt++) {
        try {
          return await this.breaker.exec(`llm:${provider}`, () =>
            adapter!.complete({
              model, messages: request.messages,
              temperature: request.temperature, maxTokens: request.maxTokens,
              jsonMode: request.jsonMode, signal: request.signal,
            }),
          );
        } catch (err) {
          lastError = err;
          this.logger.warn(`Attempt ${attempt} on ${provider}/${model} failed: ${(err as Error).message}`);
          if (attempt < 3) await sleep(backoffWithJitter(attempt));
        }
      }
    }
    throw new ProviderUnavailableError(chain[0]?.provider ?? 'unknown', chain[0]?.model ?? 'unknown');
  }
}
