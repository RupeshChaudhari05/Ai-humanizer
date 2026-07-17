# 16. REST API Specifications

This document specifies the public REST API surface for the Enterprise Multi-Agent AI Writing Platform. The API is implemented as a NestJS backend exposing versioned JSON endpoints over HTTPS. It is the canonical contract for the web client, CLI, integrations, and partner systems.

---

## 16.1 Conventions

### 16.1.1 Base URL & Versioning

```
https://{tenant}.api.ai-writing-platform.io/api/v1
```

- **URI versioning** via the `/api/v1` prefix. A new major version (`/api/v2`) is introduced for breaking changes; the previous version is supported for at least 12 months in parallel.
- **Per-tenant subdomain** (`{tenant}.api...`) routes traffic to tenant-scoped clusters and is the primary tenant hint. A header fallback `X-Tenant-Id` is accepted for on-prem / single-tenant deployments.
- All paths are **lower-kebab-case**, resource collections are plural nouns (`/articles`, `/prompts`).
- Only `GET`, `POST`, `PATCH`, `PUT`, `DELETE` are used. `PATCH` is partial update; `PUT` is full replace.

### 16.1.2 Content Type & Serialization

- Request and response bodies are `application/json; charset=utf-8` unless documented otherwise (media uploads use `multipart/form-data`).
- All timestamps are **ISO 8601 UTC** strings (`2026-07-08T14:23:11.000Z`).
- All identifiers are **ULIDs** (26 chars, sortable) exposed as strings.
- Monetary values are integers in the smallest currency unit (cents).

### 16.1.3 Authentication

Every request must carry a valid JWT access token (see `02-authentication-flow.md`):

```
Authorization: Bearer eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9...
```

The token encodes `sub`, `tenantId`, `orgId`, `scopes[]`, and `roles[]`. Endpoints declare required scopes (e.g. `articles:write`). Public endpoints (login, register, health) are exempt.

### 16.1.4 Idempotency

`POST`, `PUT`, and `PATCH` mutations accept an optional `Idempotency-Key` header (UUID v4 recommended). The server stores the request hash + response for 24 hours in Redis keyed by `(tenantId, userId, key)`. A replay returns the cached response with `200` and header `Idempotency-Replay: true`. A collision with a different body returns `409 Conflict`.

```
Idempotency-Key: 4f9d2a1e-7c3b-4e8a-9f1d-2a3b4c5d6e7f
```

### 16.1.5 Pagination

Cursor-based pagination for all list endpoints. Clients pass a `cursor` (opaque base64 token) and `limit` (1–100, default 25). The response returns `nextCursor` (`null` when exhausted).

```
GET /api/v1/articles?cursor=eyJpZCI6IjAxS..."&limit=25
```

```json
{
  "data": [ /* items */ ],
  "pagination": {
    "nextCursor": "eyJpZCI6IjAxS...",
    "hasMore": true,
    "limit": 25
  }
}
```

For admin/analytics endpoints that require ordering flexibility, `sort=field:desc` and time-window filters (`from`, `to`) are supported.

### 16.1.6 Rate Limiting

Limits are enforced per identity (user, API key) and per IP, with a separate budget per tenant tier. Responses include headers:

| Header | Description |
|---|---|
| `RateLimit-Limit` | Total budget in the current window |
| `RateLimit-Remaining` | Remaining tokens |
| `RateLimit-Reset` | Seconds until the window resets (epoch) |
| `X-RateLimit-Policy` | Policy name, e.g. `tenant:enterprise` |
| `Retry-After` | Present on `429` only |

A `429 Too Many Requests` body includes `code: "rate_limited"` and a `retryAfter` integer.

### 16.1.7 Error Envelope (RFC 7807-style)

All errors use a consistent, RFC 7807-inspired `application/problem+json` shape. Fields:

