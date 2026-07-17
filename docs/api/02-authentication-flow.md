# 17. Authentication Flow

This document specifies the authentication architecture for the Enterprise Multi-Agent AI Writing Platform: token issuance, rotation, revocation, OAuth2 federation, multi-factor authentication, session management, and the NestJS guard/middleware stack that enforces it.

---

## 17.1 Design Principles

1. **Short-lived access tokens** limit the blast radius of a stolen token.
2. **Rotating refresh tokens** with one-time-use semantics detect token theft via reuse.
3. **httpOnly, Secure, SameSite cookies** carry refresh tokens so they are never exposed to JavaScript.
4. **Stateless verification** for access tokens (RS256 JWT, JWKS-cached public key) keeps the hot path off the database.
5. **Tenant resolution from token** — the `tenantId` claim is authoritative; per-request DB lookups are avoided.
6. **Denylist, not allowlist** — revocation is the exception path, implemented in Redis for O(1) checks.

---

## 17.2 Token Model

| Token | Purpose | TTL | Storage | Transport |
|---|---|---|---|---|
| Access token | Authorize API calls | 15 minutes | Client memory / localStorage (XSS-mitigated by CSP) | `Authorization: Bearer` header |
| Refresh token | Obtain new access tokens | 7 days (sliding) | httpOnly cookie `rt` | Cookie, never JS-visible |
| MFA ticket | Intermediate proof after password | 5 minutes | Server-side Redis | Response body |
| OAuth2 state | CSRF guard for OAuth | 10 minutes | Signed cookie + Redis | Cookie |
| PKCE verifier | OAuth2 code challenge | 10 minutes | Redis (tied to state) | Server-side |

### 17.2.1 Access Token — Decoded Payload

The access token is a JWS signed with **RS256**. The public key is published at `/.well-known/jwks.json` and cached by API consumers.

```json
{
  "iss": "https://api.ai-writing-platform.io",
  "sub": "01H8XK2P9Q7Z2V1NM4T3R0H8W6",
  "aud": ["aiwp.api", "aiwp.ws"],
  "iat": 1720450991,
  "exp": 1720451891,
  "jti": "01H8XK3F9Q7Z2V1NM4T3R0H8W9",
  "tenantId": "01H8XK1Z9Q7Z2V1NM4T3R0H8W1",
  "orgId": "01H8XK1Z9Q7Z2V1NM4T3R0H8W0",
  "roles": ["editor"],
  "scopes": [
    "articles:read", "articles:write", "articles:generate", "articles:publish",
    "prompts:read", "knowledge:read", "profile:read", "profile:write"
  ],
  "amr": ["pwd", "mfa"],
  "acr": "level2",
  "sid": "01H8XK3A9Q7Z2V1NM4T3R0H8W7",
  "tier": "enterprise"
}
```

| Claim | Meaning |
|---|---|
| `sub` | User id (ULID) |
| `tenantId` | Authoritative tenant scope; enforced on every query |
| `orgId` | Billing org (may span multiple tenants in enterprise) |
| `roles` | RBAC roles; resolved to scopes server-side |
| `scopes` | Pre-expanded permission strings; validated by guards |
| `jti` | Unique token id; checked against Redis denylist |
| `sid` | Session id; allows session-wide revocation |
| `amr` | Authentication methods reference (`pwd`, `mfa`, `oauth`) |
| `acr` | Authentication context class (`level1` = single factor, `level2` = MFA) |
| `tier` | Tenant plan; drives rate-limit budget |

### 17.2.2 Refresh Token — Rotating, One-Time-Use

The refresh token is an opaque random 256-bit value (base64url, 43 chars) stored as a hash (`SHA-256`) in Redis with the structure:

```
rt:{hash} -> { userId, tenantId, sid, familyId, createdAt, expiresAt }
TTL = 7d
```

Each successful refresh:
1. Looks up the incoming token by its hash.
2. If found, **deletes it** (one-time use) and issues a new token in the same `familyId`.
3. If not found but the `familyId` is marked **compromised** (a prior reuse was detected), the entire family and session are revoked immediately.
4. If not found and the family is healthy, this is **reuse detection** — the family is marked compromised and all its tokens are purged.

---

## 17.3 Password Login Flow

