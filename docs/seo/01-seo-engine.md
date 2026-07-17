# 14. SEO Engine Design

> Deliverable #14. The pipeline that turns a finished article into a complete
> on-page + technical SEO package.

## 14.1 Pipeline

```mermaid
flowchart LR
  A([Article]) --> KR[Keyword research<br/>+ entity/LSI extraction]
  KR --> CL[Keyword clustering]
  CL --> ON[On-page gen:<br/>title/meta/slug/canonical/TOC]
  ON --> SCH[Schema gen:<br/>Article/FAQ/Breadcrumb JSON-LD]
  SCH --> SOC[Social tags:<br/>OpenGraph + Twitter]
  SOC --> LNK[Linking:<br/>internal + external suggestions]
  LNK --> IMG[Images:<br/>alt text + generation prompts]
  IMG --> OUT([SeoReport])
```

## 14.2 SeoReport shape (TS, abridged)

```ts
interface SeoReport {
  articleId: string;
  seoTitle: string;            // 30–60 chars, keyword near front
  metaDescription: string;     // 120–160 chars, CTA-ish
  slug: string;                // 3–80 chars, kebab-case
  canonicalUrl?: string;
  tableOfContents: { heading: string; anchor: string }[];
  jsonLd: Record<string, unknown>;          // merged Article + FAQ + Breadcrumb
  openGraph: { title: string; description: string; type: string; image?: string };
  twitterCard: { card: 'summary'|'summary_large_image'; title: string; description: string; image?: string };
  internalLinks: { url: string; anchor: string }[];
  externalReferences: { url: string; title: string }[];
  keywordClusters: { cluster: string; keywords: string[] }[];
  lsiKeywords: string[];
  entities: { name: string; type: string; salience: number }[];
}
```

## 14.3 On-page generation rules

### Title (`seoTitle`)
- Length band **30–60 chars** (`SEO_LIMITS.TITLE_MIN/MAX`).
- Primary keyword within first 60 chars, ideally first 3 words.
- Include a power/number word when appropriate (`Guide`, `2026`, `7 Ways`).
- Algorithm: candidate generation (LLM, 5 variants) → score by
  `keywordPosition·w1 + lengthFit·w2 + powerWord·w3 + ctrModel·w4` → pick best.

### Meta description
- **120–160 chars**; include primary keyword once + a soft CTA.
- Avoid duplicate with title; must read as a complete sentence.

### Slug
- kebab-case, ≤ 75 chars, lowercase, strip stop words & punctuation.
- Preserve primary keyword intact; append `-{{id}}` only on collision.

### Canonical URL
- `{publicBaseUrl}/{category-slug}/{slug}`; configurable per project.

### Table of Contents
- Built from H2/H3 structure; anchors = slugified headings (unique via suffix).

## 14.4 Schema (JSON-LD)

Three graph nodes merged into one `<script type="application/ld+json">`:

```jsonc
{
  "@context": "https://schema.org",
  "@graph": [
    {
      "@type": "Article",
      "headline": "{{seoTitle}}",
      "description": "{{metaDescription}}",
      "datePublished": "2026-07-08",
      "dateModified": "2026-07-08",
      "author": { "@type": "Person", "name": "{{author}}" },
      "publisher": { "@type": "Organization", "name": "{{org}}", "logo": { "@type": "ImageObject", "url": "{{logo}}" } },
      "image": "{{featuredImage}}",
      "mainEntityOfPage": { "@type": "WebPage", "@id": "{{canonical}}" }
    },
    {
      "@type": "FAQPage",
      "mainEntity": [
        { "@type": "Question", "name": "...", "acceptedAnswer": { "@type": "Answer", "text": "..." } }
      ]
    },
    {
      "@type": "BreadcrumbList",
      "itemListElement": [
        { "@type": "ListItem", "position": 1, "name": "Home", "item": "{{base}}" },
        { "@type": "ListItem", "position": 2, "name": "{{category}}", "item": "{{categoryUrl}}" },
        { "@type": "ListItem", "position": 3, "name": "{{seoTitle}}" }
      ]
    }
  ]
}
```

Validated post-generation against schema.org shape (Zod) — never emit invalid JSON-LD.

## 14.5 Social tags

- **OpenGraph**: `og:title` (title, ≤60), `og:description` (meta, ≤160),
  `og:type=article`, `og:image` (1200×630), `og:url=canonical`.
- **Twitter**: `twitter:card=summary_large_image` when a hero image exists else
  `summary`; mirrors OG title/description/image.

## 14.6 Linking

- **Internal links**: query Meilisearch for same-tenant articles sharing
  keywords/entities; rank by relevance + PageRank-like authority; suggest 3–7
  anchors. Stored in `internal_links` with `suggested=true` until editor approves.
- **External references**: from citations + RAG sources; filter to high-authority
  domains; default `rel="noopener nofollow"` unless allowlisted as dofollow.

## 14.7 Keyword research, entities, LSI, clusters

| Output | Method |
|--------|--------|
| Primary/secondary keywords | Keyword Research agent (SERP + volume data if integrated; else LLM-estimated) |
| LSI keywords | Co-occurrence analysis on top-RAG + SERP snippets; embedding nearest neighbors of primary keyword |
| Entities | LLM extraction (spaCy NER fallback) typed (Person/Org/Concept/Place) with salience |
| Keyword clusters | Embed keywords → K-means / HDBSCAN → label each cluster by its centroid term |

## 14.8 Images

- **Image prompts**: Image Prompt agent emits a descriptive prompt per
  placement (hero/inline) consistent with brand style → handed to DALL-E /
  Stable Diffusion / stock search.
- **Alt text**: Image Alt Text agent generates descriptive, keyword-aware alt
  (≤125 chars), stored on `media.altText`.

## 14.9 Validation & gates

Before persisting `SeoReport`:
- title/meta within length bands (or regenerate).
- slug uniqueness within `(tenantId, projectId)`.
- JSON-LD validates against schema.
- At least 1 internal + 1 external link suggested (else flag).
These gates feed the `seoScore` metric in the quality engine.