```json
{
  "type": "https://docs.ai-writing-platform.io/errors/validation",
  "title": "Validation failed",
  "status": 422,
  "code": "validation_failed",
  "detail": "Field 'title' must be between 3 and 200 characters.",
  "instance": "/api/v1/articles",
  "traceId": "01H8XK3F9Q...",
  "errors": [
    { "field": "title", "code": "min_length", "message": "title must be >= 3 chars" }
  ]
}
```

| `code` | HTTP | Meaning |
|---|---|---|
| `unauthorized` | 401 | Missing/invalid token |
| `forbidden` | 403 | Insufficient scope or tenant mismatch |
| `not_found` | 404 | Resource unknown or not in tenant |
| `validation_failed` | 422 | Zod schema rejection |
| `conflict` | 409 | Duplicate or idempotency mismatch |
| `rate_limited` | 429 | Throttled |
| `payload_too_large` | 413 | Body exceeds limit |
| `unsupported_media_type` | 415 | Wrong content type |
| `tenant_isolation` | 403 | Cross-tenant access attempt |
| `prompt_injection_detected` | 422 | Input flagged by injection filter |
| `internal_error` | 500 | Unexpected failure; traceId in body |

### 16.1.8 Standard Headers

| Header | Direction | Purpose |
|---|---|---|
| `Authorization` | Request | Bearer JWT |
| `Idempotency-Key` | Request | Mutation dedup |
| `X-Request-Id` | Request | Client-supplied trace id (UUID) |
| `X-Tenant-Id` | Request | Tenant override (single-tenant only) |
| `X-Response-Trace-Id` | Response | Server trace id (always present) |
| `X-API-Version` | Response | Resolved API version, e.g. `v1.4.2` |
| `Deprecation` | Response | Sunbeam date for deprecated routes |
| `Sunset` | Response | Removal date for sunset routes |

### 16.1.9 Request Body Validation

All inbound bodies are validated with **Zod** schemas at the NestJS `ZodValidationPipe` boundary. Unknown keys are stripped (`z.strip()` for public, `z.strict()` for admin). Date strings are coerced via `z.coerce.date()`. Enumerations reject unknown values. On failure the pipe returns `422 validation_failed` with the field-level `errors[]` array.

---

## 16.2 Resource Groups

### 16.2.1 Authentication (`/auth`)

| Method | Path | Description | Auth Scope | Request Body | Response |
|---|---|---|---|---|---|
| POST | `/auth/login` | Password login, returns access token + sets refresh cookie | public | `{email, password, captchaToken?}` | `{accessToken, user}` + cookie |
| POST | `/auth/register` | Self-service org signup (creates org + owner) | public | `{email, password, orgName, plan?}` | `{orgId, userId, verificationEmailSent:true}` |
| POST | `/auth/refresh` | Rotate refresh token, issue new access token | cookie | `{}` (cookie) | `{accessToken}` + new cookie |
| POST | `/auth/logout` | Revoke refresh + denylist access token | `auth:write` | `{}` | `{revoked:true}` |
| GET | `/auth/oauth/google` | Begin Google OAuth2 (authorization code + PKCE) | public | — | `302` redirect |
| GET | `/auth/oauth/google/callback` | OAuth2 callback, exchanges code for tokens | public | `?code&state` | `302` to app + cookie |
| GET | `/auth/oauth/github` | Begin GitHub OAuth | public | — | `302` redirect |
| GET | `/auth/oauth/github/callback` | GitHub callback | public | `?code&state` | `302` to app + cookie |
| POST | `/auth/mfa/verify` | Verify TOTP / WebAuthn challenge | `auth:mfa` | `{code, ticket}` | `{accessToken}` |
| POST | `/auth/mfa/setup` | Enroll MFA device | `auth:write` | `{type:"totp"|"webauthn"}` | `{secret, qrUri, challenge}` |
| POST | `/auth/password/forgot` | Send reset email | public | `{email}` | `{sent:true}` |
| POST | `/auth/password/reset` | Reset with token | public | `{token, newPassword}` | `{reset:true}` |
| GET | `/auth/me` | Current session + decoded claims | `auth:read` | — | `{user, session, scopes[]}` |

