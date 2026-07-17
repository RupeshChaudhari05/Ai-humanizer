import { Injectable, Logger } from '@nestjs/common';
import OpenAI from 'openai';
import type { LlmProviderAdapter, LlmResponse } from '../interfaces/llm-gateway.interface';

const MODEL_PRICING: Record<string, { input: number; output: number }> = {
  'gpt-4o': { input: 2.5, output: 10 },
  'gpt-4o-mini': { input: 0.15, output: 0.6 },
  'gpt-4-turbo': { input: 10, output: 30 },
};

@Injectable()
export class OpenAiProvider implements LlmProviderAdapter {
  readonly provider = 'openai';
  private readonly logger = new Logger(OpenAiProvider.name);
  private client: OpenAI | null = null;

  readonly models = [
    { name: 'gpt-4o-mini', tier: 'economy' as const, maxTokens: 16384 },
    { name: 'gpt-4o', tier: 'balanced' as const, maxTokens: 16384 },
    { name: 'gpt-4o', tier: 'premium' as const, maxTokens: 16384 },
  ];

  private getClient(): OpenAI {
    if (!this.client) {
      this.client = new OpenAI({ apiKey: process.env.OPENAI_API_KEY });
    }
    return this.client;
  }

  async complete(request: { model: string; messages: Array<{ role: string; content: string }>; temperature?: number; maxTokens?: number; jsonMode?: boolean; signal?: AbortSignal }): Promise<LlmResponse> {
    const client = this.getClient();
    const res = await client.chat.completions.create({
      model: request.model,
      messages: request.messages as any,
      temperature: request.temperature ?? 0.7,
      max_tokens: request.maxTokens ?? 4096,
      response_format: request.jsonMode ? { type: 'json_object' } : undefined,
    }, { signal: request.signal });

    const text = res.choices[0]?.message?.content ?? '';
    const pricing = MODEL_PRICING[request.model] ?? { input: 1, output: 2 };
    return {
      text,
      model: request.model,
      provider: this.provider,
      usage: {
        prompt: res.usage?.prompt_tokens ?? 0,
        completion: res.usage?.completion_tokens ?? 0,
        costUsd: ((res.usage?.prompt_tokens ?? 0) * pricing.input + (res.usage?.completion_tokens ?? 0) * pricing.output) / 1_000_000,
      },
      finishReason: res.choices[0]?.finish_reason ?? 'stop',
    };
  }

  async isHealthy(): Promise<boolean> {
    return !!process.env.OPENAI_API_KEY;
  }
}