```mermaid
sequenceDiagram
    autonumber
    actor U as User (Browser)
    participant W as Web Client
    participant API as NestJS API
    participant DB as PostgreSQL
    participant R as Redis
    participant V as Captcha / IdP

    U->>W: Enter email + password
    W->>API: POST /auth/login {email, password, captchaToken}
    API->>V: Verify captcha token
    V-->>API: ok / fail
    API->>DB: SELECT user WHERE email (tenant-scoped)
    DB-->>API: user row
    API->>API: bcrypt.compare(password, hash)
    alt credentials invalid
        API-->>W: 401 unauthorized
    else MFA required
        API->>R: SET mfa_ticket:{ticket} -> {userId, sid} TTL 5m
        API-->>W: 200 {mfaRequired:true, ticket}
    else MFA not enrolled
        API->>API: Issue access + refresh
        API->>R: SET rt:{hash} -> {userId, tenantId, sid, familyId}
        API-->>W: 200 {accessToken} + Set-Cookie rt (HttpOnly)
    end
    Note over U,API: If MFA required, continue at 17.6
```

### 17.3.1 Login Response Shape

```json
{
  "accessToken": "eyJhbGciOi...",
  "tokenType": "Bearer",
  "expiresIn": 900,
  "user": { "id": "...", "email": "...", "tenantId": "...", "roles": ["editor"] },
  "mfaRequired": false
}
```

The refresh cookie:

```
Set-Cookie: rt=eyJ...; Path=/api/v1/auth; HttpOnly; Secure; SameSite=Strict; Max-Age=604800
```

---

## 17.4 Token Refresh Flow

```mermaid
sequenceDiagram
    autonumber
    actor U as User (Browser)
    participant W as Web Client
    participant API as NestJS API
    participant R as Redis

    Note over U,W: Access token expired (15 min).<br/>Axios interceptor catches 401.
    W->>API: POST /auth/refresh (cookie rt=...)
    API->>R: GET rt:{hash(incoming)}
    alt token not found
        alt familyId compromised
            API->>R: DEL family:{familyId} (revoke all)
            API-->>W: 401 token_reuse_detected
        else healthy family, possible replay
            API->>R: MARK family:{familyId} compromised
            API->>R: DEL all rt in family
            API-->>W: 401 token_reuse_detected
        end
    else token found
        API->>R: DEL rt:{hash(incoming)} (one-time use)
        API->>API: Mint new access + new refresh (same familyId)
        API->>R: SET rt:{hash(new)} -> {...} TTL 7d
        API-->>W: 200 {accessToken} + Set-Cookie rt (rotated)
    end
```

### 17.4.1 Refresh Response

```json
{
  "accessToken": "eyJhbGciOi...",
  "tokenType": "Bearer",
  "expiresIn": 900
}
```

The new refresh cookie overwrites the old one. The client never sees the refresh token value.

### 17.4.2 Sliding Window

Each successful refresh resets the 7-day TTL, keeping active sessions alive without re-login. A configurable absolute max lifetime (`AUTH_ABSOLUTE_TTL`, default 30 days) forces re-auth thereafter.

---

## 17.5 OAuth2 Login (Google) — Authorization Code + PKCE

```mermaid
sequenceDiagram
    autonumber
    actor U as User (Browser)
    participant W as Web Client
    participant API as NestJS API
    participant R as Redis
    participant G as Google OAuth2

    U->>W: Click "Continue with Google"
    W->>API: GET /auth/oauth/google
    API->>API: Generate code_verifier (43 chars) + code_challenge = S256(verifier)
    API->>API: Generate state (random)
    API->>R: SET oauth:{state} -> {verifier, returnTo, sid} TTL 10m
    API-->>W: 302 https://accounts.google.com/o/oauth2/v2/auth?<br/>response_type=code&client_id=...&<br/>redirect_uri=...&scope=openid email profile&<br/>code_challenge=...&code_challenge_method=S256&state=...
    W->>G: Browser follows redirect
    U->>G: Authenticate + consent
    G-->>W: 302 {redirect_uri}?code=...&state=...
    W->>API: GET /auth/oauth/google/callback?code&state
    API->>R: GET oauth:{state}  (verify + delete)
    alt state mismatch / expired
        API-->>W: 400 invalid_state
    else valid
        API->>G: POST /token {grant_type=authorization_code, code, redirect_uri, client_id, code_verifier}
        G-->>API: {id_token, access_token, refresh_token}
        API->>API: Verify id_token signature (Google JWKS) + aud + nonce
        API->>API: Extract email, sub, name
        API->>DB: Upsert user identity (link to existing by email or create)
        API->>API: Mint platform access + refresh tokens
        API->>R: SET rt:{hash} -> {userId, tenantId, sid, familyId, amr:["oauth"]}
        API-->>W: 302 {returnTo} + Set-Cookie rt + Set-Cookie access (short) OR redirect with one-time code
    end
```

### 17.5.1 PKCE Detail

