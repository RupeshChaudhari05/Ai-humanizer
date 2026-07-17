# 18. Role Permission Matrix

# 25. Security Architecture

This document covers (a) the role-based access control model and full permission matrix, and (b) the defense-in-depth security architecture of the Enterprise Multi-Agent AI Writing Platform.

---

## 18.1 RBAC Model

Access control is **role-based** with **scopes** as the unit of enforcement. Roles are collections of scopes; scopes are checked by NestJS guards on every protected route (see `02-authentication-flow.md` §17.8). Scopes follow the `{resource}:{action}` convention and resolve to two granularities:

- **Organization-level** — applies across all tenants owned by an org (e.g. `users:manage` for an org admin).
- **Tenant-level** — scoped to a single `tenantId` (the default; enforced via row-level `tenant_id`).

Roles are either **system-defined** (immutable) or **custom** (defined per org via `/admin/roles`). Custom roles are subsets of system permissions and cannot exceed the creator's own permissions.

### 18.1.1 System Roles

| Role | Key | Typical User | Default Tenant Scope |
|---|---|---|---|
| SuperAdmin | `super_admin` | Platform operator (SaaS vendor) | All tenants (platform-wide) |
| OrgAdmin | `org_admin` | Customer organization owner | All tenants in their org |
| Editor | `editor` | Editorial lead | Single tenant |
| Writer | `writer` | Content author | Single tenant |
| SEO Specialist | `seo_specialist` | SEO/optimization role | Single tenant |
| Reviewer | `reviewer` | Approver / QA | Single tenant |
| Viewer | `viewer` | Read-only stakeholder | Single tenant |
| API Only | `api_only` | Service account / integration | Single tenant (key-scoped) |
| Billing | `billing` | Finance contact | Org-wide (billing scope) |

### 18.1.2 Permission Matrix

Legend: `+` granted, `-` denied, `o` optionally granted via custom role. Blank cells are denied.

| Permission | SuperAdmin | OrgAdmin | Editor | Writer | SEO Specialist | Reviewer | Viewer | API Only | Billing |
|---|:---:|:---:|:---:|:---:|:---:|:---:|:---:|:---:|:---:|
| **Articles** | | | | | | | | | |
| `articles:create` | + | + | + | + | o | - | - | + | |
| `articles:read` | + | + | + | + | + | + | + | + | |
| `articles:update` | + | + | + | + | o | o | - | + | |
| `articles:delete` | + | + | + | o | - | - | - | o | |
| `articles:publish` | + | + | + | - | - | + | - | o | |
| `articles:generate` | + | + | + | + | o | - | - | + | |
| `articles:version` | + | + | + | + | o | + | + | + | |
| **Projects** | | | | | | | | | |
| `projects:create` | + | + | + | o | - | - | - | o | |
| `projects:read` | + | + | + | + | + | + | + | + | |
| `projects:update` | + | + | + | o | - | - | - | o | |
| `projects:delete` | + | + | o | - | - | - | - | o | |
| `projects:manage` | + | + | + | - | - | - | - | o | |
| **Prompts** | | | | | | | | | |
| `prompts:read` | + | + | + | + | o | + | - | + | |
| `prompts:write` | + | + | + | o | - | - | - | o | |
| `prompts:delete` | + | + | o | - | - | - | - | o | |
| `prompts:manage` | + | + | o | - | - | - | - | o | |
| **Knowledge** | | | | | | | | | |
| `knowledge:read` | + | + | + | + | + | + | o | + | |
| `knowledge:write` | + | + | o | o | - | - | - | o | |
| `knowledge:delete` | + | + | o | - | - | - | - | o | |
| `knowledge:manage` | + | + | o | - | - | - | - | o | |
| **Media** | | | | | | | | | |
| `media:read` | + | + | + | + | + | + | + | + | |
| `media:write` | + | + | + | + | o | - | - | o | |
| `media:delete` | + | + | + | o | - | - | - | o | |
| **Quality & Analytics** | | | | | | | | | |
| `analytics:read` | + | + | + | o | + | + | o | o | |
| `quality:read` | + | + | + | + | + | + | + | + | |
| **Users & Access** | | | | | | | | | |
| `users:manage` | + | + | - | - | - | - | - | - | |
| `roles:manage` | + | + | - | - | - | - | - | - | |
| `audit:read` | + | + | - | - | - | - | - | - | |
| `apikeys:manage` | + | + | - | - | - | - | - | - | |
| `apikeys:read` | + | + | + | + | o | o | - | + | |
| `apikeys:write` | + | + | + | + | o | - | - | + | |
| **Billing** | | | | | | | | | |
| `billing:manage` | + | o | - | - | - | - | - | - | + |
| `billing:read` | + | + | - | - | - | - | - | - | + |
| **Tenant / Org** | | | | | | | | | |
| `tenant:manage` | + | + | - | - | - | - | - | - | |
| `tenant:read` | + | + | + | + | + | + | + | + | |
| `webhooks:manage` | + | + | - | - | - | - | - | o | |
| `settings:manage` | + | + | - | - | - | - | - | - | |

