# 13. Quality Scoring Algorithm

> Deliverable #13. Weighted scoring engine. Each metric yields
> `{score, confidence, reason, improvementSuggestions}`.

## 13.1 Architecture

```mermaid
flowchart LR
  ART([Article]) --> SPLIT[Text analysis: sentences, paragraphs, POS, entities]
  SPLIT --> M1[Readability] & M2[Grammar] & M3[Vocabulary] & M4[Sentence Variety]
  SPLIT --> M5[SEO] & M6[FactConfidence] & M7[Originality] & M8[EEAT]
  M1 & M2 & M3 & M4 & M5 & M6 & M7 & M8 --> W[Weighted aggregator]
  W --> OUT([QualityReport])
```

Metrics split into two families:
- **Deterministic** (code-computed, fully reproducible): readability, sentence
  variety, paragraph variety, keyword density, redundancy, spelling.
- **LLM-assisted** (model judgment + heuristic cross-check): grammar nuance,
  tone consistency, transition quality, semantic coverage, EEAT, fact confidence.

For LLM-assisted metrics the **math is never trusted to the LLM** — numeric
values are computed in code and the LLM only supplies reasoning/suggestions;
its proposed numbers are sanity-bounded.

## 13.2 Metric definitions

### 13.2.1 Readability
- **Formula**: Flesch Reading Ease `206.835 − 1.015·(words/sentences) − 84.6·(syllables/words)`;
  convert to 0–100 via a piecewise map (higher = easier).
- **Confidence**: 1.0 (deterministic).
- **Suggestion**: if grade > target (from profile), suggest splitting long sentences.

### 13.2.2 Grammar
- Code pass: `write-good`/`LanguageTool` rules → error count.
- **Score**: `100 · (1 − errors/maxErrors)`, `maxErrors = max(1, words/250)`.
- **Confidence**: 0.85 (rules have false positives).
- **Suggestions**: list top errors with fixes.

### 13.2.3 Spelling
- Hunspell; **score** `100·(1 − misspellings/words)`.

### 13.2.4 Vocabulary Diversity
- **Type-Token Ratio (TTR)** adjusted for length:
  `MTLD (Measure of Textual Lexical Diversity)`.
- **Score**: map MTLD (0–~2.0) to 0–100 with target band by profile.

### 13.2.5 Sentence Variety
- stddev of sentence word-lengths → normalize against an ideal band.
- **Score**: `100 − |σ − idealσ|·k`, floor 0.

### 13.2.6 Paragraph Variety
- stddev of paragraph word-counts within profile-defined `[min,max]`.

### 13.2.7 Transition Quality
- LLM judges connective quality (0–1) on a sample of paragraph boundaries;
  cross-check by counting discourse markers (`however`, `therefore`, `for example`).
- **Confidence**: 0.7.

### 13.2.8 Tone Consistency
- Embed each paragraph; compute mean pairwise cosine; **score** maps high
  consistency → high (but penalize monotony).

### 13.2.9 Heading Structure
- Checks: presence of H1, sequential H2/H3 nesting, no skipped levels, ≥ profile
  `minHeadingCount`, heading length ≤ 70 chars.

### 13.2.10 SEO Score
- Composite (see SEO engine): title length, meta length, keyword in title/H1/
  first paragraph, density 0.5–2.5%, internal/external link presence, alt text
  coverage. Output range 0–100.

### 13.2.11 Fact Confidence
- From Fact Verification agent: `verified/total` claims.
- **Score**: `100·verified/total`; **confidence** = sample size factor.

### 13.2.12 Citation Coverage
- % of factual claims with an attributable citation.
- Target ≥ 80% for YMYL topics.

### 13.2.13 Originality
- Embed full text; query Qdrant for nearest neighbor among public + own corpus;
  **score** = `100·(1 − maxSimilarity)`; flag if any chunk > 0.9.

### 13.2.14 Redundancy
- Within-doc cosine similarity matrix; **score** penalizes high pairwise blocks.

### 13.2.15 Keyword Distribution
- Coefficient of variation of keyword frequency across sections; even spread → high.

### 13.2.16 Semantic Coverage
- LLM compares article's covered entities vs. the top-10 SERP entities / outline
  intent list; **score** = covered/expected.

