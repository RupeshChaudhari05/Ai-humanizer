import { z } from 'zod';
import { AgentBase, AgentCapability } from '../base/agent.base';

const inputSchema = z.object({
  topic: z.string(),
  input: z.any().optional(),
});
const outputSchema = z.object({
  refinedTopic: z.string(),
  scope: z.string(),
  angle: z.string(),
});

export class TopicAgent extends AgentBase<z.infer<typeof inputSchema>, z.infer<typeof outputSchema>> {
  readonly name = 'Topic';
  readonly phase = 'research' as const;
  readonly description = 'Refines and scopes the raw topic into a precise angle.';
  readonly inputSchema = inputSchema;
  readonly outputSchema = outputSchema;
  readonly capability: AgentCapability = {
    name: this.name, phase: 'research', inputs: ['topic'], outputs: ['topic'],
    dependsOn: [], modelTier: 'economy', optional: false, minConfidence: 0.7, maxRetries: 2, timeoutMs: 60_000,
  };

  protected async execute(inp) {
    const res = await this.complete([
      { role: 'system', content: 'You are an expert content strategist. Refine the given topic into a specific, valuable angle for an article. Respond in strict JSON: {"refinedTopic":"","scope":"","angle":""}' },
      { role: 'user', content: `Topic: ${inp.topic}` },
    ], { jsonMode: true, temperature: 0.4 });

    let parsed: any;
    try { parsed = JSON.parse(res.text); } catch { parsed = { refinedTopic: inp.topic, scope: 'general', angle: 'overview' }; }
    return {
      output: { refinedTopic: parsed.refinedTopic ?? inp.topic, scope: parsed.scope ?? 'general', angle: parsed.angle ?? 'overview' },
      usage: res.usage, model: res.model,
      confidence: parsed.refinedTopic ? 0.85 : 0.5,
    };
  }
}