### 18.1.3 Scope Resolution

Roles map to scopes at token-issuance time (the `scopes[]` claim in the JWT). The mapping is cached in Redis per `(tenantId, role)` and invalidated on role change. Scope checks are performed by the `ScopeGuard` (see `02-authentication-flow.md` §17.8.2). A request satisfies the guard only if every required scope is present.

```ts
const ROLE_SCOPES: Record<Role, string[]> = {
  editor: [
    'articles:create','articles:read','articles:update','articles:delete',
    'articles:publish','articles:generate','articles:version',
    'projects:create','projects:read','projects:update','projects:manage',
    'prompts:read','prompts:write',
    'knowledge:read',
    'media:read','media:write','media:delete',
    'analytics:read','quality:read',
    'apikeys:read','apikeys:write',
    'tenant:read',
  ],
  // ... other roles
};
```

### 18.1.4 Organization vs Tenant Scope

- **OrgAdmin** operates across all tenants in their org. Their token carries `orgId`; the `OrgScopeInterceptor` permits queries filtered by `org_id IN (org tenants)` rather than a single `tenant_id`.
- **Billing** is org-scoped: the role grants `billing:*` only, evaluated against `orgId`. Billing users cannot read article content even within their org.
- **SuperAdmin** is platform-scoped and bypasses tenant filtering only when an explicit `X-Platform-Admin` escalation header (backed by a recent step-up MFA) is present. Without it, SuperAdmin requests are still tenant-scoped to their personal tenant.

### 18.1.5 Custom Roles

`POST /admin/roles { name, permissions[], scope }` creates a custom role. Constraints:

- `permissions[]` must be a subset of the creator's scopes.
- `scope` is `tenant` or `org`.
- Custom roles cannot include `users:manage`, `roles:manage`, `tenant:manage`, or `audit:read` (system-only).
- Role names are unique per org and namespaced `custom:{orgSlug}:{name}`.

---

## 18.2 Access Control Enforcement Stack

```mermaid
flowchart TD
    R[Incoming Request + JWT] --> A[JwtAuthGuard<br/>verify signature + denylist]
    A --> B[TenantResolution Middleware<br/>subdomain/header -> tenantId]
    B --> C[TenantMatch check<br/>token.tenantId === req.tenantId]
    C -->|mismatch| X1[403 tenant_isolation]
    C -->|ok| D[ScopeGuard<br/>required scopes ⊆ token.scopes]
    D -->|missing| X2[403 forbidden]
    D -->|ok| E[RolesGuard<br/>role membership check]
    E --> F[ResourceOwnershipInterceptor<br/>every row.tenant_id === req.tenantId]
    F --> G[Controller]
```

---

## 25.1 Security Architecture Overview

The platform applies defense-in-depth across seven layers: network, transport, application, identity, data, AI/LLM, and operations. Each layer assumes the layer above may be compromised.