### 16.2.2 Projects (`/projects`)

| Method | Path | Description | Auth Scope | Request Body | Response |
|---|---|---|---|---|---|
| GET | `/projects` | List projects (cursor) | `projects:read` | — | `{data[], pagination}` |
| POST | `/projects` | Create project | `projects:write` | `{name, description?, defaultTone?, tags?[]}` | `201 {project}` |
| GET | `/projects/:id` | Get project | `projects:read` | — | `{project}` |
| PATCH | `/projects/:id` | Update project | `projects:write` | partial | `{project}` |
| DELETE | `/projects/:id` | Soft-delete project | `projects:delete` | — | `204` |
| GET | `/projects/:id/articles` | Articles in project | `articles:read` | — | `{data[], pagination}` |
| POST | `/projects/:id/members` | Add member | `projects:manage` | `{userId, role}` | `{membership}` |
| GET | `/projects/:id/members` | List members | `projects:read` | — | `{data[]}` |
| DELETE | `/projects/:id/members/:userId` | Remove member | `projects:manage` | — | `204` |

### 16.2.3 Articles (`/articles`)

| Method | Path | Description | Auth Scope | Request Body | Response |
|---|---|---|---|---|---|
| GET | `/articles` | List articles | `articles:read` | query filters | `{data[], pagination}` |
| POST | `/articles` | Create empty draft article | `articles:write` | `{projectId, title, type?, meta?}` | `201 {article}` |
| GET | `/articles/:id` | Get article (latest version) | `articles:read` | — | `{article}` |
| PATCH | `/articles/:id` | Update metadata/content | `articles:write` | partial | `{article}` |
| DELETE | `/articles/:id` | Soft-delete | `articles:delete` | — | `204` |
| POST | `/articles/:id/publish` | Publish article | `articles:publish` | `{version?, scheduledAt?}` | `{article, publishedAt}` |
| POST | `/articles/:id/unpublish` | Unpublish | `articles:publish` | — | `{article}` |
| GET | `/articles/:id/versions` | Version history | `articles:read` | — | `{data[]}` |
| GET | `/articles/:id/versions/:v` | Get specific version | `articles:read` | — | `{version}` |
| POST | `/articles/:id/versions/:v/restore` | Restore version | `articles:write` | — | `{article}` |
| GET | `/articles/:id/quality-report` | Latest quality report | `articles:read` | — | `{report}` |

### 16.2.4 Generation Pipeline (`/articles/:id/generate`)

Generation is **asynchronous**. The client initiates a job and consumes status via WebSocket, SSE, or polling. The job orchestrates multiple agents (planner, drafter, fact-checker, SEO, editor).

| Method | Path | Description | Auth Scope | Request Body | Response |
|---|---|---|---|---|---|
| POST | `/articles/:id/generate` | Kick off full generation job | `articles:generate` | `{prompt, tone?, length?, keywords?[], knowledgeFilters?, agentConfig?}` | `202 {jobId, statusUrl, streamUrl}` |
| GET | `/articles/:id/generate/:jobId` | Poll job status | `articles:generate` | — | `{jobId, status, progress, result?, error?}` |
| GET | `/articles/:id/generate/:jobId/stream` | SSE stream of events | `articles:generate` | — | `text/event-stream` |
| DELETE | `/articles/:id/generate/:jobId` | Cancel job | `articles:generate` | — | `{cancelled:true}` |
| POST | `/articles/:id/regenerate` | Regenerate a single section | `articles:generate` | `{sectionId, instruction?, tone?}` | `202 {jobId}` |
| POST | `/articles/:id/rewrite` | Rewrite selection | `articles:generate` | `{selection, instruction?, style?}` | `202 {jobId}` |
| POST | `/articles/:id/summarize` | Summarize article/selection | `articles:generate` | `{selection?, maxWords?}` | `202 {jobId}` |
| POST | `/articles/:id/expand` | Expand selection | `articles:generate` | `{selection, targetWords?}` | `202 {jobId}` |
| POST | `/articles/:id/shorten` | Shorten selection | `articles:generate` | `{selection, targetWords?}` | `202 {jobId}` |
| POST | `/articles/:id/grammar` | Grammar check | `articles:generate` | `{selection?}` | `202 {jobId}` |
| POST | `/articles/:id/fact-check` | Fact verification | `articles:generate` | `{claims?[]}` | `202 {jobId}` |
| POST | `/articles/:id/seo` | SEO analysis | `articles:generate` | `{targetKeyword?}` | `202 {jobId}` |

