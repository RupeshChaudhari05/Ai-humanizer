import { Injectable, Logger } from '@nestjs/common';
import Anthropic from '@anthropic-ai/sdk';
import type { LlmProviderAdapter, LlmResponse } from '../interfaces/llm-gateway.interface';

const PRICING: Record<string, { input: number; output: number }> = {
  'claude-3-5-sonnet-20241022': { input: 3, output: 15 },
  'claude-3-5-haiku-20241022': { input: 0.8, output: 4 },
  'claude-3-opus-20240229': { input: 15, output: 75 },
};

@Injectable()
export class AnthropicProvider implements LlmProviderAdapter {
  readonly provider = 'anthropic';
  private readonly logger = new Logger(AnthropicProvider.name);
  private client: Anthropic | null = null;

  readonly models = [
    { name: 'claude-3-5-haiku-20241022', tier: 'economy' as const, maxTokens: 8192 },
    { name: 'claude-3-5-sonnet-20241022', tier: 'balanced' as const, maxTokens: 8192 },
    { name: 'claude-3-opus-20240229', tier: 'premium' as const, maxTokens: 4096 },
  ];

  private getClient(): Anthropic {
    if (!this.client) this.client = new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY });
    return this.client;
  }

  async complete(request: { model: string; messages: Array<{ role: string; content: string }>; temperature?: number; maxTokens?: number; signal?: AbortSignal }): Promise<LlmResponse> {
    const client = this.getClient();
    const system = request.messages.find((m) => m.role === 'system')?.content ?? '';
    const userMessages = request.messages.filter((m) => m.role !== 'system').map((m) => ({ role: m.role as 'user' | 'assistant', content: m.content }));

    const res = await client.messages.create({
      model: request.model,
      system,
      messages: userMessages,
      temperature: request.temperature ?? 0.7,
      max_tokens: request.maxTokens ?? 4096,
    }, { signal: request.signal });

    const text = (res.content as any[]).filter((c) => c.type === 'text').map((c) => c.text).join('');
    const pricing = PRICING[request.model] ?? { input: 3, output: 15 };
    return {
      text, model: request.model, provider: this.provider,
      usage: {
        prompt: res.usage.input_tokens, completion: res.usage.output_tokens,
        costUsd: (res.usage.input_tokens * pricing.input + res.usage.output_tokens * pricing.output) / 1_000_000,
      },
      finishReason: res.stop_reason ?? 'end_turn',
    };
  }

  async isHealthy(): Promise<boolean> { return !!process.env.ANTHROPIC_API_KEY; }
}