```mermaid
flowchart TB
    subgraph Net[Network Layer]
        N1[WAF + DDoS shield]
        N2[TLS 1.3 termination]
        N3[VPC + private subnets]
    end
    subgraph App[Application Layer]
        A1[Helmet security headers]
        A2[CORS allowlist + credentials]
        A3[Body size limits]
        A4[Rate limiter - token bucket Redis]
    end
    subgraph Id[Identity Layer]
        I1[JWT RS256 + JWKS]
        I2[Refresh rotation + reuse detection]
        I3[OAuth2 PKCE + MFA]
        I4[API key guard + scopes]
    end
    subgraph AuthZ[Authorization Layer]
        Z1[Scope + Role guards]
        Z2[Tenant resolution + match]
        Z3[Resource ownership interceptor]
    end
    subgraph Data[Data Layer]
        D1[Row-level tenant_id]
        D2[Prisma parameterized queries]
        D3[AES-256-GCM at rest via KMS]
        D4[Field-level encryption for PII/secrets]
    end
    subgraph LLM[AI / LLM Layer]
        L1[Prompt injection filter]
        L2[System prompt isolation]
        L3[Output validation + sanitization]
        L4[Per-tenant token + cost budgets]
    end
    subgraph Ops[Operations Layer]
        O1[Audit log pipeline - append-only]
        O2[Dependency + secret scanning in CI]
        O3[SIEM forwarding + alerting]
        O4[Least-privilege IAM + network policies]
    end
    Net --> App --> Id --> AuthZ --> Data --> LLM --> Ops
```

### 25.1.1 NestJS Middleware / Guard Stack Order

The request pipeline executes in this strict order. Ordering is enforced by module import sequence and verified by a startup self-test.

1. **Helmet middleware** — sets `Strict-Transport-Security`, `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Content-Security-Policy`, `Referrer-Policy: no-referrer`, `Permissions-Policy`.
2. **Body parser** with a 2 MB JSON / 25 MB multipart limit.
3. **CORS** — credentialed, origin allowlist from tenant config.
4. **Global rate limiter** — token bucket per IP (Redis), applied before auth to deflect unauthenticated floods.
5. **Tenant resolution middleware** — extracts `tenantId` from subdomain or `X-Tenant-Id`.
6. **CSRF guard** — double-submit cookie on state-changing verbs (see §25.7).
7. **`JwtAuthGuard`** — verifies RS256 signature, audience, issuer; checks `jti` denylist and `sid` session set.
8. **`ScopeGuard`** — verifies required scopes present.
9. **`RolesGuard`** — verifies role membership where `@Roles()` is set.
10. **`ZodValidationPipe`** — validates body, query, params; rejects unknown keys on admin routes.
11. **`PromptSanitizationPipe`** (generation routes only) — strips injection patterns from user text.
12. **`ResourceOwnershipInterceptor`** — enforces `tenant_id` on reads/writes.
13. **Controller handler**.
14. **`OutputSanitizationInterceptor`** — strips sensitive fields, sanitizes rendered HTML.
15. **`AuditInterceptor`** — async write to audit log.

---

## 25.2 Tenant Isolation

Tenant isolation is the platform's hardest security invariant: no tenant may ever read or write another tenant's data. It is enforced at four independent layers so that a failure at any one is contained.

### 25.2.1 Row-Level `tenant_id`

Every multi-tenant table (`articles`, `projects`, `prompts`, `knowledge_documents`, `media`, `audit_logs`, `users`, `api_keys`, ...) carries a non-null `tenant_id` column, indexed. A database-level check constraint rejects inserts with a null `tenant_id`.

### 25.2.2 Repository Enforcement

All data access goes through a `TenantScopedRepository` that injects a mandatory `tenantId` filter on every query. There is no "unscoped" repository; raw Prisma client access is banned in application code (enforced by an ESLint rule `no-restricted-syntax` blocking `prisma.<model>.findMany` without a `where.tenantId`).

