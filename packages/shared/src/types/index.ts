/**
 * Shared domain types & DTOs used across API and Web. Keep these Zod-free
 * (use schemas/index.ts for runtime validation).
 */
import type { z } from 'zod';
import type {
  generateArticleSchema,
  writingProfileSchema,
  qualityReportSchema,
  seoReportSchema,
  editorialRuleSchema,
  llmConfigSchema,
} from '../schemas';

// ---------- Enums (string unions for type-safety) ----------

export type Role =
  | 'SuperAdmin'
  | 'OrgAdmin'
  | 'Editor'
  | 'Writer'
  | 'SEO Specialist'
  | 'Reviewer'
  | 'Viewer'
  | 'API Only'
  | 'Billing';

export type ArticleStatus =
  | 'DRAFT'
  | 'GENERATING'
  | 'REVIEW'
  | 'PUBLISHED'
  | 'ARCHIVED'
  | 'FAILED';

export type GenerationJobStatus =
  | 'QUEUED'
  | 'RUNNING'
  | 'COMPLETED'
  | 'FAILED'
  | 'CANCELLED'
  | 'PARTIAL';

export type JobPriority = 'LOW' | 'NORMAL' | 'HIGH' | 'CRITICAL';

export type LLMProvider =
  | 'openai'
  | 'anthropic'
  | 'gemini'
  | 'openrouter'
  | 'deepseek'
  | 'ollama';

export type OutputFormat =
  | 'html'
  | 'markdown'
  | 'plain'
  | 'json'
  | 'amp'
  | 'docx'
  | 'pdf'
  | 'email'
  | 'social_summary'
  | 'linkedin'
  | 'twitter_thread'
  | 'newsletter';

export type AgentPhase =
  | 'research'
  | 'planning'
  | 'drafting'
  | 'refinement'
  | 'seo'
  | 'export'
  | 'qa';

// ---------- Auth ----------

export interface JwtPayload {
  sub: string; // userId
  email: string;
  tenantId: string;
  orgId: string;
  roles: Role[];
  scopes: string[];
  jti: string; // access token id (denylist target)
  sid: string; // session id
  type: 'access' | 'refresh';
  iat?: number;
  exp?: number;
}

export interface AuthTokens {
  accessToken: string;
  refreshToken: string;
  expiresIn: number;
  tokenType: 'Bearer';
}

// ---------- Zod-inferred DTOs (single source of truth) ----------

export type GenerateArticleInput = z.infer<typeof generateArticleSchema>;
export type WritingProfile = z.infer<typeof writingProfileSchema>;
export type QualityReport = z.infer<typeof qualityReportSchema>;
export type SeoReport = z.infer<typeof seoReportSchema>;
export type EditorialRule = z.infer<typeof editorialRuleSchema>;
export type LlmConfig = z.infer<typeof llmConfigSchema>;

// ---------- Pagination ----------

export interface Paginated<T> {
  items: T[];
  nextCursor: string | null;
  hasMore: boolean;
  total?: number;
}

export interface PaginationQuery {
  limit?: number;
  cursor?: string;
}

// ---------- API envelope ----------

export interface ApiError {
  type: string;
  title: string;
  status: number;
  detail?: string;
  instance?: string;
  errors?: Array<{ field: string; message: string }>;
}

// ---------- Agent runtime types ----------

export interface AgentContext {
  tenantId: string;
  orgId: string;
  userId: string;
  articleId: string;
  projectId: string;
  /** Shared mutable blackboard passed between agents. */
  blackboard: Record<string, unknown>;
  abortSignal?: AbortSignal;
  correlationId: string;
}

export interface AgentResult<TOutput = unknown> {
  agentName: string;
  success: boolean;
  confidence: number; // 0..1
  output: TOutput;
  tokensUsed: { prompt: number; completion: number };
  costUsd: number;
  model: string;
  durationMs: number;
  warnings?: string[];
  retries?: number;
}
