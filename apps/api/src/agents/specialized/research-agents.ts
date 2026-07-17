import { z } from 'zod';
import { AgentBase, AgentCapability } from '../base/agent.base';

const topicIn = z.object({ topic: z.string(), input: z.any().optional() });
const keywordIn = z.object({ topic: z.string(), input: z.any().optional() });

export class IntentDetectionAgent extends AgentBase<z.infer<typeof topicIn>, any> {
  readonly name = 'IntentDetection'; readonly phase = 'research' as const;
  readonly description = 'Classifies user intent behind the topic.';
  readonly inputSchema = topicIn;
  readonly outputSchema = z.object({ intent: z.object({ type: z.string(), confidence: z.number() }) });
  readonly capability: AgentCapability = { name: this.name, phase: 'research', inputs: ['topic'], outputs: ['intent'], dependsOn: [], modelTier: 'economy', optional: false, minConfidence: 0.6, maxRetries: 1, timeoutMs: 45_000 };
  protected async execute(inp) {
    const res = await this.complete([
      { role: 'system', content: 'Classify the search intent for the topic. Respond JSON: {"type":"informational|transactional|navigational|commercial","confidence":0.0-1.0}' },
      { role: 'user', content: inp.topic },
    ], { jsonMode: true, temperature: 0.2 });
    const p = safeParse(res.text); return { output: { intent: { type: p.type ?? 'informational', confidence: p.confidence ?? 0.7 } }, usage: res.usage, model: res.model, confidence: p.confidence ?? 0.7 };
  }
}

export class KeywordResearchAgent extends AgentBase<z.infer<typeof keywordIn>, any> {
  readonly name = 'KeywordResearch'; readonly phase = 'research' as const;
  readonly description = 'Generates primary, secondary, and LSI keywords.';
  readonly inputSchema = keywordIn;
  readonly outputSchema = z.object({ keywords: z.object({ primary: z.string(), secondary: z.array(z.string()), lsi: z.array(z.string()) }) });
  readonly capability: AgentCapability = { name: this.name, phase: 'research', inputs: ['topic'], outputs: ['keywords'], dependsOn: [], modelTier: 'economy', optional: false, minConfidence: 0.7, maxRetries: 2, timeoutMs: 60_000 };
  protected async execute(inp) {
    const res = await this.complete([
      { role: 'system', content: 'You are an SEO expert. Generate keyword sets for the topic. Respond JSON: {"primary":"","secondary":[],"lsi":[]}' },
      { role: 'user', content: `Topic: ${inp.topic}. Provide 1 primary, 8 secondary, 12 LSI keywords.` },
    ], { jsonMode: true, temperature: 0.4 });
    const p = safeParse(res.text);
    return { output: { keywords: { primary: p.primary ?? inp.topic, secondary: p.secondary ?? [], lsi: p.lsi ?? [] } }, usage: res.usage, model: res.model, confidence: p.primary ? 0.85 : 0.5 };
  }
}

export class AudienceAnalysisAgent extends AgentBase<z.infer<typeof topicIn>, any> {
  readonly name = 'AudienceAnalysis'; readonly phase = 'research' as const;
  readonly description = 'Profiles the target audience.';
  readonly inputSchema = topicIn;
  readonly outputSchema = z.object({ audience: z.any() });
  readonly capability: AgentCapability = { name: this.name, phase: 'research', inputs: ['topic'], outputs: ['audience'], dependsOn: [], modelTier: 'economy', optional: true, minConfidence: 0.6, maxRetries: 1, timeoutMs: 45_000 };
  protected async execute(inp) {
    const res = await this.complete([
      { role: 'system', content: 'Profile the ideal audience for this topic. JSON: {"persona":"","expertise":"","painPoints":[],"goals":[]}' },
      { role: 'user', content: inp.topic },
    ], { jsonMode: true, temperature: 0.4 });
    const p = safeParse(res.text); return { output: { audience: p }, usage: res.usage, model: res.model, confidence: 0.75 };
  }
}

export class FactVerificationAgent extends AgentBase<any, any> {
  readonly name = 'FactVerification'; readonly phase = 'research' as const;
  readonly description = 'Verifies claims against provided sources.';
  readonly inputSchema = z.object({ claims: z.array(z.string()), sources: z.array(z.any()).optional() });
  readonly outputSchema = z.object({ verified: z.array(z.any()) });
  readonly capability: AgentCapability = { name: this.name, phase: 'research', inputs: ['ragContext'], outputs: ['citations'], dependsOn: [], modelTier: 'economy', optional: true, minConfidence: 0.7, maxRetries: 2, timeoutMs: 60_000 };
  protected async execute(inp) {
    const sources = inp.sources ?? inp.ragContext ?? [];
    const res = await this.complete([
      { role: 'system', content: 'You are a strict fact-checker. Given claims and sources, return verdicts. JSON: {"results":[{"claim":"","verdict":"VERIFIED|UNVERIFIED","sources":[]}]}' },
      { role: 'user', content: `Claims: ${JSON.stringify(inp.claims ?? [])}\nSources: ${JSON.stringify(sources)}` },
    ], { jsonMode: true, temperature: 0.1 });
    const p = safeParse(res.text); return { output: { verified: p.results ?? [] }, usage: res.usage, model: res.model, confidence: 0.8 };
  }
}

function safeParse(text: string): any {
  try { return JSON.parse(text); } catch { return {}; }
}