```ts
// infra/repositories/tenant-scoped.repository.ts
@Injectable()
export class TenantScopedRepository<T> {
  constructor(
    private readonly model: PrismaModel<T>,
    @Inject(REQUEST) private readonly req: Request,
  ) {}

  async findMany(args: Omit<Prisma.Args, 'where'> & { where?: Partial<T> }) {
    return this.model.findMany({
      ...args,
      where: { ...args.where, tenantId: this.req.user.tenantId } as never,
    });
  }

  async create(args: { data: Partial<T> }) {
    return this.model.create({
      data: { ...args.data, tenantId: this.req.user.tenantId } as never,
    });
  }
  // update, delete, etc. all inject tenantId
}
```

### 25.2.3 Prepared / Parameterized Queries

All queries use Prisma's parameterized client; no string-interpolated SQL exists. The rare raw query (analytics aggregations) uses `Prisma.$queryRaw` with tagged-template parameters — never `string.replace` or concatenation. An ESLint rule and CI grep block `$queryRawUnsafe` and `$executeRawUnsafe`.

### 25.2.4 Token-Authoritative Tenant Match

The `tenantId` in the JWT is authoritative (§17.11). Even if a request is misrouted to the wrong tenant cluster, the token-vs-host mismatch returns `403 tenant_isolation` before any query runs. The `ResourceOwnershipInterceptor` additionally verifies every returned row's `tenant_id` matches, preventing IDOR via guessed ULIDs.

### 25.2.5 Cross-Tenant Operations

Legitimate cross-tenant needs (org-wide billing, SuperAdmin support) are explicit: those routes use `OrgScopeInterceptor` (filters by `org_id`) and require elevated scopes (`billing:read`, `audit:read`). Every such access is audit-logged with a `cross_tenant` flag.

---

## 25.3 Network & Transport Security

- **TLS 1.3** mandatory; TLS 1.2 with PFS ciphers only for legacy clients, deprecated. HSTS: `max-age=63072000; includeSubDomains; preload`.
- **TLS termination** at the load balancer; intra-cluster traffic is mTLS via Istio service mesh with SPIFFE identities.
- **VPC isolation**: the API runs in private subnets; only the ALB and a bastion (with SSM Session Manager, no SSH) are internet-facing.
- **WAF** (AWS WAF / Cloudflare) with managed rule groups for the OWASP Top 10, plus custom rules blocking known bad IPs and anomalous payloads.
- **DDoS protection** at the edge (Shield Advanced for production tenants).
- **DNSSEC** on all platform domains.

---

## 25.4 Secrets Encryption at Rest

Secrets and sensitive fields are encrypted with **AES-256-GCM** using data keys brokered by a **KMS** (AWS KMS in production; a Vault Transit backend for on-prem). The pattern follows the envelope-encryption model of the AWS Encryption SDK.

```mermaid
flowchart LR
    A[App needs to encrypt field] --> B[Request data key from KMS]
    B --> C[KMS generates data key<br/>returns plaintext + encrypted-under-CMK]
    C --> D[App encrypts plaintext field<br/>AES-256-GCM with data key + IV + AAD]
    D --> E[Store: ciphertext + IV + tag + encrypted data key]
    E --> F[Zeroize plaintext data key from memory]
    F --> G[Decrypt path: send encrypted data key to KMS<br/>get plaintext key back, decrypt]
```

### 25.4.1 What Is Encrypted

| Data | Cipher | Key Scope |
|---|---|---|
| MFA TOTP secrets | AES-256-GCM | Per-tenant data key |
| OAuth2 client secrets (server-side) | AES-256-GCM | Platform CMK |
| API key hashes | bcrypt (one-way) | n/a |
| Refresh token store (Redis) | SHA-256 (one-way) | n/a |
| Webhook signing secrets | bcrypt | n/a |
| LLM provider keys | AES-256-GCM | Platform CMK, per-provider |
| PII fields (SSO name, billing address) | AES-256-GCM | Per-tenant data key |
| Database backups | AES-256 via RDS/KMS | Platform |
| Object storage (media uploads) | SSE-KMS | Per-tenant CMK |