### 13.2.17 User Intent Coverage
- Intent Detection agent's intent items; check each addressed (LLM + keyword).

### 13.2.18 EEAT (composite)
- **Experience**: first-person evidence, examples, specifics (heuristic + LLM).
- **Expertise**: technical depth vs. profile; citation authority tier.
- **Authoritativeness**: domain authority of cited sources; author byline.
- **Trustworthiness**: disclaimers, dates, contact/author info, transparency.
- Each sub-metric returns its own `{score, confidence, reason, suggestions}`;
  EEAT = weighted average of the four.

## 13.3 Weighted overall score

```ts
const WEIGHTS = {
  readability: 0.10, grammar: 0.10, spelling: 0.04,
  vocabularyDiversity: 0.06, sentenceVariety: 0.06, paragraphVariety: 0.04,
  transitionQuality: 0.05, toneConsistency: 0.05, headingStructure: 0.04,
  seoScore: 0.08, factConfidence: 0.08, citationCoverage: 0.06,
  originality: 0.06, redundancy: 0.04, keywordDistribution: 0.04,
  semanticCoverage: 0.05, userIntentCoverage: 0.05, eeat: 0.10, // eeat itself = avg of 4
};
// weights sum to 1.00 (eefat contributes 0.10 already)
function overall(metrics) {
  let sum = 0, wsum = 0;
  for (const [k, w] of Object.entries(WEIGHTS)) {
    sum += metrics[k].score * w * metrics[k].confidence; // confidence-weighted
    wsum += w * metrics[k].confidence;
  }
  return { score: sum / wsum, confidence: avgConfidence(metrics) };
}
```

Low-confidence metrics contribute proportionally less; if overall confidence
drops below 0.6, the report flags `needs-review`.

## 13.4 QualityReport shape (TS)

```ts
interface QualityReport {
  articleId: string;
  overall: MetricScore;
  metrics: {
    readability: MetricScore; grammar: MetricScore; spelling: MetricScore;
    vocabularyDiversity: MetricScore; sentenceVariety: MetricScore;
    paragraphVariety: MetricScore; transitionQuality: MetricScore;
    toneConsistency: MetricScore; headingStructure: MetricScore;
    seoScore: MetricScore; factConfidence: MetricScore;
    citationCoverage: MetricScore; originality: MetricScore;
    redundancy: MetricScore; keywordDistribution: MetricScore;
    semanticCoverage: MetricScore; userIntentCoverage: MetricScore;
    eeat: { experience: MetricScore; expertise: MetricScore;
            authoritativeness: MetricScore; trustworthiness: MetricScore };
  };
  generatedAt: string; // ISO
}
interface MetricScore {
  score: number;          // 0..100
  confidence: number;     // 0..1
  reason: string;
  improvementSuggestions: string[];
}
```

## 13.5 Sample report (excerpt)

```json
{
  "overall": { "score": 87, "confidence": 0.91, "reason": "Strong coverage, minor grammar" },
  "metrics": {
    "readability": { "score": 82, "confidence": 1, "reason": "Flesch 58 (grade 9)", "improvementSuggestions": ["Split 3 sentences >30 words"] },
    "factConfidence": { "score": 95, "confidence": 0.8, "reason": "19/20 claims verified", "improvementSuggestions": ["Cite source for claim in §3"] },
    "eeat": {
      "experience": { "score": 80, "confidence": 0.7, "reason": "Limited first-person evidence", "improvementSuggestions": ["Add a worked example"] },
      "expertise": { "score": 92, "confidence": 0.8, "reason": "Technical depth matches profile", "improvementSuggestions": [] },
      "authoritativeness": { "score": 88, "confidence": 0.75, "reason": "Cited 3 .gov/.edu sources", "improvementSuggestions": [] },
      "trustworthiness": { "score": 90, "confidence": 0.85, "reason": "Disclaimer + dates present", "improvementSuggestions": [] }
    }
  }
}
```

## 13.6 Gating behavior

- `overall.score < MIN_PASS (70)` → block auto-publish; return to REVIEW.
- `overall.score < TARGET (85)` → suggest refinement pass (Style/Readability agents).
- Any metric < 50 → targeted re-run of the responsible agent(s).
- Confidence-weighted overall prevents a single low-confidence metric from
  dominating the decision.
