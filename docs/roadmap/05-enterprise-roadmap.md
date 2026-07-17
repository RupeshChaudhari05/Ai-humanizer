# 36. Enterprise Roadmap

> Deliverable #36. Post-MVP features that take the platform to enterprise-grade.

## 36.1 Phases

| Phase | Theme | Key deliverables |
|-------|-------|------------------|
| **P1 — Scale** | Multi-tenancy & reliability | Tenant onboarding, RBAC matrix, per-tenant quotas, read replicas, Redis cluster, KEDA workers, full observability (OTel + dashboards + alerts), DR + backups |
| **P2 — Intelligence** | Full agent suite & RAG | All 30+ agents; hybrid search + cross-encoder rerank; context compression; EEAT; full quality engine (18+ metrics) |
| **P3 — Monetization & Governance** | Billing, audit, prompt mgmt | Subscriptions (Stripe), usage metering, prompt versioning + A/B testing + eval harness, audit log UI, SSO (Google/GitHub/SAML), SCIM provisioning |
| **P4 — Reach & Polish** | Exports & ecosystem | All output formats (DOCX/PDF/email/social/newsletter), image generation, white-label, public API + webhooks, marketplace for profiles/rules, localization |

## 36.2 Outcomes per phase

- **P1**: supports many isolated tenants with SLAs; cost & reliability observable.
- **P2**: articles measurably higher quality (EEAT, fact confidence, citations);
  retrieval both faster (caching) and more relevant (rerank).
- **P3**: monetizable, auditable, enterprise-IT-ready (SSO/SCIM).
- **P4**: distribution everywhere (CMS, email, social) and an extensible platform.

## 36.3 Timeline (illustrative, post-MVP)

```mermaid
gantt
    title Enterprise Roadmap (post-MVP)
    dateFormat  YYYY-MM-DD
    axisFormat  %b
    section P1 Scale
    Multi-tenant + RBAC + quotas   :p1a, 2026-04-01, 5w
    Observability + DR + backups   :p1b, 2026-04-01, 6w
    section P2 Intelligence
    Full agent suite               :p2a, 2026-05-15, 6w
    Hybrid + rerank + EEAT         :p2b, 2026-05-15, 5w
    section P3 Monetization
    Billing + metering             :p3a, 2026-07-15, 5w
    Prompt versioning + A/B + eval :p3b, 2026-07-15, 6w
    SSO/SCIM + audit UI            :p3c, 2026-08-15, 5w
    section P4 Reach
    Export suite + images          :p4a, 2026-09-15, 6w
    Public API + webhooks          :p4b, 2026-10-15, 4w
    White-label + marketplace      :p4c, 2026-11-15, 5w
```

## 36.4 Enterprise must-haves (checked at P4)

- SSO (SAML/OIDC), SCIM, audit export, data residency, DPA, SLAs (99.9%), SOC 2
  Type II in progress, RBAC + custom roles, encryption at rest/envelope, private
  deployment option (self-hosted LLM via Ollama), dedicated tenancy option.

## 36.5 Pricing tiers (aligns features to plans)

| Plan | Tenants | Agents | Export | SSO | Support |
|------|---------|--------|--------|-----|---------|
| Free | 1 | MVP subset | HTML/MD | no | community |
| Starter | 1 | full | + DOCX/PDF | no | email |
| Growth | many | full | + email/social | Google/GitHub | priority |
| Scale | many | full + custom | all | SAML | SLA |
| Enterprise | dedicated | full + private models | all + white-label | SAML/SCIM | named CSM |