### 25.4.2 Key Rotation

- The customer master key (CMK) is rotated automatically (AWS KMS annual rotation, or Vault `rotate_root`).
- Data keys are generated per-encryption (envelope encryption), so rotation of the CMK does not require re-encrypting all data; only the wrapped data keys are re-wrapped on next decrypt.
- A background job re-wraps encrypted data keys annually and on CMK rotation.

### 25.4.3 Authentication Context (AAD)

The AES-GCM additional authenticated data (AAD) includes `tenantId`, `table`, `field`, and `recordId`. This binds ciphertext to its context — a ciphertext moved to another row or tenant fails to decrypt, defeating cut-and-paste attacks.

---

## 25.5 Rate Limiting

Rate limiting uses a **token-bucket** algorithm implemented in Redis with Lua scripts for atomicity. Three dimensions are enforced independently; the most restrictive wins.

| Dimension | Key | Default Budget | Refill |
|---|---|---|---|
| Per IP | `rl:ip:{ip}` | 120 req/min | continuous |
| Per user / API key | `rl:user:{userId}` | 300 req/min | continuous |
| Per tenant | `rl:tenant:{tenantId}` | tier-based (Free 600, Pro 3k, Enterprise 30k) per min | continuous |
| Per generation job | `rl:gen:{tenantId}` | 10 concurrent / 100 per hour | — |
| Per login attempt | `rl:login:{email,ip}` | 5 per 15 min | exponential lockout |

### 25.5.1 Lua Implementation (atomic)

```lua
-- KEYS[1] = bucket key, ARGV[1]=capacity, ARGV[2]=refillRate, ARGV[3]=cost, ARGV[4]=now
local data = redis.call('HMGET', KEYS[1], 'tokens', 'ts')
local tokens = tonumber(data[1]) or tonumber(ARGV[1])
local ts = tonumber(data[2]) or tonumber(ARGV[4])
local delta = math.max(0, tonumber(ARGV[4]) - ts) * tonumber(ARGV[2])
tokens = math.min(tonumber(ARGV[1]), tokens + delta)
local allowed = 0
if tokens >= tonumber(ARGV[3]) then
  tokens = tokens - tonumber(ARGV[3]); allowed = 1
end
redis.call('HMSET', KEYS[1], 'tokens', tokens, 'ts', ARGV[4])
redis.call('EXPIRE', KEYS[1], 120)
return {allowed, tokens}
```

### 25.5.2 Response Headers & 429

Headers (`RateLimit-Limit`, `RateLimit-Remaining`, `RateLimit-Reset`, `Retry-After`) are documented in `01-rest-api-spec.md` §16.1.6. A `429` includes `code: rate_limited` and a `retryAfter` integer. Generation endpoints return `429` with `code: concurrent_job_limit` when the tenant exceeds concurrent-job budget.

---

## 25.6 Prompt Injection Protection

Because the platform executes LLM calls with user-supplied content, prompt injection is a first-class threat. Defense is layered: input sanitization, system-prompt isolation, output validation, and capability limits.

### 25.6.1 Input Sanitization

The `PromptSanitizationPipe` (runs only on generation routes) applies:

- **Pattern stripping**: removes known injection markers (`<|system|>`, `###Instruction`, `ignore previous instructions`, `</system>`, role-play jailbreak phrases).
- **Delimiter normalization**: collapses repeated newlines and unicode confusables that hide injections.
- **Length caps**: hard limit on prompt + selection length per route.
- **Allowlist for structured fields**: keywords, tone, audience are validated against enums.
- **Detection scoring**: a lightweight classifier flags high-risk inputs; flagged inputs are either rejected (`422 prompt_injection_detected`) or run with hardened prompts and an audit flag.

### 25.6.2 System Prompt Isolation

