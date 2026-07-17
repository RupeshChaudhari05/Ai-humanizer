import { Injectable, Logger } from '@nestjs/common';
import axios from 'axios';
import type { LlmProviderAdapter, LlmResponse } from '../interfaces/llm-gateway.interface';

/** Ollama — self-hosted, free (infra only). Used for economy tasks & embeddings. */
@Injectable()
export class OllamaProvider implements LlmProviderAdapter {
  readonly provider = 'ollama';
  private readonly logger = new Logger(OllamaProvider.name);
  private readonly baseUrl = process.env.OLLAMA_BASE_URL ?? 'http://localhost:11434';

  readonly models = [
    { name: 'llama3.1:8b', tier: 'economy' as const, maxTokens: 4096 },
    { name: 'llama3.1:70b', tier: 'balanced' as const, maxTokens: 4096 },
    { name: 'qwen2.5:32b', tier: 'balanced' as const, maxTokens: 4096 },
  ];

  async complete(request: { model: string; messages: Array<{ role: string; content: string }>; temperature?: number; maxTokens?: number; signal?: AbortSignal }): Promise<LlmResponse> {
    const res = await axios.post(
      `${this.baseUrl}/api/chat`,
      { model: request.model, messages: request.messages, stream: false, options: { temperature: request.temperature ?? 0.7, num_predict: request.maxTokens ?? 4096 } },
      { signal: request.signal, timeout: 120_000 },
    );
    return {
      text: res.data.message?.content ?? '', model: request.model, provider: this.provider,
      usage: { prompt: res.data.prompt_eval_count ?? 0, completion: res.data.eval_count ?? 0, costUsd: 0 },
      finishReason: 'stop',
    };
  }

  async isHealthy(): Promise<boolean> {
    try { await axios.get(`${this.baseUrl}/api/tags`, { timeout: 2000 }); return true; } catch { return false; }
  }
}