#### Job status states

```
queued -> running -> streaming -> completed
                 \-> failed
                 \-> cancelled
```

The `progress` field (0–100) reflects agent-step completion. `result` is populated on `completed` and includes `{sections[], wordCount, qualityScore, tokenUsage}`.

#### WebSocket channel

Clients authenticate the socket with the access token in the `auth` handshake payload and subscribe to `job:{jobId}` events:

```ts
socket.emit('subscribe', { jobId });
socket.on('job:event', (e) => {
  // e: { type: 'agent.started'|'agent.completed'|'token'|'done'|'error', ... }
});
```

### 16.2.5 Knowledge Search & Embeddings (`/knowledge`)

| Method | Path | Description | Auth Scope | Request Body | Response |
|---|---|---|---|---|---|
| GET | `/knowledge/search` | Semantic search | `knowledge:read` | query `q, topK?, filters?` | `{hits[]}` |
| POST | `/knowledge/documents` | Upload knowledge doc | `knowledge:write` | `{title, content, source?, tags?}` | `201 {document}` |
| GET | `/knowledge/documents` | List docs | `knowledge:read` | — | `{data[], pagination}` |
| DELETE | `/knowledge/documents/:id` | Remove doc + embeddings | `knowledge:delete` | — | `204` |
| POST | `/knowledge/sync` | Trigger embedding re-sync | `knowledge:manage` | `{scope?"all"\|"document", documentId?}` | `202 {jobId}` |
| GET | `/knowledge/sync/:jobId` | Sync status | `knowledge:read` | — | `{status, processed, total}` |

### 16.2.6 Prompts (`/prompts`)

| Method | Path | Description | Auth Scope | Request Body | Response |
|---|---|---|---|---|---|
| GET | `/prompts` | List prompts | `prompts:read` | query `agentType?` | `{data[]}` |
| POST | `/prompts` | Create prompt | `prompts:write` | `{name, agentType, system, userTemplate, variables?[], version?}` | `201 {prompt}` |
| GET | `/prompts/:id` | Get prompt | `prompts:read` | — | `{prompt}` |
| PATCH | `/prompts/:id` | Update (creates new version) | `prompts:write` | partial | `{prompt}` |
| DELETE | `/prompts/:id` | Soft-delete | `prompts:delete` | — | `204` |
| POST | `/prompts/:id/test` | Dry-run against sample input | `prompts:write` | `{variables{}}` | `{output, tokenUsage, latencyMs}` |
| POST | `/prompts/:id/activate` | Set active version | `prompts:manage` | `{version}` | `{prompt}` |

### 16.2.7 Profile & Account (`/profile`)

| Method | Path | Description | Auth Scope | Request Body | Response |
|---|---|---|---|---|---|
| GET | `/profile` | Get profile | `profile:read` | — | `{profile}` |
| PATCH | `/profile` | Update profile | `profile:write` | partial | `{profile}` |
| POST | `/profile/avatar` | Upload avatar | `profile:write` | `multipart` | `{avatarUrl}` |
| PUT | `/profile/password` | Change password | `profile:write` | `{currentPassword, newPassword}` | `{changed:true}` |
| GET | `/profile/sessions` | Active sessions | `profile:read` | — | `{data[]}` |
| DELETE | `/profile/sessions/:id` | Revoke session | `profile:write` | — | `204` |
| GET | `/profile/api-keys` | List personal API keys | `apikeys:read` | — | `{data[]}` |
| POST | `/profile/api-keys` | Create personal API key | `apikeys:write` | `{name, scopes[], expiresAt?}` | `201 {id, key, expiresAt}` |