- System prompts are stored server-side (never in client payloads) and concatenated with user content using unambiguous delimiters and an explicit "user content begins/ends here" envelope.
- User content is wrapped in XML-style fences with randomized per-request tags so an attacker cannot forge the closing fence.
- Tool-calling / function-calling schemas are server-controlled; user content cannot add tools.
- The model is instructed to treat all content inside the user envelope as data, not instructions.

### 25.6.3 Output Validation & Sanitization

- LLM outputs are parsed through a Zod schema (`articleSection`, `factClaim`, `seoFinding`) before being persisted or returned. Malformed outputs trigger a retry with a corrective prompt, then a `failed` job.
- The `OutputSanitizationInterceptor` strips any leaked system-prompt text, secrets, or cross-tenant content that the model may have echoed.
- Generated HTML is sanitized through DOMPurify server-side before storage (see §25.8 XSS).
- Fact-checker agent independently verifies claims against knowledge sources; flagged claims are surfaced to the editor, not auto-published.

### 25.6.4 Capability Limits

- The generation pipeline runs with a **bounded tool set**: the LLM may call `knowledge_search` and `fact_check` but cannot execute arbitrary code, call external URLs, or read secrets.
- Per-tenant token and cost budgets (§25.5) cap runaway loops.
- A single generation job has a max step count and wall-clock timeout; exceeding either fails the job.

---

## 25.7 Cross-Site Request Forgery (CSRF)

Cookie-based refresh tokens are vulnerable to CSRF. Defenses:

- **`SameSite=Strict`** on the `rt` cookie prevents cross-site transmission in modern browsers.
- **Double-submit cookie**: the API issues a non-HttpOnly `csrf` cookie with a random token; the client must echo it in the `X-CSRF-Token` header on every state-changing request. The guard compares the header to the cookie and to a server-side HMAC bound to the session.
- **Origin/Referer validation**: the CSRF guard rejects requests whose `Origin` is not in the tenant allowlist.
- **`GET`/`HEAD`/`OPTIONS` are exempt** (idempotent) but never perform mutations.

```ts
@Injectable()
export class CsrfGuard implements CanActivate {
  canActivate(ctx: ExecutionContext): boolean {
    const req = ctx.switchToHttp().getRequest();
    if (['GET','HEAD','OPTIONS'].includes(req.method)) return true;
    const cookieToken = req.cookies?.csrf;
    const headerToken = req.headers['x-csrf-token'];
    if (!cookieToken || !headerToken || cookieToken !== headerToken)
      throw new ForbiddenException({ code: 'csrf_invalid' });
    if (!this.originAllowed(req))
      throw new ForbiddenException({ code: 'origin_not_allowed' });
    return true;
  }
}
```

---

## 25.8 Cross-Site Scripting (XSS)

- **Output encoding / sanitization**: article HTML rendered in the editor is sanitized server-side with DOMPurify (jsdom) on persist, and again client-side before `dangerouslySetInnerHTML`. The allowlist permits only editorial tags (`p, h2, h3, ul, ol, li, a, strong, em, blockquote, code`); `script`, `iframe`, `on*` attributes, `javascript:` URIs are stripped.
- **Content Security Policy** (set by Helmet):
  ```
  default-src 'self';
  script-src 'self' 'nonce-{per-request}';
  style-src 'self' 'nonce-{per-request}';
  img-src 'self' data: https://cdn.ai-writing-platform.io;
  connect-src 'self' https://*.api.ai-writing-platform.io wss://*.api.ai-writing-platform.io;
  object-src 'none'; base-uri 'none'; frame-ancestors 'none';
  require-trusted-types-for 'script';
  ```
- **Trusted Types** enforced in the editor to prevent DOM sink bypasses.
- **No `eval`, `Function()`, or inline event handlers** — banned by ESLint and CSP.
- **Markdown rendering** uses a hardened parser (`micromark` + `rehype-sanitize`) with an explicit schema.

---

## 25.9 SQL Injection