`code_verifier` is a cryptographically random 43–128 char string. `code_challenge = base64url(SHA256(verifier))` with `code_challenge_method=S256`. The verifier never leaves the server (stored in Redis keyed by `state`). This prevents authorization-code interception attacks even on mobile / non-confidential clients.

### 17.5.2 Account Linking

- If the Google `email` matches an existing user **and** the user has a verified email, the identities are linked and the user logs in.
- If the email is new, an account is provisioned in the `default` tenant with the `viewer` role pending org assignment. Signups can be restricted by allow-list (`oauth.allowed_domains`) per tenant.
- An existing user with an unverified email must complete email verification before linking.

### 17.5.3 GitHub

Identical flow against `https://github.com/login/oauth/authorize` and `https://github.com/login/oauth/access_token`, scopes `read:user user:email`. The callback exchanges the code with `client_secret` (confidential client); PKCE is still used as defense-in-depth.

---

## 17.6 Multi-Factor Authentication (MFA)

When a user with MFA enrolled attempts password login, the API does **not** issue tokens. Instead it issues a short-lived **MFA ticket**:

```json
{
  "mfaRequired": true,
  "ticket": "mfa_01H8XK3A9Q7Z2V1NM4T3R0H8W7",
  "methods": ["totp", "webauthn"],
  "expiresIn": 300
}
```

The ticket is stored in Redis: `mfa_ticket:{ticket} -> {userId, sid, familyId} TTL 5m`.

### 17.6.1 TOTP Verification

```
POST /auth/mfa/verify
{ "type": "totp", "code": "482913", "ticket": "mfa_01H8XK3A..." }
```

The server computes the expected TOTP (`RFC 6238`, 30s step, 1 window before/after to absorb clock skew) using the user's stored secret (encrypted at rest, see `01-security-and-rbac.md`). Replays are prevented by tracking the last-used counter in Redis. On success the ticket is consumed and access + refresh tokens are issued with `amr: ["pwd","mfa"], acr: "level2"`.

### 17.6.2 WebAuthn

- **Registration** (`POST /auth/mfa/setup {type:"webauthn"}`) returns a `challenge` and the RP ID. The client calls `navigator.credentials.create()`, and the attestation is POSTed back and verified; the credential public key is stored encrypted.
- **Verification** uses `navigator.credentials.get()` with a fresh server challenge. The signed assertion is verified against the stored public key, and the sign-count is checked for clone detection.

### 17.6.3 Step-Up

Sensitive operations (issuing API keys, changing billing, deleting a tenant) require `acr: "level2"` and a recent authentication (within 5 minutes). If not satisfied, the guard returns `403 step_up_required` with a `ticket` to complete MFA.

---

## 17.7 Logout & Revocation

```mermaid
sequenceDiagram
    autonumber
    actor U as User
    participant W as Web Client
    participant API as NestJS API
    participant R as Redis

    U->>W: Click "Log out"
    W->>API: POST /auth/logout (cookie rt=..., Authorization: Bearer <access>)
    API->>API: Decode access -> jti, sid
    API->>R: SET denylist:jti:{jti} -> 1 TTL <remaining access TTL>
    API->>R: DEL rt:{hash(cookie)}  (revoke refresh)
    API->>R: SADD revoked_sessions:{sid} (mark session dead)
    API-->>W: 200 {revoked:true} + Set-Cookie rt=; Max-Age=0
    Note over U,W: Subsequent requests with the old access<br/>token hit the denylist and get 401.
```

### 17.7.1 Revocation Channels

| Action | Effect |
|---|---|
| Logout (this device) | Denylist current `jti`; delete current refresh token |
| Logout everywhere | Denylist `sid`; delete all refresh tokens in all families for the user |
| Admin deactivates user | Denylist all `jti`/`sid` for the user; purge all refresh tokens |
| Refresh-token reuse detected | Revoke entire `familyId` + `sid` |
| Password change | Revoke all sessions except the one performing the change |
| API key revocation | Mark key inactive; subsequent key-auth requests return 401 |

### 17.7.2 Denylist Semantics

Because access tokens are short-lived (15 min), the denylist only needs to hold entries for that window — entries are set with `TTL = remaining access TTL`, keeping Redis memory bounded. The guard checks `EXISTS denylist:jti:{jti}` on every request; an O(1) hit returns `401 token_revoked`. For session-wide revocation the guard also checks `SISMEMBER revoked_sessions:{sid}`.

---

## 17.8 NestJS Guard & Middleware Stack