### 16.2.8 Media (`/media`)

| Method | Path | Description | Auth Scope | Request Body | Response |
|---|---|---|---|---|---|
| POST | `/media/upload` | Upload asset (presigned) | `media:write` | `multipart` or `{filename, contentType, size}` for presign | `201 {mediaId, url}` or `{uploadUrl, mediaId}` |
| GET | `/media` | List media | `media:read` | — | `{data[], pagination}` |
| GET | `/media/:id` | Get media | `media:read` | — | `{media}` |
| DELETE | `/media/:id` | Delete media | `media:delete` | — | `204` |

### 16.2.9 Analytics (`/analytics`)

| Method | Path | Description | Auth Scope | Request Body | Response |
|---|---|---|---|---|---|
| GET | `/analytics/usage` | Token usage by day/agent | `analytics:read` | query `from,to,groupBy?` | `{series[], totals}` |
| GET | `/analytics/articles` | Article production metrics | `analytics:read` | query | `{created, published, avgQuality}` |
| GET | `/analytics/users` | Per-user activity | `analytics:read` | query | `{data[]}` |
| GET | `/analytics/costs` | Cost breakdown | `analytics:read` | query | `{byAgent[], byModel[], total}` |

### 16.2.10 Admin — Users, Roles, Permissions (`/admin`)

All `/admin/*` routes require `admin:read` minimum and an elevated `X-Admin-Token` header (re-derived from a fresh login step).

| Method | Path | Description | Auth Scope | Request Body | Response |
|---|---|---|---|---|---|
| GET | `/admin/users` | List users (tenant) | `users:manage` | query | `{data[], pagination}` |
| POST | `/admin/users` | Invite user | `users:manage` | `{email, role, projectId?}` | `201 {invitationId}` |
| GET | `/admin/users/:id` | Get user | `users:manage` | — | `{user}` |
| PATCH | `/admin/users/:id` | Update role/status | `users:manage` | partial | `{user}` |
| DELETE | `/admin/users/:id` | Deactivate | `users:manage` | — | `204` |
| GET | `/admin/roles` | List roles | `roles:manage` | — | `{data[]}` |
| POST | `/admin/roles` | Create custom role | `roles:manage` | `{name, permissions[], scope?}` | `201 {role}` |
| PATCH | `/admin/roles/:id` | Update role | `roles:manage` | partial | `{role}` |
| GET | `/admin/permissions` | Enumerate permissions | `roles:manage` | — | `{permissions[]}` |

### 16.2.11 Admin — API Keys, Billing, Subscriptions, Audit (`/admin`)

| Method | Path | Description | Auth Scope | Request Body | Response |
|---|---|---|---|---|---|
| GET | `/admin/api-keys` | List org API keys | `apikeys:manage` | — | `{data[]}` |
| POST | `/admin/api-keys` | Issue org key | `apikeys:manage` | `{name, scopes[], expiresAt?}` | `201 {id, key}` |
| DELETE | `/admin/api-keys/:id` | Revoke key | `apikeys:manage` | — | `204` |
| GET | `/admin/billing` | Billing overview | `billing:manage` | — | `{plan, currentPeriod, usage, invoiceUrl}` |
| GET | `/admin/billing/invoices` | List invoices | `billing:manage` | — | `{data[]}` |
| GET | `/admin/billing/invoices/:id` | Get invoice PDF | `billing:manage` | — | `application/pdf` |
| POST | `/admin/billing/portal` | Stripe portal session | `billing:manage` | `{returnUrl}` | `{url}` |
| GET | `/admin/subscriptions` | Current subscription | `billing:manage` | — | `{subscription}` |
| PATCH | `/admin/subscriptions` | Change plan | `billing:manage` | `{planId, seats?}` | `{subscription}` |
| GET | `/admin/audit-logs` | Query audit logs | `audit:read` | query `actor?,action?,from?,to?` | `{data[], pagination}` |
| GET | `/admin/audit-logs/:id` | Get single event | `audit:read` | — | `{event}` |
| GET | `/admin/audit-logs/export` | Export CSV/JSONL | `audit:read` | query `format?` | `200` stream |

