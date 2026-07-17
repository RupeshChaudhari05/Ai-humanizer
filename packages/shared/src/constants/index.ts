/**
 * App-wide constants. Centralized to avoid magic strings/numbers.
 */

export const APP_NAME = 'AI Writing Platform';

export const API_PREFIX_DEFAULT = 'api';
export const API_VERSION_DEFAULT = 'v1';

/** Standard cache TTLs (seconds). */
export const CACHE_TTL = {
  SHORT: 60,
  MEDIUM: 300,
  LONG: 1800,
  XLONG: 3600,
  DAY: 86400,
} as const;

export const REDIS_NAMESPACES = {
  CACHE: 'cache',
  SESSION: 'session',
  TOKEN_DENYLIST: 'denylist',
  RATE_LIMIT: 'rl',
  IDEMPOTENCY: 'idem',
  LOCK: 'lock',
  FEATURE_FLAG: 'ff',
} as const;

export const QUEUES = {
  ARTICLE_GENERATION: 'article-generation',
  EMBEDDING_SYNC: 'embedding-sync',
  EXPORT: 'export',
  MEDIA_PROCESSING: 'media-processing',
  NOTIFICATION: 'notification',
  ANALYTICS_AGGREGATION: 'analytics-aggregation',
} as const;

export type QueueName = (typeof QUEUES)[keyof typeof QUEUES];

export const DEFAULT_PAGE_SIZE = 20;
export const MAX_PAGE_SIZE = 100;

export const SCORING = {
  MIN_PASS: 70,
  TARGET: 85,
  EXCELLENT: 90,
} as const;

export const SEO_LIMITS = {
  TITLE_MIN: 30,
  TITLE_MAX: 60,
  META_MIN: 120,
  META_MAX: 160,
  SLUG_MAX: 75,
} as const;

export const TOKEN_BUDGETS = {
  /** Max tokens an orchestrator may spend on a single article unless overridden. */
  DEFAULT_ARTICLE: 120_000,
  RESEARCH_AGENT: 8_000,
  WRITING_AGENT: 6_000,
} as const;
