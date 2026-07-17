import { z } from 'zod';
import { AgentBase, AgentCapability } from '../base/agent.base';

const draftIn = z.object({ topic: z.string(), outline: z.any().optional(), keywords: z.any().optional(), ragContext: z.any().optional(), input: z.any().optional() });

export class BodyWriterAgent extends AgentBase<z.infer<typeof draftIn>, any> {
  readonly name = 'BodyWriter'; readonly phase = 'drafting' as const;
  readonly description = 'Writes the full article body from the outline.';
  readonly inputSchema = draftIn;
  readonly outputSchema = z.object({ sections: z.array(z.object({ heading: z.string(), markdown: z.string(), wordCount: z.number() })) });
  readonly capability: AgentCapability = { name: this.name, phase: 'drafting', inputs: ['topic', 'outline', 'keywords', 'ragContext'], outputs: ['sections'], dependsOn: ['OutlinePlanner'], modelTier: 'premium', optional: false, minConfidence: 0.75, maxRetries: 2, timeoutMs: 120_000 };
  protected async execute(inp) {
    const outline = inp.outline ?? [{ heading: inp.topic, bullets: ['overview'] }];
    const res = await this.complete([
      { role: 'system', content: 'You are an expert long-form writer. Write each section as natural, varied, well-structured Markdown. Avoid filler phrases. Cite sources inline as [n]. Output JSON: {"sections":[{"heading":"","markdown":"","wordCount":0}]}' },
      { role: 'user', content: `Topic: ${inp.topic}\nOutline: ${JSON.stringify(outline)}\nKeywords: ${JSON.stringify(inp.keywords)}\nContext: ${JSON.stringify((inp.ragContext ?? []).slice(0, 6))}` },
    ], { temperature: 0.7 });
    const p = safeParse(res.text);
    const sections = (p.sections ?? []).map((s: any) => ({ heading: s.heading, markdown: s.markdown ?? '', wordCount: countWords(s.markdown ?? '') }));
    return { output: { sections }, usage: res.usage, model: res.model, confidence: sections.length === outline.length ? 0.85 : 0.6 };
  }
}

export class IntroductionWriterAgent extends AgentBase<z.infer<typeof draftIn>, any> {
  readonly name = 'IntroductionWriter'; readonly phase = 'drafting' as const;
  readonly description = 'Writes an engaging introduction with a hook.';
  readonly inputSchema = draftIn;
  readonly outputSchema = z.object({ introduction: z.string() });
  readonly capability: AgentCapability = { name: this.name, phase: 'drafting', inputs: ['topic', 'outline'], outputs: [], dependsOn: ['OutlinePlanner'], modelTier: 'balanced', optional: true, minConfidence: 0.7, maxRetries: 1, timeoutMs: 60_000 };
  protected async execute(inp) {
    const res = await this.complete([
      { role: 'system', content: 'Write a compelling 100-150 word article introduction with a hook and clear thesis. JSON: {"introduction":""}' },
      { role: 'user', content: `Topic: ${inp.topic}` },
    ], { jsonMode: true, temperature: 0.7 });
    const p = safeParse(res.text); return { output: { introduction: p.introduction ?? '' }, usage: res.usage, model: res.model, confidence: p.introduction ? 0.8 : 0.4 };
  }
}

const refineIn = z.object({ sections: z.any().optional(), topic: z.string(), input: z.any().optional() });

export class GrammarAgent extends AgentBase<z.infer<typeof refineIn>, any> {
  readonly name = 'Grammar'; readonly phase = 'refinement' as const;
  readonly description = 'Fixes grammar, spelling, and punctuation.';
  readonly inputSchema = refineIn;
  readonly outputSchema = z.object({ sections: z.array(z.any()) });
  readonly capability: AgentCapability = { name: this.name, phase: 'refinement', inputs: ['sections'], outputs: ['sections'], dependsOn: ['BodyWriter'], modelTier: 'economy', optional: false, minConfidence: 0.8, maxRetries: 1, timeoutMs: 90_000 };
  protected async execute(inp) {
    const sections = inp.sections ?? [];
    const res = await this.complete([
      { role: 'system', content: 'Fix grammar and spelling only. Preserve voice and structure. Output the same JSON shape: {"sections":[{"heading":"","markdown":"","wordCount":0}]}' },
      { role: 'user', content: JSON.stringify(sections) },
    ], { temperature: 0.2 });
    const p = safeParse(res.text); return { output: { sections: p.sections ?? sections }, usage: res.usage, model: res.model, confidence: 0.9 };
  }
}

export class ReadabilityAgent extends AgentBase<z.infer<typeof refineIn>, any> {
  readonly name = 'Readability'; readonly phase = 'refinement' as const;
  readonly description = 'Improves sentence variety and flow.';
  readonly inputSchema = refineIn;
  readonly outputSchema = z.object({ sections: z.array(z.any()) });
  readonly capability: AgentCapability = { name: this.name, phase: 'refinement', inputs: ['sections'], outputs: ['sections'], dependsOn: ['BodyWriter'], modelTier: 'balanced', optional: true, minConfidence: 0.75, maxRetries: 1, timeoutMs: 90_000 };
  protected async execute(inp) {
    const sections = inp.sections ?? [];
    const res = await this.complete([
      { role: 'system', content: 'Improve readability: vary sentence length, strengthen transitions, simplify jargon. Keep JSON shape: {"sections":[...]}' },
      { role: 'user', content: JSON.stringify(sections) },
    ], { temperature: 0.4 });
    const p = safeParse(res.text); return { output: { sections: p.sections ?? sections }, usage: res.usage, model: res.model, confidence: 0.8 };
  }
}

function safeParse(text: string): any { try { return JSON.parse(text); } catch { try { const m = text.match(/\{[\s\S]*\}/); return m ? JSON.parse(m[0]) : {}; } catch { return {}; } } }
function countWords(s: string): number { return s.split(/\s+/).filter(Boolean).length; }