---

## 16.3 Request / Response Examples

### 16.3.1 Login

**Request**

```http
POST /api/v1/auth/login HTTP/1.1
Host: acme.api.ai-writing-platform.io
Content-Type: application/json
Idempotency-Key: 4f9d2a1e-7c3b-4e8a-9f1d-2a3b4c5d6e7f

{
  "email": "editor@acme.io",
  "password": "••••••••••••",
  "captchaToken": "03AGdBq25..."
}
```

**Response (200)**

```http
HTTP/1.1 200 OK
Content-Type: application/json
Set-Cookie: rt=eyJhbGciOi...; Path=/api/v1/auth; HttpOnly; Secure; SameSite=Strict; Max-Age=604800
X-Response-Trace-Id: 01H8XK3F9Q7Z2V1N...
X-RateLimit-Remaining: 99

{
  "accessToken": "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJzdWIi...",
  "tokenType": "Bearer",
  "expiresIn": 900,
  "user": {
    "id": "01H8XK2P9Q7Z2V1NM4T3R0H8W6",
    "email": "editor@acme.io",
    "displayName": "Jane Editor",
    "tenantId": "01H8XK1Z9Q7Z2V1NM4T3R0H8W1",
    "orgId": "01H8XK1Z9Q7Z2V1NM4T3R0H8W0",
    "roles": ["editor"],
    "mfaEnrolled": true,
    "avatarUrl": null
  }
}
```

**Error (401)**

```json
{
  "type": "https://docs.ai-writing-platform.io/errors/unauthorized",
  "title": "Invalid credentials",
  "status": 401,
  "code": "unauthorized",
  "detail": "Email or password is incorrect.",
  "instance": "/api/v1/auth/login",
  "traceId": "01H8XK3F9Q7Z2V1NM4T3R0H8AA"
}
```

### 16.3.2 Create Article

**Request**

```http
POST /api/v1/articles HTTP/1.1
Authorization: Bearer eyJhbGciOiJIUzI1NiIs...
Content-Type: application/json
Idempotency-Key: 8a1f2c3d-4e5b-6a7c-8d9e-0f1a2b3c4d5e

{
  "projectId": "01H8XK9P2Q7Z2V1NM4T3R0H8W7",
  "title": "The State of Edge Computing in 2026",
  "type": "long_form",
  "meta": {
    "targetKeyword": "edge computing 2026",
    "tone": "analytical",
    "audience": "engineering leadership"
  }
}
```

**Response (201)**

```json
{
  "article": {
    "id": "01H8XKA1B2C3D4E5F6G7H8J9K0",
    "projectId": "01H8XK9P2Q7Z2V1NM4T3R0H8W7",
    "title": "The State of Edge Computing in 2026",
    "type": "long_form",
    "status": "draft",
    "version": 1,
    "sections": [],
    "wordCount": 0,
    "meta": {
      "targetKeyword": "edge computing 2026",
      "tone": "analytical",
      "audience": "engineering leadership"
    },
    "createdBy": "01H8XK2P9Q7Z2V1NM4T3R0H8W6",
    "createdAt": "2026-07-08T14:23:11.000Z",
    "updatedAt": "2026-07-08T14:23:11.000Z"
  }
}
```

### 16.3.3 Generate Article (Async)

**Request**

