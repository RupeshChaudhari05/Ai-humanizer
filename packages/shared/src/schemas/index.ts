/**
 * Zod schemas — the single source of truth for runtime validation across
 * the API (request DTOs) and the agent contracts (input/output validation).
 */
import { z } from 'zod';

// ---------- Auth ----------

export const loginSchema = z.object({
  email: z.string().email().max(254),
  password: z.string().min(8).max(128),
});

export const registerSchema = z.object({
  email: z.string().email().max(254),
  password: z.string().min(8).max(128),
  fullName: z.string().min(2).max(120),
  organizationName: z.string().min(2).max(120).optional(),
  tenantName: z.string().min(2).max(120).optional(),
});

export const refreshTokenSchema = z.object({
  refreshToken: z.string().min(10),
});

// ---------- Article generation ----------

export const generateArticleSchema = z.object({
  topic: z.string().min(3).max(300),
  projectId: z.string().uuid(),
  primaryKeyword: z.string().min(2).max(120),
  secondaryKeywords: z.array(z.string().min(2).max(120)).max(30).default([]),
  writingProfileId: z.string().uuid().optional(),
  targetWordCount: z.number().int().min(300).max(8000).default(1500),
  language: z.string().length(2).default('en'),
  audience: z.string().max(300).optional(),
  tone: z.string().max(80).optional(),
  outputFormats: z
    .array(
      z.enum([
        'html',
        'markdown',
        'plain',
        'json',
        'amp',
        'docx',
        'pdf',
        'email',
        'social_summary',
        'linkedin',
        'twitter_thread',
        'newsletter',
      ]),
    )
    .default(['html', 'markdown']),
  styleProfileOverride: z.record(z.unknown()).optional(),
  editorialRuleSetId: z.string().uuid().optional(),
  autoPublish: z.boolean().default(false),
  modelTier: z.enum(['economy', 'balanced', 'premium']).default('balanced'),
  priority: z.enum(['LOW', 'NORMAL', 'HIGH', 'CRITICAL']).default('NORMAL'),
  idempotencyKey: z.string().max(120).optional(),
});

// ---------- Writing style profile ----------

export const writingProfileSchema = z.object({
  name: z.string().min(2).max(120),
  description: z.string().max(600).optional(),
  readingLevel: z.enum(['elementary', 'intermediate', 'advanced', 'expert']),
  audience: z.string().max(200),
  tone: z.string().max(80),
  personality: z.array(z.string()).default([]),
  vocabulary: z.enum(['simple', 'standard', 'technical', 'literary']),
  sentenceLength: z.object({
    short: z.number().min(0).max(1),
    medium: z.number().min(0).max(1),
    long: z.number().min(0).max(1),
  }),
  paragraphLength: z.object({
    min: z.number().int().min(20),
    max: z.number().int().max(600),
  }),
  storytellingLevel: z.enum(['none', 'light', 'moderate', 'heavy']),
  technicalDepth: z.enum(['none', 'overview', 'detailed', 'expert']),
  persuasiveness: z.enum(['none', 'subtle', 'moderate', 'strong']),
  ctaStyle: z.enum(['none', 'soft', 'direct', 'urgent']),
  emojiUsage: z.enum(['none', 'rare', 'occasional', 'frequent']),
  contractions: z.boolean().default(true),
  firstPersonUsage: z.boolean().default(false),
  humor: z.enum(['none', 'dry', 'light', 'playful']),
  transitionPreference: z.enum(['minimal', 'standard', 'rich']),
  headingPreference: z.enum(['minimal', 'standard', 'descriptive']),
  formattingRules: z
    .object({
      boldKeyTerms: z.boolean().default(true),
      useBlockquotes: z.boolean().default(true),
      useTables: z.boolean().default(true),
    })
    .default({}),
  listsPreference: z.enum(['none', 'bulleted', 'numbered', 'mixed']),
  examplesFrequency: z.enum(['none', 'rare', 'regular', 'frequent']),
  quoteFrequency: z.enum(['none', 'rare', 'regular', 'frequent']),
});

