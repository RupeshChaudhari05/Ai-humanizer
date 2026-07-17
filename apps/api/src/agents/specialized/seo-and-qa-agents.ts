import { z } from 'zod';
import { AgentBase, AgentCapability } from '../base/agent.base';

const seoIn = z.object({ topic: z.string(), title: z.any().optional(), keywords: z.any().optional(), sections: z.any().optional() });
const qaIn = z.object({ sections: z.any().optional(), topic: z.string() });

export class SeoAgent extends AgentBase<z.infer<typeof seoIn>, any> {
  readonly name = 'SEO'; readonly phase = 'seo' as const;
  readonly description = 'Generates full SEO metadata package.';
  readonly inputSchema = seoIn;
  readonly outputSchema = z.object({ seoReport: z.any() });
  readonly capability: AgentCapability = { name: this.name, phase: 'seo', inputs: ['topic', 'title', 'keywords', 'sections'], outputs: ['seoReport'], dependsOn: ['TitleGenerator', 'BodyWriter'], modelTier: 'balanced', optional: false, minConfidence: 0.75, maxRetries: 2, timeoutMs: 90_000 };
  protected async execute(inp) {
    const res = await this.complete([
      { role: 'system', content: 'Generate a complete SEO package as JSON: {"seoTitle":"","metaDescription":"","slug":"","tableOfContents":[{"heading":"","anchor":""}],"jsonLd":{},"openGraph":{"title":"","description":""},"twitterCard":{"card":"summary","title":"","description":""},"lsiKeywords":[]}' },
      { role: 'user', content: `Topic: ${inp.topic}\nTitle: ${JSON.stringify(inp.title)}\nKeywords: ${JSON.stringify(inp.keywords)}\nSections: ${JSON.stringify(inp.sections?.map((s:any)=>s.heading))}` },
    ], { jsonMode: true, temperature: 0.4 });
    const p = safeParse(res.text);
    const report = { seoTitle: p.seoTitle ?? inp.topic, metaDescription: p.metaDescription ?? '', slug: p.slug ?? slugify(inp.topic), tableOfContents: p.tableOfContents ?? [], jsonLd: p.jsonLd ?? {}, openGraph: p.openGraph ?? { title: inp.topic, description: '' }, twitterCard: p.twitterCard ?? { card: 'summary', title: inp.topic, description: '' }, lsiKeywords: p.lsiKeywords ?? [] };
    return { output: { seoReport: report }, usage: res.usage, model: res.model, confidence: 0.85 };
  }
}

export class MetaGeneratorAgent extends AgentBase<z.infer<typeof seoIn>, any> {
  readonly name = 'MetaGenerator'; readonly phase = 'seo' as const;
  readonly description = 'Refines SEO title and meta description length.';
  readonly inputSchema = seoIn;
  readonly outputSchema = z.object({ seoReport: z.any() });
  readonly capability: AgentCapability = { name: this.name, phase: 'seo', inputs: ['topic', 'keywords'], outputs: ['seoReport'], dependsOn: [], modelTier: 'economy', optional: true, minConfidence: 0.7, maxRetries: 1, timeoutMs: 45_000 };
  protected async execute(inp) {
    const res = await this.complete([
      { role: 'system', content: 'Write a title (30-60 chars) and meta description (120-160 chars). JSON: {"seoTitle":"","metaDescription":""}' },
      { role: 'user', content: `Topic: ${inp.topic}` },
    ], { jsonMode: true, temperature: 0.5 });
    const p = safeParse(res.text);
    return { output: { seoReport: { seoTitle: p.seoTitle, metaDescription: p.metaDescription } }, usage: res.usage, model: res.model, confidence: 0.8 };
  }
}

export class QualityScoringAgent extends AgentBase<z.infer<typeof qaIn>, any> {
  readonly name = 'QualityScoring'; readonly phase = 'qa' as const;
  readonly description = 'Computes the weighted quality report.';
  readonly inputSchema = qaIn;
  readonly outputSchema = z.object({ qualityReport: z.any() });
  readonly capability: AgentCapability = { name: this.name, phase: 'qa', inputs: ['sections'], outputs: ['qualityReport'], dependsOn: ['BodyWriter'], modelTier: 'premium', optional: false, minConfidence: 0.8, maxRetries: 1, timeoutMs: 90_000 };
  protected async execute(inp) {
    const text = (inp.sections ?? []).map((s:any)=>s.markdown).join('\n\n');
    const res = await this.complete([
      { role: 'system', content: 'Assess article quality. Return JSON: {"overall":{"score":0-100,"confidence":0-1,"reason":"","improvementSuggestions":[]},"metrics":{"readability":{"score":0,"confidence":1,"reason":"","improvementSuggestions":[]},"grammar":{"score":0,"confidence":0.85,"reason":"","improvementSuggestions":[]}}}' },
      { role: 'user', content: text.slice(0, 12000) },
    ], { jsonMode: true, temperature: 0.2 });
    const p = safeParse(res.text);
    return { output: { qualityReport: p }, usage: res.usage, model: res.model, confidence: 0.85 };
  }
}

export class HtmlExportAgent extends AgentBase<z.infer<typeof qaIn>, any> {
  readonly name = 'HtmlExport'; readonly phase = 'export' as const;
  readonly description = 'Converts sections to clean semantic HTML.';
  readonly inputSchema = qaIn;
  readonly outputSchema = z.object({ exports: z.any() });
  readonly capability: AgentCapability = { name: this.name, phase: 'export', inputs: ['sections'], outputs: ['exports'], dependsOn: ['Grammar'], modelTier: 'economy', optional: false, minConfidence: 0.9, maxRetries: 1, timeoutMs: 60_000 };
  protected async execute(inp) {
    const md = (inp.sections ?? []).map((s:any)=>`## ${s.heading}\n\n${s.markdown}`).join('\n\n');
    const html = markdownToHtml(md);
    return { output: { exports: { html, markdown: md } }, usage: { prompt: 0, completion: 0, costUsd: 0 }, model: 'deterministic', confidence: 1 };
  }
}

function safeParse(text: string): any { try { return JSON.parse(text); } catch { try { const m = text.match(/\{[\s\S]*\}/); return m ? JSON.parse(m[0]) : {}; } catch { return {}; } } }
function slugify(t: string): string { return t.toLowerCase().replace(/[^\w\s-]/g,'').replace(/\s+/g,'-').slice(0,75); }
function markdownToHtml(md: string): string { return md.replace(/^## (.+)$/gm,'<h2>$1</h2>').replace(/^### (.+)$/gm,'<h3>$1</h3>').replace(/\*\*(.+?)\*\*/g,'<strong>$1</strong>').replace(/\n\n/g,'</p><p>'); }