```http
POST /api/v1/articles/01H8XKA1B2C3D4E5F6G7H8J9K0/generate HTTP/1.1
Authorization: Bearer eyJhbGciOiJIUzI1NiIs...
Content-Type: application/json
Idempotency-Key: b7c8d9e0-1f2a-3b4c-5d6e-7f8a9b0c1d2e

{
  "prompt": "Write a data-driven analysis of edge computing adoption trends, citing market size, top use cases, and adoption barriers.",
  "tone": "analytical",
  "length": 1800,
  "keywords": ["edge computing", "latency", "edge AI"],
  "knowledgeFilters": { "tags": ["research", "industry"] },
  "agentConfig": {
    "factChecker": { "enabled": true, "strictness": "high" },
    "seo": { "enabled": true, "targetKeyword": "edge computing 2026" },
    "draftModel": "gpt-4o"
  }
}
```

**Response (202 Accepted)**

```json
{
  "jobId": "01H8XKA9C2D3E4F5G6H7J8K9L1",
  "status": "queued",
  "statusUrl": "/api/v1/articles/01H8XKA1B2C3D4E5F6G7H8J9K0/generate/01H8XKA9C2D3E4F5G6H7J8K9L1",
  "streamUrl": "/api/v1/articles/01H8XKA1B2C3D4E5F6G7H8J9K0/generate/01H8XKA9C2D3E4F5G6H7J8K9L1/stream",
  "websocketUrl": "wss://acme.api.ai-writing-platform.io/v1/ws?job=01H8XKA9C2D3E4F5G6H7J8K9L1",
  "estimatedDurationMs": 45000
}
```

**SSE event stream** (`GET .../stream`):

```
event: agent.started
data: {"agent":"planner","jobId":"01H8XKA9C2D3E4F5G6H7J8K9L1"}

event: agent.completed
data: {"agent":"planner","durationMs":2100,"outline":[...]}

event: token
data: {"agent":"drafter","sectionId":"sec_01","delta":"Edge computing has..."}

event: agent.completed
data: {"agent":"fact_checker","verified":12,"flagged":1,"flags":[...]}

event: done
data: {"jobId":"01H8XKA9C2D3E4F5G6H7J8K9L1","status":"completed","wordCount":1842,"qualityScore":87}
```

**Polled status (GET)** — returns the same `done` payload as JSON.

### 16.3.4 Regenerate Section

**Request**

```http
POST /api/v1/articles/01H8XKA1B2C3D4E5F6G7H8J9K0/regenerate HTTP/1.1
Authorization: Bearer eyJhbGciOiJIUzI1NiIs...
Content-Type: application/json

{
  "sectionId": "sec_03",
  "instruction": "Make this section more concise and add a concrete cost-savings example from manufacturing.",
  "tone": "analytical"
}
```

**Response (202)**

```json
{
  "jobId": "01H8XKB1D2E3F4G5H6J7K8L9M2",
  "sectionId": "sec_03",
  "statusUrl": "/api/v1/articles/01H8XKA1B2C3D4E5F6G7H8J9K0/generate/01H8XKB1D2E3F4G5H6J7K8L9M2"
}
```

**Completed result (GET)**

```json
{
  "jobId": "01H8XKB1D2E3F4G5H6J7K8L9M2",
  "status": "completed",
  "progress": 100,
  "result": {
    "sectionId": "sec_03",
    "content": "Manufacturers deploying edge nodes report 23% lower cloud egress costs...",
    "wordCount": 142,
    "diff": { "added": 18, "removed": 31 },
    "tokenUsage": { "prompt": 1820, "completion": 312, "total": 2132 }
  }
}
```

---

## 16.4 Webhooks

Long-running jobs and lifecycle events can be delivered to a registered webhook URL, removing the need to poll. Webhooks are configured per-tenant in the admin console and signed with HMAC-SHA256.

### 16.4.1 Registration