```mermaid
flowchart TD
    A[HTTPS Request] --> B[Helmet / Security Headers Middleware]
    B --> C[Body Parser + Size Limit]
    C --> D[Rate Limiter Guard - per IP/user/tenant]
    D --> E[CORS Middleware - credentialed, allowlist]
    E --> F[CSRF Guard - double-submit on non-GET]
    F --> G[TenantResolution Middleware - subdomain -> tenantId]
    G --> H[JwtAuthGuard - verify RS256 + JWKS + denylist check]
    H --> I[ScopeGuard - require scopes from @Scopes decorator]
    I --> J[RolesGuard - RBAC role check]
    J --> K[ZodValidationPipe - body/query/params]
    K --> L[ResourceOwnershipInterceptor - tenant_id match]
    L --> M[Controller Handler]
    M --> N[AuditInterceptor - async write to audit log]
    N --> O[Response]
```

### 17.8.1 JWT Guard

```ts
// auth/guards/jwt-auth.guard.ts
@Injectable()
export class JwtAuthGuard extends AuthGuard('jwt') {
  constructor(private readonly redis: Redis) { super(); }

  async canActivate(ctx: ExecutionContext): Promise<boolean> {
    const req = ctx.switchToHttp().getRequest();
    const token = this.extractToken(req);
    if (!token) throw new UnauthorizedException({ code: 'unauthorized' });

    // Verify RS256 against cached JWKS (cached 1h, refreshed on kid miss)
    const payload = await this.jwtService.verifyAsync(token, {
      algorithms: ['RS256'],
      audience: 'aiwp.api',
      issuer: 'https://api.ai-writing-platform.io',
    });

    // Denylist check (O(1))
    const revoked = await this.redis.exists(`denylist:jti:${payload.jti}`);
    if (revoked) throw new UnauthorizedException({ code: 'token_revoked' });

    // Session-level revocation
    const sessionDead = await this.redis.sismember(
      `revoked_sessions:${payload.sid}`, payload.jti,
    );
    if (sessionDead) throw new UnauthorizedException({ code: 'session_revoked' });

    req.user = payload; // tenantId, roles, scopes available downstream
    return true;
  }
}
```

### 17.8.2 Scope Decorator + Guard

```ts
// auth/decorators/scopes.decorator.ts
export const Scopes = (...scopes: string[]) => SetMetadata('scopes', scopes);

// articles.controller.ts
@Post(':id/generate')
@Scopes('articles:generate')
@UseGuards(JwtAuthGuard, ScopeGuard)
generate(@Param('id') id: string, @Body() dto: GenerateDto) { ... }
```

```ts
// auth/guards/scope.guard.ts
@Injectable()
export class ScopeGuard implements CanActivate {
  canActivate(ctx: ExecutionContext): boolean {
    const required = this.reflector.get<string[]>('scopes', ctx.getHandler()) ?? [];
    const { scopes = [] } = ctx.switchToHttp().getRequest().user;
    const ok = required.every((s) => scopes.includes(s));
    if (!ok) throw new ForbiddenException({ code: 'forbidden' });
    return true;
  }
}
```

### 17.8.3 Public Endpoint Opt-Out

Routes decorated with `@Public()` are excluded from `JwtAuthGuard` via the `APP_GUARD`-registered global guard which checks metadata. Only `/auth/login`, `/auth/register`, `/auth/oauth/*`, `/auth/password/forgot`, `/auth/password/reset`, and `/health` are public.

---

## 17.9 API Key Authentication

Service accounts and integrations authenticate with API keys (`sk_live_...` / `sk_test_...`). The key is sent in `Authorization: Bearer sk_live_...` or `X-API-Key`. The `ApiKeyGuard`:

1. Parses the key prefix to determine environment.
2. Looks up `apikey:{sha256(key)}` in Redis (cached 60s); on miss queries PostgreSQL.
3. Verifies `active`, `expiresAt`, and per-tenant rate budget.
4. Resolves scopes from the key's `scopes[]` (a subset of the owner's scopes).
5. Synthesizes a request-scoped user payload (`sub: apikey_{id}`, `tenantId`, `scopes`, `tier`).

API keys never receive refresh tokens and are not subject to MFA. They are subject to stricter rate limits and to per-key audit logging.

---

## 17.10 Session Management

A **session** (`sid`) groups all tokens issued from a single authentication event. Sessions are listed at `GET /profile/sessions` with `{id, device, ip, location, createdAt, lastSeenAt, current}`. The client sets a `User-Agent`-derived device label and resolves geo from IP via a local GeoIP DB (no third-party calls).

Sessions can be revoked individually or all-at-once. Revoking a session adds its `sid` to `revoked_sessions` and deletes all its refresh tokens; in-flight access tokens expire within 15 minutes (or are denylisted immediately for the current `jti`).