// ---------- Quality report ----------

export const metricScoreSchema = z.object({
  score: z.number().min(0).max(100),
  confidence: z.number().min(0).max(1),
  reason: z.string(),
  improvementSuggestions: z.array(z.string()).default([]),
});

export const qualityReportSchema = z.object({
  articleId: z.string().uuid(),
  overall: metricScoreSchema,
  metrics: z.object({
    readability: metricScoreSchema,
    grammar: metricScoreSchema,
    spelling: metricScoreSchema,
    vocabularyDiversity: metricScoreSchema,
    sentenceVariety: metricScoreSchema,
    paragraphVariety: metricScoreSchema,
    transitionQuality: metricScoreSchema,
    toneConsistency: metricScoreSchema,
    headingStructure: metricScoreSchema,
    seoScore: metricScoreSchema,
    factConfidence: metricScoreSchema,
    citationCoverage: metricScoreSchema,
    originality: metricScoreSchema,
    redundancy: metricScoreSchema,
    keywordDistribution: metricScoreSchema,
    semanticCoverage: metricScoreSchema,
    userIntentCoverage: metricScoreSchema,
    eeat: z.object({
      experience: metricScoreSchema,
      expertise: metricScoreSchema,
      authoritativeness: metricScoreSchema,
      trustworthiness: metricScoreSchema,
    }),
  }),
  generatedAt: z.string().datetime(),
});

// ---------- SEO report ----------

export const seoReportSchema = z.object({
  articleId: z.string().uuid(),
  seoTitle: z.string().min(10).max(75),
  metaDescription: z.string().min(70).max(170),
  slug: z.string().min(3).max(80),
  canonicalUrl: z.string().url().optional(),
  tableOfContents: z.array(z.object({ heading: z.string(), anchor: z.string() })),
  jsonLd: z.record(z.unknown()),
  openGraph: z.object({
    title: z.string(),
    description: z.string(),
    type: z.string().default('article'),
    image: z.string().optional(),
  }),
  twitterCard: z.object({
    card: z.enum(['summary', 'summary_large_image']),
    title: z.string(),
    description: z.string(),
    image: z.string().optional(),
  }),
  internalLinks: z.array(z.object({ url: z.string(), anchor: z.string() })),
  externalReferences: z.array(z.object({ url: z.string().url(), title: z.string() })),
  keywordClusters: z.array(z.object({ cluster: z.string(), keywords: z.array(z.string()) })),
  lsiKeywords: z.array(z.string()),
  entities: z.array(z.object({ name: z.string(), type: z.string(), salience: z.number() })),
});

// ---------- Editorial rule ----------

export const editorialRuleSchema = z.object({
  id: z.string().uuid().optional(),
  name: z.string().min(2).max(120),
  ruleType: z.enum([
    'max_paragraph_length',
    'min_heading_count',
    'max_passive_voice',
    'forbidden_phrases',
    'preferred_terminology',
    'brand_voice',
    'required_disclaimer',
    'required_cta',
    'required_citations',
    'required_examples',
  ]),
  severity: z.enum(['info', 'warning', 'error']),
  params: z.record(z.unknown()),
  appliesTo: z.array(z.string()).default([]),
  enabled: z.boolean().default(true),
});

// ---------- LLM config ----------

export const llmConfigSchema = z.object({
  provider: z.enum(['openai', 'anthropic', 'gemini', 'openrouter', 'deepseek', 'ollama']),
  model: z.string().min(1),
  temperature: z.number().min(0).max(2).default(0.7),
  maxTokens: z.number().int().min(1).max(200000).default(4096),
  topP: z.number().min(0).max(1).default(1),
  timeoutMs: z.number().int().min(1000).default(60000),
  failover: z
    .array(
      z.object({
        provider: z.enum(['openai', 'anthropic', 'gemini', 'openrouter', 'deepseek', 'ollama']),
        model: z.string(),
      }),
    )
    .default([]),
});
