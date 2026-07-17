import { Module } from '@nestjs/common';
import { OpenAiProvider, AnthropicProvider, OllamaProvider } from './providers';
import { LlmGatewayService } from './llm-gateway.service';
import { CircuitBreaker } from '../common/utils/circuit-breaker';
import { LLM_GATEWAY } from './interfaces/llm-gateway.interface';

@Module({
  providers: [
    OpenAiProvider, AnthropicProvider, OllamaProvider, CircuitBreaker,
    {
      provide: 'LLM_PROVIDERS',
      useFactory: (openai: OpenAiProvider, anthropic: AnthropicProvider, ollama: OllamaProvider) => {
        const map = new Map();
        map.set('openai', openai);
        map.set('anthropic', anthropic);
        map.set('ollama', ollama);
        return map;
      },
      inject: [OpenAiProvider, AnthropicProvider, OllamaProvider],
    },
    { provide: LLM_GATEWAY, useExisting: LlmGatewayService },
    LlmGatewayService,
  ],
  exports: [LlmGatewayService, LLM_GATEWAY],
})
export class LlmModule {}
