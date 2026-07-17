import type { LLMProvider } from '@aiwp/shared';

export interface TokenUsage {
  prompt: number;
  completion: number;
  costUsd: number;
}

export interface LlmResponse {
  text: string;
  model: string;
  provider: string;
  usage: TokenUsage;
  finishReason: string;
}

export interface LlmRequest {
  modelTier: 'economy' | 'balanced' | 'premium';
  messages: Array<{ role: 'system' | 'user' | 'assistant'; content: string }>;
  temperature?: number;
  maxTokens?: number;
  topP?: number;
  jsonMode?: boolean;
  timeoutMs?: number;
  signal?: AbortSignal;
  // Override specific provider/model (ignores tier routing)
  providerOverride?: LLMProvider;
  modelOverride?: string;
}

export interface LlmProviderAdapter {
  readonly provider: string;
  readonly models: Array<{ name: string; tier: 'economy' | 'balanced' | 'premium'; maxTokens: number }>;
  complete(request: Omit<LlmRequest, 'modelTier'> & { model: string }): Promise<LlmResponse>;
  isHealthy(): Promise<boolean>;
}

export const LLM_GATEWAY = Symbol('LLM_GATEWAY');
export interface LlmGateway {
  complete(request: LlmRequest): Promise<LlmResponse>;
}
