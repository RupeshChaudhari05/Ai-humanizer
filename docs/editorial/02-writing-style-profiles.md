# Writing Style Profiles

> Companion to the editorial system. Defines reusable `WritingStyleProfile`
> configs consumed by Style, Tone, Vocabulary, Readability, and Body agents.

## Profile interface (TS)

```ts
interface WritingStyleProfile {
  name: string;
  description?: string;
  readingLevel: 'elementary' | 'intermediate' | 'advanced' | 'expert';
  audience: string;
  tone: string;
  personality: string[];
  vocabulary: 'simple' | 'standard' | 'technical' | 'literary';
  sentenceLength: { short: number; medium: number; long: number }; // proportions 0..1
  paragraphLength: { min: number; max: number };
  storytellingLevel: 'none' | 'light' | 'moderate' | 'heavy';
  technicalDepth: 'none' | 'overview' | 'detailed' | 'expert';
  persuasiveness: 'none' | 'subtle' | 'moderate' | 'strong';
  ctaStyle: 'none' | 'soft' | 'direct' | 'urgent';
  emojiUsage: 'none' | 'rare' | 'occasional' | 'frequent';
  contractions: boolean;
  firstPersonUsage: boolean;
  humor: 'none' | 'dry' | 'light' | 'playful';
  transitionPreference: 'minimal' | 'standard' | 'rich';
  headingPreference: 'minimal' | 'standard' | 'descriptive';
  formattingRules: { boldKeyTerms: boolean; useBlockquotes: boolean; useTables: boolean };
  listsPreference: 'none' | 'bulleted' | 'numbered' | 'mixed';
  examplesFrequency: 'none' | 'rare' | 'regular' | 'frequent';
  quoteFrequency: 'none' | 'rare' | 'regular' | 'frequent';
}
```

## Ready-to-use profiles

### 1. Technical / Developer

```jsonc
{
  "name": "Technical / Developer",
  "description": "Precise, code-heavy, assume technical literacy.",
  "readingLevel": "expert",
  "audience": "Software engineers, architects, technical decision-makers",
  "tone": "precise, pragmatic",
  "personality": ["analytical", "direct", "evidence-driven"],
  "vocabulary": "technical",
  "sentenceLength": { "short": 0.3, "medium": 0.5, "long": 0.2 },
  "paragraphLength": { "min": 40, "max": 150 },
  "storytellingLevel": "light",
  "technicalDepth": "expert",
  "persuasiveness": "subtle",
  "ctaStyle": "soft",
  "emojiUsage": "none",
  "contractions": true,
  "firstPersonUsage": true,
  "humor": "dry",
  "transitionPreference": "minimal",
  "headingPreference": "descriptive",
  "formattingRules": { "boldKeyTerms": true, "useBlockquotes": false, "useTables": true },
  "listsPreference": "bulleted",
  "examplesFrequency": "frequent",
  "quoteFrequency": "rare"
}
```

### 2. B2B SaaS Marketing

```jsonc
{
  "name": "B2B SaaS Marketing",
  "description": "Confident, benefit-led, skimmable with clear CTAs.",
  "readingLevel": "intermediate",
  "audience": "Founders, marketing leaders, ops managers",
  "tone": "confident, approachable, benefit-oriented",
  "personality": ["helpful", "authoritative", "energetic"],
  "vocabulary": "standard",
  "sentenceLength": { "short": 0.4, "medium": 0.45, "long": 0.15 },
  "paragraphLength": { "min": 30, "max": 100 },
  "storytellingLevel": "moderate",
  "technicalDepth": "overview",
  "persuasiveness": "moderate",
  "ctaStyle": "direct",
  "emojiUsage": "rare",
  "contractions": true,
  "firstPersonUsage": false,
  "humor": "light",
  "transitionPreference": "standard",
  "headingPreference": "descriptive",
  "formattingRules": { "boldKeyTerms": true, "useBlockquotes": true, "useTables": true },
  "listsPreference": "mixed",
  "examplesFrequency": "regular",
  "quoteFrequency": "regular"
}
```

### 3. Casual Blog

```jsonc
{
  "name": "Casual Blog",
  "description": "Conversational, relatable, story-driven.",
  "readingLevel": "intermediate",
  "audience": "General online readers",
  "tone": "warm, conversational, friendly",
  "personality": ["relatable", "curious", "playful"],
  "vocabulary": "simple",
  "sentenceLength": { "short": 0.5, "medium": 0.4, "long": 0.1 },
  "paragraphLength": { "min": 20, "max": 80 },
  "storytellingLevel": "heavy",
  "technicalDepth": "overview",
  "persuasiveness": "subtle",
  "ctaStyle": "soft",
  "emojiUsage": "occasional",
  "contractions": true,
  "firstPersonUsage": true,
  "humor": "light",
  "transitionPreference": "rich",
  "headingPreference": "standard",
  "formattingRules": { "boldKeyTerms": false, "useBlockquotes": true, "useTables": false },
  "listsPreference": "bulleted",
  "examplesFrequency": "frequent",
  "quoteFrequency": "regular"
}
```

### 4. Authoritative News / Editorial

```jsonc
{
  "name": "Authoritative News / Editorial",
  "description": "Formal, objective, third person, citation-heavy.",
  "readingLevel": "advanced",
  "audience": "Policy makers, professionals, general public seeking reliable info",
  "tone": "objective, measured, authoritative",
  "personality": ["impartial", "rigorous", "credible"],
  "vocabulary": "standard",
  "sentenceLength": { "short": 0.25, "medium": 0.55, "long": 0.2 },
  "paragraphLength": { "min": 50, "max": 160 },
  "storytellingLevel": "light",
  "technicalDepth": "detailed",
  "persuasiveness": "none",
  "ctaStyle": "none",
  "emojiUsage": "none",
  "contractions": false,
  "firstPersonUsage": false,
  "humor": "none",
  "transitionPreference": "standard",
  "headingPreference": "standard",
  "formattingRules": { "boldKeyTerms": false, "useBlockquotes": true, "useTables": true },
  "listsPreference": "none",
  "examplesFrequency": "rare",
  "quoteFrequency": "regular"
}
```

## How profiles are consumed

- **Body / Intro / Section writers**: `sentenceLength`, `paragraphLength`,
  `vocabulary`, `firstPersonUsage`, `contractions` → injected as hard
  constraints in the prompt.
- **Style / Tone / Vocabulary / Readability agents**: compare output against the
  profile and revise (`tone` must match; `vocabulary` tier enforced;
  readability grade must hit the band for `readingLevel`).
- **Final Editor**: holistic pass ensuring the profile's `personality` and
  `humor` are present without overdoing it.
- **Quality engine**: `toneConsistency`, `sentenceVariety`,
  `paragraphVariety` metrics use the profile's target bands as the scoring
  reference, so the *same* article scores differently against different profiles.
- **Editorial rule engine**: `paragraphLength.min/max` feed the
  `max_paragraph_length` rule automatically when no explicit rule overrides.

Profiles are stored in `writing_profiles.config` (Json), versioned
(`writing_profiles.version`), can be tenant-scoped or built-in, and override-able
per generation via `generateArticleSchema.styleProfileOverride`.
