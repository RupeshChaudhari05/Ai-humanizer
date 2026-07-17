import { z } from 'zod';
import { AgentBase, AgentCapability } from '../base/agent.base';

const outlineIn = z.object({ topic: z.string(), keywords: z.any().optional(), intent: z.any().optional(), input: z.any().optional() });
const titleIn = z.object({ topic: z.string(), keywords: z.any().optional(), input: z.any().optional() });

export class OutlinePlannerAgent extends AgentBase<z.infer<typeof outlineIn>, any> {
  readonly name = 'OutlinePlanner'; readonly phase = 'planning' as const;
  readonly description = 'Creates a structured section outline.';
  readonly inputSchema = outlineIn;
  readonly outputSchema = z.object({ outline: z.array(z.object({ heading: z.string(), bullets: z.array(z.string()) })) });
  readonly capability: AgentCapability = { name: this.name, phase: 'planning', inputs: ['topic', 'keywords', 'intent'], outputs: ['outline'], dependsOn: ['Topic', 'KeywordResearch'], modelTier: 'balanced', optional: false, minConfidence: 0.75, maxRetries: 2, timeoutMs: 60_000 };
  protected async execute(inp) {
    const res = await this.complete([
      { role: 'system', content: 'You are an expert content architect. Build a comprehensive article outline with H2 headings and bullet points covering each subtopic. JSON: {"outline":[{"heading":"","bullets":[]}]}. Aim for 6-9 sections.' },
      { role: 'user', content: `Topic: ${inp.topic}\nKeywords: ${JSON.stringify(inp.keywords)}\nIntent: ${JSON.stringify(inp.intent)}` },
    ], { jsonMode: true, temperature: 0.5 });
    const p = safeParse(res.text);
    return { output: { outline: p.outline ?? [{ heading: inp.topic, bullets: ['overview'] }] }, usage: res.usage, model: res.model, confidence: p.outline ? 0.85 : 0.4 };
  }
}

export class TitleGeneratorAgent extends AgentBase<z.infer<typeof titleIn>, any> {
  readonly name = 'TitleGenerator'; readonly phase = 'planning' as const;
  readonly description = 'Generates an SEO-optimized, engaging title.';
  readonly inputSchema = titleIn;
  readonly outputSchema = z.object({ title: z.string() });
  readonly capability: AgentCapability = { name: this.name, phase: 'planning', inputs: ['topic', 'keywords'], outputs: ['title'], dependsOn: ['Topic', 'KeywordResearch'], modelTier: 'balanced', optional: false, minConfidence: 0.7, maxRetries: 2, timeoutMs: 45_000 };
  protected async execute(inp) {
    const res = await this.complete([
      { role: 'system', content: 'Write ONE compelling SEO title (50-60 chars) with the primary keyword near the front. JSON: {"title":""}' },
      { role: 'user', content: `Topic: ${inp.topic}\nPrimary keyword: ${inp.keywords?.primary ?? inp.topic}` },
    ], { jsonMode: true, temperature: 0.7 });
    const p = safeParse(res.text);
    return { output: { title: p.title ?? inp.topic }, usage: res.usage, model: res.model, confidence: p.title ? 0.85 : 0.5 };
  }
}

function safeParse(text: string): any { try { return JSON.parse(text); } catch { return {}; } }