### 17.10.1 Concurrent Session Policy

| Tenant tier | Max concurrent sessions per user |
|---|---|
| Free | 2 |
| Pro | 5 |
| Enterprise | configurable (default 10) |

Exceeding the limit evicts the oldest session with a `session_evicted` audit event.

---

## 17.11 Tenant Resolution from Token

Tenant scoping is **token-authoritative**, not request-authoritative. The flow:

```mermaid
flowchart LR
    R[Request] --> M[TenantResolution Middleware]
    M -->|1. subdomain| H{Host header}
    H -->|*.api.aiwp.io| T1[extract tenant slug]
    H -->|on-prem| T2[read X-Tenant-Id header]
    T1 --> V[Validate slug -> tenantId]
    T2 --> V
    V --> C{Matches token.tenantId?}
    C -->|Yes| OK[attach req.tenantId]
    C -->|No| DENY[403 tenant_isolation]
    OK --> N[Next middleware]
```

This guarantees a token issued for tenant A cannot touch tenant B's data even if the request is routed to the wrong cluster. The `ResourceOwnershipInterceptor` additionally verifies every returned row carries `tenant_id === req.tenantId`.

---

## 17.12 Token Storage & Secrets

| Secret | Storage |
|---|---|
| JWT signing private key (RS256) | AWS KMS / HashiCorp Vault; rotated annually; key id in `kid` header |
| JWT signing public key | Published at `/.well-known/jwks.json`, cached by clients 1h |
| Refresh token store | Redis (hashed), TTL-bounded |
| MFA TOTP secrets | PostgreSQL, AES-256-GCM encrypted via KMS data key |
| OAuth2 client secrets | Vault, injected as env at boot; never logged |
| Webhook signing secrets | PostgreSQL, hashed (bcrypt); raw value shown once at creation |
| API keys | Only `SHA-256` hash stored; raw value shown once at creation |

All secrets are loaded at boot into a sealed config object; runtime code references config, never env directly. See `01-security-and-rbac.md` §25.4 for the encryption pattern.

---

## 17.13 Failure Modes & Hardening

| Scenario | Mitigation |
|---|---|
| Stolen access token | 15-min TTL + Redis denylist on logout/revocation |
| Stolen refresh token | One-time use + reuse detection revokes the family |
| CSRF on cookie-based refresh | `SameSite=Strict` + double-submit CSRF token on `/auth/refresh` |
| XSS exfiltrating access token | CSP headers, DOMPurify on render, no `eval` |
| OAuth state fixation | Random server-generated state, signed cookie, single-use |
| PKCE bypass | Verifier stored server-side; client never sees it |
| JWT alg confusion | `algorithms: ['RS256']` whitelist in verifier |
| JWKS poisoning | Pinned issuer, cached keys, kid must match a known key |
| Brute-force password | Per-IP + per-email rate limit; exponential lockout; captcha after 3 |
| Credential stuffing | HaveIBeenPwned API check at signup; breached-password rejection |
| Session fixation | New `sid` issued on every authentication and on privilege change |
| Clock skew on TOTP | ±1 time step window; replay counter in Redis |

---

## 17.14 Configuration Reference

```bash
# .env (production, injected from Vault)
JWT_ISSUER=https://api.ai-writing-platform.io
JWT_AUDIENCE=aiwp.api,aiwp.ws
JWT_ALG=RS256
JWT_ACCESS_TTL=900            # 15 min
JWT_REFRESH_TTL=604800        # 7 days
AUTH_ABSOLUTE_TTL=2592000     # 30 days
MFA_TICKET_TTL=300            # 5 min
OAUTH_STATE_TTL=600           # 10 min
REDIS_DENYLIST_PREFIX=denylist:jti:
REDIS_REFRESH_PREFIX=rt:
REDIS_SESSION_PREFIX=revoked_sessions:
COOKIE_SAMESITE=Strict
COOKIE_SECURE=true
OAUTH_GOOGLE_CLIENT_ID=...
OAUTH_GITHUB_CLIENT_ID=...
```

---

## 17.15 Test Vectors

The auth service ships with a deterministic test mode (`AUTH_TEST_MODE=1`, never enabled in prod) that issues fixed-TTL tokens and a known JWKS for integration tests. CI validates:

- Password login success/failure/MFA-required paths
- Refresh rotation + reuse-detection revocation
- OAuth2 PKCE end-to-end against a mock IdP
- Logout denylist propagation
- Tenant mismatch returns `403 tenant_isolation`
- Scope-missing returns `403 forbidden`
- Expired access token returns `401 unauthorized`
- Forged `alg: none` token is rejected