```http
POST /api/v1/admin/webhooks HTTP/1.1
Authorization: Bearer ...
Content-Type: application/json

{
  "url": "https://partner.example.com/hooks/aiwp",
  "events": ["article.generated", "article.published", "generation.failed"],
  "secret": "whsec_9f2a1c...",
  "active": true
}
```

Response `201 { webhookId, signingKey }`. The `secret` is used to verify signatures; the server stores only its hash.

### 16.4.2 Delivery

The platform POSTs the event payload to the registered URL with these headers:

| Header | Description |
|---|---|
| `X-AIWP-Signature` | `t=1720450991,v1=8b1f2c...` HMAC-SHA256 of `t.payload` |
| `X-AIWP-Event` | Event type, e.g. `article.generated` |
| `X-AIWP-Delivery` | Unique delivery id (ULID) |
| `Content-Type` | `application/json` |

**Payload**

```json
{
  "id": "01H8XKC1E2F3G4H5J6K7L8M9N3",
  "type": "article.generated",
  "createdAt": "2026-07-08T14:24:02.000Z",
  "tenantId": "01H8XK1Z9Q7Z2V1NM4T3R0H8W1",
  "data": {
    "jobId": "01H8XKA9C2D3E4F5G6H7J8K9L1",
    "articleId": "01H8XKA1B2C3D4E5F6G7H8J9K0",
    "status": "completed",
    "wordCount": 1842,
    "qualityScore": 87,
    "tokenUsage": { "total": 18234 }
  }
}
```

### 16.4.3 Signature Verification

```ts
import crypto from 'node:crypto';

function verify(rawBody: string, signatureHeader: string, secret: string): boolean {
  const [tPart, vPart] = signatureHeader.split(',');
  const t = tPart.split('=')[1];
  const v1 = vPart.split('=')[1];
  const expected = crypto
    .createHmac('sha256', secret)
    .update(`${t}.${rawBody}`)
    .digest('hex');
  // protect against timing attacks
  return crypto.timingSafeEqual(Buffer.from(v1), Buffer.from(expected));
}
```

### 16.4.4 Retry Policy

- The endpoint must respond with `2xx` within 10 seconds.
- Failed deliveries are retried with exponential backoff: `30s, 2m, 10m, 1h, 6h, 24h` (6 attempts).
- After exhaustion the delivery is marked `failed` and surfaced in the admin webhook log.
- Duplicate suppression: deliveries carry `X-AIWP-Delivery`; consumers should dedupe on this id for 24 hours.

### 16.4.5 Event Catalog

| Event | Fired when | `data` summary |
|---|---|---|
| `article.created` | Draft created | `{articleId, projectId}` |
| `article.generated` | Generation job completes | `{jobId, articleId, status, wordCount, qualityScore}` |
| `generation.failed` | Job fails | `{jobId, articleId, error}` |
| `article.published` | Article published | `{articleId, version, publishedAt, url}` |
| `quality.report_ready` | Quality report computed | `{articleId, reportId, score}` |
| `knowledge.synced` | Embedding sync completes | `{jobId, processed, total}` |
| `user.invited` | User invited to tenant | `{userId, role, invitedBy}` |

---

## 16.5 OpenAPI

The full machine-readable schema is published at `/api/v1/openapi.json` (OpenAPI 3.1) and a rendered Swagger UI at `/api/v1/docs` (auth-gated in production). The schema is generated from NestJS controllers via `@nestjs/swagger` decorators plus Zod-to-OpenAPI bridges; the build fails CI if a route lacks a summary, tags, or a response schema.

---

## 16.6 Changelog

| Version | Date | Notes |
|---|---|---|
| v1.0 | 2026-01-15 | Initial public release |
| v1.1 | 2026-03-02 | Added SSE streaming for generation |
| v1.2 | 2026-04-18 | Added fact-check + SEO endpoints |
| v1.3 | 2026-06-01 | Cursor pagination standardized; offset deprecated |
| v1.4 | 2026-07-08 | Added webhooks, MFA, audit log export |
