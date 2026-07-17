# 15. Editorial Rule Engine

> Deliverable #15. Configurable rules that constrain generation and validate output.

## 15.1 Why a rule engine

Editorial guidelines differ per tenant, brand, and content type. Hard-coding
them into prompts is brittle and unauditable. Instead, rules are **first-class
configurable entities** that (a) are injected into agent prompts as constraints
and (b) are evaluated against the final article to produce violations.

## 15.2 Rule schema

```ts
interface EditorialRule {
  id?: string;
  name: string;
  ruleType:
    | 'max_paragraph_length'
    | 'min_heading_count'
    | 'max_passive_voice'
    | 'forbidden_phrases'
    | 'preferred_terminology'
    | 'brand_voice'
    | 'required_disclaimer'
    | 'required_cta'
    | 'required_citations'
    | 'required_examples';
  severity: 'info' | 'warning' | 'error';
  params: Record<string, unknown>;   // rule-type-specific
  appliesTo: string[];               // agent names or article types; [] = all
  enabled: boolean;
}
```

Stored in `editorial_rules` (`tenantId` nullable → built-in defaults).

## 15.3 Rule types & params

| ruleType | params | Evaluation |
|----------|--------|-----------|
| `max_paragraph_length` | `{ maxWords: 120 }` | any paragraph exceeding → error |
| `min_heading_count` | `{ min: 4 }` | fewer H2 than min → warning |
| `max_passive_voice` | `{ maxPct: 15 }` | passive % (POS tagger) > max → warning |
| `forbidden_phrases` | `{ phrases: ["in today's world", "delve into"] }` | regex/word match → error |
| `preferred_terminology` | `{ map: { "AI": ["artificial intelligence","a.i."] } }` | suggest preferred form → info |
| `brand_voice` | `{ do: ["confident","specific"], dont: ["hyperbolic","clickbait"] }` | LLM judges presence → warning |
| `required_disclaimer` | `{ regex: "This is not .* advice", placement: "end" }` | missing → error |
| `required_cta` | `{ contains: ["Subscribe","Get started"] }` | missing → warning |
| `required_citations` | `{ min: 3, ymylMin: 6 }` | citations < min → error |
| `required_examples` | `{ min: 2 }` | count examples (`for example`, code blocks) < min → warning |

## 15.4 Evaluation pipeline

```mermaid
flowchart LR
  R[(Editorial Rules<br/>enabled, appliesTo)] --> EVAL
  A([Article text]) --> ANAL[Analyze: paragraphs, headings, POS, citations, examples]
  ANAL --> EVAL[RuleEvaluator<br/>one checker per ruleType]
  EVAL --> V[Violations[]]
  V -->|error count > 0| BLOCK[Block auto-publish → REVIEW]
  V -->|warnings only| WARN[Allow publish + surface to editor]
  V --> FEED[Feed back into refinement agents]
```

## 15.5 RuleEvaluator (sketch)

```ts
@Injectable()
export class RuleEvaluator {
  private readonly checkers: Record<string, RuleChecker>;
  async evaluate(article: AnalyzedArticle, rules: EditorialRule[]): Promise<Violation[]> {
    const out: Violation[] = [];
    for (const rule of rules.filter(r => r.enabled && this.applies(article, r))) {
      const checker = this.checkers[rule.ruleType];
      const violations = await checker.check(article, rule);
      out.push(...violations);
    }
    return out;
  }
}
interface Violation { ruleId: string; ruleType: string; severity: 'info'|'warning'|'error';
  message: string; location?: { section: string; paragraph?: number }; suggestion?: string; }
```

## 15.6 Rules → agents

Rules are also injected into agent prompts at build time:

```
<editorial_constraints>
- Paragraphs must not exceed 120 words.
- Avoid these phrases: "in today's world", "delve into".
- Include a disclaimer at the end matching: /This is not .* advice/.
- Use "artificial intelligence" instead of "AI" on first use.
</editorial_constraints>
```

This dual approach (prompt + post-eval) catches both prevention and slip-through.

## 15.7 Override & approval workflow

- Violations surface in the editor UI with severity chips.
- An `error` violation blocks `autoPublish`; a user with `Editor+` role can
  **approve with reason** (recorded in `audit_logs`) to override.
- Overrides are tracked per article and surfaced in QA reports.

## 15.8 Example rule configs

```jsonc
// B2B SaaS — concise, citation-heavy
[
  { "name":"No filler openers", "ruleType":"forbidden_phrases", "severity":"error",
    "params":{ "phrases":["in today's fast-paced world","delve into","in conclusion"] }, "appliesTo":[], "enabled":true },
  { "name":"Paragraph cap", "ruleType":"max_paragraph_length", "severity":"warning",
    "params":{ "maxWords":100 }, "appliesTo":[], "enabled":true },
  { "name":"Legal disclaimer", "ruleType":"required_disclaimer", "severity":"error",
    "params":{ "regex":"This information does not constitute .* advice", "placement":"end" }, "appliesTo":["legal","finance"], "enabled":true }
]
```

The engine is intentionally open: new `ruleType`s are added by implementing a
`RuleChecker` and registering it — no schema migration for the data, since
`params` is JSON.