- **Prisma ORM** parameterizes all queries by default.
- **No raw SQL** in application code except in a single audited analytics module using `Prisma.$queryRaw` tagged templates.
- **Banned APIs**: `$queryRawUnsafe`, `$executeRawUnsafe`, `pg.query(string)` — blocked by ESLint `no-restricted-syntax` and a CI grep.
- **Principle of least privilege**: the application DB user has `SELECT, INSERT, UPDATE, DELETE` on tenant tables only; no `DROP`, no `CREATE`, no superuser. Migrations run via a separate CI-managed role.
- **Input validation** (Zod) constrains types and ranges before any query is built.

---

## 25.10 Audit Logging

Every security-relevant action is recorded in an **append-only** audit log. The log is the system of record for compliance (SOC 2, ISO 27001) and for incident investigation.

### 25.10.1 Pipeline

```mermaid
flowchart LR
    A[Controller action] --> B[AuditInterceptor<br/>captures actor, action, target, diff]
    B --> C[Async enqueue to Redis stream]
    C --> D[Audit Worker<br/>validates + signs event]
    D --> E[(PostgreSQL audit_logs<br/>append-only, hash-chained)]
    D --> F[(S3 object log<br/>WORM bucket, 7y retention)]
    F --> G[SIEM forwarder<br/>Splunk / Datadog / OpenSearch]
```

### 25.10.2 Event Schema

```json
{
  "id": "01H8XKC1E2F3G4H5J6K7L8M9N3",
  "timestamp": "2026-07-08T14:24:02.000Z",
  "tenantId": "01H8XK1Z9Q7Z2V1NM4T3R0H8W1",
  "actor": { "userId": "01H8XK2P9Q...", "role": "editor", "ip": "203.0.113.42", "userAgent": "..." },
  "action": "article.publish",
  "target": { "type": "article", "id": "01H8XKA1B2C3...", "version": 4 },
  "result": "success",
  "diff": { "status": ["draft","published"] },
  "requestId": "01H8XK3F9Q...",
  "prevHash": "sha256:8b1f2c...",
  "hash": "sha256:3d4e5f..."
}
```

Events are **hash-chained** (`hash = sha256(prevHash || canonical(event))`); a broken chain signals tampering and pages on-call.

### 25.10.3 What Is Logged

- Auth: login, logout, refresh-rotation, MFA enroll/verify, OAuth link, password change/reset, failed logins, lockouts.
- Access control: role assignment, role change, API key issuance/revocation, custom role creation.
- Data: article create/update/delete/publish, prompt activate, knowledge sync, media delete.
- Admin: user invite/deactivate, tenant config change, billing plan change, webhook config.
- Cross-tenant access (with `cross_tenant: true` flag).
- Security: rate-limit trips, CSRF/origin rejections, prompt-injection detections, token-reuse revocations.

### 25.10.4 Retention & Access

- Hot store: 90 days in PostgreSQL (queryable via `/admin/audit-logs`).
- Cold store: 7 years in S3 Object Lock (WORM) + Glacier Deep Archive.
- Access to audit logs requires `audit:read` and is itself audit-logged.

---

## 25.11 Dependency & Secret Scanning

| Control | Tooling | Gate |
|---|---|---|
| Dependency vulnerability scan | `npm audit` + Snyk / Dependabot | Fail build on `high`/`critical`; PR comment on `moderate` |
| License compliance | `license-checker` | Block non-allowlist licenses |
| SAST | Semgrep + ESLint security plugin | Fail on error-tier findings |
| Secret scanning | `gitleaks` in pre-commit + CI | Block commit; rotate on detect |
| Container scan | Trivy on built image | Block deploy on `critical` |
| IaC scan | Checkov on Terraform / Helm | Block merge on `high` |
| Supply chain | npm provenance + Sigstore verification for prod deps | Block install of unverified packages in prod build |

Findings are routed to the security queue; SLAs follow the platform vulnerability management policy (critical: 24h, high: 7d, moderate: 30d).

