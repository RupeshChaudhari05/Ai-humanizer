# 33. Coding Standards

> Deliverable #33. The rules that keep a large codebase legible & safe.

## 33.1 Tooling

- **ESLint** (`@typescript-eslint`, `eslint-plugin-nestjs`, import ordering,
  no-floating-promises, no-unused-vars error).
- **Prettier** (config in repo): single quotes, trailing comma all, 100 cols.
- **TypeScript** strict; `noImplicitAny`, `strictNullChecks`, `noFallthroughCasesInSwitch`.
- Commit lint via **commitlint** (Conventional Commits).
- Branch protection + required reviews + signed commits.

## 33.2 Naming

| Element | Convention | Example |
|---------|-----------|---------|
| Files | kebab-case | `article.service.ts` |
| Classes | PascalCase | `ArticleService` |
| Interfaces | PascalCase, no `I` prefix (DTOs may use `Dto` suffix) | `ArticleRepository`, `CreateArticleDto` |
| Types/Enums | PascalCase | `ArticleStatus` |
| Functions/vars | camelCase | `findById` |
| Constants | UPPER_SNAKE | `MAX_PAGE_SIZE` |
| DB tables | snake_case (plural) | `article_versions` |
| Env vars | UPPER_SNAKE | `REDIS_HOST` |

## 33.3 Project layout conventions

- One class per file; filename matches class (`article.service.ts` → `ArticleService`).
- Import order: node → external → `@aiwp/shared` → internal absolute (`@/`) → relative.
- Barrel files only at package roots; avoid deep barrels.
- No business logic in controllers (delegate to application services).
- No Prisma types crossing the API boundary (map to DTOs).

## 33.4 Error handling

- **Domain errors**: typed `class DomainError extends Error`; thrown from domain
  layer; mapped to HTTP by a global exception filter.
- **Result pattern** optional for expected failures (e.g., `Result<T,E>`).
- Never swallow errors; always log with context. `throw new Error('x')` banned —
  use a named error class.
- Global `HttpExceptionFilter` emits RFC7807 envelopes.

## 33.5 Validation

- **Zod** is the source of truth (in `@aiwp/shared`); a `ZodValidationPipe`
  wires schemas to Nest routes. `class-validator` avoided to keep one system.
- Never trust inbound data; validate at the boundary, trust inside.
- Output DTOs serialized with `class-transformer` (`whitelist`, `forbidNonWhitelisted`).

## 33.6 Dependency injection

- Constructor injection only (no property injection).
- Provide interfaces (ports) as tokens; implement in infra; inject by token.
- Keep modules cohesive; cross-module calls go through application services,
  never reaching into another module's repository.

## 33.7 Logging

- **Pino** structured JSON; one logger per process with child loggers per
  request (`logger.child({ requestId, tenantId, userId })`).
- Log levels used correctly: `error` (alertable), `warn` (investigate), `info`
  (lifecycle), `debug` (verbose, off in prod).
- Never log secrets/PII (a redaction filter strips known fields).
- Correlation id propagated end-to-end (incl. to LLM call attributes).

## 33.8 Commits & PRs

- Conventional Commits: `feat(agent): add faq generator`, `fix(seo): trim title`.
- PR template: summary, risk, test plan, screenshots (UI), checklist.
- Small, reviewable PRs (< ~400 lines ideal); split big changes.
- Code review checklist: tests added? error paths covered? tenant-safe?
  logging meaningful? no secrets? perf-relevant query reviewed?

## 33.9 Architecture Decision Records (ADRs)

- `docs/adr/NNNN-title.md` capturing context, decision, consequences.
- Required for non-obvious choices (e.g., "Why BullMQ over Kafka", "Why shared
  schema tenancy"). ADRs are immutable; supersede with a new one.

## 33.10 Good vs bad (illustrative)

```ts
// BAD: logic in controller, any, raw error, no validation
@app.Post('articles')
create(@Body() body: any) {
  return this.prisma.article.create({ data: body }); // injection + leakage
}

// GOOD: thin controller, validated DTO, service delegates to domain
@Post('articles')
@Scopes('articles:write')
async create(@Body(new ZodValidationPipe(createArticleSchema)) dto: CreateArticleInput,
             @CurrentUser() user: AuthUser) {
  return this.articles.createArticle({ ...dto, userId: user.id, tenantId: user.tenantId });
}
```