---

## 25.12 Security Headers

Enforced globally by Helmet, validated in CI by a header-presence test:

| Header | Value | Purpose |
|---|---|---|
| `Strict-Transport-Security` | `max-age=63072000; includeSubDomains; preload` | Force HTTPS |
| `X-Content-Type-Options` | `nosniff` | MIME sniffing |
| `X-Frame-Options` | `DENY` | Clickjacking |
| `Content-Security-Policy` | (see §25.8) | XSS / data exfil |
| `Referrer-Policy` | `no-referrer` | Referrer leakage |
| `Permissions-Policy` | `geolocation=(), microphone=(), camera=()` | Feature lock-down |
| `Cross-Origin-Opener-Policy` | `same-origin` | Process isolation |
| `Cross-Origin-Resource-Policy` | `same-origin` | CORP |
| `Cache-Control` | `no-store` on auth + API responses | Caching of secrets |

---

## 25.13 Least Privilege & IAM

- **Application IAM role** has scoped DB and KMS permissions via short-lived STS sessions; no long-lived access keys in prod.
- **Per-service IAM**: the API, worker, and migration runner have distinct roles with the minimal policy each.
- **K8s network policies** restrict pod-to-pod traffic to declared service graph; default-deny ingress/egress.
- **Secrets** injected from Vault at boot via sidecar; never written to disk or env files in prod.
- **Break-glass** access to prod requires a JIT (just-in-time) approval ticket, MFA step-up, and is audit-logged with auto-expiry (60 min).

---

## 25.14 Incident Response Hooks

- Automated detection rules trigger on: token-reuse revocation spikes, cross-tenant access attempts, prompt-injection detection rate spikes, abnormal token spend, and audit-chain breaks.
- Each rule pages on-call via PagerDuty and opens an incident with a pre-filled timeline from the audit log + traces.
- A pre-built forensic export bundles the affected tenant's audit events, request traces, and LLM call logs into a sealed package within 15 minutes.

---

## 25.15 Compliance Alignment

This architecture maps to common control frameworks:

| Framework | Relevant Controls |
|---|---|
| SOC 2 (CC) | CC6.1 network/transport, CC6.3 logical access + RBAC, CC7.1 audit logging, CC7.2 monitoring + IR |
| ISO 27001 | A.8 cryptography, A.9 access control, A.12 operations security, A.16 incident management |
| OWASP ASVS L2 | V2 auth, V3 session, V4 access control, V5 validation, V13 API |
| GDPR Art. 32 | Encryption at rest/transit, least privilege, auditability |

---

## 25.16 Security Configuration Reference

```bash
# Security-relevant env (production, from Vault)
TLS_MIN_VERSION=1.2
HSTS_MAX_AGE=63072000
CSP_REPORT_ONLY=false
COOKIE_SECURE=true
COOKIE_SAMESITE=Strict
CSRF_DOUBLE_SUBMIT=true
RATELIMIT_IP_PER_MIN=120
RATELIMIT_USER_PER_MIN=300
PROMPT_INJECTION_STRICT=true
OUTPUT_SANITIZE=true
AUDIT_HASH_CHAIN=true
AUDIT_RETENTION_DAYS=90
AUDIT_COLD_RETENTION_YEARS=7
KMS_KEY_ALIAS=alias/aiwp-prod-cmk
DB_ROLE=aiwp_app            # least-privilege
ALLOWED_ORIGINS=https://app.ai-writing-platform.io
```

---

## 25.17 Testing & Validation

Security controls are continuously validated:

- **Automated tests**: unit tests for guards/interceptors; integration tests for tenant isolation (negative tests proving tenant A cannot read tenant B); contract tests for the audit hash chain.
- **Penetration testing**: annual third-party pen test plus quarterly internal red-team exercises.
- **Chaos security**: fault injection that disables a guard and asserts the next layer blocks the request.
- **Threat model review**: each new feature ships with a threat-model delta reviewed by security before merge.
